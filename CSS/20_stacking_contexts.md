---
layout: default
title: "Lesson 20 — Stacking Contexts and `z-index`"
---
# Lesson 20 — Stacking Contexts and `z-index`

> Module 7 — Positioning and stacking · Lesson 2 of 3 in this module (then Review R03)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 19 — Positioning Schemes](19_positioning.md) · Next: Lesson 21 — Overlays and the Top Layer *(say `next`)*

**Prerequisites:** [Lesson 19](19_positioning.md) (positioned boxes, `fixed`/`sticky` create contexts, paint-order preview), [Lesson 18](18_effects_filters_masks.md) (properties that create stacking contexts, `isolation`), [Lesson 12](12_flow_and_formatting_contexts.md) (floats, inline content, block layout), [Lesson 13](13_overflow_replaced_containing_blocks.md) (containing blocks). This lesson explains *what paints on top of what*; Lesson 21 covers the browser's top layer, which sits above all of it.

> Measured with Google Chrome for Testing 153.0.8010.12 (headless, Linux, DPR 1), 2026-11-24, mainly with `document.elementsFromPoint()` / `elementFromPoint()` (the top-to-bottom hit order follows paint order) and `getComputedStyle()`. "Measured" means I ran it in that one engine; the layer list itself is from the CSS 2.1 painting-order rules (Appendix E), which I did not re-fetch for this lesson, so treat the list in §4.1 as the standard's model that my measurements are consistent with, not as quoted text.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L19)* Which `position` values create a stacking context by themselves?
2. *(L18)* Name six properties or values that create a stacking context, and two that don't (`opacity: 1`, …).
3. *(L19)* Two overlapping boxes, the earlier one `position: relative` (z-index auto), the later one static. Which paints on top?
4. *(L19)* Does `z-index` do anything on a static block?
5. *(L18)* What does `isolation: isolate` do, and what did it change in the multiply-blend test?
6. *(L13)* Which ancestor properties make `position: fixed` stop being relative to the viewport? Do they also affect stacking?

(Answers: 1. `fixed` and `sticky` (measured, L19). `relative` and `absolute` with `z-index: auto` do **not** · 2. `opacity < 1`, `filter ≠ none`, `transform ≠ none`, `mask`, `clip-path`, `mix-blend-mode ≠ normal`, `isolation: isolate`, `backdrop-filter`, `perspective`, `contain: paint`/`layout`; not: `opacity: 1`, `filter: none`, `overflow: hidden`, `position: relative` alone · 3. The earlier positioned one: positioned boxes paint above non-positioned in-flow content (measured) · 4. No (measured) · 5. It creates a stacking context without any visual change of its own; it turned the yellow multiply result from green (0,255,0) into yellow (255,255,0) because the blend could no longer see the cyan backdrop · 6. `transform`, `filter`, `perspective`, `backdrop-filter`, `contain`, `will-change` of these; yes, most of them are *also* stacking-context creators, but not all stacking-context creators capture fixed descendants (`opacity`, `mask`, `clip-path`, `isolation` don't).)

---

## 1. Learning objectives

After this lesson you can:

1. Describe the **painting order inside one stacking context** and place any box in it.
2. Explain what `z-index` applies to (positioned boxes **and** flex/grid items), what `auto` vs `0` means, and the numeric limits.
3. List what creates a stacking context, using a measured table, and spot the unintentional creators.
4. Explain why a child with `z-index: 9999` can still lose to a sibling with `z-index: 2`: **contexts are compared as units**.
5. Diagnose any "`z-index` doesn't work" report with a repeatable procedure and a console helper.
6. Scope z-index deliberately with `isolation: isolate`, tokenised z-index scales, and portals.
7. Say what is *outside* this system (the top layer, covered next lesson).
8. Apply this in Tailwind, React, Next.js and Angular.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| Painting order of a stacking context, `z-index` semantics | **Standard** (CSS 2.1 Appendix E; CSS Positioned Layout). Measured subset in Chrome 153 |
| Stacking-context creators | **Standard** list, but the list grows with new properties; the table in §4.3 is Chrome 153 measurement |
| `z-index` on flex/grid items (static) | **Standard** (Flexbox/Grid specs); measured |
| Integer range | **Implementation clamping** measured in Chrome 153 (±2147483647 / −2147483648); other engines not tested |
| Top layer | **Standard** (Fullscreen/Popover/Dialog specs); preview only, Lesson 21 |
| Tailwind classes, React portals, Angular overlays | **Framework behaviour**; verify in your version |

---

## 2. Context and motivation

The most common CSS "bug report" at work is *"my `z-index` doesn't work"*. The typical story: a modal with `z-index: 9999` renders behind a card; someone raises it to `99999`; nothing changes; someone adds `!important`; nothing changes. The browser is not ignoring the number. The number is being compared against the *wrong things*, because the modal lives inside a **stacking context** whose own position in the order was already decided.

Once you know the model, these bugs take about two minutes: find the nearest stacking context above the modal, find the context it competes with, compare **those**.

---

## 3. Conceptual explanation (mental model)

**1. A stacking context is a sealed painting box.** Everything inside it is painted together, in a fixed internal order, and the whole bundle is then placed in its parent's order as **one item**. Nothing inside can interleave with things outside.

**2. Contexts nest into a tree.** The root element creates the root context. Each element that creates a context becomes a node, with its descendants (until the next creator) as its contents.

```
root context
├─ layer: negative z-index children (contexts or elements)
├─ layer: in-flow non-positioned blocks
├─ layer: floats
├─ layer: inline content
├─ layer: positioned z-index auto/0   ← also stacking contexts with z=0
└─ layer: positive z-index children
        └─ (each child context repeats this list inside itself)
```

**3. `z-index` is only a sorting key among siblings *within a context*.** `9999` is "highest among my siblings in this context", never "highest on the page".

**4. Ties go to DOM order.** Within the same layer and the same z-index, later in the tree paints on top.

**5. Two separate questions:** *who captures positioned descendants (containing block)?* and *who seals painting (stacking context)?* The sets overlap but aren't the same (L19, L18 tables).

---

## 4. Technical explanation

### 4.1 Painting order inside one stacking context

From back to front (standard model, CSS 2.1 Appendix E, simplified):

1. the context root's own **background and borders**;
2. descendant contexts with **negative** `z-index` (most negative first);
3. **in-flow, non-positioned block** descendants (backgrounds and borders);
4. **floats**;
5. **inline content** (text and inline boxes) of in-flow descendants;
6. **positioned** descendants with `z-index: auto` or `0` (and contexts at `0`), in DOM order;
7. descendant contexts with **positive** `z-index`, lowest first.

**What I measured** (pairs of overlapping 100×100 boxes at the same point, `elementsFromPoint`, inside a wrapper with `isolation: isolate` and a grey background):

| Case | Result |
|---|---|
| `z-index: -1` positioned box vs a later in-flow block | the **block** is above it |
| Stack of a negative box, a block, a float at the same point | float > block > negative > wrapper background |
| block vs a later float | the **float** is above |
| block vs inline-block | the **inline-block** is above |
| block / inline-block vs positioned (auto) | the **positioned** box is above |
| positioned `auto` vs later positioned `z-index: 0` | the **later** (DOM order) wins; same layer |
| positioned `z-index: 0` vs later positioned `auto` | the **later** wins |
| positioned `auto` vs later `z-index: 1` | `z-index: 1` wins |
| positioned `z-index: 1` vs later `auto` | `z-index: 1` wins (even though earlier) |
| an earlier block's text vs a later float at the same point | the text's block is hit first (consistent with inline content above floats) |

I did not measure float-vs-inline-block directly (the layouts reflow around the float); that ordering is from the standard.

**Negative z-index and the parent's background** (measured):

| Parent | Child `z-index: -1` is… |
|---|---|
| positioned, z-index `auto` (**not** a context) | **behind** the parent's background, above the nearest context's background (stack: parent > child > wrapper bg) |
| positioned, `z-index: 0` (**is** a context) | **above** the parent's background (stack: child > parent > wrapper bg) |

This is why the "put a decorative layer behind the content with `z-index: -1`" trick sometimes disappears behind the card background: the card isn't a context.

### 4.2 What `z-index` applies to

- **Positioned boxes** (`relative`, `absolute`, `fixed`, `sticky`).
- **Flex items and grid items, even when `position: static`** (measured: a static flex item and a static grid item with `z-index: 1` painted above a later overlapping sibling, computed `position: static`, `z-index: 1`).
- **Not** ordinary static blocks (measured: `z-index: 5` on a static block lost to a later box).

**Values:** `auto` or an `<integer>`. Measured: `1.5` and `1e3` are **rejected** (declaration ignored); `2147483647` accepted; `2147483648` accepted and **computed as 2147483647**; `-2147483649` computed as −2147483648 (Chrome 153 clamps). Don't rely on the extremes; they exist only in "z-index wars".

**`auto` vs `0`.** On a positioned box, `z-index: auto` does **not** create a context and the box paints in layer 6 with its descendants' contexts competing in the *parent* context. `z-index: 0` **does** create a context (measured: `relative` + `z-index: 0` and `absolute` + `z-index: 0` are contexts; their `auto` versions are not) and the box paints in layer 6 as one unit. Measured consequence: an `A` with `z-index: 0` and an absolute child with `z-index: 5`, later sibling `B` positioned auto → `B` is above (A's child is trapped inside A and A sorts by DOM order). Change `A` to `z-index: auto` and the child (`z-index: 5`) now beats `B`.

### 4.3 What creates a stacking context (measured)

Test: put a `position: absolute; z-index: -1` child inside the candidate; if that child is hit above the candidate's own background, the candidate sealed it (it is a context). Candidate set on a 100×100 box, inside a wrapper with `isolation: isolate`.

**Yes (creates a stacking context):**

| Group | Declarations |
|---|---|
| positioning | `fixed`; `sticky`; positioned (`relative`/`absolute`) **with `z-index` ≠ auto** (`z-index: 0` counts) |
| flex/grid items | `z-index` ≠ auto, **even static** |
| transform family | `transform`, `translate`, `rotate`, `scale`, `perspective`, `transform-style: preserve-3d` (≠ none/flat) |
| effects (L18) | `opacity < 1`, `filter ≠ none`, `backdrop-filter`, `mask`, `clip-path`, `mix-blend-mode ≠ normal`, `isolation: isolate` |
| containment | `contain: layout`, `contain: paint` |
| `will-change` | naming `transform`, `opacity`, `filter`, `position`, `perspective` (measured: transform, opacity, position; filter/L18) |
| other | `view-transition-name` (non-`none`) |

**No (does not create one):**

`position: relative`/`absolute` with `z-index: auto` · static + `z-index` (outside flex/grid) · `overflow: hidden` · `display: flow-root` · `float` · `column-count` · `container-type: inline-size` / `size` · `contain: style` · `will-change: z-index` · `content-visibility: auto` · `filter: none` · `opacity: 1` · `backface-visibility: hidden` · `offset-path` · `anchor-name`.

(My `will-change` row for `filter`, the `mask`, `clip-path`, `isolation`, `backdrop-filter`, blend and `opacity` rows are L18 measurements; the rest are from this lesson's run. The standard defines the full list and it keeps growing, so re-check unusual properties.)

### 4.4 How the comparison really works

To decide which of two boxes is on top, find their **nearest common stacking context**, then compare the two *ancestors-or-selves that are direct children of that context*, using the layers of §4.1.

Measured:

| Setup | Top |
|---|---|
| ctx A (`z-index: 1`) containing a child `z-index: 9999`, vs sibling ctx B (`z-index: 2`) | **B** (the child is only "9999 inside A") |
| same, A set to `z-index: 3` | A's child (A now above B) |
| same, A set to `z-index: auto` | A's child (A isn't a context any more; its child's 9999 competes in the parent context) |
| A `z-index: 1` containing a child `z-index: 100` vs sibling B `z-index: 2` | **B** |

**The modal bug, reproduced** (page context isolated; `card1` positioned `z-index: 1` containing a `position: fixed; z-index: 9999` modal; later `card2` positioned `z-index: 2` overlapping):

| Variation | Top |
|---|---|
| as described | **card2** (modal trapped in card1) |
| card1 `z-index: auto` | modal |
| card1 `z-index: auto` + `opacity: .99` | **card2** (opacity created a context) |
| modal moved to a child of `body` (portal) | modal |

Fixes in order of preference: **move the modal out of the trapping subtree** (portal / top layer), or remove the unintended context, or raise the *context's* z-index (works only while the numbers still tell a coherent story).

### 4.5 Scoping on purpose: `isolation: isolate`

`isolation: isolate` creates a context with no other effect (L18). Put it on a component root so its internal `z-index` values (even `50`) can never escape or compete:

| Setup (comp1 contains a child `z-index: 50`; comp2 sibling is `z-index: 1`) | Top |
|---|---|
| comp1 not isolated (a plain positioned wrapper, z auto) | comp1's child (z 50 competes in the parent context) |
| comp1 `isolation: isolate` (z auto) | **comp2** (comp1 is now one z=auto unit; z 50 is internal) |

Trade-off: isolation also changes blend behaviour (L18) and makes any "popup" inside it unable to rise above neighbouring components.

### 4.6 A z-index system that doesn't rot

- Keep **local** z-index small (0–10) inside isolated components.
- Keep **global** layers as named tokens in one place: `--z-header: 100; --z-dropdown: 200; --z-modal: 300; --z-toast: 400;`.
- Prefer **DOM order** over numbers when possible (later sibling wins).
- Never use `z-index: 9999` as a design token: it signals "I don't know which contexts apply".
- For overlays that must beat everything, use the **top layer** (`<dialog>`, popover; next lesson). Measured: a `z-index: 2147483647` absolute box lost to a modal `<dialog>` at the same position.

### 4.7 The root and the page

The root element (`<html>`) creates the root stacking context; the viewport's background is the canvas below it. `body` is an ordinary box in that context. Elements in the top layer (modal dialogs, popovers, fullscreen) are painted above the root context regardless of `z-index` (preview; Lesson 21).

### 4.8 Frameworks

- **Tailwind:** `z-0 z-10 z-20 z-30 z-40 z-50 z-auto` and arbitrary values (`z-[100]`); `isolate` maps to `isolation: isolate`. Tailwind's `z-*` classes are only effective on positioned boxes and flex/grid items (check your version's defaults).
- **React / Next.js:** a **portal** (`createPortal(..., document.body)`) changes where the DOM node lives, which is exactly what escapes a trapping context. CSS Modules scope class names, not stacking: z-index comparisons are still global to the DOM tree.
- **Angular:** component styles are scoped by attribute selectors, again not stacking; overlay libraries (such as CDK overlays) render in a container at the end of `body` to avoid trapping contexts (verify in your version).
- **Animation/transition libraries** often add `transform`, `opacity`, `will-change` or `filter`, creating contexts at moments you don't expect (e.g. during a fade).

---

## 5. Syntax and examples

```css
/* Scope a component's internals */
.card { position: relative; isolation: isolate; }
.card__badge { position: absolute; z-index: 1; }       /* competes only inside .card */

/* A decorative layer behind content, inside a component */
.hero { position: relative; isolation: isolate; }      /* the context makes z-index:-1 safe */
.hero::before { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(#0003, transparent); }

/* Global layers as tokens */
:root { --z-sticky: 100; --z-dropdown: 200; --z-modal: 300; --z-toast: 400; }
.header { position: sticky; top: 0; z-index: var(--z-sticky); }

/* z-index on flex/grid items (no position needed) */
.row { display: flex; }
.row > .active { z-index: 1; }       /* paints above overlapping siblings */
```

```html
<!-- Why this modal loses -->
<div class="card" style="position: relative; z-index: 1">
  <div class="modal" style="position: fixed; z-index: 9999">…</div>   <!-- trapped inside .card -->
</div>
<div class="card" style="position: relative; z-index: 2">…</div>      <!-- paints above the whole first card -->
```

---

## 6. Step-by-step behavior

**Case: the modal inside `card1` (z 1), later `card2` (z 2), page root is the nearest common context.**

1. The browser builds the context tree: root → { card1 (z 1) → { modal (z 9999) }, card2 (z 2) }.
2. Inside root, layer 7 (positive z) sorts its children: card1 (1), card2 (2). card2 is above card1 *and everything inside card1*.
3. Inside card1, the modal (fixed, z 9999) is above the rest of card1's content, but card1 as a whole is one item at z=1.
4. Hit-testing and painting follow that order: the modal's overlapping part under card2 is hidden/unclickable.

**Fix by removing the trap:** change `card1` to `z-index: auto`. Now card1 isn't a context, the modal becomes a direct participant in the root (z 9999) and sits above `card2` (z 2).

---

## 7. Visual demonstration

Save as a file and open it. Toggle the buttons and watch which red/blue layer wins.

```html
<!doctype html><meta charset="utf-8">
<style>
  body { font: 14px system-ui; margin: 1rem; display: grid; grid-template-columns: repeat(3, 230px); gap: 1.5rem; }
  .stage { position: relative; height: 130px; isolation: isolate; outline: 1px dashed #999; }
  .a, .b { position: absolute; width: 110px; height: 90px; left: 10px; top: 10px; color: #fff; padding: 4px; }
  .a { background: #d33; z-index: 1; }
  .a > .child { position: absolute; z-index: 9999; right: 4px; bottom: 4px; width: 60px; height: 40px; background: #800; }
  .b { background: #36e; left: 60px; top: 30px; z-index: 2; }
  .a.auto { z-index: auto; }
  .card { position: relative; z-index: 0; background: #ccd; margin: 30px 10px; padding: 8px; }
  .card::before { content: "z -1 child"; position: absolute; z-index: -1; inset: -12px 30px auto -12px; height: 28px; background: #fa0; }
  .card.auto { z-index: auto; }
</style>

<div>
  <div class="stage"><div class="a" id="a">A z:1<div class="child">9999</div></div><div class="b">B z:2</div></div>
  <button onclick="a.classList.toggle('auto')">toggle A z-index:auto</button>
</div>

<div>
  <div class="stage" style="background:#f4f4f4"><div class="card" id="k">card</div></div>
  <button onclick="k.classList.toggle('auto')">toggle card z-index:auto (is the card a context?)</button>
</div>

<div>
  <div class="stage"><div class="a" id="a2" style="opacity:1">A z:1<div class="child">9999</div></div><div class="b">B z:2</div></div>
  <button onclick="a2.style.zIndex='3'">A z-index:3</button>
</div>
```

Expected: in panel 1 the dark child (9999) is hidden by B while A is a context; toggling `auto` lets the child (9999) rise above B. In panel 2 the orange bar sits *above* the card background while the card is `z-index: 0` (a context) and drops *behind* the card background when you toggle to `auto`, because the card stops being a context and the bar goes to the stage's negative layer. In panel 3, raising A's own `z-index` to 3 lifts all of A (child included) above B.

---

## 8. Real-world applications

- **Modals, drawers, toasts, dropdowns, sticky headers:** all need to sit above page content; where they live in the DOM and which ancestors seal them determines whether numbers matter.
- **Decorative layers:** `z-index: -1` pseudo-elements behind content, only safe inside an isolated/context parent.
- **Component libraries:** isolate components, expose a small set of global layers.
- **Hover/active states in lists, tabs, segmented controls:** `z-index: 1` on the active/hovered item so its border or shadow overlaps neighbours (flex/grid items need no `position`).
- **Animation:** a faded `opacity` or `transform` on a parent silently re-parents all descendants' z-index comparisons for the duration of the animation (sometimes visible as a flicker).

---

## 9. Alternatives and trade-offs

| Need | Option | Trade-off |
|---|---|---|
| Overlay above everything | top layer (`<dialog>`, popover) | Escapes all contexts; new semantics/API (Lesson 21) |
| | portal to `body` + z-index token | Works everywhere; JS and focus management on you |
| | huge `z-index` | Fragile, fails against any ancestor context |
| Scope a component | `isolation: isolate` | Cheap, no side effects except blending scope |
| | `position: relative; z-index: 0` | Same effect but needs positioning; forces other changes |
| | `contain: paint` / `layout` | Also contains positioned descendants (captures fixed/abs, L19) and clips overflow for paint; heavier semantics |
| Overlap in a flex/grid row | `z-index` on the item | No positioning needed; only the active item changes |
| Layer in a grid cell | `grid-area: 1 / 1` stacking | No offsets; order by DOM order or `z-index` on items |
| Put a layer behind content | `z-index: -1` in an isolated parent | Fails silently if the parent isn't a context (§4.1) |

---

## 10. Common mistakes and misconceptions

1. **"Higher z-index always wins."** Only among siblings in the same context.
2. **Escalating numbers** (`9999`, `99999`, `!important`) instead of finding the context.
3. **Expecting `z-index` on a static block to work** (ignored; flex/grid items are the exception).
4. **Using `opacity: .99`, `will-change: transform`, `filter` or `transform` as incidental tweaks** and trapping descendants (also captures fixed ones, L19).
5. **`z-index: -1` decoration disappears** behind the parent's background because the parent isn't a context.
6. **Thinking `position: relative` creates a context.** It doesn't (measured); `z-index` ≠ auto on it does.
7. **Assuming `overflow: hidden` or `flow-root` isolates stacking.** They don't (measured).
8. **Confusing containing blocks and stacking contexts.** Different sets (`opacity` seals, doesn't capture; `contain: style` does neither).
9. **Raising the child instead of the ancestor context** when two components overlap.
10. **Treating the top layer as "very high z-index".** It is outside the model (a `z-index: 2147483647` box lost to a modal dialog, measured).

---

## 11. Debugging techniques

A repeatable procedure:

1. Name the two overlapping things **A** (should be on top) and **B**.
2. Walk up from each, listing the stacking contexts (the helper below).
3. Find the nearest common context; identify which child-of-that-context contains A and which contains B.
4. Compare *those two* by layer (negative / block / float / inline / positioned / positive), then `z-index`, then DOM order.
5. Fix at the right level: move A, remove an accidental context, give the right ancestor a z-index, or use the top layer.

```js
function stackingContexts(el) {
  const chain = [];
  for (let a = el; a; a = a.parentElement) {
    const s = getComputedStyle(a), why = [];
    const ps = a.parentElement && getComputedStyle(a.parentElement);
    if (a === document.documentElement) why.push('root element');
    if (s.position === 'fixed' || s.position === 'sticky') why.push('position: ' + s.position);
    if (s.position !== 'static' && s.zIndex !== 'auto') why.push('positioned + z-index: ' + s.zIndex);
    if (ps && /flex|grid/.test(ps.display) && s.zIndex !== 'auto') why.push('flex/grid item + z-index: ' + s.zIndex);
    if (+s.opacity < 1) why.push('opacity: ' + s.opacity);
    if (s.transform !== 'none' || s.translate !== 'none' || s.rotate !== 'none' || s.scale !== 'none') why.push('transform-like');
    if (s.filter !== 'none') why.push('filter');
    if (s.backdropFilter !== 'none') why.push('backdrop-filter');
    if (s.mixBlendMode !== 'normal') why.push('mix-blend-mode');
    if (s.isolation === 'isolate') why.push('isolation: isolate');
    if (s.maskImage !== 'none') why.push('mask');
    if (s.clipPath !== 'none') why.push('clip-path');
    if (s.perspective !== 'none') why.push('perspective');
    if (/layout|paint|strict|content/.test(s.contain)) why.push('contain: ' + s.contain);
    if (/transform|opacity|filter|position|perspective/.test(s.willChange)) why.push('will-change: ' + s.willChange);
    if (s.transformStyle === 'preserve-3d') why.push('transform-style: preserve-3d');
    if (a !== document.documentElement && s.viewTransitionName !== 'none') why.push('view-transition-name');
    if (why.length) chain.push({ el: a, z: s.zIndex, why });
  }
  return chain;
}
// usage: stackingContexts($0).map(c => [c.el.id || c.el.tagName, c.z, c.why.join(', ')])
```

I ran this helper in Chrome 153 on `button` (positioned, z-index 9999) inside a flex item with `z-index: 3` inside a `section` with `opacity: .99`; it returned: the button itself (positioned + z-index 9999), the flex item (flex/grid item + z-index 3), the section (`opacity: 0.99`), and the root element. It mirrors the measured table of §4.3 (not a complete implementation of the standard's list), so an unfamiliar new property might create a context it doesn't report.

- **DevTools:** the Elements panel highlights positioned boxes; the Computed pane shows `z-index`, `opacity`, `transform`, `isolation`, etc. For a quick experiment, set `outline` colours on suspects, or temporarily add `isolation: isolate` to a suspect context to see whether the result changes.
- **Z-index search:** grep the codebase for `z-index:` values above ~100 and for `opacity: .99`, `will-change`, `transform: translateZ(0)` hacks.

---

## 12. Best practices

1. Treat a stacking context as a *design decision*: isolate components, name global layers.
2. Prefer DOM order and local small numbers; avoid numeric escalation.
3. Never add `transform`, `filter`, `opacity < 1` or `will-change` to a wrapper just for "performance" without checking what you seal (and what you capture, L19).
4. Use `isolation: isolate` for scoping when no other property is needed.
5. For app-wide overlays use the top layer or a portal to the document root.
6. Keep a single place for z-index tokens (CSS custom properties or a Tailwind theme).
7. Test overlays while animations run: temporary `transform`/`opacity` can change stacking mid-flight.
8. Decorative `z-index: -1` only inside an isolated parent.

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Layer order.** In one stacking context there are: a positioned box with `z-index: 2`, a float, an in-flow block, a positioned box with `z-index: -1`, a positioned box with `z-index: auto`, and an inline-block. Order them from back to front.

**E2 — Does it create a context?** For each: `position: relative`, `position: relative; z-index: 0`, `position: static; z-index: 5`, a flex item with `z-index: 1`, `opacity: 1`, `opacity: .99`, `overflow: hidden`, `display: flow-root`, `will-change: z-index`, `will-change: transform`, `contain: style`, `contain: paint`, `container-type: inline-size`.

**E3 — The 9999 trap.** Context A (`z-index: 1`) contains a child with `z-index: 9999`; sibling B has `z-index: 2` and overlaps. Which wins? Name three ways to make A's child win.

**E4 — `auto` vs `0`.** `A` is `position: relative; z-index: 0` containing an absolute child `z-index: 5`; a later sibling `B` is `position: relative` with no z-index, overlapping. Who is on top? What changes if `A` becomes `z-index: auto`?

**E5 — The vanishing `z-index: -1`.** A card with `position: relative` and a background has a `::before` with `z-index: -1` that should sit behind the card's text but above the page. It disappears. Why, and give two fixes.

**E6 — Flex items.** A tab strip is `display: flex` and the tabs overlap by 1px so the active tab's border shows. Which declaration lifts the active tab, and does it need `position`?

**E7 — Modal bug.** A page has `main { position: relative; z-index: 1 }` containing a `position: fixed; z-index: 9999` modal, and `header { position: sticky; z-index: 10 }` overlapping the modal's backdrop area. The header is above the modal. Why? List three fixes.

**E8 — Invisible creators.** A designer added `transition: opacity .3s` and the card now has `opacity: .99` while hovering, making a dropdown inside it disappear behind the next card. Explain, and give a fix that keeps the hover effect.

**E9 — Write the helper.** Without looking, list what your `stackingContexts(el)` helper has to check, and say why `position: relative` alone is not in the list.

**E10 — Design a z-index system.** For an app with header, dropdowns, modal, toast and tooltips, propose tokens and describe which components get `isolation: isolate`. Say where the top layer replaces numbers.

<details markdown="1">
<summary><strong>Self-check answers</strong></summary>

- **E1:** Back to front: `z-index: -1` positioned box → in-flow block → float → inline-block (inline content) → positioned `z-index: auto` → positioned `z-index: 2`. (Block < float < inline: block-vs-float and block-vs-inline measured; float-vs-inline is from the standard.)
- **E2:** `position: relative` **no**; `relative; z-index: 0` **yes**; `static; z-index: 5` **no** (ignored outside flex/grid); flex item `z-index: 1` **yes**; `opacity: 1` **no**; `opacity: .99` **yes**; `overflow: hidden` **no**; `flow-root` **no**; `will-change: z-index` **no**; `will-change: transform` **yes**; `contain: style` **no**; `contain: paint` **yes**; `container-type: inline-size` **no** (all measured).
- **E3:** **B** wins (A's 9999 is only compared inside A). Fixes: raise A's own `z-index` above B (e.g. 3: measured, A's child wins); make A `z-index: auto` (A stops being a context; measured); move the child out of A (portal/sibling) or use the top layer.
- **E4:** **B** is on top: A (`z-index: 0`) is a context, its child's 5 stays inside, and A and B are both in layer 6 sorted by DOM order (B later). With `A` at `z-index: auto` the child (`z-index: 5`) joins the parent context's positive layer and is above B (measured).
- **E5:** The card has `position: relative` but `z-index: auto`, so it is **not** a context; the child's `-1` puts it in the *nearest ancestor context's* negative layer, which paints below the card's own background (measured: parent > child > wrapper bg). Fixes: (1) `isolation: isolate` on the card; (2) `z-index: 0` on the card (it is already positioned). Either makes the card a context, so the child paints above the card's background and below its content (measured with `z-index: 0`).
- **E6:** `.tab.active { z-index: 1 }`; **no** `position` needed because flex (and grid) items honour `z-index` while static (measured).
- **E7:** `main` is a context at z=1, so the modal (9999) is only "9999 inside z=1"; the sticky header is a context at z=10 and sits above all of `main`. Fixes: (1) portal the modal to `body`/top layer; (2) make `main` `z-index: auto` (and remove other creators on it) so the modal competes at the root; (3) raise `main` above the header or lower the header (coherent tokens); also consider `isolation: isolate` only on components, not on `main`.
- **E8:** While the hover transition runs (and at `.99`) the card has `opacity < 1`, which creates a context and traps its dropdown inside the card, below later cards (measured: `.99` yes, `1` no; modal repro with `opacity: .99`). Fix: give the *hovered card* a higher `z-index` while hovering (`.card:hover { position: relative; z-index: 1 }`), so the whole sealed card rises above its neighbours; or render the dropdown in a portal/popover.
- **E9:** Per element: root element; `fixed`/`sticky`; positioned + `z-index` ≠ auto; flex/grid item + `z-index` ≠ auto; `opacity < 1`; transform family (`transform`, `translate`, `rotate`, `scale`); `filter`, `backdrop-filter`; `mix-blend-mode`; `isolation: isolate`; `mask`; `clip-path`; `perspective`; `contain` with layout/paint; `will-change` naming such properties; `transform-style: preserve-3d`; `view-transition-name`. `position: relative` with `z-index: auto` does not seal anything (measured), so it isn't a reason on its own.
- **E10:** Example tokens: `--z-sticky: 100; --z-dropdown: 200; --z-overlay: 300; --z-toast: 400`; no numeric tooltip layer if tooltips use anchor positioning + popover (top layer). Components (cards, list items, widgets) get `isolation: isolate` so local z-indexes stay local; only the app shell uses the tokens; modals/popovers use `<dialog>`/popover where supported (Lesson 21) instead of numbers.
</details>

---

## 14. Active recall (without looking)

1. List the seven painting layers of a stacking context, back to front.
2. What does `z-index` apply to? Which static elements honour it?
3. `z-index: auto` vs `0` on a positioned box: context or not? Why does it matter for children?
4. Name five properties that create a stacking context and five that don't.
5. A child has `z-index: 9999`; its ancestor context has `z-index: 1`; a sibling context has `z-index: 2`. Who wins and why?
6. What happens to `z-index: -1` children when the parent is, or is not, a context?
7. How do you find the nearest common stacking context of two elements?
8. What does `isolation: isolate` do, and when is it better than `position: relative; z-index: 0`?
9. How do portals and the top layer solve the modal problem?
10. What are the integer limits for `z-index` in Chrome 153? Which values are rejected?
11. Why can a fading card drop its dropdown behind the next card?
12. Where does the top layer sit relative to `z-index`?

---

## 15. Interview preparation

**Q1. Why doesn't my `z-index: 9999` modal appear above another element?** It sits inside a stacking context that is lower than or equal to the other element's context; find the nearest common context and compare the children of it. Remedies: portal, top layer, remove the accidental context, adjust the right ancestor.

**Q2. What creates a stacking context?** Root; `fixed`/`sticky`; positioned + `z-index` ≠ auto; flex/grid item + `z-index` ≠ auto; `opacity < 1`; `transform`/`translate`/…; `filter`/`backdrop-filter`; `mask`/`clip-path`; `mix-blend-mode`; `isolation: isolate`; `perspective`; `contain: layout/paint`; `will-change` naming such properties; `view-transition-name`.

**Q3. `z-index: auto` vs `0`?** Auto doesn't create a context; `0` does (on positioned boxes), so its descendants are sealed in.

**Q4. Does `z-index` work on static elements?** No, except flex/grid items.

**Q5. How do you make a decorative background layer?** `position: absolute; inset: 0; z-index: -1` inside a parent that is a stacking context (`isolation: isolate`).

**Q6. How do you avoid z-index wars on a team?** Tokenised global layers, isolated components, DOM order, top layer for overlays, lint rules against magic numbers.

**Q7. What's the difference between a containing block and a stacking context?** One decides where offsets are measured from; the other decides how painting is grouped. They overlap (transform, filter, contain) but differ (opacity seals but doesn't capture; `position: relative` captures absolute children but doesn't seal).

**Q8. Does the top layer obey `z-index`?** No; it paints above the root context in its own ordering (preview; Lesson 21).

---

## 16. Key takeaways

- A stacking context paints as one sealed unit; contexts nest.
- Inside a context: backgrounds → negative z → blocks → floats → inline → positioned (auto/0, DOM order) → positive z.
- `z-index` compares siblings in the same context only; `9999` inside a lower context loses.
- It applies to positioned boxes and flex/grid items (static too); auto doesn't create a context, `0` does.
- Contexts come from `fixed`/`sticky`, positioned + z-index, flex/grid item + z-index, `opacity < 1`, transform family, `filter`, `mask`, `clip-path`, blend, `isolation`, `contain: layout/paint`, `will-change` of these, `view-transition-name`; **not** `relative` alone, `overflow`, `flow-root`, `float`, `container-type`.
- `z-index: -1` goes behind the parent's background unless the parent is a context.
- Fix bugs by moving, de-sealing, or fixing the right ancestor; use `isolation: isolate`, tokens, portals and the top layer.

---

## 17. References

- MDN: The stacking context: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Understanding_z-index/Stacking_context>
- MDN: Understanding z-index: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Understanding_z-index>
- MDN: `z-index`: <https://developer.mozilla.org/en-US/docs/Web/CSS/z-index>
- CSS 2.1, Appendix E: Elaborate description of stacking contexts: <https://www.w3.org/TR/CSS21/zindex.html>
- CSS Positioned Layout Module Level 3: <https://www.w3.org/TR/css-position-3/>
- MDN: `isolation`: <https://developer.mozilla.org/en-US/docs/web/css/isolation>
- MDN: `will-change`: <https://developer.mozilla.org/en-US/docs/Web/CSS/will-change>
- Lesson 18 stacking-context measurements: [18_effects_filters_masks.md](18_effects_filters_masks.md)
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 21 — Overlays and the Top Layer.*
