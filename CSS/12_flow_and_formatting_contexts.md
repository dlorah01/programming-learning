---
layout: default
title: "Lesson 12 — Normal Flow, Formatting Contexts, Margin Collapsing"
---
# Lesson 12 — Normal Flow, Formatting Contexts, Margin Collapsing

> Module 4 — Box model and fundamental layout behavior · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [11 — The Box Model and Sizing](11_box_model.md) · Next: Lesson 13 — Overflow, Scroll Containers, Replaced Elements, Containing Blocks *(say `next`)*

**Prerequisites:** [Lesson 11](11_box_model.md) (the four box areas, `box-sizing`, the width equation, inline vs block boxes). This lesson explains *how boxes are arranged relative to each other* and why vertical margins behave oddly.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L11)* Write the horizontal constraint equation. What happens in `ltr` when it is over-constrained?
2. *(L11)* `width: 1200px; max-width: 800px; min-width: 900px`: what is the used width?
3. *(L11)* Which box properties don't apply to a non-replaced `<span>`?
4. *(L11)* `height: 50%` has no effect: what is the most likely reason?
5. *(L09)* What does `width: auto` do on a float, and what does it do on a normal block?
6. *(L10)* What is the difference between `opacity: .5` and a `rgb(0 0 0 / .5)` background, with respect to stacking contexts?

(Answers: `margin-left + border-left + padding-left + width + padding-right + border-right + margin-right = containing block width`; ltr → `margin-right` is recomputed · 900px (min wins) · `width`, `height`, vertical margins · the containing block's height isn't definite · shrink-to-fit (`fit-content`) / stretch to fill · `opacity < 1` creates a stacking context and fades the whole subtree; alpha in a color doesn't.)

---

## 1. Learning objectives

After this lesson you can:

1. Describe how `display` works as an **outer** type (how the box participates in its parent) plus an **inner** type (how its children are laid out), and read the two-value syntax (`block flow-root`, `inline flex`).
2. Distinguish **block-level** and **inline-level** boxes, **block containers**, and explain **anonymous boxes**.
3. Describe how a **block formatting context (BFC)** lays out boxes and how an **inline formatting context** builds **line boxes**.
4. List what establishes a new BFC, and what a new BFC changes (contains floats, excludes outside floats, stops margin collapsing with children).
5. State the margin-collapsing rules precisely (when it happens, when it doesn't) and compute the collapsed value for positive, negative and mixed margins.
6. Predict and fix the three classic bugs: **parent/child margin escape**, **collapsed float container**, and **mystery gaps** (inline whitespace and the image descender gap).
7. Choose between margin-based and `gap`-based spacing, and use the "owner" pattern for vertical rhythm.
8. Distinguish `display: none`, `visibility: hidden`, `display: contents` and `opacity: 0`.
9. Debug flow problems in DevTools.
10. Apply this in React, Angular and Tailwind.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| Block/inline boxes, anonymous boxes, line boxes, BFC, margin collapsing rules | **Standard** (CSS2.1, CSS Display 3) |
| Two-value `display` syntax | **Standard** (CSS Display 3); **Baseline widely available since 2026-01-21** (newly since 2023-07-21) |
| `display: flow-root` | **Standard**; created to make a BFC without side effects |
| What exactly triggers a BFC (the list) | **Standard**, plus engine behavior: some triggers (layout/paint containment) follow other specs |
| "Image descender gap", strut details | **Standard** (CSS2.1 inline formatting) with **font-metric–dependent numbers** (implementation/data dependent) |
| Owner/"lobotomized owl" spacing, clearfix | **Conventions** |
| Tailwind `flow-root`, `space-y-*`; Angular host display | **Framework-specific** |

---

## 2. Context and motivation

Lesson 11 sized each box. Now: **where does each box go relative to the others?** In *normal flow*, which is the layout you get with no positioning, floats, flex or grid, the answer is surprisingly mechanical, but it has quirks that every engineer meets:

- "My `margin-top` on the first child pushed the **parent** down instead."
- "My container is 0px tall; the floated image sticks out of it."
- "There's a mysterious 4–6px gap under my image / between my inline-blocks."
- "I put `margin-bottom: 20px` on one item and `margin-top: 30px` on the next, and the gap is 30, not 50."
- "My `display: flex` container behaves differently from a `div`: margins don't collapse."

All of these are consequences of **formatting contexts**: self-contained regions with their own layout rules.

| Symptom | Concept |
|---|---|
| Gap is the *max* of two margins, not the sum | margin collapsing (4.5) |
| Child margin "escapes" the parent | parent/child margin adjoining (4.5) |
| Container ignores a floated child | the float is out of flow; the container isn't a BFC (4.3, 4.6) |
| Gap under an `<img>` | inline formatting context, baseline alignment (4.4) |
| Gap between `inline-block`s | whitespace in the inline formatting context (4.4) |
| Margins "stop working" after `display: flex` | new formatting context (4.9) |

---

## 3. Conceptual explanation (mental model)

### `display` = (outside, inside)

```
 display: block flow         ← outer: "I am a block in my parent's flow"   inner: "my children are laid out in normal flow"
 display: inline flow        ← outer: inline                                inner: flow
 display: inline flow-root   ← = inline-block (inline outside, its own BFC inside)
 display: block flex         ← = flex   (block outside, flex layout inside)
 display: inline grid        ← = inline-grid
 display: block flow-root    ← = flow-root (block outside, new BFC inside)
```

- The **outer** value controls how the box behaves among its **siblings** (starts a new line or sits in a line).
- The **inner** value controls how its **children** are laid out (the *formatting context* it establishes).

A **formatting context** is a mini layout universe: "inside here, boxes follow these rules." A box can **participate in** its parent's context (a normal block does) or **establish a new one** (a flex container, a `flow-root`, an `inline-block`).

### Two basic flows

```
 Block flow (inside a BFC)               Inline flow (inside an IFC)
 ┌────────────────────┐                  ┌──────────────────────────────┐
 │ block                │  stacked        │ line box: [word][span][img][w] │  ← boxes in a row,
 ├────────────────────┤  vertically,     │ line box: [text text text]    │     wrapped into
 │ block                │  one after the   │ line box: [text…]             │     line boxes
 ├────────────────────┤  other           └──────────────────────────────┘
 │ block                │
 └────────────────────┘
```

### Where margins fit

Inside a BFC, each block's **margin box** is placed so its top touches the previous sibling's bottom margin edge, **unless** the two vertical margins are *adjoining*, in which case they **share** space (collapse).

---

## 4. Technical explanation

### 4.1 `display`: outer and inner, and the "no box" values

| Syntax | Meaning |
|---|---|
| `block`, `inline`, `inline-block`, `flow-root`, `flex`, `inline-flex`, `grid`, `inline-grid` | legacy single-keyword forms (still the norm) |
| `block flow`, `inline flow`, `inline flow-root`, `block flex`, `inline flex`, `block grid`, `inline grid`, `block flow-root` | the two-value equivalents; if only an outer value is given the inner defaults to `flow` |
| `list-item`, `table`, `table-row`, … | other display types (lists, tables) |
| `none` | **no box generated**: element and descendants are not rendered, take no space, aren't in the accessibility tree |
| `contents` | the element generates **no box of its own** (no background, border, padding, margin) but its **children** do, as if the element's tag were replaced by its contents |

You can write single-value fallbacks next to the two-value form: `display: inline-flex; display: inline flex;`. Two-value `display` has been **Baseline widely available since January 2026**.

Related, but different:

| Property/value | Box exists? | Takes space? | In the accessibility tree? | Receives pointer events? |
|---|---|---|---|---|
| `display: none` | no | no | no | no |
| `visibility: hidden` | yes | **yes** | no | no |
| `opacity: 0` | yes | yes | **yes** | **yes** |
| `display: contents` | element: no; children: yes | children only | semantics of some elements have had support gaps; **test** | children yes |

Some details here (notably `display: contents` and accessibility for particular elements like buttons, tables and lists) are **implementation-dependent and have changed across versions**: verify in the browsers you support.

### 4.2 Block-level, inline-level, block containers, anonymous boxes

- A **block-level box** participates in a **block formatting context** (BFC); it starts on a new "line" and by default fills the available width. (`display: block`, `flow-root`, `list-item`, `table`, `flex`, `grid` all have a block-level *outer* type.)
- An **inline-level box** participates in an **inline formatting context** (IFC); it flows with text. (`inline`, `inline-block`, `inline-flex`, `inline-grid`, `inline-table`.)
- A **block container box** either contains **only block-level boxes** (establishing/participating in a BFC) **or only inline-level boxes** (establishing an IFC). It can't mix them directly, so when authors write mixed content the engine **wraps** the odd part in an **anonymous box**:

```html
<div>
  Intro text
  <p>A paragraph</p>
  Outro text
</div>
```

The `div` contains block-level `<p>` plus raw text. The text runs get wrapped in **anonymous block boxes**:

```
 div (block container)
 ├─ [anonymous block]  "Intro text"      ← an IFC inside
 ├─ p (block)          "A paragraph"
 └─ [anonymous block]  "Outro text"
```

Anonymous boxes can't be targeted by selectors, can't be styled directly, and inherit from their parent element; they exist only in the box tree. Whitespace-only text between blocks generates nothing.

### 4.3 Block formatting contexts (BFC)

**How boxes are laid out in a BFC** (CSS2.1 §9.4.1):

- Boxes are laid out **one after the other, vertically**, starting at the top of the containing block.
- The vertical distance between two siblings is determined by their margins (and **margins between adjoining boxes in the same BFC collapse**).
- Each box's left outer edge touches the containing block's left edge (right edge in RTL), even with floats around (line boxes shorten; block boxes overlap floats).

**What establishes a new (independent) BFC** (from MDN's list):

- the root element (`<html>`)
- **floats** (`float` ≠ `none`), **absolutely/fixed positioned** boxes
- `display: inline-block`, table cells, table captions, and tables' anonymous cells
- block elements with **`overflow` other than `visible` and `clip`** (e.g. `hidden`, `auto`, `scroll`)
- **`display: flow-root`** (and `flow-root list-item`)
- elements with **`contain: layout`, `content`, `paint`** or `strict` (layout containment; this is also why `container-type: inline-size`, which applies layout containment, can have BFC-like side effects: see Lesson 31)
- **flex items** and **grid items** (if they are not themselves flex/grid/table containers)
- multicol containers; `column-span: all` elements

**What a new BFC does** (the three practical effects):

1. **Contains its floats**: the BFC root's auto height includes its floating descendants.
2. **Excludes outside floats**: its box doesn't overlap the margin boxes of floats outside it (it sits beside them).
3. **Stops margin collapsing** between itself and its children (and its own margins don't collapse with its in-flow children's).

**The right tool to create one: `display: flow-root`.** It does exactly this and nothing else. `overflow: hidden/auto` also creates a BFC but clips content and may add scrollbars or cut off shadows/focus rings. (Treat `flow-root` as widely implemented; I didn't verify a per-browser version here: check caniuse for very old targets.)

### 4.4 Inline formatting contexts and line boxes

Inside a block container with inline content:

- Inline-level boxes are placed **horizontally**, one after another, in **line boxes**. A line box is the rectangle containing the inline boxes of one line; a new one starts when the line is full (soft wrap) or at a forced break.
- A line box's **height** is determined by the tallest inline box *after vertical alignment* (each inline box's `line-height`-derived height and its alignment relative to the baseline). Every line box also contains an invisible **strut**: a zero-width inline box with the block container's font and `line-height`. So even an empty-looking line has the block's line height.
- Inline boxes are aligned by **`vertical-align`** (default `baseline`).
- Whitespace in the source: with `white-space: normal`, runs of spaces/newlines **collapse to a single space**, and spaces at line edges are removed. Whitespace *between* inline-level boxes yields one space → the classic gap between `inline-block` buttons.
- `text-align` aligns line boxes' contents horizontally; floats shorten line boxes next to them.
- **Inline-block baseline:** an inline-block's baseline is the baseline of its **last line box** in normal flow, or its **bottom margin edge** if it has no in-flow line boxes or its `overflow` isn't `visible`.

**The image descender gap.** An `<img>` is an inline replaced box sitting on the **baseline**. Below the baseline, the line box must still reserve the strut's descender space (where letters like "g" and "y" hang). So the line box is taller than the image by a few pixels (the exact amount depends on the font metrics and `line-height`) and the container shows a gap under the image. Fixes: `display: block` on the image, `vertical-align: middle` (or `top`/`bottom`), or set `line-height: 0`/`font-size: 0` on the container (blunt).

### 4.5 Margin collapsing

**Definition.** When two (or more) **adjoining vertical margins** of **in-flow block-level boxes in the same BFC** meet, they **collapse** into one margin. Horizontal margins never collapse.

**Adjoining** means the margins touch with nothing between them: no line boxes, no clearance, no padding, no border. The three situations (MDN: "adjacent siblings", "no content separating parent and descendants", "empty blocks"):

1. **Adjacent siblings:** `margin-bottom` of one block and `margin-top` of the next collapse (unless the latter needs clearance past floats).
2. **Parent and first child:** the parent's `margin-top` and the first in-flow child's `margin-top` collapse if there's no `border-top`, no `padding-top`, no inline content (line box) and no clearance between them. The collapsed margin ends up *outside* the parent: it looks as though the child's margin pushed the *parent* down.
3. **Parent and last child:** the parent's `margin-bottom` and the last child's `margin-bottom` collapse if the parent has **`height: auto`** (and `min-height: 0`), no border-bottom, no padding-bottom. (A definite `height` or `min-height` separates them.)
4. **Empty blocks:** if a block has no border, padding, content, `height`, or `min-height`, its own top and bottom margins collapse together, and (since it is "transparent") then with adjoining neighbors: margins **collapse through** it.

These rules apply **even to zero margins** (the margin of a first/last child ends up outside the parent whether or not the parent's margin is zero).

**Values.** For a set of adjoining margins:

| Situation | Collapsed margin |
|---|---|
| all positive | the **largest** |
| all negative | the most negative (**largest absolute value**) |
| mixed | **largest positive + most negative** (the sum of those two) |

Examples: `20, 30` → **30**. `40, −15` → **25**. `−10, −25` → **−25**. `30, 20, −10` → `30 + (−10)` = **20**.

**What never collapses (or is prevented):**

- margins of **floats** and **absolutely positioned** elements
- boxes that **establish a BFC** with their children (`overflow` ≠ visible, `flow-root`, `inline-block`, etc.)
- **flex** and **grid** containers' items: items are in a flex/grid formatting context, so margins neither collapse with each other nor with the container
- **table cells**, `display: table` internals (separately)
- the **root element**'s margins; **cleared** elements' top margins (with the preceding block)
- horizontal margins; margins separated by padding, border, or an inline line box
- `display: inline-block` boxes

Separating things that *prevent* parent/child collapse: any `border` (even transparent), `padding` (even `1px`), a BFC on the parent (`display: flow-root`), turning the parent into a `flex`/`grid` container, or putting content (a line box) between them.

**Design perspective.** Margin collapsing was designed so that a sequence of paragraphs with `margin: 1em 0` has *1em* between them, not 2em. It is a *typography* feature that surprises when used with component layouts. Modern approaches avoid depending on it (4.8).

### 4.6 Floats and clearing (brief)

- `float: left | right | inline-start | inline-end` takes the box **out of normal flow** (it's placed at the edge of its containing block) while **inline content wraps around it**. Block boxes in flow *ignore* floats (they overlap them), but their line boxes shorten.
- Floats **blockify** their `display` (an inline element becomes block-level).
- A parent doesn't grow to contain a floated child (its in-flow height is 0 if it has only floats) unless it is a BFC → the **collapsed float container** bug. Fix: `display: flow-root` on the parent (modern), `overflow: auto` (side effects), or the legacy **clearfix** (`::after { content: ""; display: table; clear: both }`).
- `clear: left | right | both` moves a block below earlier floats (creating **clearance**).
- Today floats are used mainly for **wrapping text around an image or shape** (`float` + `shape-outside`); page layout is flex/grid.

### 4.7 `inline-block` and friends

`display: inline-block` is `inline flow-root`: an inline-level box outside, its own BFC inside. It sits on the baseline, takes `width`/`height`/vertical margins, participates in line wrapping and **whitespace gaps**, and does not collapse its margins. It has largely been replaced by flex/grid for layout, but remains useful for badges, buttons and icon inline alignment.

### 4.8 Practical spacing strategies (conventions)

| Strategy | Notes |
|---|---|
| **Owner pattern** ("lobotomized owl"): `.stack > * + * { margin-block-start: var(--space) }` | The *container* owns spacing between siblings; only one-direction margins; margin collapsing still applies in block flow (consistent and mostly harmless); wrap in `:where()` to keep specificity at zero |
| **`gap`** on flex/grid containers | No collapsing, no first/last special-casing; the container owns spacing; `row-gap`/`column-gap` (Lessons 22–28) |
| **Padding** on the container | Never collapses; separates parent/child |
| **`display: flow-root`** | Prevents parent/child escape and contains floats |
| **`margin-trim`** | Trims edge margins (unstable support: see Lesson 11) |
| **Logical margins** (`margin-block`) | Direction-safe |

Prefer **one direction** of margin (usually `margin-block-start`), or `gap`, so you never reason about collapsing.

### 4.9 Other formatting contexts (preview)

- **Flex formatting context** (`display: flex`): children are flex items, laid out on a main axis; margins don't collapse; items establish independent formatting contexts (Lessons 22–24).
- **Grid formatting context** (`display: grid`): children are grid items placed in tracks (Lessons 25–28).
- **Table formatting context**, **multicol** (columns), **ruby** and **layout containment** (`contain`) each have their own rules.
- Inside a flex or grid item, a **BFC** is established for its own content; so a block child inside a flex item has normal block rules relative to that item.

### 4.10 Support summary (checked at time of writing; re-check)

| Feature | Status |
|---|---|
| Block/inline flow, margin collapsing, floats | universal; defined since CSS1/2 |
| Two-value `display` | Baseline widely available since 2026-01-21 |
| `display: flow-root` | broadly implemented (not separately verified) |
| `display: contents` | broadly implemented; accessibility semantics for some elements vary by version: test |
| `margin-trim` | unstable (Lesson 11) |

---

## 5. Syntax and examples

### Example A: Adjacent siblings and collapsing

```html
<p class="a">First</p>
<p class="b">Second</p>
```

```css
.a { margin-bottom: 20px; }
.b { margin-top: 30px; }
/* gap = 30px, not 50px */
```

### Example B: Parent/child margin escape and three fixes

```html
<section class="card"><h2>Title</h2></section>
```

```css
.card { background: #eee; }          /* no border, no padding */
.card h2 { margin-top: 2rem; }       /* collapses with .card's margin-top: the CARD moves down; its background starts lower */

/* Fixes (pick one) */
.card { display: flow-root; }        /* best: the card is a BFC; the h2's margin stays inside */
.card { padding-top: 1px; }          /* works, hacky */
.card { border-top: 1px solid transparent; }  /* works, hacky */
```

### Example C: Contain a float

```html
<div class="media"><img class="thumb" src="a.jpg" alt=""><p>Short text…</p></div>
```

```css
.thumb { float: left; margin-inline-end: 1rem; width: 8rem; }
.media { display: flow-root; background: #f4f4f4; }   /* the box now wraps the float */
```

### Example D: Text beside a float, without wrapping underneath (BFC excludes floats)

```css
.thumb { float: left; width: 8rem; margin-inline-end: 1rem; }
.body  { display: flow-root; }   /* establishes a BFC: the block sits BESIDE the float and doesn't wrap under it */
```

### Example E: The owner pattern

```css
.stack > :where(* + *) { margin-block-start: var(--space, 1rem); }
```

or with `gap` on a flex/grid column:

```css
.stack { display: flex; flex-direction: column; gap: var(--space, 1rem); }
```

### Example F: Gaps between inline-blocks (and fixes)

```html
<button>One</button>
<button>Two</button>
```

```css
/* Gap = one collapsed space character (the whitespace between the tags). Fix: */
.toolbar { display: flex; gap: .5rem; }     /* best: no inline whitespace involved */
```

### Example G: The image descender gap

```css
img { display: block; max-inline-size: 100%; block-size: auto; }   /* removes baseline alignment → no gap */
/* alternatively: img { vertical-align: middle; } */
```

### Example H: Frameworks

```jsx
// React: <>…</> (Fragment) generates no DOM and no box; wrapper <div>s add block boxes and can introduce margin-collapse boundaries
function Item({children}) { return <><h3>Title</h3><p>{children}</p></>; }
```

```css
/* Angular: component hosts are display:inline by default; make flow predictable */
:host { display: block; }
/* or participate in the parent's layout without adding a box: */
:host { display: contents; }   /* test accessibility and focus behavior */
```

```html
<!-- Tailwind: flow-root = display: flow-root; space-y-* = margin-based owner pattern; gap-* needs flex/grid -->
<div class="flow-root"><img class="float-left mr-4 w-32" src="a.jpg" alt=""><p>…</p></div>
<ul class="space-y-4">…</ul>
<ul class="flex flex-col gap-4">…</ul>
```

*Framework-specific notes:*
- Wrapper elements (React `<div>`, Angular component hosts, Next.js layout wrappers) are **real boxes**: they can separate margins that would otherwise collapse (a wrapper with padding/border or a BFC) or merge them. When margins "mysteriously" differ between pages, compare the DOM wrappers.
- Tailwind `space-y-*` is margin-based; it interacts with collapsing and with hidden/conditional children; `gap` is more robust where flex/grid is acceptable.

---

## 6. Step-by-step behavior

### 6.1 Parent/child margin escape

```html
<div class="prev">Above</div>
<div class="p"><div class="c">Child</div></div>
```

```css
.p { margin-top: 40px; }  .c { margin-top: 30px; }
```

1. `.p` has no border, padding or content before `.c` → `.p`'s top margin and `.c`'s top margin are **adjoining**.
2. They collapse: `max(40, 30)` = **40px**. The collapsed margin sits *above* `.p`.
3. `.c`'s top border edge coincides with `.p`'s top border edge: there is **no 30px space inside** `.p`.
4. Add `padding-top: 1px` to `.p`: now margins aren't adjoining; positions: `.p`'s top edge at 40px below `.prev`; `.c`'s top edge at `40 + 1 + 30` = **71px** below `.prev`.

### 6.2 Collapsing through an empty block

```
 <p style="margin-bottom:20px"> …
 <div style="margin: 10px 0"></div>           ← empty: no height, padding, border, content
 <p style="margin-top:30px"> …
```

1. The empty div's own top and bottom margins (10, 10) are adjoining → collapse to 10.
2. That 10 is then adjoining with the 20 above and the 30 below (nothing separates them).
3. All three collapse to `max(20, 10, 30)` = **30px**.

### 6.3 Containing a float

1. `.media` contains only a floated `<img>` and a paragraph. The float is out of flow; the paragraph's text wraps beside it.
2. Without a BFC: `.media`'s auto height = the paragraph's lines only. If the image is taller, it **overflows** below the background.
3. With `display: flow-root`: `.media` is a BFC root → its auto height includes the float's margin box: the background wraps both.

### 6.4 Line box height with an inline `<img>`

1. The container has `font-size: 16px; line-height: 1.5` → the strut is 24px tall, centered on the font's text area with a baseline.
2. An inline `<img>` 100px tall sits **on the baseline**: its bottom is at the baseline, 100px above it.
3. The strut extends **below** the baseline by its descent part (a few pixels, font-dependent).
4. The line box spans from the top of the image to the bottom of the strut → taller than the image: the **gap**.
5. `img { display: block }` removes the image from the inline formatting context → no line box → no gap.

---

## 7. Visual demonstration

### Margin collapsing cheat-sheet

```
 siblings:                      parent / first child:                empty block:
 ┌──────┐                       ┌──────────────┐ ← parent margin 40   ┌──────┐
 │  A   │                       │┌────────────┐│    ↑ collapsed       │  A   │ ↓ 20
 └──────┘ ↓ 20 (A bottom)       ││  child     ││    max(40, 30) = 40  └──────┘
          ↕ → 30 (max)          │└────────────┘│                       ↓ ┌─ empty div, margin 10 ─┐ (collapses through)
 ┌──────┐ ↑ 30 (B top)          └──────────────┘                       ↓ 30 (B top)
 │  B   │                                                              ┌──────┐
 └──────┘                       Add padding/border/flow-root to the     │  B   │   total gap = 30
                                parent → child margin stays inside       └──────┘
```

### BFC and floats

```
 Without BFC on .media                      With display: flow-root
 ┌───────────────────────────┐              ┌───────────────────────────┐
 │ ┌────┐ text text text     │              │ ┌────┐ text text text     │
 │ │IMG │ text text          │              │ │IMG │ text text          │
 └─┤    ├────────────────────┘ ← box ends   │ │    │                    │
   │    │   (float pokes out)               │ └────┘                    │
   └────┘                                   └───────────────────────────┘ ← box wraps the float
```

### Anonymous boxes

```
 <div> Intro <p>A</p> Outro </div>

 div ─┬─ ⟨anon block⟩ "Intro"      (inline formatting context)
      ├─ p
      └─ ⟨anon block⟩ "Outro"
```

**Try it:** DevTools → Elements → hover a box to see margin (orange), border, padding, content; add `outline: 1px solid red` to parents; toggle `display: flow-root` on the parent and watch the box and its margins jump.

---

## 8. Real-world applications

- **Article/CMS content:** paragraphs and headings in normal flow rely on margin collapsing for consistent vertical rhythm.
- **Media objects/cards:** floated or flex images beside text; `flow-root` for the text block.
- **Wrapper-heavy component trees (React/Angular):** understanding which wrappers create BFCs explains spacing differences.
- **Legacy/CMS pages:** clearfix and float layouts you will maintain.
- **Rich text editors/emails:** inline-block and inline formatting quirks (whitespace gaps).
- **Spacing systems:** owner pattern/`gap` to remove margin-collapse reasoning.
- **Image galleries and icon rows:** removing the descender gap; aligning icons with `vertical-align` or flex.

---

## 9. Alternatives and trade-offs

| Decision | Option A | Option B | Trade-off |
|---|---|---|---|
| Creating a BFC | `display: flow-root` | `overflow: hidden/auto` | `flow-root` has no side effects; `overflow` may clip shadows/focus rings or add scrollbars (but works in very old browsers) |
| Containing floats | `flow-root` | clearfix `::after` | `flow-root` is declarative and short; clearfix is the legacy cross-browser hack |
| Vertical spacing | owner pattern margins | `gap` in flex/grid | owner works in plain flow (and collapses predictably); `gap` is simplest but requires flex/grid |
| Preventing parent/child escape | `flow-root` | `padding`/`border` | `flow-root` is explicit and doesn't add visible spacing; padding/border adds space |
| Laying out a row | flex/grid | `inline-block` | inline-block is whitespace-sensitive and baseline-aligned |
| Hiding | `display: none` | `visibility: hidden` / `opacity: 0` | `none` removes layout and a11y; `visibility`/`opacity` keep space (and `opacity` stays accessible) |
| Wrapper-free grouping | Fragment / `display: contents` | wrapper `div` | no extra box vs a styleable, observable box (test a11y for `contents`) |
| Text-wrap around image | `float` | grid/flex | float wraps *text* around the shape; flex/grid place boxes side by side |

---

## 10. Common mistakes and misconceptions

1. **Expecting margins to add** (`20 + 30 = 50`). Adjoining vertical margins collapse.
2. **Believing the child's margin should stay inside the parent.** Without padding/border/BFC, it collapses with the parent's margin.
3. **Applying `margin-top: auto` / `margin: auto` for vertical centering** in normal flow (Lesson 11).
4. **Reaching for `overflow: hidden` to "fix" floats** and then clipping dropdowns, shadows or focus outlines.
5. **Expecting `margin` to collapse between flex or grid items.** It doesn't.
6. **Forgetting horizontal margins never collapse.**
7. **Thinking `height`/`min-height` have no effect on collapsing:** a non-auto height or `min-height` stops parent/last-child collapse.
8. **Mixing up `display: none`, `visibility: hidden`, `opacity: 0`** with respect to layout, accessibility and events.
9. **Fixing image gaps with magic numbers** (negative margins) instead of `display: block` or `vertical-align`.
10. **Using `display: contents` on interactive/semantic elements without testing** accessibility.
11. **Using empty elements or `<br>`s for spacing:** they collapse (empty blocks) or add line boxes inconsistently.
12. **Assuming floats are layout tools** for modern pages.
13. **Assuming `opacity` or `position: relative` creates a BFC:** they don't (opacity creates a *stacking context*, not a BFC).
14. **Putting margins on both ends of items in a stack** and then fighting first/last-child edge cases. Use one direction or `gap`.

---

## 11. Debugging techniques

- **Which margin is acting?** Hover in the Elements panel to see the orange margin overlay; if a child's margin appears outside the parent's border, you're looking at parent/child collapsing.
- **Experiment:** set `display: flow-root` on the suspect parent. If the layout changes, margin collapsing or float containment was involved.
- **Outline everything:** `* { outline: 1px solid rgb(255 0 0 / .4) }` shows every box's extent without changing layout.
- **Computed pane:** shows the *used* margins (they can differ from what you wrote only for over-constrained horizontal margins, not for vertical collapsing; for vertical, measure positions with `getBoundingClientRect()`).
- **Gaps under images:** toggle `display: block` on the `img`; if the gap vanishes it's the inline baseline gap.
- **Whitespace gaps:** temporarily remove the whitespace between tags or set `font-size: 0` on the parent; if the gap disappears it was inline whitespace.
- **Float problems:** the Layout/Elements panels show floats; add `display: flow-root` to the parent.
- **Hidden element questions:** use the Accessibility tab to see whether the element is in the tree.

---

## 12. Best practices

- Pick **one** vertical-spacing strategy per component (owner margins or `gap`) and apply it consistently.
- Use margins **in one direction** (usually `margin-block-start`) to avoid reasoning about collapsing; prefer logical properties.
- Use `display: flow-root` to contain floats and stop parent/child escape instead of `overflow` hacks.
- Don't build page layout with floats or inline-blocks; use flex/grid (Lessons 22–28).
- For image rows: `img { display: block }` (or `vertical-align`) as a baseline reset.
- Use `gap` for spacing between flex/grid children; don't rely on margin collapsing there.
- Keep wrapper elements intentional: each adds a box that may change spacing; use Fragment or `display: contents` carefully (and test accessibility).
- Use `:where()` for utility/stack spacing selectors so they stay overridable (Lesson 07).
- When behavior surprises you, **name the formatting context** you're in.

---

## 13. Exercises

**E1: Collapse values.** Give the collapsed margin for these adjoining sets: (a) `20, 30` (b) `40, −15` (c) `−10, −25` (d) `30, 20, −10` (e) `0, 0` between a parent and its first child (what is the effect on positions?).

**E2: Parent/child.** `.prev` ends at y = 0. `.p { margin-top: 40px }`, `.c { margin-top: 30px }`, `.c` is `.p`'s first child, no border/padding. Where is `.p`'s top border edge and `.c`'s top border edge (relative to `.prev`'s bottom)? Repeat after adding `padding-top: 1px` to `.p`.

**E3: Prevent or not?** Which of these on the **parent** stop its first child's `margin-top` from collapsing with the parent's? (a) `overflow: hidden` (b) `position: relative` (c) `display: flex` (d) `border-top: 1px solid transparent` (e) `opacity: .99` (f) `contain: layout` (g) `display: flow-root` (h) `height: 200px` (for the *bottom* margin of the last child: does it stop it?)

**E4: Collapsed float container.** `.row` contains only a `float: left` image 200px tall; `.row` has a background and shows as a thin strip. Give three fixes and one downside of each.

**E5: Gaps.** (a) Why is there a gap under an inline `<img>`? Give three fixes. (b) Why is there a gap between two `inline-block` buttons written on separate lines? Give three fixes.

**E6: Anonymous boxes.** For `<div>Text <p>Para</p> more <span>inline</span></div>` list the child boxes of the `div` in the box tree and mark the anonymous ones.

**E7: Two-value display.** Write the two-value equivalents of `inline-block`, `flex`, `inline-flex`, `flow-root`, and `inline`. Which one is the answer to "a block that establishes a new BFC"?

**E8: Hide it.** For `display: none`, `visibility: hidden`, `opacity: 0` and `display: contents` on a `<button>` wrapper: which still occupy space, which are in the accessibility tree (assume the common behavior), and which still receive clicks?

**E9: Spacing system.** Write an owner-pattern rule and a `gap` equivalent for a vertical stack with `1.5rem` spacing, and explain one difference in behavior regarding margin collapsing and edge cases.

**E10: Interview-style.** In four sentences: what is a block formatting context, name three ways to create one, and list two effects.

**Self-check answers**

<details markdown="1">
<summary>Show answers (try first!)</summary>

**E1.** (a) **30**. (b) `40 + (−15)` = **25**. (c) **−25** (most negative). (d) `30 + (−10)` = **20**. (e) The zero margins still collapse (rules apply even to zero margins): the first child's margin ends up *outside* the parent; with `0` there's no visible effect, but if the child's margin is non-zero it escapes (positions per E2).

**E2.** Without padding: margins collapse to `max(40, 30)` = 40. `.p`'s top border edge is at **40px**; `.c`'s top border edge is also at **40px** (same edge). With `padding-top: 1px`: `.p` top edge at **40px**; `.c` top edge at `40 + 1 + 30` = **71px**.

**E3.** (a) **yes** (BFC). (b) **no**. (c) **yes** (a flex container: items' margins don't collapse with it). (d) **yes** (border separates). (e) **no** (`opacity` creates a stacking context, not a BFC). (f) **yes** (layout containment establishes an independent formatting context). (g) **yes**. (h) A definite `height` on the parent stops the **last** child's `margin-bottom` from collapsing with the parent's bottom margin; it doesn't affect the *top* margin collapse.

**E4.** (1) `display: flow-root` on `.row`: clean; very old browsers might not support it. (2) `overflow: auto/hidden`: works widely; may clip shadows/outlines or add scrollbars. (3) clearfix `::after { content: ""; display: table; clear: both }`: legacy-safe; extra pseudo-element and cryptic. (Also: make `.row` flex so the image becomes a flex item; downside: changes the layout model and ignores `float`.)

**E5.** (a) The inline image sits on the baseline and the line box keeps strut descender space below it. Fixes: `display: block` on the img; `vertical-align: middle/top/bottom`; `line-height: 0` (or `font-size: 0`) on the container. (b) The whitespace between inline-level boxes collapses into one space character. Fixes: `display: flex` (+ `gap`) on the parent; `font-size: 0` on the parent (and reset on children); remove the whitespace in the markup (or comment it out).

**E6.** `div` has: **anonymous block** "Text" (the text before the `<p>`), **p** (block), **anonymous block** containing " more " and the `<span>` (the `span` is an inline box inside that anonymous block's inline formatting context). So 3 block-level children, 2 anonymous.

**E7.** `inline-block` → `inline flow-root`; `flex` → `block flex`; `inline-flex` → `inline flex`; `flow-root` → `block flow-root`; `inline` → `inline flow`. "A block that establishes a new BFC" → `block flow-root` (= `flow-root`).

**E8.** Space: `visibility: hidden` and `opacity: 0` keep space; `display: none` doesn't; `display: contents` removes the wrapper's own box but its children still take space. Accessibility tree: `display: none` and `visibility: hidden` → not in the tree; `opacity: 0` → still in the tree; `display: contents` → children are, wrapper semantics vary by element/browser version (test). Clicks: `opacity: 0` still receives clicks; `visibility: hidden` and `display: none` don't; `display: contents` children do.

**E9.** Owner: `.stack > :where(* + *) { margin-block-start: 1.5rem }`. Gap: `.stack { display: flex; flex-direction: column; gap: 1.5rem }`. Differences: owner margins live in block flow and collapse with neighboring margins (and with an item's own margins) and with the parent's edge in the escape case; `gap` never collapses, ignores edges, and applies only between items, but requires a flex/grid container (which changes the formatting context and item sizing rules).

**E10.** A block formatting context is a region where block boxes are laid out vertically and floats interact with them, isolated from the outside. You create one with `display: flow-root`, `overflow` other than `visible`/`clip`, floats, absolutely positioned boxes, inline-blocks, flex/grid items, `contain: layout/paint`, or the root element. Effects: it contains its floats and it prevents margin collapsing between the root and its children (it also doesn't overlap external floats).

</details>

---

## 14. Active recall (without looking)

1. What do the outer and inner parts of `display` control? Write `inline-block`, `flex` and `flow-root` as two-value forms.
2. What is a block container's rule about mixing block-level and inline-level children, and what do anonymous boxes do?
3. List five things that create a new BFC. What is the cleanest one?
4. What are the three effects of a BFC?
5. When do vertical margins collapse? Name four situations that prevent collapsing.
6. Compute the collapsed margin for `30, 20, −10`.
7. Why does a floated child not contribute to its parent's height? Give three fixes.
8. Why is there a gap under an inline image? What is the strut?
9. What does `display: contents` do? How does it differ from `display: none` and `visibility: hidden`?
10. What is the owner/"lobotomized owl" pattern, and what advantage does `gap` have?
11. *(L11)* Which properties don't apply to inline boxes?
12. *(L11)* Under `content-box`, why does `width: 100%` + padding overflow?

*(Re-asked in Lesson 13 and Review R02.)*

---

## 15. Interview preparation

**Q1. What is margin collapsing and when does it happen?**
*Model answer:* Adjoining vertical margins of in-flow blocks in the same block formatting context collapse into one margin: the largest if positive, the most negative if negative, or their sum if mixed. It happens between adjacent siblings, between a parent and its first/last child when nothing separates them, and through empty blocks. It doesn't happen for floats, absolutely positioned boxes, flex/grid items, or across BFC boundaries, and it's blocked by padding, border or content between the margins.

**Q2. A child's `margin-top` moves the whole parent down. Why, and how do you fix it?**
*Model answer:* The parent has no border, padding or inline content between its top margin and the child's, so the margins collapse and the combined margin sits outside the parent. Fix with `display: flow-root` on the parent, padding or a border, or by moving the spacing to the parent's padding or the container.

**Q3. What is a BFC and why would you create one?**
*Model answer:* An isolated layout region for block boxes and floats. Creating one makes the container wrap its floats, prevents its own margins from collapsing with its children's, and keeps it from overlapping outside floats. Use `display: flow-root`; `overflow: hidden/auto` also works but can clip.

**Q4. Why is there a gap below my image, and why between my inline-block buttons?**
*Model answer:* The image is an inline box on the baseline and the line box reserves descender space under it; fix with `display: block` or `vertical-align`. Between inline-blocks, the whitespace in the markup becomes a space character; use flex/grid with `gap`, or remove the whitespace.

**Q5. Explain display none vs visibility hidden vs opacity 0 vs contents.**
*Model answer:* `none` removes the box (no space, not accessible, no events); `visibility: hidden` keeps the space but hides and disables; `opacity: 0` keeps space, remains accessible and interactive; `contents` removes the element's own box and lets its children participate as if the wrapper weren't there (check accessibility semantics).

**Q6. (Senior) Why do margins behave differently inside flex/grid containers, and how does that affect a refactor from block to flex?**
*Model answer:* Flex and grid items establish independent formatting contexts and margins don't collapse, so a block stack with collapsed `20/30` margins (gap 30) becomes a visible 50 in a flex column. During refactors replace margin chains with `gap` or owner margins and verify first/last edge spacing and `margin: auto` behavior (auto margins absorb free space in flex).

**Q7. (Senior) How do wrappers (React `div`, Angular host elements) affect vertical spacing and layout?**
*Model answer:* Each wrapper is a box. It can separate margins that would collapse (if it has padding/border/BFC) or become a new collapse boundary; Angular hosts are `display: inline` by default and introduce inline formatting problems. Use `:host { display: block|contents }` deliberately, avoid unnecessary wrappers (Fragments), and prefer container-owned spacing so spacing doesn't depend on DOM nesting.

---

## 16. Key takeaways

- `display` = **outer** (my role among siblings) + **inner** (how my children are laid out). Two-value syntax is Baseline since 2023.
- Block containers hold block-level boxes **or** inline-level boxes; mixed content gets **anonymous boxes**.
- **BFC**: vertical stacking, float interaction, independent. Create with `display: flow-root` (clean) or `overflow` ≠ `visible/clip`, floats, abspos, inline-block, flex/grid items, `contain: layout/paint`. Effects: **contains floats, excludes outside floats, stops margin collapsing with children**.
- **Margin collapsing**: only vertical, adjoining, in-flow, same BFC; siblings, parent/first-last child, empty blocks. Values: max positive + most negative. Not for floats, abspos, flex/grid items; blocked by padding/border/content/BFC/definite height (for bottom).
- Inline formatting: line boxes, the **strut**, baseline alignment, whitespace collapsing → image descender gap and inline-block gaps.
- `none` ≠ `visibility: hidden` ≠ `opacity: 0` ≠ `contents`.
- Prefer **container-owned spacing** (`gap`, owner pattern, padding) to depending on collapsing.

---

## 17. References

- CSS 2.1 §9 Visual formatting model (block/inline, BFC, anonymous boxes, floats): <https://www.w3.org/TR/CSS21/visuren.html>
- CSS 2.1 §8.3.1 Collapsing margins: <https://www.w3.org/TR/CSS21/box.html#collapsing-margins>
- CSS 2.1 §10.8 Line height calculations (strut, line boxes): <https://www.w3.org/TR/CSS21/visudet.html#line-height>
- CSS Display Module Level 3 (outer/inner display, `flow-root`, `contents`): <https://www.w3.org/TR/css-display-3/>
- MDN: Mastering margin collapsing: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_Box_Model/Mastering_margin_collapsing>
- MDN: Block formatting context: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_display/Block_formatting_context>
- MDN: Introduction to formatting contexts: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_Flow_Layout/Intro_to_formatting_contexts>
- MDN: Using the multi-keyword syntax with CSS `display`: <https://developer.mozilla.org/en-US/docs/Web/CSS/display/two-value_syntax_of_display>
- web-platform-dx: two-value `display`: <https://web-platform-dx.github.io/web-features-explorer/features/two-value-display>
- Mozilla Hacks: The two-value syntax of the CSS display property: <https://hacks.mozilla.org/2019/10/the-two-value-syntax-of-the-css-display-property/>
- Smashing Magazine: Everything you need to know about CSS margins: <https://www.smashingmagazine.com/2019/07/margins-in-css/>
- Josh Comeau: The rules of margin collapse: <https://www.joshwcomeau.com/css/rules-of-margin-collapse/>
- Support data (re-check before shipping): <https://caniuse.com/>

---

*Say `next` for Lesson 13: Overflow, Scroll Containers, Replaced Elements, Containing Blocks.*
