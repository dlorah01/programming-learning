---
layout: default
title: "Lesson 62 — Interview Challenges I: Layout, Box Model, Specificity, Stacking"
---
# Lesson 62 — Interview Challenges I: Layout, Box Model, Specificity, Stacking

> Module 25 — Problem solving and interview preparation · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Review R08](R08_review_patterns.md) · Next: Lesson 63 — Interview Challenges II: Debugging, Code Review, Performance, A11y *(say `next`)*

**Prerequisites:** [Review R03](R03_review_visual_positioning.md) and [Review R04](R04_review_layout.md) (required). Relevant: [Lesson 03](03_specificity_and_importance.md) (specificity), [Lesson 11](11_box_model.md) and [Lesson 12](12_flow_and_formatting_contexts.md) (box model, margin collapsing), [Lesson 19](19_positioning.md) and [Lesson 20](20_stacking_contexts.md) (positioning, stacking), [Lesson 21](21_overlays_and_top_layer.md) (top layer), [Lesson 23](23_flexbox_sizing.md) (flex sizing), [Lesson 26](26_grid_sizing_autoplacement.md) and [Lesson 27](27_grid_areas_alignment_subgrid.md) (grid), [Lesson 33](33_layers_nesting_scope.md) (layers).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. **In the page:** the playground in section 7 passes 12/12 and was mutation-tested with 49 deliberate breakages; 48 fail at least one check and 1 survives because it is equivalent (section 7.2). The checks encode the answer an interviewer expects for each problem and measure it, so every number in section 4 was read from this browser. **Not measured:** other engines, what any particular company asks or how it scores answers (the interview advice here is Engineering judgment), assistive technology, and every layout problem that is not in the twelve. No web sources were used in this lesson.
>
> **What went wrong, kept in view.** (1) My first run of problem 1 gave 400 for the "content-box overflows" case: my own iframe helper sets `box-sizing: border-box` on everything, so the case had to name `content-box` explicitly. A quiz that quietly inherits a reset teaches the wrong answer. (2) I expected `auto-fit` in problem 9 to list three tracks; the computed value lists four, the empty one at `0px`. (3) I expected `min-width: 0` to be the only way to free a flex item from a long word; mutation testing showed that `overflow: hidden` alone does the same (problem 8). (4) My first tooltip check (problem 12) was too weak: an element later in the document painted over the tooltip, so removing the clipping changed nothing; a `z-index` on the tooltip fixed the test. (5) The first mutation round had five survivors, all repaired; one equivalent remains: setting the parent to `z-index: 1` instead of 2 in problem 6 ties with the header's 1 and the later element wins by document order. (6) Interview advice cannot be measured, so section 4.1 is labelled judgment.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L20)* Name four things that create a stacking context.
2. *(L12)* What stops a parent's margin from collapsing with its first child's?
3. *(L03)* What is the specificity of `:where(#a) p` and of `:is(#a, .b) p`?
4. *(L23)* Why does a flex item with a long word refuse to shrink below the word?
5. *(L26)* What is the difference between `auto-fill` and `auto-fit` when there are fewer items than tracks?
6. *(L19)* Which property values on an ancestor make it the containing block of a `position: fixed` child?

(Answers: 1. `position` with a `z-index`, `opacity` below 1, `transform`, `isolation: isolate` (also `filter`, `contain: paint`, `will-change` of those properties) · 2. padding or a border on the parent, or a new formatting context such as `display: flow-root` or `overflow` other than visible · 3. (0,0,1) and (1,0,1) · 4. the automatic minimum size of a flex item is its min-content width · 5. `auto-fill` keeps empty tracks, `auto-fit` collapses them so the items stretch · 6. `transform`, `filter` and `contain: paint` (and a few others), not `opacity`)

---

## 1. Learning objectives

By the end you can:

- Answer twelve classic layout, box-model, cascade and stacking questions with a stated mechanism, a number, and a one-line way to check it in the browser.
- Use a fixed routine for a question you have not seen: restate, predict aloud, name the mechanism, verify, state the trade-off, say what you did not test.
- Recognise the follow-up each answer invites and give the second-level answer.
- Spot the common wrong answers and say why they fail.

---

## 2. Context and motivation

CSS interviews rarely ask for syntax. They ask for a prediction ("what colour is this?", "why is the dropdown behind the header?") and then for the reasoning behind it. The questions in this lesson are the ones that recur because each one separates someone who has a model of the browser from someone who has memorised properties. They come from the first half of the course (the box model, the cascade, positioning and stacking, flex and grid) and are the ones to be able to do without notes.

This lesson does not claim to know what a given company asks. The problems are chosen for what they test, and every answer is measured so that you can quote real numbers instead of remembering rules.

---

## 3. Conceptual explanation (mental model)

Every problem below has the same shape:

```
 situation (markup + CSS)
        │
 which mechanism decides?   box model · margin collapsing · percentage base · cascade (layers → specificity → order)
        │                    stacking context · containing block · flex/grid sizing · overflow and the top layer
 what number or winner comes out?    ← predict before you measure
        │
 how would you check it in 10 seconds?  (computed style, rectangle, elementFromPoint, DevTools cascade list)
        │
 what is the trade-off or the follow-up?
```

| Problem | Mechanism | Number or winner (measured) |
|---|---|---|
| P1 | box model | 450, 400, 400, 410 |
| P2 | margin collapsing | 30, 51, 50, 30, 20, −30 |
| P3 | percentage base | 40px, 40px, 100, 20 |
| P4 | specificity | orange, orange, purple |
| P5 | layers and importance | red, green, red |
| P6 | stacking contexts | h, d, d, h |
| P7 | containing block | (10,10), (110,110), (10,10), (110,110), (110,110) |
| P8 | flex shrinking | 150/150, 166.7/133.3, long word |
| P9 | grid tracks | 4 tracks of 150, 3 of 200 plus 0, 500 beside 9 |
| P10 | centring | five ways at (150,125) |
| P11 | aligned footers | 52 against 112; 112 and 112 |
| P12 | clipping and the top layer | `under`, `tip` |

---

## 4. Technical explanation

### 4.1 An answering routine (Engineering judgment)

1. **Restate** the situation in one sentence and ask one clarifying question if a value is missing (a parent's height, the browser).
2. **Predict aloud** with a number or a winner, before touching the keyboard.
3. **Name the mechanism** in one phrase ("the parent has no padding, so the margins collapse").
4. **Verify** with the cheapest probe: computed style, `getBoundingClientRect()`, `document.elementFromPoint()`, the DevTools cascade list.
5. **State the trade-off** or the second-best fix.
6. **Say what you did not test** (other engines, assistive technology).

An interviewer is usually listening for steps 2 and 3 more than for the final answer. Saying "I would check it" without a prediction scores lower than a wrong prediction with a correct mechanism (judgment; no data).

### 4.2 P1 — The box model (check P1)

*"A child has `width: 100%; padding: 20px; border: 5px solid` inside a 400px parent. How wide is it? How do you fix it?"*

| Case | Border-box width | Parent `scrollWidth` |
|---|---|---|
| `box-sizing: content-box`, `width: 100%` | **450** | 450 (overflows by 50) |
| `box-sizing: border-box`, `width: 100%` | **400** | 400 |
| `content-box`, `width: auto` | **400** | 400 (a block with `auto` width fills the parent *including* its padding and border) |
| `border-box`, `width: calc(100% + 10px)` (variant) | 410 | 410 |

Model answer: `width` sets the content box under `content-box`, so padding and border are added; `border-box` makes `width` the border box. Prefer `width: auto` for blocks. Follow-up: percentage `width` is relative to the parent's content box; `border-box` is a convention (`*, ::before, ::after { box-sizing: border-box }`), not a default. Wrong answer: "the border is not counted": it is, outside the width.

### 4.3 P2 — Margin collapsing (check P2)

*"A parent has `margin-top: 20px` and its first child `margin-top: 30px`. What is the gap above the child?"* The distance from a 10px marker element above the parent to the child's top:

| Case | Gap |
|---|---|
| parent with no padding or border | **30** (the margins collapse through the parent to the larger) |
| parent with `padding-top: 1px` | **51** (20 + 1 + 30; no collapse) |
| parent with `display: flow-root` | **50** (a new formatting context contains the child's margin) |
| siblings with `margin-bottom: 20` and `margin-top: 30` | **30** |
| siblings with 30 and −10 | **20** (positive and negative add) |
| siblings with −30 and −10 | **−30** (the most negative wins: the boxes overlap) |

Model answer: adjacent vertical margins collapse unless something separates them (padding, border, a formatting context). Follow-up: does it also happen for flex and grid items, or in other writing modes? I did not measure those cases in this lesson, so say so and check.

### 4.4 P3 — What a percentage is a percentage of (check P3)

*"`padding-top: 10%` and `margin-top: 10%` on a child of a 400px-wide parent; and `height: 50%` on a child of an auto-height parent."*

| Property | Computed or measured |
|---|---|
| `padding-top: 10%` | **40px** (of the parent's *width*) |
| `margin-top: 10%` | **40px** (of the parent's *width*) |
| `height: 50%` in a 200px-high parent | **100** |
| `height: 50%` in an auto-height parent | **20**: the percentage is treated as `auto` (the content height) |

Model answer: vertical padding and margins resolve against the containing block's inline size; a percentage height needs a definite parent height. Follow-up: `min-height: 100vh` or a grid is the usual way to get a full-height layout.

### 4.5 P4 — Specificity and order (check P4)

`<div id="x" class="a"><p class="b">` with five rules. Which colour?

```css
p.b { color: red }                 /* (0,1,1) */
.a p { color: blue }               /* (0,1,1), later: beats red */
:where(#x) p { color: green }      /* (0,0,1): :where() adds nothing */
:is(#x, .q) p { color: orange }    /* (1,0,1): :is() takes its most specific argument, the id */
p:not(.z) { color: purple }        /* (0,1,1) */
```

Measured: **orange**. Moving the `:is()` rule to the top of the stylesheet still gives **orange**. In a third sheet, `:where(#x) p`, `p:not(#nope)` and `.a .b`: **purple**, because `:not(#nope)` counts its argument (1,0,1) even though `#nope` matches nothing. Model answer: compare (id, class, type) left to right, order only breaks ties. Follow-up: how would you lower a rule's specificity? `:where()`, or a layer (P5).

### 4.6 P5 — Layers and importance (check P5)

```css
@layer l { #a { color: red !important } #c { color: red !important } }
#a { color: green !important }
#b { color: green }  @layer l { #b { color: red } }
/* <p id=c style="color:black"> */
```

| Element | Winner | Why |
|---|---|---|
| `#a` | **red** | with `!important` the order of layers reverses: layered beats unlayered |
| `#b` | **green** | normal declarations: unlayered beats layered |
| `#c` | **red** | a layered `!important` beats an inline normal declaration |

Follow-up: why is "just add `!important`" a bad answer? It changes who wins across layers and cannot be undone by the same tool (Lesson 33).

### 4.7 P6 — Stacking contexts (check P6)

*"The dropdown has `z-index: 999` and is still under the header, which has `z-index: 1`. Why?"* Header at `z-index: 1`; `main` with `position: relative; z-index: 0` contains the dropdown. Which element is on top at a point where they overlap?

| Change | Top element |
|---|---|
| as written (`main` is a stacking context at level 0) | **h**, the header |
| `main { z-index: auto }` (no context; the dropdown joins the root context) | **d**, the dropdown |
| `main { z-index: 2 }` | **d** (the whole `main` context is above the header) |
| `main { opacity: .99; z-index: auto }` | **h**: opacity below 1 creates a context again |

Model answer: `z-index` only competes inside the same stacking context; the dropdown's 999 is local to `main`. Fix by raising `main`, removing the context, or moving the dropdown out (or into the top layer, Lesson 21). Setting `main` to `z-index: 1` instead of 2 ties with the header and the later element wins by document order (caught by mutation testing).

### 4.8 P7 — Containing blocks (check P7)

*"A `position: fixed` child (`left/top: 10px`) sits in an absolute parent at (100, 100). Where is it?"*

| Ancestor has | Child at |
|---|---|
| nothing | **(10, 10)**: relative to the viewport |
| `transform` | **(110, 110)**: the ancestor becomes the containing block |
| `filter` | **(110, 110)** |
| `contain: paint` | **(110, 110)** |
| `opacity: .99` | **(10, 10)**: opacity creates a stacking context, not a containing block |

Model answer: a fixed element is relative to the viewport unless an ancestor establishes a containing block for it. Follow-up: this is why a fixed modal inside an animated container shifts (use the top layer).

### 4.9 P8 — Flex shrinking (check P8)

*"Two 200px items in a 300px flex row. How wide are they? What if one has `flex-shrink: 2`? What if one holds a long word?"*

| Case | Widths |
|---|---|
| both `width: 200px`, default shrink 1 | **150, 150** |
| second item `flex-shrink: 2` | **166.7, 133.3** (the 100px overflow is shared in proportion to shrink factor times base size: 200×1 : 200×2) |
| `flex: 1 1 0` items, one with an unbreakable word | the word's item stays at its min-content (**614px** in this font), the other is squeezed to **8px**, and the row overflows |
| the same, with `min-width: 0`, **or** `overflow: hidden`, **or** both on the word's item | **150 and 150** |

Model answer: shrink is proportional to `flex-shrink × flex-basis`; the automatic minimum size of a flex item is its min-content width. Both `min-width: 0` and any `overflow` other than visible release it (measured; I had expected only the first). Follow-up: the same problem as a `1fr` grid track (P9).

### 4.10 P9 — Grid tracks (check P9)

*"`repeat(auto-fill, minmax(150px, 1fr))` in a 600px grid with 3 items. What changes with `auto-fit`? Why does a `1fr` track still overflow?"*

| Case | Computed `grid-template-columns` |
|---|---|
| `auto-fill`, 3 items | **150px 150px 150px 150px**: the empty track stays, items are 150 |
| `auto-fit`, 3 items | **200px 200px 200px 0px**: the empty track collapses to 0, items stretch to 200 |
| `1fr 1fr` (300px grid), a 500px item in the second track | **8.90625px 500px**: the track grows to the item and squeezes the other to its content |
| `minmax(0, 1fr) minmax(0, 1fr)` | **150px 150px** |

Model answer: `1fr` is `minmax(auto, 1fr)`, and the automatic minimum is the content; `minmax(0, 1fr)` removes it. `auto-fit` collapses empty tracks, `auto-fill` keeps them. Follow-up: the same cause as P8.

### 4.11 P10 — Centring (check P10)

*"Centre a 100×50 box in a 400×300 container. Give three ways."* All five of these gave x 150, y 125, width 100, height 50:

```css
.grid  { display: grid; place-items: center }
.flex  { display: flex; justify-content: center; align-items: center }
.auto  { display: flex }  .auto > * { margin: auto }
.abs   { position: relative }  .abs > * { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) }
.inset { position: relative }  .inset > * { position: absolute; inset: 0; margin: auto }  /* the child needs a size */
```

Model answer: pick the one that fits the context; grid is the shortest, and the absolute versions take the box out of the flow. Follow-up: what does the `translate` version do to text rendering and stacking? A transform creates a stacking context (P6, P7); I did not measure blurriness.

### 4.12 P11 — Cards with aligned footers (check P11)

*"Two cards of different content heights in a grid; the footers should sit at the same height."* Footer tops (px), and card heights:

| Setup | Footer tops | Card heights |
|---|---|---|
| plain grid (stretch) | **52 and 112** | 132 and 132 |
| card = flex column, footer `margin-top: auto` | **112 and 112** | 132 and 132 |
| grid with `grid-row: span 2` and `grid-template-rows: subgrid` on the card | **112 and 112** | 132 and 132 |

Model answer: grid stretch equalises the card boxes, not what is inside them; push the footer with auto margins in a flex column, or align rows with subgrid. Follow-up: when does subgrid beat flex? When the header and body also need to align across cards.

### 4.13 P12 — The clipped tooltip (check P12)

*"A tooltip is cut off by its card. Why, and what are the options?"* A tooltip absolutely positioned inside a card with `overflow: hidden` extends below the card. At a point below the card the element hit was **`under`** (the clipped part is not hit-testable). The same tooltip as a popover (in the top layer, `inset: auto` with explicit coordinates) was hit as **`tip`**. Model answer: `overflow` clips absolutely positioned descendants whose containing block is inside it; the top layer escapes both clipping and stacking contexts. Options: remove the overflow, move the tooltip outside the card, or use the popover or anchor APIs (Lessons 21, 44, 60). I did not measure a `position: fixed` tooltip inside the card, which a transformed ancestor would also affect (P7).

### 4.14 What this lesson cannot tell you

- What a particular interviewer expects, or how answers are scored.
- Other engines: all numbers are Chrome 153.
- Problems outside these twelve (writing modes, container queries, scroll snapping, subgrid edge cases).
- How fast you answer: practise with a timer.

### 4.15 Source classification

| Claim | Class | Basis |
|---|---|---|
| Box-model widths | Standard (CSS Box Model), measured | Check P1 |
| Margin collapsing cases | Standard (CSS 2), measured | Check P2 |
| Percentage bases | Standard, measured | Check P3 |
| Specificity results, `:where()`, `:is()`, `:not()` | Standard (Selectors 4), measured | Check P4 |
| Layers and importance | Standard (Cascade 5), measured | Check P5 |
| Stacking results | Standard (CSS 2, Positioned Layout), measured | Check P6 |
| Containing-block results | Standard, measured | Check P7 |
| Flex shrink arithmetic; `overflow` releasing the minimum size | Standard, measured | Check P8 |
| Grid track results | Standard, measured | Check P9 |
| Centring techniques | Standard, measured | Check P10 |
| Aligned footers | Standard, measured | Check P11 |
| Clipping and the top layer | Standard / Chrome 153, measured | Check P12 |
| The answering routine and how interviewers weigh answers | **Engineering judgment** | Section 4.1 |
| Other engines, interview content and scoring | **Not measured** | Section 4.14 |

---

## 5. Syntax and examples

A compact answer template you can say out loud:

```
Situation:   "<one sentence>."
Prediction:  "I expect <number or winner>."
Mechanism:   "Because <rule>, which applies when <condition>."
Check:       "I would confirm with <computed style / rect / elementFromPoint / cascade list>."
Trade-off:   "The alternative is <x>, which costs <y>."
Not tested:  "I have not tried this in <engine / assistive technology>."
```

And a probe you can type in any console during an interview:

```js
const q = (s) => document.querySelector(s);
const r = (s) => { const b = q(s).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
getComputedStyle(q('.x')).paddingTop;     // a number, not a guess
document.elementFromPoint(10, 25).id;     // who is on top here
```

---

## 6. Step-by-step behaviour: "the dropdown is behind the header"

1. Restate: the dropdown (`z-index: 999`) renders below the header (`z-index: 1`).
2. Predict: they are in different stacking contexts, so the 999 does not compete with the 1.
3. Walk up from the dropdown: `main` has `position: relative; z-index: 0`, so it is a stacking context painted at level 0, below the header.
4. Check: `document.elementFromPoint(10, 25).id` returns `h`.
5. Fix in order of cost: `z-index: 2` on `main`, or remove its `z-index`, or move the dropdown into the top layer (a popover).
6. Say what could still break it: an `opacity` below 1, `transform` or `filter` on any ancestor creates another context (P6, P7).

---

## 7. Visual demonstration: the playground

### 7.1 Playground

Save as `play.html` and open it in Chrome. Each check builds its situation in an iframe, measures it, and compares with the answer in section 4. The page ends with `12 / 12` in Chrome 153.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L60 Overlay and disclosure components playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: twelve interview problems on the box model, margin collapsing, percentage resolution, specificity and layers, stacking contexts, containing blocks, flex shrinking, grid tracks, centring, aligned card footers and clipped tooltips. Each check states the answer an interviewer expects and measures it; variants used as exercises are in the same checks.</p>
<div id="out"></div><div id="sum">running…</div>
<script>

  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+[a-z]? /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail === undefined ? '' : JSON.stringify(detail)}`; document.getElementById('out').append(d);
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const frames = (n = 2) => new Promise((res) => { const go = (k) => (k ? requestAnimationFrame(() => go(k - 1)) : res()); go(n); });
    let uid = 0;
  // a shadow-root scene: returns the root so audits can run on it
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const scene = async (html, fn, hostCss = '', width = 600) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:' + width + 'px;font:16px Arial;' + hostCss; document.body.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = '<style data-scene>*{box-sizing:border-box;margin:0}</style>' + html;
    try { return await fn(root); } finally { host.remove(); }
  };



  // ================= helpers (course tooling) =================
  const fr = async (html, css = '', w = 800, h = 600) => {
    const f = document.createElement('iframe'); f.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;border:0`;
    f.srcdoc = `<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;font:16px/1.25 Arial}${css}</style>${html}`;
    document.body.append(f); await new Promise((r) => (f.onload = r)); await frames(2);
    const d = f.contentDocument, w2 = f.contentWindow; const rnd = (n) => Math.round(n * 10) / 10;
    return { d, w: w2, $: (s) => d.querySelector(s), r: (s) => { const b = d.querySelector(s).getBoundingClientRect(); return { x: rnd(b.x), y: rnd(b.y), w: rnd(b.width), h: rnd(b.height) }; }, cs: (s, p) => w2.getComputedStyle(d.querySelector(s))[p], done: () => f.remove() };
  };
  const S = (s) => CSS.supports('selector(' + s + ')');
  const shown = (f, s) => f.$(s).matches(':popover-open');


  // ================= checks =================
  const R = (f, s) => f.r(s);
  (async () => {
    // ---- P1 box model ----
    {
      const mk = async (css) => { const f = await fr('<div id=p style="width:400px"><div id=c>x</div></div>', css); const o = [f.$('#c').offsetWidth, f.$('#p').scrollWidth]; f.done(); return o; };
      const cb = await mk('#c{box-sizing:content-box;width:100%;padding:20px;border:5px solid}');
      const bb = await mk('#c{box-sizing:border-box;width:100%;padding:20px;border:5px solid}');
      const au = await mk('#c{box-sizing:content-box;padding:20px;border:5px solid}');
      const v = await mk('#c{box-sizing:border-box;width:calc(100% + 10px);padding:20px;border:5px solid}');
      check('P1 width 100% with padding and border: content-box 450 (overflows by 50), border-box 400, width auto 400; variant calc(100% + 10px) border-box is 410', eq([cb, bb, au, v], [[450, 450], [400, 400], [400, 400], [410, 410]]), { cb, bb, au, v });
    }
    // ---- P2 margin collapse ----
    {
      const gap = async (html, css) => { const f = await fr(html, 'body{margin:0}.m{height:10px}' + css); const v = Math.round(f.$('#t').getBoundingClientRect().top - f.$('#m').getBoundingClientRect().bottom); f.done(); return v; };
      const through = await gap('<div class=m id=m></div><div id=p><div id=t>x</div></div>', '#p{margin-top:20px} #t{margin-top:30px}');
      const pad = await gap('<div class=m id=m></div><div id=p><div id=t>x</div></div>', '#p{margin-top:20px;padding-top:1px} #t{margin-top:30px}');
      const fr1 = await gap('<div class=m id=m></div><div id=p><div id=t>x</div></div>', '#p{margin-top:20px;display:flow-root} #t{margin-top:30px}');
      const sib = await gap('<div class=m id=m style="margin-bottom:20px"></div><div id=t style="margin-top:30px">x</div>', '');
      const neg = await gap('<div class=m id=m style="margin-bottom:30px"></div><div id=t style="margin-top:-10px">x</div>', '');
      const neg2 = await gap('<div class=m id=m style="margin-bottom:-30px"></div><div id=t style="margin-top:-10px">x</div>', '');
      check('P2 margins: parent 20 and first child 30 collapse to 30; 1px padding gives 51; flow-root gives 50; siblings 20 and 30 give 30; 30 and -10 give 20; -30 and -10 give -30', eq([through, pad, fr1, sib, neg, neg2], [30, 51, 50, 30, 20, -30]), { through, pad, fr1, sib, neg, neg2 });
    }
    // ---- P3 percentages ----
    {
      const f = await fr('<div id=p style="width:400px"><div id=a style="padding-top:10%;margin-top:10%">a</div></div><div style="height:200px"><div id=h style="height:50%">h</div></div><div><div id=g style="height:50%">g</div></div>', '#a{background:#eee}');
      const r = [f.cs('#a', 'paddingTop'), f.cs('#a', 'marginTop'), Math.round(f.$('#h').getBoundingClientRect().height), Math.round(f.$('#g').getBoundingClientRect().height)];
      check('P3 percentage padding and margin resolve against the containing block\'s width (40px of 400), a percentage height needs a definite parent height (100 of 200; with an auto parent it is the content height 20)', eq(r, ['40px', '40px', 100, 20]), r);
      f.done();
    }
    // ---- P4 specificity ----
    {
      const f = await fr('<div id=x class="a"><p class="b" id=p>t</p></div>', 'p.b{color:red} .a p{color:blue} :where(#x) p{color:green} :is(#x,.q) p{color:orange} p:not(.z){color:purple}');
      const f2 = await fr('<div id=x class="a"><p class="b" id=p>t</p></div>', ':is(#x,.q) p{color:orange} p.b{color:red} .a p{color:blue} :where(#x) p{color:green}');
      const f3 = await fr('<div id=x class="a"><p class="b" id=p>t</p></div>', ':where(#x) p{color:green} p:not(#nope){color:purple} .a .b{color:teal}');
      const r = [f.cs('#p', 'color'), f2.cs('#p', 'color'), f3.cs('#p', 'color')];
      check('P4 the :is() rule counts its id (1,0,1) and beats later class rules, whatever the order; :where() counts zero; :not(#nope) counts its argument (1,0,1) and beats .a .b (0,2,0)', eq(r, ['rgb(255, 165, 0)', 'rgb(255, 165, 0)', 'rgb(128, 0, 128)']), r);
      f.done(); f2.done(); f3.done();
    }
    // ---- P5 layers and importance ----
    {
      const f = await fr('<p id=a>a</p><p id=b>b</p><p id=c style="color:black">c</p>', '@layer l{#a{color:red !important} #c{color:red !important}} #a{color:green !important} #b{color:green} @layer l{#b{color:red}}');
      const r = [f.cs('#a', 'color'), f.cs('#b', 'color'), f.cs('#c', 'color')];
      check('P5 layers: layered !important beats unlayered !important (red), unlayered normal beats layered normal (green), a layered !important beats an inline normal (red)', eq(r, ['rgb(255, 0, 0)', 'rgb(0, 128, 0)', 'rgb(255, 0, 0)']), r);
      f.done();
    }
    // ---- P6 stacking ----
    {
      const css = 'body{margin:0} #h{position:relative;z-index:1;height:40px;background:#cde} #m{position:relative;z-index:0;margin-top:-20px;height:100px;background:#eee} #d{position:absolute;z-index:999;top:0;left:0;width:100px;height:60px;background:#fcc}';
      const top = async (extra) => { const f = await fr('<div id=h>h</div><div id=m><div id=d>d</div></div>', css + extra); const e = f.d.elementFromPoint(10, 25); const id = e && e.id; f.done(); return id; };
      const a = await top(''), b = await top('#m{z-index:auto}'), c = await top('#m{z-index:2}'), d = await top('#m{opacity:.99;z-index:auto}');
      check('P6 a dropdown with z-index 999 inside a z-index 0 parent stays under a z-index 1 header (h); z-index auto on the parent, or z-index 2, brings it to the top (d, d); opacity .99 makes the parent a context again (h)', eq([a, b, c, d], ['h', 'd', 'd', 'h']), [a, b, c, d]);
    }
    // ---- P7 containing block ----
    {
      const at = async (par) => { const f = await fr('<div id=p style="position:absolute;left:100px;top:100px;width:200px;height:200px;' + par + '"><div id=c style="position:fixed;left:10px;top:10px;width:10px;height:10px"></div></div>', 'body{margin:0}'); const b = f.$('#c').getBoundingClientRect(); const o = [Math.round(b.x), Math.round(b.y)]; f.done(); return o; };
      const none = await at(''), tr = await at('transform:translateX(0)'), op = await at('opacity:.99'), fl = await at('filter:blur(0)'), cp = await at('contain:paint');
      check('P7 a fixed child sits at (10,10) of the viewport, and at (110,110) when its ancestor has transform, filter or contain: paint; opacity does not change the containing block', eq([none, tr, op, fl, cp], [[10, 10], [110, 110], [10, 10], [110, 110], [110, 110]]), { none, tr, op, fl, cp });
    }
    // ---- P8 flex ----
    {
      const w = async (css, items, cw = 300) => { const f = await fr(`<div id=c style="display:flex;width:${cw}px">${items}</div>`, css); const o = [...f.d.querySelectorAll('#c > *')].map((e) => Math.round(e.getBoundingClientRect().width * 10) / 10); f.done(); return o; };
      const eqs = await w('#c>*{width:200px}', '<i></i><i></i>');
      const wt = await w('#c>*{width:200px}', '<i></i><i style="flex-shrink:2"></i>');
      const word = await w('#c>*{flex:1 1 0}', '<i>x</i><i style="font-style:normal">aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</i>');
      const word0 = await w('#c>*{flex:1 1 0} #c>i:last-child{min-width:0;overflow:hidden}', '<i>x</i><i style="font-style:normal">aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</i>');
      const word0b = await w('#c>*{flex:1 1 0} #c>i:last-child{min-width:0}', '<i>x</i><i style="font-style:normal">aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</i>');
      const word0c = await w('#c>*{flex:1 1 0} #c>i:last-child{overflow:hidden}', '<i>x</i><i style="font-style:normal">aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</i>');
      check('P8 two 200px items in 300px shrink to 150 and 150; with shrink factors 1 and 2 they shrink in proportion to factor times base size (166.7 and 133.3); a long unbreakable word keeps its item at its min-content width (over 400px, the sibling squeezed under 20px), and each of min-width 0, overflow hidden, or both releases it (150 and 150)', eq([eqs, wt], [[150, 150], [166.7, 133.3]]) && word[1] > 400 && word[0] < 20 && eq(word0, [150, 150]) && eq(word0b, [150, 150]) && eq(word0c, [150, 150]), { eqs, wt, word, word0, word0b, word0c });
    }
    // ---- P9 grid ----
    {
      const cols = async (rep, n = 3) => { const f = await fr(`<div id=g style="display:grid;grid-template-columns:repeat(${rep}, minmax(150px, 1fr));width:600px">${'<i>x</i>'.repeat(n)}</div>`, ''); const o = { tracks: f.cs('#g', 'gridTemplateColumns'), first: Math.round(f.$('#g i').getBoundingClientRect().width) }; f.done(); return o; };
      const fill = await cols('auto-fill'), fit = await cols('auto-fit');
      const blow = async (t) => { const f = await fr('<div id=g style="display:grid;grid-template-columns:' + t + ';width:300px"><div id=a style="overflow:visible">a</div><div id=b style="width:500px">b</div></div>'); const o = f.cs('#g', 'gridTemplateColumns'); f.done(); return o; };
      const oneFr = await blow('1fr 1fr'), zero = await blow('minmax(0, 1fr) minmax(0, 1fr)');
      check('P9 repeat(auto-fill, minmax(150px, 1fr)) in 600px with 3 items keeps 4 tracks of 150; auto-fit collapses the empty fourth track to 0px and stretches the items to 200; with 1fr tracks a 500px item takes a 500px track and squeezes the other to its content (under 20px), minmax(0, 1fr) keeps 150 and 150', eq([fill, fit], [{ tracks: '150px 150px 150px 150px', first: 150 }, { tracks: '200px 200px 200px 0px', first: 200 }]) && oneFr.endsWith(' 500px') && parseFloat(oneFr) < 20 && zero === '150px 150px', { fill, fit, oneFr, zero });
    }
    // ---- P10 centring ----
    {
      const wh = 'width:100px;height:50px;background:#cde';
      const ways = {
        grid: ['display:grid;place-items:center', '<div id=c></div>', ''],
        flex: ['display:flex;justify-content:center;align-items:center', '<div id=c></div>', ''],
        flexAuto: ['display:flex', '<div id=c style="margin:auto"></div>', ''],
        abs: ['position:relative', '<div id=c style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)"></div>', ''],
        inset: ['position:relative', '<div id=c style="position:absolute;inset:0;margin:auto"></div>', ''],
      };
      const out = {};
      for (const [k, [pc, h]] of Object.entries(ways)) { const f = await fr(`<div id=p style="width:400px;height:300px;${pc}">${h}</div>`, `#c{${wh}}`); out[k] = f.r('#c'); f.done(); }
      const want = { x: 150, y: 125, w: 100, h: 50 };
      check('P10 five ways to centre a 100x50 box in 400x300 (grid, flex, margin auto in flex, absolute with translate, absolute with inset 0 and margin auto) all give x 150, y 125', Object.values(out).every((o) => eq(o, want)), out);
    }
    // ---- P11 aligned card footers ----
    {
      const html = '<div id=g><div class=card id=c1><p>short</p><footer id=f1>f</footer></div><div class=card id=c2><p>long<br>long<br>long<br>long</p><footer id=f2>f</footer></div></div>';
      const tops = async (css) => { const f = await fr(html, 'body{margin:0} #g{display:grid;grid-template-columns:1fr 1fr;width:400px} ' + css); const o = [Math.round(f.$('#f1').getBoundingClientRect().top), Math.round(f.$('#f2').getBoundingClientRect().top), Math.round(f.r('#c1').h), Math.round(f.r('#c2').h)]; f.done(); return o; };
      const plain = await tops(''), flex = await tops('.card{display:flex;flex-direction:column} .card footer{margin-top:auto}'), sub = await tops('#g{grid-template-rows:auto auto} .card{display:grid;grid-row:span 2;grid-template-rows:subgrid}');
      check('P11 grid stretch equalises card heights but not footer positions (footers at different tops); a flex column with margin-top auto, or subgrid rows, aligns them', plain[2] === plain[3] && plain[0] !== plain[1] && flex[0] === flex[1] && sub[0] === sub[1], { plain, flex, sub });
    }
    // ---- P12 clipped tooltip ----
    {
      const f = await fr('<div id=card style="overflow:hidden;width:100px;height:50px;margin:20px;background:#eee;position:relative"><span id=tip style="position:absolute;z-index:1;left:60px;top:30px;width:100px;height:60px;background:#fcc">tip</span></div><div id=under style="position:absolute;left:0;top:90px;width:300px;height:100px;background:#cde">under</div>', 'body{margin:0}');
      const clipped = f.d.elementFromPoint(120, 90).id;
      const g = await fr('<div id=card style="overflow:hidden;width:100px;height:50px;margin:20px;background:#eee;position:relative"><div id=tip popover style="inset:auto;left:80px;top:70px;width:100px;height:60px;margin:0;background:#fcc">tip</div></div><div id=under style="position:absolute;left:0;top:90px;width:300px;height:100px;background:#cde">under</div>', 'body{margin:0}');
      g.$('#tip').showPopover(); await frames(2);
      const popped = g.d.elementFromPoint(120, 100).id;
      check('P12 an absolutely positioned tooltip inside an overflow hidden card is clipped (the point below the card hits the element underneath); the same tooltip as a popover in the top layer is not (hits the tooltip)', eq([clipped, popped], ['under', 'tip']), { clipped, popped });
      f.done(); g.done();
    }
    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })();
</script>
```

### 7.2 Mutation results

49 mutations (changed sizes, margins, selectors, layer placement, `z-index` values, containing-block properties, shrink factors, track definitions, centring offsets, footer rules and clipping), 48 caught. The survivor is equivalent: `main { z-index: 1 }` ties with the header, and the later element wins by document order, which gives the same answer as 2.

---

## 8. Real-world applications

- **Interviews and take-home tests:** the answering routine and the twelve probes.
- **Code review:** each problem is a review comment you will write (a missing `box-sizing`, `z-index` arms races, `1fr` overflow, clipped tooltips).
- **Mentoring:** ask for a prediction before opening DevTools.
- **Debugging:** the probes (computed style, rectangles, `elementFromPoint`) are the same ones used in Lesson 52.

---

## 9. Alternatives and trade-offs

| Approach to answering | Gain | Cost |
|---|---|---|
| State the rule only | fast | no evidence you can apply it |
| Predict a number, then verify | shows a working model | needs a console or editor |
| Draw the boxes | works on a whiteboard | slower; needs care with margins |
| Cite the specification | precise | easy to mis-cite under pressure |
| Show two fixes | shows judgment | can sound indecisive if you do not pick |

Engineering judgment about which fits the format of the interview.

---

## 10. Common mistakes and misconceptions

1. **"Border is not part of the width."** Under `content-box` it is added outside (P1).
2. **Believing margins always add.** Adjacent vertical margins collapse; positive and negative combine; a parent with padding or a formatting context blocks the collapse (P2).
3. **Assuming `height: 50%` always works.** It needs a definite parent height (P3).
4. **Counting specificity by position.** Order breaks ties only; `:is()` and `:not()` count their arguments, `:where()` does not (P4).
5. **Reaching for `!important`.** It flips layer order (P5).
6. **Raising `z-index` to fix stacking.** It is local to a context (P6).
7. **Thinking `opacity` changes the containing block of a fixed child.** It creates a context, not a containing block (P7).
8. **Fixing flex overflow with a width.** The cause is the automatic minimum size (P8).
9. **Thinking `1fr` means "never overflows".** Its minimum is the content (P9).
10. **Centring with magic numbers.** Use alignment properties (P10).
11. **Aligning footers with fixed heights.** Use auto margins or subgrid (P11).
12. **Fighting `overflow: hidden` with a bigger `z-index`.** Clipping is not stacking (P12).

---

## 11. Debugging techniques

- **A number is off:** read the computed value and the rectangle, then add padding and border by hand.
- **Something is on top or underneath:** `document.elementFromPoint(x, y)` and walk up the ancestors looking for `z-index`, `opacity`, `transform`, `filter`, `isolation`.
- **A rule loses:** the DevTools cascade list shows the layer and the crossed-out declaration (Lesson 52).
- **A flex or grid child overflows:** check `min-width` (computed `auto` against `0`) and `overflow`.
- **A fixed element jumps:** look for `transform`, `filter` or `contain: paint` on an ancestor.
- **A margin looks wrong:** check for padding, border, flow-root and negative values before blaming the margin.

---

## 12. Best practices

- Predict before you measure, out loud.
- Say the mechanism in one phrase.
- Give a number whenever the question has one.
- Offer the smallest fix, then the alternative and its cost.
- Name what you did not test.
- Keep a short probe snippet in your head and use it.
- Practise with a timer and with someone who interrupts.

---

## 13. Exercises

Predict first, then check. E1–E7 were measured in the playground (the variants are inside the checks).

**E1.** `box-sizing: border-box; width: calc(100% + 10px)` in a 400px parent, with padding and border. Width?
<details markdown="1"><summary>Answer</summary>410 (check P1).</details>

**E2.** Siblings with margins 30 below and −10 above. Gap? And with −30 and −10?
<details markdown="1"><summary>Answer</summary>20, and −30 (check P2).</details>

**E3.** The `:is(#x, .q) p` rule comes first in the sheet and class rules `p.b`, `.a p` follow. Colour?
<details markdown="1"><summary>Answer</summary>Orange: specificity (1,0,1) beats (0,1,1) whatever the order (check P4).</details>

**E4.** Header `z-index: 1`; `main` with `position: relative; z-index: 2` holds a dropdown with `z-index: 999`. Which is on top where they overlap?
<details markdown="1"><summary>Answer</summary>The dropdown, because `main`'s context at level 2 is above the header (check P6).</details>

**E5.** Two 200px flex items in 300px, the second with `flex-shrink: 2`. Widths?
<details markdown="1"><summary>Answer</summary>166.7 and 133.3 (check P8).</details>

**E6.** A flex item with a long word and only `overflow: hidden` (no `min-width`). Width?
<details markdown="1"><summary>Answer</summary>It shrinks to its share (150), like `min-width: 0` (check P8).</details>

**E7.** `repeat(auto-fit, minmax(150px, 1fr))` in 600px with 3 items. Tracks and item width?
<details markdown="1"><summary>Answer</summary>`200px 200px 200px 0px`; items 200 (check P9).</details>

**E8 (project; you run it).** Pick any three problems from section 4, record yourself answering each in two minutes with the routine of 4.1 and without notes, and compare with the model answers: did you give a prediction, a mechanism, a check, a trade-off and an untested caveat? *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. What does `width: 100%` plus padding and border give under `content-box`? Why does `width: auto` not overflow?
2. List the cases that stop margin collapsing and the result of 30 and −10.
3. What is the base of a percentage `padding-top`, and when does `height: 50%` work?
4. How do `:where()`, `:is()` and `:not()` count?
5. Layered versus unlayered, normal versus `!important`: who wins?
6. Why does `z-index: 999` lose to `z-index: 1`?
7. Which properties change the containing block of a fixed child, and which only create a stacking context?
8. How is a flex overflow shared, and what releases the minimum size?
9. What do `auto-fit` and `auto-fill` do with empty tracks? Why does `1fr` overflow?
10. Three ways to centre, and the cost of each.
11. How do you align footers across cards?
12. Why is a tooltip clipped, and what escapes the clip?

---

## 15. Interview preparation

1. "Walk me through how the browser sizes a box." — Content, padding, border, margin; `box-sizing`; percentages against the containing block (P1, P3).
2. "Why do these margins not add up?" — Collapsing and what blocks it (P2).
3. "Which rule wins?" — Layers, importance, specificity, order, in that order (P4, P5).
4. "Why is my z-index ignored?" — Stacking contexts and the tree (P6).
5. "Why is my fixed element not fixed?" — The ancestor's transform, filter or containment (P7).
6. "Why does my flex or grid child overflow?" — Automatic minimum size (P8, P9).
7. "Centre this." — Pick and justify (P10).
8. "Align these footers." — Auto margins or subgrid (P11).
9. "Why is my tooltip cut off?" — Overflow versus the top layer (P12).
10. Practical: give a new snippet and ask for a prediction with the routine of 4.1.

---

## 16. Key takeaways

- A number or a winner, then the mechanism, then the check.
- `content-box` adds padding and border to `width`; auto widths fill without overflowing.
- Margins collapse unless padding, border or a formatting context intervenes; mixed signs add, negatives take the largest.
- Percentage paddings and margins use the parent's width; percentage heights need a definite height.
- Cascade order: layers, importance, specificity, order; `:where()` is zero, `:is()` and `:not()` count their arguments.
- `z-index` is local to a stacking context; `transform`, `filter` and `contain: paint` also change the containing block of fixed children.
- Flex shrink is proportional to factor times base size; the automatic minimum size is released by `min-width: 0` or by `overflow`.
- `1fr` has an automatic minimum; `auto-fit` collapses empty tracks.
- Align footers with auto margins or subgrid; escape clipping with the top layer.
- Not measured: other engines, what interviewers ask, assistive technology.

---

## 17. References

- In this course: [Lesson 03](03_specificity_and_importance.md), [Lesson 11](11_box_model.md), [Lesson 12](12_flow_and_formatting_contexts.md), [Lesson 13](13_overflow_replaced_containing_blocks.md), [Lesson 19](19_positioning.md), [Lesson 20](20_stacking_contexts.md), [Lesson 21](21_overlays_and_top_layer.md), [Lesson 23](23_flexbox_sizing.md), [Lesson 26](26_grid_sizing_autoplacement.md), [Lesson 27](27_grid_areas_alignment_subgrid.md), [Lesson 28](28_flex_vs_grid_layouts.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 52](52_debugging_methodology.md), [Review R03](R03_review_visual_positioning.md), [Review R04](R04_review_layout.md).
- MDN (starting points, not opened this session): [Mastering margin collapsing](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_box_model/Mastering_margin_collapsing), [Stacking context](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Understanding_z-index/Stacking_context), [Cascade layers](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [`flex-shrink`](https://developer.mozilla.org/en-US/docs/Web/CSS/flex-shrink), [`repeat()`](https://developer.mozilla.org/en-US/docs/Web/CSS/repeat).

*Say `next` for Lesson 63 — Interview Challenges II: Debugging, Code Review, Performance, A11y (see the roadmap).*
