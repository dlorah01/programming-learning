---
layout: default
title: "Lesson 48 — Layout, Paint, Compositing"
---
{% raw %}

# Lesson 48 — Layout, Paint, Compositing

> Module 18 — Browser rendering and CSS internals · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 47](47_parsing_dom_cssom_style.md) · Next: Lesson 49 — Rendering Internals in DevTools *(say `next`)*

**Prerequisites:** [Lesson 47](47_parsing_dom_cssom_style.md) (the pipeline up to computed style; lazy recalculation; forced style). Builds on [Lesson 19](19_positioning.md) (containing blocks), [Lesson 20](20_stacking_contexts.md) (stacking contexts), [Lesson 36](36_transforms_transitions.md) (transforms) and [Lesson 37](37_keyframes_motion.md) (keyframe animations).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-26, using Playwright and the DevTools protocol. Two kinds of evidence are kept apart. **In the page:** the playground in section 7 is one self-checking page; it passes 22/22 and was mutation-tested with 38 deliberate breakages, each of which fails at least one check. It can check *geometry and behaviour* (does this property move a layout box, what becomes a stacking context or a containing block, what containment does). **Outside the page:** which pipeline stages run per frame, which animations survive a blocked main thread, which triggers create a composited layer and the cost of forced layout need traces, screencasts, the layer-tree protocol and a clock, so they come from five scripts (section 7); they are measurements on one machine, in a headless build without a GPU report, not repeatable to the digit. **What went wrong on the way:** the first run was 20/22. In check 2 my fixture let the first child's margin collapse through its parent, so the sibling did not move relative to the parent: the browser was right and my page was not a test of what I claimed; I made the parent a `flow-root`. Checks 15 and 16 first measured the text with a range rectangle, which includes transforms, so `transform` looked like a layout property; I measured with offsets instead. A border-width change was invisible to offset geometry in a fixed `border-box` and needed `clientLeft`. A mutation survived: `content-visibility:auto` on an **on-screen** element still reads the placeholder height before the first render, so check 14 proved nothing about "off-screen"; I rebuilt it to wait for frames and compare near, far and no property. Another mutation survived because no property in my list moved *only* the sibling; I added `margin-bottom`. **Two measurements contradict an older guide:** web.dev says only transform and opacity are compositor-only; in Chrome 153 `background-color` also kept animating with the main thread blocked (4.4).

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L47)* Does writing a class recompute style at once? What forces it?
2. *(L47)* Does the cost of a class change follow how much changes visually, or what the selectors can reach?
3. *(L36)* Does `transform` change the layout of siblings?
4. *(L20)* Name three things that create a stacking context.
5. *(L19)* What is the containing block of a `position: fixed` element, normally?
6. *(L37)* Which beats a normal author declaration: a running animation or an inline style?

(Answers: 1. no, it only marks it dirty; a script read of layout or computed style, or the next frame, forces it · 2. what the selectors can reach · 3. no, it is applied after layout · 4. for example `opacity` below 1, `transform`, `isolation: isolate`, `z-index` on a positioned element · 5. the viewport · 6. the animation, only `!important` beats it.)

---

## 1. Learning objectives

After this lesson you can:

1. Name the stages after style (layout, pre-paint, paint, commit, layerize, raster) and say which of them a given change makes the main thread run.
2. Decide for any property whether changing it moves a layout box, and prove it in the page.
3. Say what *compositor-driven* means, test it by blocking the main thread, and name the properties measured as compositor-driven in Chrome 153.
4. List what creates a composited layer (measured, with Chrome's own reason labels), and why a layer is a cost.
5. Explain what `will-change` does (and does not do) and the side effects it shares with `transform`: a stacking context and a containing block for fixed descendants.
6. Use `contain` and `content-visibility` and predict what each changes.
7. Avoid layout thrash and say how much it costs.
8. Run `animationCostReport()` and `containingBlockTraps()` and know what they cannot see.

---

## 2. Context and motivation

"Animate `transform`, not `left`" is repeated everywhere and rarely shown. Four questions come up in every performance review:

- "Why does my animation stutter when the page is busy, and a neighbour's does not?"
- "Is `will-change` free? Is `translateZ(0)` a trick?"
- "Why did my modal's `position: fixed` stop being fixed?"
- "Why is my loop that reads and writes sizes so slow?"

Each has a measurable answer: a trace, a screencast, a layer-tree dump, a clock. This lesson measures them. Lesson 47 stopped at computed style; Lesson 49 uses the DevTools panels to see the same things.

---

## 3. Conceptual explanation (mental model)

**A frame is a pipeline run, and each change pays only for the stages it reaches.** After style: *layout* decides sizes and positions (the output is a tree of immutable fragments), *pre-paint* builds property trees (transform, clip, effect, scroll) and invalidates what changed, *paint* records what to draw (display lists), the work is split into layers, and *raster* turns it into pixels. A change that only alters *where an already-painted layer is drawn or how it is blended* can skip layout and paint.

**Two threads, two kinds of change.** The *main thread* runs JavaScript, style, layout and paint. The *compositor thread* assembles layers into frames and can apply some visual effects itself. A change the compositor can do alone keeps running when the main thread is busy; a change that needs layout or paint stops with it. That is the real meaning of "compositor-only", and it is testable.

**A layer is a cache, not a speed-up.** A composited layer holds painted pixels so they can be moved or blended without repainting. It costs memory and bookkeeping. Promoting everything is not an optimisation; it is the same cost many times.

**Some properties have side effects beyond their effect.** `transform`, `filter`, `perspective`, `will-change` of those, and some `contain` values all create a stacking context and a containing block for *fixed* descendants. The performance hint and the layout side effect travel together.

---

## 4. Technical explanation

### 4.1 The stages (Reported)

RenderingNG's architecture post lists the stages after style: *Layout* ("determine the size and position of DOM elements on the screen, and create the immutable fragment tree"), *Pre-paint* ("compute property trees and invalidate any existing display lists and GPU texture tiles as appropriate"), *Paint*, *Commit* ("copy property trees and the display list to the compositor thread"), *Layerize* and *Raster*. It says stages can be skipped: animation and scroll of visual effects can skip layout, pre-paint and paint, and then run on the compositor thread without the main thread. The data-structures post says the fragment tree is the output of layout, without transforms applied, and that property trees represent the transform, clip, effect and scroll hierarchies. That last point explains check 1 below.

### 4.2 What moves a layout box (checks 1–6, 15–17)

- **`transform` is applied after layout** (checks 1, 4, 5): `offsetTop`, `offsetWidth` and the sibling do not change; `getBoundingClientRect()` does. `scale(2)` leaves `offsetWidth` at 100 while the rect is 200. A transform changes *scrollable overflow* in the positive direction (`translateX(900px)` grows `scrollWidth`; `-900px` does not).
- **Margins, widths, paddings, fonts move boxes** (checks 2, 15). Relative `top` moves the box (its `offsetTop` is 30) but not its sibling (check 3): positioning offsets are applied after normal flow, like a transform, but `offsetTop` reports them.
- **Measured per property** (checks 15, 16, 17): the playground changes a property on a probe element and compares offset geometry, the sibling, the container's scroll size and where its own text sits. Changes layout: `left`, `top`, `width`, `height`, `margin-left/top/bottom`, `padding-left`, `border-width`, `font-size`, `line-height`, `letter-spacing`, `display`. Changes no layout: `transform`, `translate`, `scale`, `rotate`, `opacity`, `background-color`, `color`, `box-shadow`, `filter`, `outline-offset`, `border-radius`, `clip-path`. A property with no sample returns `null`, not a guess.
- **Reads force layout** (check 6): after a width write, `offsetHeight` returns the new height in the same task.
- **Margin collapsing is layout** (check 2's lesson): a first child's margin can move its *parent*, not its siblings; the fixture had to isolate it.

### 4.3 What runs per frame, measured (outside the page, `t1.py`)

A 100×100 box animated for 1.5 s (about 90 frames) in a page with 200 siblings. Counts of trace events (Chrome `devtools.timeline` and `cc` categories):

| Animated property | Style recalc | Layout | Pre-paint | Paint | Layerize / Commit |
|---|---|---|---|---|---|
| `transform` | 0 | 0 | 0 | 0 | 0 |
| `opacity` | 0 | 0 | 0 | 0 | 0 |
| `background-color` | 0 | 0 | 0 | 0 | 0 |
| `filter: blur()` | 90 | 0 | 90 | 0 | 90 / 90 |
| `box-shadow` | 91 | 0 | 91 | 182 | 91 / 91 |
| `left` | 90 | 90 | 90 | 180 | 90 / 90 |
| `margin-left` | 90 | 90 | 90 | 180 | 90 / 90 |

Read it as: per frame, `left` and `margin-left` run style, layout, pre-paint, paint (two events per frame) and commit; `box-shadow` skips layout but repaints; `filter` here skipped layout and paint events but still ran style, pre-paint and commit; `transform`, `opacity` and `background-color` ran **no** main-thread rendering events at all in the window. **Not explained:** why `filter` shows no paint events yet stops under a blocked main thread (4.4).

### 4.4 What "compositor-only" means, tested (outside the page, `t4.py`)

Same animations; at 0.4 s a script blocks the main thread for 1 s; the page is screencast (frames received by Python between 0.2 s and 0.9 s into the block):

| Animated property | Frames during the block | Distinct pictures |
|---|---|---|
| `transform` | 42–43 | 42–43 (square moves) |
| `opacity` | 42 | 42 (fades) |
| `background-color` | 42 | 42 (changes colour) |
| `left` | 0 | none |
| `margin-left` | 0 | none |
| `filter: blur()` | 0 | none |
| `box-shadow` | 0 | none |

So **in Chrome 153, `transform`, `opacity` and `background-color` animations are compositor-driven; `left`, `margin-left`, `filter` and `box-shadow` stop with the main thread.** This contradicts the older web.dev guide, which says only transform and opacity qualify (Reported); the guide is dated, and the browser has moved. Do not extend this table to other browsers or versions (not measured), or to properties I did not test.

Two caveats: a *CSS* animation was measured (declarative, so the compositor knows the whole timeline); a script that sets `transform` every frame is main-thread work and stops with it (judgment from the mechanism; not measured here). And "compositor-driven" says nothing about GPU rasterisation, which this lesson did not measure.

### 4.5 What creates a layer, measured (outside the page, `t2.py`, Chrome's own labels)

| Trigger on a 100×100 box with content | Own layer? | Reason label |
|---|---|---|
| nothing | no | |
| `will-change: transform` | yes | WillChangeTransform |
| `will-change: opacity` | yes | WillChangeOpacity |
| `will-change: left` | yes | WillChangeOther |
| `transform: translateZ(0)` | yes | (list empty: unexplained) |
| `transform: translateX(10px)` (static) | no | |
| `opacity: .5`, `filter: blur(2px)`, `mix-blend-mode`, `contain: paint` (static) | no | |
| `position: fixed` | yes | Overlap |
| `position: sticky` | yes | Overlap |
| `overflow: auto` and scrollable | yes (two entries) | OverflowScrolling, Overlap |
| `backface-visibility: hidden` | yes | BackfaceVisibilityHidden |
| `backdrop-filter: blur(2px)` | yes | BackdropFilter |
| running animation of `transform` | yes | ActiveTransformAnimation |
| running animation of `left` | no | |

What follows: **a layer is made by a hint (`will-change`), by something that will move on the compositor (an active transform animation, scrolling, fixed or sticky) or by a feature that needs one (`backdrop-filter`, `backface-visibility`)**, not by a static `transform` or `opacity`. `will-change: left` makes a layer even though `left` is not compositor-driven (4.4): the hint is honoured whatever the property. "Overlap" for `fixed` and `sticky` is Chrome's label; I did not investigate what it overlaps.

**The cost, measured as count:** 300 boxes with `will-change: transform`, `translateZ(0)` or `will-change: opacity` produced 304 layers against 4; with `opacity: .9` there were still 4. Memory and GPU upload cost are Reported (web.dev: every layer's textures go to the GPU, so on constrained devices the cost can exceed the benefit) and **not measured** here.

### 4.6 `will-change`: what it does and does not do (checks 7–9)

- It has **no effect on geometry** itself (check 9).
- It does what the property named would do to **stacking and containing blocks**: `will-change: transform`, `opacity`, `contain` create a stacking context; `will-change: left` does not (check 8). `will-change: transform` makes a fixed descendant position against the element; `will-change: opacity` and `left` do not (check 7). This matches the specification text (Reported: it must create a stacking context or containing block if the named property's non-initial value would).
- **Also true without `will-change`** (checks 7, 8): `transform`, `filter`, `perspective`, `contain: paint` and `contain: layout` all make a fixed child position against them; `opacity: .99` and `position: relative` do not; `opacity`, `filter`, `isolation`, `z-index: 0` and `mix-blend-mode` create a stacking context. That is how `position: fixed` "stops being fixed" under an animated or filtered ancestor. `containingBlockTraps()` (checks 21, 22) finds it.

### 4.7 Containment (checks 10–14)

| Declaration | Measured effect |
|---|---|
| `contain: paint` | clips to the box (a point below the box no longer hits the overflowing child; its rect is unchanged); also a stacking context and fixed containing block (checks 7, 8, 10) |
| `contain: size` | the box ignores its content for sizing: 100 tall without, 0 with, 70 with `contain-intrinsic-size: auto 70px` (check 11) |
| `contain: layout` | containing block for absolute descendants (`right:0` resolves to the box edge, 250, not the host edge, 600); a child margin no longer collapses through the box; stacking context (checks 7, 8, 12, 13) |
| `content-visibility: auto` | near the viewport the content lays out as real content (400); far below it only the placeholder from `contain-intrinsic-size` (123); an element with no property: 400 (check 14) |

Chrome 153 serialises `contain: size layout paint style` as `strict`. The specification text I retrieved is split: an older draft says `strict` is `size layout paint`; the current one says `size layout paint style` (Reported conflict). Timing, `contain: strict` with a fixed size on 3,000 items: a leaf text change 0.8 ms against 2.0 ms for no containment; `content-visibility: auto` 0.1 ms; `contain: layout` 1.7 ms, within the noise of one machine (`t3.py`). The size of those differences is small at this DOM size; treat them as direction, not a promise.

### 4.8 Layout thrash, measured (outside the page, `t3.py`)

3,000 `div`s with a text paragraph each, changing every element's width:

| Pattern | Median (ms) |
|---|---|
| write then read `offsetHeight` on each element in turn | 4,988.65 |
| write all, read once | 18.8 |
| read all, then write all | 27.5 |

Interleaving reads and writes forces a layout per iteration. The ratio is about 265 times here; it grows with the document size and is not a constant. (The 21 runs per row were reduced to 11 for the thrash rows because one run takes five seconds.)

### 4.9 The audits (checks 18–22)

- **`animationCostReport(css)`** lists each property animated by a `@keyframes` rule or named in `transition-property` (also inside `@media`), measures in the page whether changing it moves layout (4.2), and attaches the class from the outside-the-page tables above (`compositor`, `main thread`, or `not measured`). It flags `transition: all` (cannot be classified), reports properties with no sample as unknown, and ignores `transition-property: none`. **Cannot see:** shorthand `transition` values other than the longhand it expands to, animations created by script (Web Animations API, `style` writes), `@property` animations, and any property I did not measure.
- **`containingBlockTraps(root)`** lists each `position: fixed` element and the first ancestor that would trap it (transform, individual transform, perspective, filter, `will-change` naming one of those, `contain: layout/paint/strict/content`) with the reason. Check 21 compares it with the geometry in check 7. **Cannot see:** `backdrop-filter`, `content-visibility` and the `container-type` containment, which I did not test as traps.

### 4.10 Support and sources (Reported, retrieved 2026-11-26)

| Statement | Source |
|---|---|
| Stage names and order; skippable stages; compositor-thread effects | Chrome for Developers, RenderingNG architecture |
| Immutable fragment tree; property trees | Chrome for Developers, RenderingNG data structures |
| "Only transform and opacity" are compositor-only; layers cost memory; promote with `will-change` | web.dev (older guide), contradicted for `background-color` by 4.4 |
| `will-change` creates a stacking context and containing blocks as the named property would | CSS Will Change specification and tests |
| `contain` values and what each does | CSS Containment (Level 2 draft), MDN |
| Firefox and Safari behaviour | **Not researched, not measured** |

### 4.11 Source classification

| Claim | Class | Basis |
|---|---|---|
| Transform and offsets leave layout alone; margins, sizes do not | Standard behaviour | measured in the page (1–6, 15–17) |
| Stacking contexts and fixed containing blocks per property | Standard behaviour (stated in specs), Chrome-measured | measured (7–9) |
| Containment effects | Standard behaviour, Chrome-measured | measured (10–14) |
| Which stages run per animated property | Implementation behaviour, Chrome 153 | **outside the page**, one run each |
| Compositor-driven set | Implementation behaviour, Chrome 153 | **outside the page**, screencast under a blocked main thread |
| Layer triggers and reason labels | Implementation behaviour | **outside the page**, DevTools layer-tree protocol |
| Thrash cost | Implementation behaviour | **outside the page**, one machine |
| Why `filter` shows no paint events but is main-thread driven | **Measured, unexplained** | |
| Empty reason list for `translateZ(0)`; what `fixed` and `sticky` overlap | **Measured, unexplained** | |
| Memory and GPU cost of layers; GPU rasterisation; script-driven animation; Firefox, Safari; other versions | **Not measured** | |

---

## 5. Syntax and examples

```css
/* Animate what the compositor can do alone (Chrome 153, measured) */
.panel { transition: transform .2s, opacity .2s; }
.panel[hidden-state] { transform: translateX(-100%); opacity: 0; }

/* Promote only what will move, only for as long as it moves */
.drawer.is-opening { will-change: transform; }

/* Cut work out of the rest of the page */
.card { contain: content; }                        /* layout paint style */
.feed-item { content-visibility: auto; contain-intrinsic-size: auto 400px; }
```

```js
// Batch: reads first, writes second
const heights = items.map((el) => el.offsetHeight);
items.forEach((el, i) => { el.style.width = `${heights[i] + 10}px`; });
// Audit
animationCostReport(cssText).layoutAnimated;      // properties whose animation moves layout
containingBlockTraps(document).forEach(console.log);
```

---

## 6. Step-by-step behavior: a CSS animation of `left` while the main thread is busy

1. The animation timeline ticks; `left` changes the computed style each frame (main thread: style recalculation).
2. Layout runs: the box's position changed, so geometry and possibly siblings are recomputed (90 layouts in 1.5 s).
3. Pre-paint updates the property trees; paint re-records the affected area (two paint events per frame).
4. Commit hands the results to the compositor, which draws the frame.
5. If the main thread is busy for a second (a long script), steps 1–4 do not happen: **no new frame** (measured: 0).
6. With `transform` instead: the compositor holds the animation and the painted layer, and keeps drawing new frames (42 in the same second).

---

## 7. Visual demonstration: the playground and the outside-the-page probes

Save as `playground.html` and open it. Check 14 waits for frames, so it needs a visible tab.

### 7.1 Playground

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L48 layout paint composite playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  *, *::before, *::after { box-sizing: border-box; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: what changes layout geometry, what makes a stacking context or a containing block, what containment does, and an audit of animated properties. Scenes live in shadow roots.</p>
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
  const R = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
  const frames = (n = 2) => new Promise((res) => { const go = (k) => (k ? requestAnimationFrame(() => go(k - 1)) : res()); go(n); });
  const scene = (css, html, fn, width = 600) => {
    const host = document.createElement('div'); host.style.cssText = `position:absolute;left:0;top:0;width:${width}px;font:16px Arial`; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); if (out && out.then) return out.finally(() => host.remove()); host.remove(); return out;
  };

  // ---- does changing this property change layout geometry? measured, not looked up ----
  const SAMPLE = {
    left: ['0px', '40px'], top: ['0px', '40px'], width: ['100px', '140px'], height: ['40px', '80px'],
    'margin-left': ['0px', '30px'], 'margin-top': ['0px', '30px'], 'margin-bottom': ['0px', '30px'], 'padding-left': ['0px', '30px'], 'border-width': ['0px', '6px'],
    'font-size': ['16px', '30px'], 'line-height': ['20px', '40px'], 'letter-spacing': ['0px', '4px'], display: ['block', 'none'],
    transform: ['none', 'translate(30px, 30px) scale(1.5)'], translate: ['none', '30px 30px'], scale: ['1', '1.5'], rotate: ['0deg', '20deg'],
    opacity: ['1', '.4'], 'background-color': ['#c00', '#00c'], color: ['#000', '#c00'], 'box-shadow': ['none', '0 0 20px #000'],
    filter: ['none', 'blur(4px)'], 'outline-offset': ['0px', '10px'], 'border-radius': ['0px', '20px'], 'clip-path': ['none', 'inset(10px)'],
  };
  const geom = (g) => [g('x').offsetLeft, g('x').offsetTop, g('x').offsetWidth, g('x').offsetHeight, g('t').offsetLeft, g('t').offsetTop, g('t').offsetWidth, g('t').offsetHeight, g('t').clientLeft, g('t').clientTop, g('s1').offsetTop, g('s1').offsetLeft, g('c').scrollWidth, g('c').scrollHeight];
  const affectsLayout = (prop) => {
    if (!SAMPLE[prop]) return null;
    return scene('#c{width:300px;overflow:auto;height:400px}#t{position:relative;width:100px;height:40px;background:#c00;outline:1px solid transparent;border-style:solid;border-width:0}',
      '<div id=c><div id=s0>sib</div><div id=t><span id=x>text</span></div><div id=s1>sib</div></div>', (r, g) => {
        const t = g('t'); t.style.setProperty(prop, SAMPLE[prop][0]); const a = geom(g); t.style.setProperty(prop, SAMPLE[prop][1]); const b = geom(g); return !eq(a, b); });
  };
  window.affectsLayout = affectsLayout;

  // ---- audit 1: animated and transitioned properties in a stylesheet text ----
  const OUTSIDE = { transform: 'compositor', opacity: 'compositor', 'background-color': 'compositor', filter: 'main thread', 'box-shadow': 'main thread', left: 'main thread', 'margin-left': 'main thread' };
  const animatedProps = (css) => {
    const sheet = new CSSStyleSheet(); sheet.replaceSync(css); const found = [];
    const walk = (rules) => { for (const r of rules) {
      if (r instanceof CSSKeyframesRule) { for (const k of r.cssRules) for (const p of k.style) found.push({ prop: p, via: `@keyframes ${r.name}` }); }
      else if (r instanceof CSSStyleRule) {
        const tp = r.style.getPropertyValue('transition-property');
        if (tp) for (const p of tp.split(',').map((s) => s.trim())) if (p !== 'none') found.push({ prop: p, via: `transition on ${r.selectorText}` });
      }
      if (r.cssRules && !(r instanceof CSSKeyframesRule)) walk(r.cssRules);
    } };
    walk(sheet.cssRules); return found;
  };
  const animationCostReport = (css) => {
    const seen = new Map();
    for (const f of animatedProps(css)) if (!seen.has(f.prop)) seen.set(f.prop, f);
    const rows = [...seen.values()].map((f) => ({ prop: f.prop, via: f.via, all: f.prop === 'all', layout: f.prop === 'all' ? null : affectsLayout(f.prop), outside: OUTSIDE[f.prop] ?? 'not measured' }));
    return { rows, layoutAnimated: rows.filter((r) => r.layout === true).map((r) => r.prop), usesAll: rows.some((r) => r.all), unknown: rows.filter((r) => r.layout === null && !r.all).map((r) => r.prop) };
  };
  window.animationCostReport = animationCostReport;

  // ---- audit 2: fixed-position elements trapped by an ancestor that is a containing block for them ----
  const trapReason = (e) => {
    const s = getComputedStyle(e), wc = s.willChange;
    if (s.transform !== 'none') return 'transform';
    if (s.translate !== 'none' || s.scale !== 'none' || s.rotate !== 'none') return 'individual transform';
    if (s.perspective !== 'none') return 'perspective';
    if (s.filter !== 'none') return 'filter';
    if (/transform|perspective|filter/.test(wc)) return `will-change: ${wc}`;
    if (/layout|paint|strict|content/.test(s.contain)) return `contain: ${s.contain}`;
    return null;
  };
  const containingBlockTraps = (root) => {
    const out = [];
    for (const el of root.querySelectorAll('*')) {
      if (getComputedStyle(el).position !== 'fixed') continue;
      for (let p = el.parentElement; p; p = p.parentElement) { const why = trapReason(p); if (why) { out.push({ id: el.id || el.tagName.toLowerCase(), trappedBy: p.id || p.tagName.toLowerCase(), why }); break; } }
    }
    return out;
  };
  window.containingBlockTraps = containingBlockTraps;

  (async () => { try {
    // ---- 1 geometry: transform versus layout ----
    const base = '#o{position:relative;width:300px;display:flow-root}#a{width:100px;height:50px;background:#c00}#b{width:100px;height:50px;background:#00c}';
    const html = '<div id=o><div id=a></div><div id=b></div></div>';
    const mv = (css) => scene(base, html, (r, g) => { g('a').style.cssText = css; const a = g('a'), b = g('b'); return { aOff: a.offsetTop, aRect: R(a.getBoundingClientRect().top), bOff: b.offsetTop, bRect: R(b.getBoundingClientRect().top) }; });
    const tr = mv('transform:translateY(30px)'), mg = mv('margin-top:30px'), rel = mv('position:relative;top:30px');
    check('1 transform moves the painted box and nothing else: the element\'s offsetTop and the sibling stay put, only getBoundingClientRect changes (+30)', tr.aOff === 0 && tr.aRect === 30 && tr.bOff === 50 && tr.bRect === 50, tr);
    check('2 margin moves the sibling too: the sibling\'s offsetTop goes from 50 to 80', mg.aOff === 30 && mg.bOff === 80 && mg.bRect === 80, mg);
    check('3 relative top moves the box (offsetTop 30) but not the sibling (50): the offset is applied after layout, like a transform, but is part of the box position that offsetTop reports', rel.aOff === 30 && rel.bOff === 50, rel);
    const sc = scene(base, html, (r, g) => { g('a').style.cssText = 'transform:scale(2);transform-origin:0 0'; const a = g('a'); return { off: a.offsetWidth, client: a.clientWidth, rect: R(a.getBoundingClientRect().width), sib: g('b').getBoundingClientRect().top }; });
    check('4 scale(2): offsetWidth and clientWidth stay 100, the rect is 200 wide and the sibling does not move (50)', eq([sc.off, sc.client, sc.rect, sc.sib], [100, 100, 200, 50]), sc);
    const ov = (tx) => scene('#c{width:300px;height:100px;overflow:auto}#a{width:50px;height:50px}', '<div id=c><div id=a></div></div>', (r, g) => { g('a').style.transform = `translateX(${tx}px)`; return g('c').scrollWidth; });
    check('5 a transform changes scrollable overflow: translateX(900px) grows scrollWidth past 300, translateX(-900px) leaves it at 300', ov(900) > 300 && ov(-900) === 300 && ov(0) === 300, [ov(0), ov(900), ov(-900)]);
    const fl = scene('#c{width:300px}#t{width:100px}', '<div id=c><div id=t>aaa bbb ccc ddd eee fff ggg hhh</div></div>', (r, g) => { const h0 = g('t').offsetHeight; g('t').style.width = '40px'; return [h0, g('t').offsetHeight]; });
    check('6 reading layout after a write returns the new layout at once (forced layout): offsetHeight changes in the same task as the width write', fl[1] > fl[0], fl);

    // ---- 2 stacking context and containing block for fixed descendants ----
    const CBS = { '': false, 'transform:translateX(0)': true, 'will-change:transform': true, 'will-change:opacity': false, 'will-change:left': false, 'filter:blur(0)': true, 'contain:paint': true, 'contain:layout': true, 'perspective:100px': true, 'opacity:.99': false, 'position:relative': false };
    const fixedTop = (css) => scene('', `<div id=a style="margin-top:100px;height:50px;${css}"><div id=f style="position:fixed;top:5px;left:5px;width:10px;height:10px"></div></div>`, (r, g) => R(g('f').getBoundingClientRect().top));
    const cbGot = Object.fromEntries(Object.keys(CBS).map((k) => [k, fixedTop(k) !== 5]));
    check('7 a position:fixed child is positioned against the ancestor, not the viewport, for transform, will-change:transform, filter, contain:paint, contain:layout and perspective; not for will-change:opacity, will-change:left, opacity:.99, position:relative', eq(cbGot, CBS), cbGot);
    const SCS = { '': false, 'will-change:transform': true, 'will-change:opacity': true, 'will-change:left': false, 'will-change:contain': true, 'contain:paint': true, 'contain:layout': true, 'isolation:isolate': true, 'opacity:.5': true, 'filter:blur(0)': true, 'transform:none': false, 'z-index:0': true, 'mix-blend-mode:multiply': true };
    const hitS = (css) => scene('div{position:absolute;width:50px;height:50px}', `<div id=w style="left:0;top:0;${css}"><div id=c style="left:0;top:0;z-index:5;background:red"></div></div><div id=s style="left:0;top:0;z-index:1;background:blue"></div>`, (r, g) => (r.elementFromPoint(10, 10)?.id));
    const scGot = Object.fromEntries(Object.keys(SCS).map((k) => [k, hitS(k) === 's']));
    check('8 stacking context (the z-index:5 child stays below a z-index:1 sibling): created by will-change:transform, :opacity, :contain, contain:paint, contain:layout, isolation, opacity<1, filter, z-index:0, mix-blend-mode; not by will-change:left or transform:none', eq(scGot, SCS), scGot);
    const wc = scene('#t{width:100px;height:40px;position:relative}', '<div id=t>x</div>', (r, g) => { const a = g('t').getBoundingClientRect(); g('t').style.willChange = 'transform'; const b = g('t').getBoundingClientRect(); return [a.top, a.left, a.width, a.height, b.top, b.left, b.width, b.height]; });
    check('9 will-change: transform changes no geometry by itself (same rect); its effects are the stacking context and containing block shown in checks 7 and 8', eq(wc.slice(0, 4), wc.slice(4)), wc);

    // ---- 3 containment ----
    const pc = (css) => scene('#p{width:100px;height:50px;background:#ddd;position:relative;' + css + '}#k{position:absolute;left:0;top:0;width:100px;height:200px;background:#c00}#after{position:absolute;left:0;top:120px;width:100px;height:20px;background:#00c}', '<div id=p><div id=k></div></div><div id=after></div>', (r, g) => ({ kRect: R(g('k').getBoundingClientRect().height), hit: r.elementFromPoint(10, 90)?.id }));
    const p0 = pc(''), p1 = pc('contain:paint');
    check('10 contain: paint clips: the child\'s rect is still 200 tall, but a point 90px down hits the child without containment and the page behind it with it', p0.kRect === 200 && p1.kRect === 200 && p0.hit === 'k' && p1.hit !== 'k', [p0, p1]);
    const ct = (css) => scene('#p{width:100px;' + css + '}#k{height:100px}', '<div id=p><div id=k></div></div>', (r, g) => g('p').offsetHeight);
    check('11 contain: size makes the box ignore its content: 100 tall without, 0 tall with', ct('') === 100 && ct('contain:size') === 0 && ct('contain:size;contain-intrinsic-size:auto 70px') === 70, [ct(''), ct('contain:size'), ct('contain:size;contain-intrinsic-size:auto 70px')]);
    const cl = (css) => scene('#p{width:200px;height:100px;margin-left:50px;' + css + '}#k{position:absolute;right:0;top:0;width:20px;height:20px}', '<div id=p><div id=k></div></div>', (r, g) => R(g('k').getBoundingClientRect().right));
    check('12 contain: layout makes the box a containing block for absolute descendants: right:0 resolves to the 600px host edge without it, and to the box edge (250) with it', cl('') === 600 && cl('contain:layout') === 250, [cl(''), cl('contain:layout')]);
    const mc = (css) => scene('#p{' + css + '}#k{margin-top:20px;height:10px}', '<div id=p><div id=k></div></div>', (r, g) => R(g('p').getBoundingClientRect().top));
    check('13 contain: layout stops a child margin collapsing through its parent: the parent is at 20 without containment and at 0 with it', mc('') === 20 && mc('contain:layout') === 0, [mc(''), mc('contain:layout')]);
    const cv = await scene('#sp{height:5000px}.i{width:100px}', '<div id=n class=i style="content-visibility:auto;contain-intrinsic-size:auto 123px"><div style="height:400px">x</div></div><div id=sp></div><div id=f class=i style="content-visibility:auto;contain-intrinsic-size:auto 123px"><div style="height:400px">x</div></div><div id=p class=i><div style="height:400px">x</div></div>', (r, g) => frames(3).then(() => [g('n').offsetHeight, g('f').offsetHeight, g('p').offsetHeight]));
    check('14 content-visibility:auto lays out near the viewport as real content and far below it as the placeholder: [near, far, no property] = [400, 123, 400]', eq(cv, [400, 123, 400]), cv);

    // ---- 4 does this property change layout? measured in the page ----
    const yes = ['left', 'top', 'width', 'height', 'margin-left', 'margin-top', 'margin-bottom', 'padding-left', 'border-width', 'font-size', 'line-height', 'letter-spacing', 'display'];
    const no = ['transform', 'translate', 'scale', 'rotate', 'opacity', 'background-color', 'color', 'box-shadow', 'filter', 'outline-offset', 'border-radius', 'clip-path'];
    const ay = Object.fromEntries(yes.map((p) => [p, affectsLayout(p)])), an = Object.fromEntries(no.map((p) => [p, affectsLayout(p)]));
    check('15 changing these changes layout (offset geometry of the element, of its sibling, the scroll size of the container, or where its own text sits): left, top, width, height, margin (including margin-bottom, which only moves the sibling), padding, border-width, font-size, line-height, letter-spacing, display', yes.every((p) => ay[p] === true), ay);
    check('16 changing these changes no layout box: transform, translate, scale, rotate, opacity, background-color, color, box-shadow, filter, outline-offset, border-radius, clip-path (they can still repaint)', no.every((p) => an[p] === false), an);
    check('17 a property with no sample value is "unknown" (null), not a guess', affectsLayout('grid-template-columns') === null);

    // ---- 5 audits ----
    const css1 = '@keyframes slide{from{left:0}to{left:40px;opacity:.5}} .a{animation:slide 1s} .b{transition-property:transform, margin-left, filter}';
    const rep = animationCostReport(css1);
    check('18 animationCostReport finds animated properties from @keyframes and transition-property, measures layout in the page, and attaches the outside-the-page class', eq(rep.rows.map((r) => [r.prop, r.layout, r.outside]), [['left', true, 'main thread'], ['opacity', false, 'compositor'], ['transform', false, 'compositor'], ['margin-left', true, 'main thread'], ['filter', false, 'main thread']]) && eq(rep.layoutAnimated, ['left', 'margin-left']), rep);
    const css2 = '@media (min-width:1px){@keyframes k{to{width:200px;box-shadow:0 0 9px #000;grid-template-columns:1fr 2fr}}} .x{transition:all .2s}';
    const rep2 = animationCostReport(css2);
    check('19 it recurses into @media, flags transition: all (which cannot be classified), lists properties with no sample as unknown, and marks unmeasured ones "not measured"', rep2.usesAll && eq(rep2.unknown, ['grid-template-columns']) && rep2.rows.find((r) => r.prop === 'width').layout === true && rep2.rows.find((r) => r.prop === 'box-shadow').outside === 'main thread' && rep2.rows.find((r) => r.prop === 'width').outside === 'not measured', rep2);
    const rep3 = animationCostReport('.a{transition-property:none}.b{color:red}');
    check('20 transition-property: none and plain declarations report nothing', rep3.rows.length === 0 && !rep3.usesAll, rep3);
    const traps = scene('', Object.keys(CBS).map((k, i) => `<div id=a${i} style="margin-top:20px;height:30px;${k}"><div id=f${i} style="position:fixed;top:5px;left:5px;width:5px;height:5px"></div></div>`).join(''), (r) => containingBlockTraps(r));
    const expectedTrapped = Object.keys(CBS).map((k, i) => (CBS[k] ? `f${i}` : null)).filter(Boolean);
    check('21 containingBlockTraps names exactly the fixed elements that checks 7 proves are displaced, with the property responsible', eq(traps.map((t) => t.id), expectedTrapped) && traps.every((t) => t.why), traps);
    const none = scene('', '<div><div id=f style="position:fixed;top:0;left:0;width:5px;height:5px"></div></div><div style="transform:translateX(5px)"><div id=g style="position:absolute;width:5px;height:5px"></div></div>', (r) => containingBlockTraps(r));
    check('22 a plain fixed element, and an absolute element under a transform, are not reported', none.length === 0, none);
  } catch (e) { check('the playground threw: ' + e.message, false); }
  const n = results.filter(Boolean).length;
  document.getElementById('sum').textContent = `${n} / ${results.length}`;
  })();
</script>
```

### 7.2 Outside the page: stages per animated property (`t1.py`)

```python
# trace: Layout / UpdateLayoutTree / Paint / compositing events during 1s CSS animations of different properties
import sys, json, collections
from playwright.sync_api import sync_playwright
PROPS={
 'transform':('@keyframes a{from{transform:translateX(0)}to{transform:translateX(200px)}}'),
 'opacity':('@keyframes a{from{opacity:1}to{opacity:.2}}'),
 'left':('@keyframes a{from{left:0}to{left:200px}}'),
 'margin-left':('@keyframes a{from{margin-left:0}to{margin-left:200px}}'),
 'background-color':('@keyframes a{from{background-color:red}to{background-color:blue}}'),
 'box-shadow':('@keyframes a{from{box-shadow:0 0 0 red}to{box-shadow:0 0 20px blue}}'),
 'filter':('@keyframes a{from{filter:blur(0)}to{filter:blur(4px)}}'),
}
def html(kf,extra=''):
    return f"<style>{kf} body{{margin:0}} #m{{position:relative;width:100px;height:100px;background:red;animation:a 1s linear infinite;{extra}}} .s{{height:20px}}</style><div id=m></div>"+"<div class=s>sib</div>"*200
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,kf in PROPS.items():
        pg=b.new_page(viewport={'width':800,'height':600}); pg.set_content(html(kf)); pg.wait_for_timeout(500)
        b.start_tracing(page=pg,categories=['devtools.timeline','cc','disabled-by-default-devtools.timeline'])
        pg.wait_for_timeout(1500)
        data=json.loads(b.stop_tracing())
        ev=data['traceEvents'] if isinstance(data,dict) else data
        c=collections.Counter(e['name'] for e in ev if e.get('name') in ('Layout','UpdateLayoutTree','Paint','PrePaint','Commit','Layerize','FireAnimationFrame','UpdateLayer','CompositeLayers','RunTask') and e.get('ph') in ('X','B','I'))
        print(name,dict(c)); pg.close()
    b.close()
```

### 7.3 Outside the page: layer triggers (`t2.py`)

```python
# CDP LayerTree: which triggers create a composited layer, and why
import json
from playwright.sync_api import sync_playwright
CASES={
 'none':'',
 'will-change:transform':'will-change:transform',
 'will-change:opacity':'will-change:opacity',
 'will-change:left':'will-change:left',
 'transform:translateZ(0)':'transform:translateZ(0)',
 'transform:translateX(10px)':'transform:translateX(10px)',
 'opacity:.5':'opacity:.5',
 'filter:blur(2px)':'filter:blur(2px)',
 'position:fixed':'position:fixed;top:0;left:300px',
 'overflow:auto (scrollable)':'overflow:auto;height:50px',
 'backface-visibility:hidden':'backface-visibility:hidden',
 'contain:paint':'contain:paint',
 'mix-blend-mode:multiply':'mix-blend-mode:multiply',
 'backdrop-filter:blur(2px)':'backdrop-filter:blur(2px)',
 'animation transform (running)':'animation:a 10s linear infinite',
 'animation left (running)':'animation:b 10s linear infinite',
 'position:sticky':'position:sticky;top:0',
}
KF='@keyframes a{to{transform:translateX(100px)}}@keyframes b{to{left:100px}}'
def page(css): return f"<style>{KF} body{{margin:0;height:3000px}} #t{{width:100px;height:100px;background:#c33;position:relative;{css}}}</style><div style='height:20px'>top</div><div id=t><div style='height:300px'>x</div></div><div style='height:20px'>after</div>"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,css in CASES.items():
        pg=b.new_page(viewport={'width':800,'height':600}); pg.set_content(page(css)); pg.wait_for_timeout(400)
        s=pg.context.new_cdp_session(pg); got=[]
        s.on('LayerTree.layerTreeDidChange',lambda e:got.append(e))
        s.send('DOM.enable'); s.send('LayerTree.enable'); pg.wait_for_timeout(600)
        pg.evaluate("document.body.style.background='#fff'"); pg.wait_for_timeout(400)
        layers=got[-1].get('layers',[]) if got else []
        doc=s.send('DOM.getDocument'); nid=s.send('DOM.querySelector',{'nodeId':doc['root']['nodeId'],'selector':'#t'})['nodeId']
        bn=s.send('DOM.describeNode',{'nodeId':nid})['node']['backendNodeId']
        mine=[l for l in layers if l.get('backendNodeId')==bn]
        reasons=[]
        for l in mine:
            try: reasons.append(s.send('LayerTree.compositingReasons',{'layerId':l['layerId']}).get('compositingReasonIds'))
            except Exception as e: reasons.append(str(e)[:60])
        print(f"{name:34s} layers={len(layers):2d} own={len(mine)} reasons={reasons}")
        pg.close()
    b.close()
```

### 7.4 Outside the page: forced layout and containment timings (`t3.py`)

```python
import statistics as st
from playwright.sync_api import sync_playwright
N=3000
def med(pg,js,reps=21):
    xs=[]
    for i in range(reps):
        xs.append(pg.evaluate("(()=>{const t0=performance.now();"+js+";document.body.offsetHeight;return performance.now()-t0})()")); pg.wait_for_timeout(30)
    return round(st.median(xs[1:]),2)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':800,'height':600})
    items=''.join(f'<div class=i style="padding:4px"><p>item {i} lorem ipsum dolor sit amet consectetur</p></div>' for i in range(N))
    pg.set_content(f"<style>body{{margin:0;font:14px Arial}}.i{{width:300px}}</style><div id=r>{items}</div>")
    pg.wait_for_timeout(300)
    print('write+read per item (thrash):',med(pg,"const e=document.querySelectorAll('.i');for(const x of e){x.style.width=(300+Math.random()*50|0)+'px';x.offsetHeight}",11))
    print('all writes then one read   :',med(pg,"const e=document.querySelectorAll('.i');for(const x of e){x.style.width=(300+Math.random()*50|0)+'px'}",11))
    print('read all then write all    :',med(pg,"const e=document.querySelectorAll('.i');const h=[...e].map(x=>x.offsetHeight);for(const x of e){x.style.width=(300+Math.random()*50|0)+'px'}",11))
    # containment scope: change one child's height inside one of 3000 siblings
    for name,css in [('no containment',''),('contain:layout',' .i{contain:layout}'),('contain:strict + fixed size',' .i{contain:strict;height:40px}'),('content-visibility:auto',' .i{content-visibility:auto;contain-intrinsic-size:auto 40px}')]:
        pg.set_content(f"<style>body{{margin:0;font:14px Arial}}.i{{width:300px}}{css}</style><div id=r>{items}</div>"); pg.wait_for_timeout(300)
        print(f'{name:30s} leaf text change:',med(pg,"document.querySelector('.i:nth-child(1500) p').textContent='changed '+Math.random()"),
              '| root width change:',med(pg,"document.getElementById('r').style.width=(500+Math.random()*50|0)+'px'"))
    b.close()
```

### 7.5 Outside the page: which animations survive a blocked main thread (`t4.py`)

```python
# Does the animation keep moving while the main thread is blocked? Screencast frames, red square x position.
import base64, io, time
from PIL import Image
from playwright.sync_api import sync_playwright
KF={'background-color':'@keyframes a{from{background-color:#e00}to{background-color:#00e}}','filter':'@keyframes a{from{filter:blur(0)}to{filter:blur(6px)}}','box-shadow':'@keyframes a{from{box-shadow:0 0 0 #000}to{box-shadow:0 0 30px #000}}','transform':'@keyframes a{from{transform:translateX(0)}to{transform:translateX(600px)}}',
    'left':'@keyframes a{from{left:0}to{left:600px}}',
    'opacity':'@keyframes a{from{opacity:1}to{opacity:.1}}',
    'margin-left':'@keyframes a{from{margin-left:0}to{margin-left:600px}}'}
def xpos(png):
    im=Image.open(io.BytesIO(png)).convert('RGB'); w,h=im.size; px=im.load()
    xs=[x for x in range(0,w,2) if px[x,50][0]>180 and px[x,50][1]<90]
    # opacity: report mean red-ness instead
    return (min(xs) if xs else -1, px[30,50])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,kf in KF.items():
        pg=b.new_page(viewport={'width':800,'height':200})
        pg.set_content(f"<style>{kf} body{{margin:0}} #m{{position:relative;width:60px;height:100px;background:#e00;animation:a 2s linear infinite}}</style><div id=m></div>")
        pg.wait_for_timeout(300)
        s=pg.context.new_cdp_session(pg); frames=[]; t0=[0]
        def on(e):
            frames.append((time.time(),base64.b64decode(e['data']))); s.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
        s.on('Page.screencastFrame',on)
        s.send('Page.startScreencast',{'format':'png','everyNthFrame':1})
        pg.wait_for_timeout(400)
        t_block=time.time()
        pg.evaluate("setTimeout(()=>{const e=performance.now()+1000;while(performance.now()<e);},0)")
        pg.wait_for_timeout(1500)
        s.send('Page.stopScreencast')
        inb=[xpos(f[1]) for f in frames if t_block+0.2<f[0]<t_block+0.9]
        print(f"{name:12s} frames during block window: {len(inb)} distinct positions: {len(set(inb))} sample: {inb[:3]} ... {inb[-2:]}")
        pg.close()
    b.close()
```

### 7.6 Outside the page: layer explosion (`t6.py`)

```python
# Layer count and a paint-trace sanity check: what does promoting everything do?
import json, collections, statistics as st
from playwright.sync_api import sync_playwright
N=300
def doc(extra):
    return f"<style>body{{margin:0}}.c{{width:80px;height:20px;background:#ccc;margin:2px;float:left;{extra}}}</style>"+"<div class=c>x</div>"*N+"<div style='clear:both;height:1px'></div>"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,extra in [('plain',''),('will-change:transform on every box','will-change:transform'),('translateZ(0) on every box','transform:translateZ(0)'),('will-change:opacity on every box','will-change:opacity'),('opacity:.9 on every box','opacity:.9')]:
        pg=b.new_page(viewport={'width':1000,'height':700}); pg.set_content(doc(extra)); pg.wait_for_timeout(500)
        s=pg.context.new_cdp_session(pg); got=[]
        s.on('LayerTree.layerTreeDidChange',lambda e:got.append(e))
        s.send('DOM.enable'); s.send('LayerTree.enable'); pg.evaluate("document.body.style.background='#fff'"); pg.wait_for_timeout(600)
        layers=got[-1]['layers'] if got else []
        px=sum(l['width']*l['height'] for l in layers)
        print(f"{name:36s} layers={len(layers):4d} summed layer area (px^2)={px:,}")
        pg.close()
    b.close()
```

---

## 8. Real-world applications

- **Drawers, modals, toasts, page transitions:** `transform` and `opacity` (and, measured, `background-color`) for movement and fade.
- **Long feeds:** `content-visibility: auto` with `contain-intrinsic-size` so off-screen items cost a placeholder.
- **Widgets in a big page:** `contain: content` so a change inside does not relayout the page.
- **Fixed headers inside animated wrappers:** a `transform` on a wrapper silently turns `fixed` into "fixed to the wrapper" (check 7).
- **Measurement loops** (virtual lists, masonry): read all, then write all.
- **Framework animation libraries** that write `style.left` per frame are main-thread work.

---

## 9. Alternatives and trade-offs

| Need | Option | Trade-off |
|---|---|---|
| Move an element | `transform: translate` | no layout; creates a stacking context and fixed containing block |
| | `left`/`top`/`margin` | simple; layout and paint per frame (measured) |
| Hint a coming animation | `will-change` on the element during the motion | layer cost; set and remove with script |
| | `transform: translateZ(0)` always | same layer cost, all the time, and it reads as a trick |
| Limit relayout | `contain: layout` | creates a containing block and stops margin collapse through the box |
| | `contain: content` | also clips painting |
| Skip off-screen work | `content-visibility: auto` | needs a size estimate or the scrollbar jumps |
| Resize | `width`/`height` animation | layout per frame; consider animating a transform and swapping at the end |

---

## 10. Common mistakes and misconceptions

1. **"`transform` runs on the GPU."** What was measured is that it is compositor-driven (survives a blocked main thread). GPU rasterisation was not measured.
2. **"Only `transform` and `opacity` are compositor-only."** Older advice; `background-color` also was in Chrome 153. `filter` and `box-shadow` were not.
3. **"`will-change` makes it faster."** It makes a layer and may create a stacking context and containing block; the speed-up depends on what moves.
4. **"`translateZ(0)` is free."** 304 layers for 300 boxes (4.5); memory not measured.
5. **"My fixed header is broken."** An ancestor with `transform`, `filter`, `will-change: transform` or `contain: paint/layout` is its containing block (check 7).
6. **"Reading `offsetHeight` is cheap."** After a write it forces layout; in a loop it was 265 times slower here.
7. **"A transform does not affect anything else."** It extends scrollable overflow in the positive direction.
8. **"`opacity` creates no stacking context at 1."** True at exactly 1; any lower value does (check 8).
9. **"`will-change` on everything."** Layers per element.

---

## 11. Debugging techniques

- **Which stages ran?** Record a trace (Lesson 49) and count Layout, Paint, Commit, or use `Performance` and look for purple (layout) and green (paint).
- **Is it compositor-driven?** Block the main thread for a second and look: does it keep moving? (the test in 7.5).
- **Why a layer?** The Layers panel shows the compositing reason (Lesson 49); labels are Chrome's.
- **Why is `fixed` not fixed?** Run `containingBlockTraps(document)`.
- **Why is the loop slow?** Look for reads of `offsetHeight`, `getBoundingClientRect()` or `getComputedStyle` between writes.
- **Which of my animations move layout?** `animationCostReport(css)`.

---

## 12. Best practices

- Animate `transform`, `opacity` for movement and fade; check any other property with the 7.5 test before relying on it (judgment, supported by 4.4).
- Apply `will-change` just before and remove it just after, on few elements (judgment, Reported).
- Do not promote with `translateZ(0)` out of habit.
- Put `contain: content` on independent widgets and `content-visibility: auto` with a size estimate on long off-screen lists.
- Group DOM reads, then writes.
- Prefer a transform on an inner element when an ancestor must keep `position: fixed` descendants fixed.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in Chrome 153 (E3, E4, E5 and E7 from the outside probes).

**E1.** `transform: translateY(30px)` on the first box: what do its `offsetTop`, its `getBoundingClientRect().top` and the second box's position do?
<details markdown="1"><summary>Answer</summary>`offsetTop` stays 0, the rect top is 30, the second box stays at 50 (check 1).</details>

**E2.** `margin-top: 30px` instead?
<details markdown="1"><summary>Answer</summary>The second box moves to 80 (check 2).</details>

**E3.** Which of `transform`, `opacity`, `background-color`, `filter`, `left` keep animating for a second while the main thread is blocked?
<details markdown="1"><summary>Answer</summary>`transform`, `opacity`, `background-color` (4.4).</details>

**E4.** Per frame, which stages does a `left` animation make the main thread run that a `transform` animation does not?
<details markdown="1"><summary>Answer</summary>Style recalculation, layout, pre-paint, paint and commit (4.3).</details>

**E5.** A static `transform: translateX(10px)`, `opacity: .5` and `will-change: transform`: which has its own layer?
<details markdown="1"><summary>Answer</summary>Only `will-change: transform` (4.5).</details>

**E6.** Which of these makes a `position: fixed` child position against the parent: `will-change: opacity`, `will-change: transform`, `filter: blur(0)`, `opacity: .99`, `contain: paint`?
<details markdown="1"><summary>Answer</summary>`will-change: transform`, `filter`, `contain: paint` (check 7).</details>

**E7.** 3,000 elements: write and read each in turn, or write all then read once?
<details markdown="1"><summary>Answer</summary>About 4,989 ms against 18.8 ms (4.8).</details>

**E8.** `contain: size` on an empty-sized wrapper with a 100px child: how tall is it, and with `contain-intrinsic-size: auto 70px`?
<details markdown="1"><summary>Answer</summary>0 and 70 (check 11).</details>

**E9 (audit).** What does `containingBlockTraps` report for a fixed child inside `<div style="filter:blur(0)">`?
<details markdown="1"><summary>Answer</summary>One entry naming the child, the `div` as the trap and `filter` as the reason (check 21).</details>

**E10 (design).** A slide-in drawer is `position: fixed` and its header is inside a wrapper you animate with `transform`. The header should stay fixed. What do you change, and what do you measure first?
<details markdown="1"><summary>Suggested answer (judgment)</summary>Move the `transform` to an element that does not contain the fixed header, or animate the drawer itself. Then run `containingBlockTraps` and block the main thread for a second to see whether the motion survives. Do not claim a frame rate from this lesson.</details>

*Not confirmed:* none of these are marked completed in the roadmap until you say so.

---

## 14. Active recall (without looking)

1. Which stages come after style, and which can a compositor-driven change skip?
2. Does `transform` move a layout box? What does it change instead?
3. What makes a change "compositor-driven", and how do you test it?
4. Which properties were compositor-driven in Chrome 153?
5. What creates a composited layer, and what does it cost?
6. What do `will-change: transform` and `transform` share besides performance?
7. What does each of `contain: paint`, `size`, `layout` do?
8. Why is write-read-write-read slow, and what is the fix?

---

## 15. Interview preparation

1. *Why animate transform instead of left?* `left` needs style, layout, paint and commit each frame and stops when the main thread is busy; `transform` is applied by the compositor (measured).
2. *What does `will-change` do?* A hint that can create a layer, and a stacking context and containing block as the named property would; it does not speed anything up by itself.
3. *Why did my fixed header move?* An ancestor with transform, filter, perspective, will-change of those, or contain layout/paint is its containing block.
4. *What is layout thrash?* Interleaved layout reads and style writes forcing a layout each time.
5. *What does `content-visibility: auto` do?* Skips rendering work for off-screen content and uses the intrinsic-size placeholder.
6. *Is `translateZ(0)` a good idea?* Only as a hint for something about to move; it makes a layer for every use.
7. *What did you not measure?* GPU rasterisation, memory, other browsers, script-driven animation (judgment).

---

## 16. Key takeaways

- A change pays for the stages it reaches; layout boxes move with sizes, margins, offsets, fonts; transforms apply after layout.
- Compositor-driven means it keeps moving with the main thread blocked: `transform`, `opacity`, `background-color` in Chrome 153; not `left`, `margin-left`, `filter`, `box-shadow`.
- Layers come from hints, active compositor animations, fixed and sticky, scrolling and a few features; 300 hints made 304 layers.
- `will-change` shares stacking and containing-block side effects with the property it names.
- `contain` and `content-visibility` cut work and change layout rules (clipping, containing blocks, margin collapse, placeholder size).
- Group reads and writes: 4,989 ms against 18.8 ms here.
- Do not read this as a GPU lesson: the GPU was not measured.

---

## 17. References

- Chrome: [RenderingNG architecture](https://developer.chrome.com/docs/chromium/renderingng-architecture), [RenderingNG key data structures](https://developer.chrome.com/docs/chromium/renderingng-data-structures), [BlinkNG](https://developer.chrome.com/docs/chromium/blinkng).
- Guides: [web.dev: stick to compositor-only properties and manage layer count](https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count), [MDN: `will-change`](https://developer.mozilla.org/en-US/docs/Web/CSS/Will-change), [MDN: `contain`](https://developer.mozilla.org/docs/Web/CSS/contain), [MDN: using CSS containment](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Using).
- Specifications: [CSS Will Change](https://drafts.csswg.org/css-will-change), [CSS Containment Level 2](https://www.w3.org/TR/css-contain-2).
- In this course: [Lesson 19](19_positioning.md), [Lesson 20](20_stacking_contexts.md), [Lesson 36](36_transforms_transitions.md), [Lesson 37](37_keyframes_motion.md), [Lesson 47](47_parsing_dom_cssom_style.md).

*Say `next` for Lesson 49 — Rendering Internals in DevTools.*
{% endraw %}
