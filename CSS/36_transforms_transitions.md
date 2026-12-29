---
layout: default
title: "Lesson 36 — Transforms and Transitions"
---
# Lesson 36 — Transforms and Transitions

> Module 13 — Motion · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Review R05](R05_review_architecture.md) · Next: Lesson 37 — Keyframe Animations and Motion Design *(say `next`)*

**Prerequisites:** [Lesson 20](20_stacking_contexts.md) (transforms create stacking contexts), [Lesson 19](19_positioning.md) (containing blocks), [Lesson 35](35_property_tokens_theming.md) (animating registered properties), [Lesson 29](29_media_queries.md) (`prefers-reduced-motion`).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getBoundingClientRect()`, `getComputedStyle()` and the Web Animations API (animations are paused and sampled at fixed times, so no result depends on frame timing, except check 17, which uses short real durations and a 600 ms wait). The playground in section 7 is one page with a **self-checking console script**: it passes 18/18 (I ran it four times), and thirteen deliberate edits (a swapped function order, a removed origin, removed `preserve-3d`, a changed easing, `transition: all`, a matched list turned mismatched, a removed `allow-discrete`, a removed `display:none`, an added second transition, a layout property in the transition, an equalised overflow test, a removed transform on an ancestor, a removed perspective, and a removed `backface-visibility`) each make a check fail. Only Chrome was measured; support for other browsers comes from the sources cited, and for `allow-discrete` and `interpolate-size` I did not research support at all.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L20)* Does `transform: none` create a stacking context? Does `transform: translate(0)`?
2. *(L19)* What happens to a `position: fixed` child of a transformed element?
3. *(L35)* Why can a registered `<angle>` variable be transitioned and an unregistered one not?
4. *(L29)* Which media feature lets you reduce motion for users who ask?
5. *(L20)* Which other properties create a stacking context, besides `transform`?
6. *(L17)* Does `box-shadow` affect layout?

(Answers: 1. `none` does not; any other value, including `translate(0)`, does · 2. it is positioned relative to the transformed element, not the viewport (measured again below) · 3. a registered property has a type the browser can interpolate; an unregistered one is text and flips · 4. `prefers-reduced-motion` · 5. `opacity < 1`, `filter`, `perspective`, `isolation: isolate`, `will-change` of those, and more (L20) · 6. no, like a transform it changes only painting.)

---

## 1. Learning objectives

After this lesson you can:

1. Predict where a transformed box is painted, and what stays where it was (layout, `offsetWidth`, siblings, scrollable overflow).
2. Compute the effect of function order, `transform-origin`, percentages and the individual `translate`, `rotate`, `scale` properties.
3. Explain which elements can be transformed and what a transform does to containing blocks and stacking.
4. Use `perspective`, `perspective()`, `perspective-origin`, `transform-style: preserve-3d` and `backface-visibility`, and say what flattens a 3D scene.
5. Write transitions with property lists, durations, delays and easing functions, and predict the value at a given time.
6. Predict when a transition starts, what it starts from, and when it is reversed, cancelled or not started at all.
7. Predict how transform lists interpolate (matched or mismatched).
8. Audit a page's transitions with `motionReport()`.

---

## 2. Context and motivation

Motion is where CSS meets time. Transforms change how a box is painted without changing layout, and transitions interpolate a property between two computed values. Together they drive hover effects, menus, drawers, cards that flip and the "feel" of an interface. They are also a frequent source of bugs: a fixed child that stops being fixed, a z-index that stops working (L20), a transition that does not start, or one that turns the wrong way round.

For Angular, React and Next.js, the useful facts are small and concrete: a transition needs a before-change style, so newly inserted elements need extra work (L38 covers `@starting-style`); the individual transform properties allow independent transitions; and a 3D card flip needs `preserve-3d` on a parent that is not flattened.

---

## 3. Conceptual explanation (mental model)

**Mental model: a transform is a matrix applied to the painted box around an origin; a transition is a timeline created when a computed value changes between two style recalculations.**

1. **A transform is paint-time.** Layout computes the box as if there were no transform. The matrix then moves, scales or skews the painted result. Scrollable overflow follows the painted box (in one direction, section 4.1), and so did the hit tests in section 4.8.
2. **Functions apply right to left to the box, left to right to the coordinate system.** `translate(100px) rotate(90deg)` first moves the origin, then rotates around it; the reverse order gives a different place.
3. **A transition is a reaction to a change.** The browser compares the computed value *before* the style change with the one *after*. If they are different and interpolable, and the element had a before-change style, it creates a transition animation.
4. **Everything else is easing and bookkeeping**: the timing function shapes progress, lists repeat, interruptions reverse or cancel.

---

## 4. Technical explanation

### 4.1 A transform moves paint, not layout

A `100×50` box with `transform: translate(30px, 20px) scale(2)`, followed by a sibling:

| Measure | Result |
|---|---|
| `getBoundingClientRect()` | `[-20, -5, 200, 100]` (left, top, width, height) |
| `offsetWidth`, `offsetLeft` | `100`, `0` (layout unchanged) |
| next sibling | stays at `y = 50` |

Scrollable overflow follows the painted box in one direction only:

| Case | `scrollWidth` |
|---|---|
| child `translate(200px, 0)` in a 100px scroll container | **250** |
| child `translate(-200px, 0)` | **100**, `scrollLeft` 0 (content that moves left/up cannot be scrolled to) |

### 4.2 Function order, computed values, percentages

```css
.a { transform: translate(100px) rotate(90deg); }   /* center (210,110) for a 20px box at (100,100) */
.b { transform: rotate(90deg) translate(100px); }   /* center (110,210) */
```

| Case | Result |
|---|---|
| `translate(100px) rotate(90deg)` | centre `(210, 110)` |
| `rotate(90deg) translate(100px)` | centre `(110, 210)`: the translate follows the rotated axis |
| computed `rotate(90deg)` | `matrix(0, 1, -1, 0, 0, 0)` |
| `translateX(50%)` on a 200px-wide box | `matrix(1, 0, 0, 1, 100, 0)`: a percentage refers to the **element's own box** |
| `rotateX(45deg)` | a `matrix3d(1, 0, 0, 0, 0, 0.707107, 0.707107, 0, …)` |

`getComputedStyle().transform` is always `none` or a matrix, never the functions you wrote.

### 4.3 `transform-origin`

For a `100×50` box with `rotate(90deg)`:

| `transform-origin` | Computed | Painted box `[left, top, width, height]` |
|---|---|---|
| default | `50px 25px` | `[25, -25, 50, 100]` |
| `top left` | `0px 0px` | `[-50, 0, 50, 100]` |

For `scale(2)` on a `100×50` box at `(100,100)`: origin `0 0` → `[100, 100, 200, 100]` (grows right and down); origin `100% 100%` → `[0, 50, 200, 100]` (grows left and up).

### 4.4 Which elements are transformed

| Case | Result |
|---|---|
| `<span style="transform: translateX(50px)">` (non-replaced inline) | stays at x = 0; the computed value is still a matrix, but it has no effect |
| the same span with `display: inline-block` | painted at x = 50 |

### 4.5 Individual transform properties

`translate`, `rotate` and `scale` apply as separate properties:

| Case | Result |
|---|---|
| `scale: 2; transform: scale(3)` on a 100px box | **600px** wide (2 × 3 = 6) |
| computed `transform` for the same | `matrix(3, 0, 0, 3, 0, 0)`; the individual `scale` is `2` and is **not** inside the matrix |
| `rotate: 90deg; translate: 100px` and the reverse declaration order | the same centre `(210, 110)`: the order is fixed (translate, rotate, scale, then `transform`) |
| `translate: 100px; transform: rotate(90deg)` | `(210, 110)` |

Because they are independent, a hover rule can change only `scale` without repeating the rest of a long `transform` list, and each can have its own transition (section 4.12).

### 4.6 Containing block and stacking (recap of L19–L20, measured again)

A `position: fixed` child with `left: 10px; top: 10px` inside an ancestor with `transform: translate(0)` was 10px from the **ancestor**; with no transformed ancestor it was 10px from the viewport.

### 4.7 3D: perspective

| Case (a 100×100 box, `rotateY(45deg)`) | Painted width × height |
|---|---|
| no perspective | `70.71 × 100` |
| `transform: perspective(200px) rotateY(45deg)` | `72.99 × 121.47` |
| `perspective: 200px` on the **parent** | `72.99` wide (and 139.72 tall: the vanishing point is the parent's centre) |
| `perspective: 200px` on a **grandparent** | `70.71 × 100`: no effect on a grandchild |
| `perspective-origin: 0 0` on the parent | `18.25` wide × `121.47` tall, left edge at 139.26 |

`perspective` affects only **direct** children (unless `preserve-3d` extends it). The `perspective()` function affects only the element it is in.

### 4.8 `preserve-3d`, flattening and `backface-visibility`

Two siblings at the same place, `k1` with `translateZ(50px)` first in the DOM, `k2` later. Which one is hit at their shared point?

| Parent | Result |
|---|---|
| default (`flat`) | **k2**: DOM order |
| `transform-style: preserve-3d` | **k1**: depth sorting |
| `preserve-3d` + `overflow: hidden` | **k2**: flattened (computed `transform-style` still reads `preserve-3d`) |
| `preserve-3d` + `opacity: .99` | **k2**: flattened |

Other flattening properties exist in the specification (for example `filter`, `clip-path`); I measured only `overflow` and `opacity`.

| Case (a box turned 180° about Y over another) | Hit-tested element |
|---|---|
| default | the turned box |
| `backface-visibility: hidden` | the box **underneath** |

### 4.9 Transition syntax

```css
.chip { transition: transform 200ms ease-out, background-color 200ms 50ms; }
```

| Case | Result |
|---|---|
| `transition: opacity .3s ease-in .1s` | property `opacity`, duration `0.3s`, delay `0.1s`, easing `ease-in` (the first time is the duration, the second the delay) |
| `transition-property: left, top, opacity; transition-duration: 1s, 2s` | left 1000 ms, top 2000 ms, **opacity 1000 ms**: a short list repeats |
| `transition: all 1s` and changes to `left`, `top`, `opacity`, `color` | four transitions (`all` includes everything animatable) |

### 4.10 Easing

Value of `left: 0 → 100px` over 1 s at 250 ms and 500 ms (Chrome, paused animation, rounded to 0.01):

| Easing | 250 ms | 500 ms |
|---|---|---|
| `linear` | 25 | 50 |
| `ease` | 40.85 | 80.24 |
| `ease-in` | 9.35 | 31.54 |
| `ease-out` | 37.81 | 68.46 |
| `ease-in-out` | 12.92 | 50 |
| `steps(4)` | 25 | 50 |
| `cubic-bezier(.5, -1, .5, 2)` | **-18.23** (overshoots backwards) | 50 |
| `linear(0, 1.2, 1)` | 60 | **120** (overshoots past 100) |

The timing function shapes progress across the whole transition (not per keyframe, as in L37's animations).

### 4.11 When a transition starts

| Case | Result |
|---|---|
| a new element created and given a new `left` right away | **no transition** (no before-change style) |
| `left: 50px` then `left: 100px` in the same task, from `0` | **one** transition, from `0px` to `100px`; `50px` is never shown |
| `transition: left 1s linear -500ms` | starts at `50` (negative delay skips ahead) |
| `height: auto → 100px` | **no transition** (`auto` is not interpolable) |
| `height: 20px → 100px` | one transition |
| `interpolate-size: allow-keywords`, `height: 0 → auto` | one transition; **50px** at the midpoint of a 100px content |
| `display: none → block` with `allow-discrete` | **no transition** (the element had no rendering before) |
| `display: block → none` with `allow-discrete` | a transition; `display` is still `block` at 999 ms of 1000 |
| the same without `allow-discrete` | no transition |

Support for `transition-behavior: allow-discrete` and `interpolate-size` was not researched; I measured Chrome only. The Transitions Level 2 specification describes discrete transitions flipping at 50% progress, and Chrome kept `display: block` until the end for `block → none`; I measured the second only.

### 4.12 Interrupting, reversing, cancelling

| Case | Result |
|---|---|
| reversing `left: 0 → 100` at 400 ms of 1000 ms | a new transition of **400 ms**, from `40px` to `0px` (a reverse takes only as long as the way back) |
| `display: none` during a transition | `transitioncancel`, no `transitionend` |
| setting `transition: none` during a transition | `transitioncancel` as well |
| two properties (`left` 60 ms, `top` 120 ms) | `transitionrun` and `transitionstart` for both, then `transitionend` for `left`, then for `top` |

I did not rely on the *order* of `run` events between properties; Chrome emitted `top` before `left` in my first exploration.

With individual properties: `transition: rotate 1s` and changes to both `rotate` and `translate` gave **one** transition (`rotate`); `translate` jumped. `transition: scale 1s linear, transform 2s linear` gave two independent transitions.

### 4.13 Interpolating transform lists

At the midpoint of a 1 s transition:

| From → to | Midpoint | Reading |
|---|---|---|
| `translateX(0) rotate(0)` → `translateX(100px) rotate(90deg)` | `matrix(0.707107, 0.707107, -0.707107, 0.707107, 50, 0)` | per function: 50px and 45° |
| `rotate(0)` → `rotate(360deg)` | `matrix(-1, 0, 0, -1, 0, 0)` | passes 180°: a full turn |
| `none` → `rotate(360deg)` | the same | `none` behaves as an identity list |
| `rotate(0)` → `rotate(270deg)` | 135° | 270° is not shortened to -90° |
| `translateX(0) rotate(0)` → `rotate(360deg)` (types differ at the first position) | `matrix(1, 0, 0, 1, 0, 0)` | goes through a **matrix**; a 360° turn collapses to identity and does not spin |

Rule: lists with the same function types in the same order interpolate per function and can turn more than 180°; otherwise they interpolate as matrices and take the shortest path.

During a `scale(2)` transition at the midpoint: painted width `150`, `offsetWidth` `100`, computed matrix `matrix(1.5, 0, 0, 1.5, 0, 0)`.

### 4.14 Support status

| Feature | Status (reported) |
|---|---|
| `transform`, `transition-timing-function` | Baseline Widely available; available across browsers since September 2015 (MDN) |
| 3D transforms | Baseline Widely available since 2024-09-14 (web-features explorer) |
| Individual `translate`, `rotate`, `scale` | shipped in Chrome 104 (web.dev); web.dev says it is available in all three engines; I did not retrieve the explorer's Baseline label |
| `linear()` easing | Baseline Newly available since 2023-12-11; the explorer expected Widely available on 2026-06-11, which has passed, and I did not find a page showing the updated label |
| `transition-behavior`, `allow-discrete` | specified in CSS Transitions Level 2; support not researched |

### 4.15 Source classification

| Claim | Class | Basis |
|---|---|---|
| Layout vs paint, scrollable overflow, order, origin, matrices, percentages | Standard | measured |
| Which elements can be transformed | Standard | measured (inline vs inline-block) |
| Individual properties and their fixed order | Standard | measured; order also stated by MDN |
| Perspective forms and their reach; `preserve-3d` sorting and flattening; backface | Standard | measured (only `overflow` and `opacity` for flattening) |
| Transition syntax, repetition, easing values, start conditions, reversal, cancellation, list interpolation | Standard | measured |
| Event order between properties | **Implementation behaviour, not relied on** | observed once |
| `allow-discrete` and `interpolate-size` behaviour | Implementation behaviour | Chrome 153 only; support not researched |
| Support dates | Reported | MDN, web-features explorer, web.dev; fetched today |
| Which properties are cheap to animate (compositor, layout, paint); `will-change` | **Not measured** | |
| Easing choices, durations, motion design taste | **Engineering judgment** | |

---

## 5. Syntax and examples

**Hover lift with independent properties**

```css
.card { transition: translate .2s ease-out, scale .2s ease-out, box-shadow .2s; }
.card:hover { translate: 0 -4px; scale: 1.02; box-shadow: 0 6px 16px #0003; }
```

**A 3D card flip**

```css
.scene { perspective: 800px; }
.card  { transform-style: preserve-3d; transition: transform .6s; }
.card:hover { transform: rotateY(180deg); }
.face  { position: absolute; inset: 0; backface-visibility: hidden; }
.back  { transform: rotateY(180deg); }
/* no overflow:hidden or opacity<1 on .card: either flattens the scene (measured) */
```

**An easing with overshoot**

```css
.pop { transition: scale .4s cubic-bezier(.3, 1.6, .5, 1); }   /* y above 1 overshoots */
.bounce { transition-timing-function: linear(0, 1.2, 0.95, 1); }
```

**Height to `auto` (Chrome measured; check support first)**

```css
.panel { interpolate-size: allow-keywords; height: 0; overflow: hidden; transition: height .3s; }
.panel.open { height: auto; }
```

**Respect users who ask for less motion (L29, expanded in L37)**

```css
@media (prefers-reduced-motion: reduce) { .card { transition: none; } }
```

---

## 6. Step-by-step behavior: a hover transition

For `.chip { transition: transform .2s ease-out } .chip:hover { transform: translateY(-2px) }`:

1. The pointer enters; the browser recalculates style. The *before-change* value is `none`, the *after-change* value is `translateY(-2px)`.
2. They differ, `transform` is listed in `transition-property`, and the element had a before-change style, so a transition is created.
3. Each frame, the progress is the elapsed time divided by 200 ms, passed through `ease-out`; the lists `none` and `translateY(-2px)` interpolate as an identity list and a function list.
4. The matrix changes on each frame; layout is untouched (section 4.1), so the chip moves and its neighbours do not.
5. If the pointer leaves at 80 ms, the value goes back to `none`: a reverse transition is created from the current value with a shortened duration (section 4.12).
6. At the end the browser dispatches `transitionend`; if the element were removed or hidden before, it would dispatch `transitioncancel`.

---

## 7. Visual demonstration: the playground and the motion audit

Save as `transforms-playground.html` and open it. It prints PASS/FAIL per check and `18 / 18` at the end. Hover the chip at the top: it is the page's own transition, which `motionReport()` finds. Run `motionReport()` in the console: it lists every `transition` declared in the stylesheets, flags `all` and layout properties (width, height, top, left, margin, padding) and the number of animations running. In my run it found one rule and no warnings.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L36 transforms and transitions playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  /* A small control that uses a transition, so motionReport() has something real to report. */
  .chip { display: inline-block; padding: 4px 10px; border: 1px solid #357; border-radius: 12px; background: #fff;
    transition: transform 0.2s ease-out, background-color 0.2s; }
  .chip:hover { transform: translateY(-2px); background-color: #eef; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p><span class="chip">hover me</span></p>
<div id="lab" style="position: fixed; left: 0; top: 0; width: 0; height: 0; z-index: 2147483647; opacity: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok);
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  // One scenario = one shadow root at the viewport origin, removed afterwards (so hit tests never see two at once).
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(x => Math.round(x * 100) / 100); };
  const C = (e) => { const r = e.getBoundingClientRect(); return [Math.round((r.left + r.width / 2) * 100) / 100, Math.round((r.top + r.height / 2) * 100) / 100]; };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const near = (a, b, t = 0.05) => Math.abs(a - b) <= t;
  const cs = (e) => getComputedStyle(e);

  // 1. A transform moves paint, not layout
  const c1 = scene('', '<div id=a style="width:100px;height:50px;transform:translate(30px,20px) scale(2)"></div><div id=b style="height:10px"></div>',
    (r, $) => [R($('a')), R($('b')), $('a').offsetWidth, $('a').offsetLeft]);
  check('1 translate(30,20) scale(2) on a 100x50 box: paint box [-20,-5,200,100]; offsetWidth, offsetLeft and the sibling do not move',
    eq(c1[0], [-20, -5, 200, 100]) && eq(c1[1], [0, 50, c1[1][2], 10]) && c1[2] === 100 && c1[3] === 0, JSON.stringify(c1));

  // 2. It does extend scrollable overflow to the right/bottom, but not to the left/top
  const o = (dx) => scene('', `<div id=s style="width:100px;height:100px;overflow:auto"><div style="width:50px;height:50px;transform:translate(${dx}px,0)"></div></div>`, (r, $) => [$('s').scrollWidth, $('s').scrollLeft]);
  const o1 = o(200), o2 = o(-200);
  check('2 translate(200px) makes scrollWidth 250; translate(-200px) leaves it 100 and scrollLeft 0', o1[0] === 250 && o2[0] === 100 && o2[1] === 0, [o1, o2]);

  // 3. Order of functions matters
  const f = (t) => scene('', `<div id=a style="position:absolute;left:100px;top:100px;width:20px;height:20px;transform:${t}"></div>`, (r, $) => C($('a')));
  const f1 = f('translate(100px) rotate(90deg)'), f2 = f('rotate(90deg) translate(100px)');
  check('3 translate then rotate lands at (210,110); rotate then translate at (110,210)', eq(f1, [210, 110]) && eq(f2, [110, 210]), [f1, f2]);

  // 4. Computed values are matrices; percentages refer to the element's own box
  const m = (css, w = 20) => scene('', `<div id=a style="width:${w}px;height:20px;transform:${css}"></div>`, (r, $) => cs($('a')).transform);
  const m1 = m('rotate(90deg)'), m2 = m('translateX(50%)', 200), m3 = m('rotateX(45deg)');
  check('4 rotate(90deg) → matrix(0,1,-1,0,0,0); translateX(50%) of 200px → 100px; rotateX gives a matrix3d',
    m1 === 'matrix(0, 1, -1, 0, 0, 0)' && m2 === 'matrix(1, 0, 0, 1, 100, 0)' && m3.startsWith('matrix3d(1, 0, 0, 0, 0, 0.707107, 0.707107, 0'), [m1, m2, m3.slice(0, 40)]);

  // 5. transform-origin
  const g = (css) => scene('', `<div id=a style="position:absolute;left:100px;top:100px;width:100px;height:50px;${css}"></div>`, (r, $) => [R($('a')), cs($('a')).transformOrigin]);
  const g1 = scene('', '<div id=a style="width:100px;height:50px;transform:rotate(90deg)"></div>', (r, $) => [R($('a')), cs($('a')).transformOrigin]);
  const g2 = scene('', '<div id=a style="width:100px;height:50px;transform-origin:top left;transform:rotate(90deg)"></div>', (r, $) => [R($('a')), cs($('a')).transformOrigin]);
  const g3 = g('transform-origin:0 0;transform:scale(2)'), g4 = g('transform-origin:100% 100%;transform:scale(2)');
  check('5 rotate(90deg) on 100x50: centre origin → [25,-25,50,100]; top left → [-50,0,50,100]; scale(2) from 0 0 and 100% 100% grow right/down and left/up',
    eq(g1, [[25, -25, 50, 100], '50px 25px']) && eq(g2, [[-50, 0, 50, 100], '0px 0px']) && eq(g3[0], [100, 100, 200, 100]) && eq(g4[0], [0, 50, 200, 100]), [g1[0], g2[0], g3[0], g4[0]]);

  // 6. Which elements can be transformed
  const t6 = scene('', '<span id=a style="transform:translateX(50px)">x</span>', (r, $) => [R($('a'))[0], cs($('a')).transform]);
  const t6b = scene('', '<span id=a style="display:inline-block;transform:translateX(50px)">x</span>', (r, $) => R($('a'))[0]);
  check('6 a non-replaced inline span stays at x=0 although its computed transform is matrix(1,0,0,1,50,0); the same span as inline-block is at x=50',
    t6[0] === 0 && t6[1] === 'matrix(1, 0, 0, 1, 50, 0)' && t6b === 50, JSON.stringify([t6, t6b]));

  // 7. Individual transform properties
  const i1 = scene('', '<div id=a style="width:100px;height:50px;scale:2;transform:scale(3)"></div>', (r, $) => [R($('a'))[2], cs($('a')).transform, cs($('a')).scale]);
  const i2 = scene('', '<div id=a style="position:absolute;left:100px;top:100px;width:20px;height:20px;rotate:90deg;translate:100px"></div>', (r, $) => C($('a')));
  const i3 = scene('', '<div id=a style="position:absolute;left:100px;top:100px;width:20px;height:20px;translate:100px;transform:rotate(90deg)"></div>', (r, $) => C($('a')));
  check('7 scale:2 with transform:scale(3) is 6x (600px); computed transform excludes the individual one; translate/rotate/scale apply in fixed order whatever the written order',
    i1[0] === 600 && i1[1] === 'matrix(3, 0, 0, 3, 0, 0)' && i1[2] === '2' && eq(i2, [210, 110]) && eq(i3, [210, 110]), [i1, i2, i3]);

  // 8. A transformed ancestor becomes the containing block of fixed descendants
  const x8 = scene('', '<div id=p style="margin:50px;width:100px;height:100px;transform:translate(0)"><div id=f style="position:fixed;left:10px;top:10px;width:10px;height:10px"></div></div><div id=q style="margin:50px;width:100px;height:100px"><div id=g style="position:fixed;left:10px;top:10px;width:10px;height:10px"></div></div>',
    (r, $) => [R($('f'))[0] - R($('p'))[0], R($('f'))[1] - R($('p'))[1], R($('g'))[0], R($('g'))[1]]);
  check('8 a fixed child is 10px from the transformed ancestor, and 10px from the viewport when no ancestor is transformed', eq(x8, [10, 10, 10, 10]), x8);

  // 9. Perspective: the function, the property on the parent, and the grandparent that does nothing
  const p9 = (t, wrap = '', close = '') => scene('', `${wrap}<div id=a style="margin:100px;width:100px;height:100px;transform:${t}"></div>${close}`, (r, $) => R($('a')));
  const q0 = p9('rotateY(45deg)'), q1 = p9('perspective(200px) rotateY(45deg)');
  const q2 = p9('rotateY(45deg)', '<div style="perspective:200px;width:300px;height:300px">', '</div>');
  const q3 = p9('rotateY(45deg)', '<div style="perspective:200px;width:300px;height:300px"><div>', '</div></div>');
  check('9 rotateY(45deg) on 100x100: width 70.71 without perspective; 72.99 x 121.47 with perspective(); the parent\'s perspective gives 72.99 wide; a grandparent\'s changes nothing',
    near(q0[2], 70.71) && near(q0[3], 100) && near(q1[2], 72.99) && near(q1[3], 121.47) && near(q2[2], 72.99) && q2[3] > 121 && near(q3[2], 70.71) && near(q3[3], 100), [q0.slice(2), q1.slice(2), q2.slice(2), q3.slice(2)]);

  // 10. preserve-3d depth sorting, and what flattens it
  const z = (st) => scene('.s{position:relative;width:200px;height:200px}.k{position:absolute;left:0;top:0;width:100px;height:100px}',
    `<div class=s id=s style="${st}"><div class=k id=k1 style="transform:translateZ(50px)"></div><div class=k id=k2></div></div>`, (r, $) => [r.elementFromPoint(50, 50).id, cs($('s')).transformStyle]);
  const z1 = z(''), z2 = z('transform-style:preserve-3d'), z3 = z('transform-style:preserve-3d;overflow:hidden'), z4 = z('transform-style:preserve-3d;opacity:.99');
  check('10 flat: the later sibling (k2) is on top; preserve-3d: the nearer one (k1); overflow:hidden or opacity:.99 flatten it again though the computed value stays preserve-3d',
    z1[0] === 'k2' && z2[0] === 'k1' && z3[0] === 'k2' && z4[0] === 'k2' && z3[1] === 'preserve-3d', [z1[0], z2[0], z3[0], z4[0]]);

  // 11. backface-visibility
  const bk = (st) => scene('', `<div id=under style="position:absolute;left:0;top:0;width:100px;height:100px"></div><div id=a style="position:absolute;left:0;top:0;width:100px;height:100px;${st}transform:rotateY(180deg)"></div>`, (r) => r.elementFromPoint(50, 50).id);
  const b1 = bk(''), b2 = bk('backface-visibility:hidden;');
  check('11 a box turned 180° about Y is still hit-tested (a); with backface-visibility:hidden the box underneath is hit', b1 === 'a' && b2 === 'under', [b1, b2]);

  // Transition helper: set the start state, force a style flush, change it, then read values from the paused animation.
  const tr = (css, prop, from, to, times = [250, 500], extra = '') => scene(`#a{position:absolute;${prop}:${from};${css}}`, `<div id=a style="${extra}"></div>`, (r, $) => {
    const a = $('a'); cs(a)[prop]; a.style[prop] = to; const x = a.getAnimations()[0]; x.pause();
    return times.map(ms => { x.currentTime = ms; return Math.round(parseFloat(cs(a)[prop]) * 100) / 100; });
  });
  // 12. Easing functions
  const e = Object.fromEntries(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'steps(4)', 'cubic-bezier(.5,-1,.5,2)', 'linear(0,1.2,1)'].map(k => [k, tr(`transition:left 1s ${k}`, 'left', '0px', '100px')]));
  const exp = { 'linear': [25, 50], 'ease': [40.85, 80.24], 'ease-in': [9.35, 31.54], 'ease-out': [37.81, 68.46], 'ease-in-out': [12.92, 50], 'steps(4)': [25, 50], 'cubic-bezier(.5,-1,.5,2)': [-18.23, 50], 'linear(0,1.2,1)': [60, 120] };
  check('12 value at 250 ms / 500 ms of a 1 s left:0→100px transition for eight easings (ease 40.85/80.24, ease-in 9.35/31.54, overshoots to 120 with linear(0,1.2,1))',
    Object.keys(exp).every(k => near(e[k][0], exp[k][0], 0.06) && near(e[k][1], exp[k][1], 0.06)), JSON.stringify(e).slice(0, 90));

  // 13. When a transition starts, and what it starts from
  const n1 = scene('', '<div id=h></div>', (r, $) => { const el = document.createElement('div'); el.style.cssText = 'position:absolute;left:0;transition:left 1s'; $('h').append(el); el.style.left = '100px'; return el.getAnimations().length; });
  const n2 = scene('#a{position:absolute;left:0;transition:left 1s}', '<div id=a></div>', (r, $) => { const a = $('a'); cs(a).left; a.style.left = '50px'; a.style.left = '100px'; const x = a.getAnimations(); return [x.length, x[0].effect.getKeyframes().map(k => k.left)]; });
  const n3 = scene('#a{position:absolute;left:0;transition:left 1s linear -500ms}', '<div id=a></div>', (r, $) => { const a = $('a'); cs(a).left; a.style.left = '100px'; return Math.round(parseFloat(cs(a).left)); });
  const n4 = scene('#a{height:auto;transition:height 1s}', '<div id=a>x</div>', (r, $) => { const a = $('a'); cs(a).height; a.style.height = '100px'; return a.getAnimations().length; });
  const n5 = scene('#a{height:20px;transition:height 1s}', '<div id=a>x</div>', (r, $) => { const a = $('a'); cs(a).height; a.style.height = '100px'; return a.getAnimations().length; });
  check('13 no transition on a new element or from auto; one 0→100px transition when 50px was set in between (50px is never shown); a -500ms delay starts at 50px',
    n1 === 0 && n2[0] === 1 && n2[1][0] === '0px' && n3 === 50 && n4 === 0 && n5 === 1, [n1, JSON.stringify(n2), n3, n4, n5]);

  // 14. Lists, shorthand and individual properties
  const s1 = scene('#a{transition:opacity .3s ease-in .1s}', '<div id=a></div>', (r, $) => { const c = cs($('a')); return [c.transitionProperty, c.transitionDuration, c.transitionDelay, c.transitionTimingFunction]; });
  const s2 = scene('#a{position:absolute;left:0;top:0;opacity:1;transition-property:left,top,opacity;transition-duration:1s,2s}', '<div id=a></div>', (r, $) => { const a = $('a'); cs(a).left; a.style.left = '9px'; a.style.top = '9px'; a.style.opacity = '.5'; return a.getAnimations().map(x => x.transitionProperty + ':' + x.effect.getTiming().duration).sort(); });
  const s3 = scene('#a{translate:0;rotate:0deg;transition:rotate 1s}', '<div id=a></div>', (r, $) => { const a = $('a'); cs(a).rotate; a.style.rotate = '90deg'; a.style.translate = '50px'; return [a.getAnimations().map(x => x.transitionProperty), cs(a).translate]; });
  const s4 = scene('#a{scale:1;transform:none;transition:scale 1s linear,transform 2s linear}', '<div id=a></div>', (r, $) => { const a = $('a'); cs(a).scale; a.style.scale = '3'; a.style.transform = 'translateX(100px)'; return a.getAnimations().map(x => x.transitionProperty + ':' + x.effect.getTiming().duration).sort(); });
  check('14 shorthand = property, duration, easing, delay; a short duration list repeats (left 1s, top 2s, opacity 1s); only the listed individual property transitions',
    eq(s1, ['opacity', '0.3s', '0.1s', 'ease-in']) && eq(s2, ['left:1000', 'opacity:1000', 'top:2000']) && eq(s3, [['rotate'], '50px']) && eq(s4, ['scale:1000', 'transform:2000']), [s1, s2, s3, s4].map(x => JSON.stringify(x)).join(' '));

  // 15. Interpolating transform lists
  const ti = (a, b) => scene(`#a{width:10px;height:10px;transform:${a};transition:transform 1s linear}`, '<div id=a></div>', (r, $) => { const el = $('a'); cs(el).transform; el.style.transform = b; const x = el.getAnimations()[0]; x.pause(); x.currentTime = 500; return cs(el).transform; });
  const w1 = ti('translateX(0) rotate(0)', 'translateX(100px) rotate(90deg)');
  const w2 = ti('rotate(0)', 'rotate(360deg)'), w3 = ti('none', 'rotate(360deg)'), w4 = ti('translateX(0) rotate(0)', 'rotate(360deg)'), w5 = ti('rotate(0)', 'rotate(270deg)');
  check('15 matched lists interpolate per function (rotate 0→360 passes 180°: matrix(-1,0,0,-1)); none behaves as identity; mismatched lists go through a matrix and do not turn (identity at the middle); 270° passes 135°',
    w1 === 'matrix(0.707107, 0.707107, -0.707107, 0.707107, 50, 0)' && w2 === 'matrix(-1, 0, 0, -1, 0, 0)' && w3 === w2 && w4 === 'matrix(1, 0, 0, 1, 0, 0)' && w5 === 'matrix(-0.707107, 0.707107, -0.707107, -0.707107, 0, 0)', [w1.slice(0, 30), w2, w4, w5.slice(0, 24)]);

  // 16. Reversing a transition halfway, display with allow-discrete, and keyword heights
  const rv = scene('#a{position:absolute;left:0;transition:left 1000ms linear}', '<div id=a></div>', (r, $) => { const a = $('a'); cs(a).left; a.style.left = '100px'; const x = a.getAnimations()[0]; x.pause(); x.currentTime = 400; a.style.left = '0px'; const y = a.getAnimations()[0]; return [Math.round(y.effect.getTiming().duration), y.effect.getKeyframes().map(k => k.left)]; });
  const dn = scene('#a{display:none;transition:display 1s allow-discrete}', '<div id=a></div>', (r, $) => { const a = $('a'); cs(a).display; a.style.display = 'block'; return a.getAnimations().length; });
  const db = scene('#a{display:block;transition:display 1s linear allow-discrete}', '<div id=a></div>', (r, $) => { const a = $('a'); cs(a).display; a.style.display = 'none'; const x = a.getAnimations()[0]; if (!x) return [0, cs(a).display]; x.pause(); x.currentTime = 999; return [a.getAnimations().length, cs(a).display]; });
  const is = scene('#a{interpolate-size:allow-keywords;height:0;overflow:hidden;transition:height 1s linear}', '<div id=a><div style="height:100px"></div></div>', (r, $) => { const a = $('a'); cs(a).height; a.style.height = 'auto'; const x = a.getAnimations()[0]; if (!x) return null; x.pause(); x.currentTime = 500; return cs(a).height; });
  check('16 reversing at 400 ms of 1000 ms starts a 400 ms transition from 40px; display none→block does not transition even with allow-discrete; block→none keeps display:block at 999 ms; interpolate-size lets height go 0→auto (50px at the middle)',
    rv[0] === 400 && near(parseFloat(rv[1][0]), 40, 0.5) && dn === 0 && db[0] === 1 && db[1] === 'block' && is === '50px', [rv, dn, db, is]);

  // 17. Events (timing-based, so short durations and a generous wait)
  const events = () => new Promise(res => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = '<style>#a,#b{position:absolute;left:0;top:0;width:10px;height:10px;transition:left 60ms,top 120ms}#b{transition:left 400ms}</style><div id=a></div><div id=b></div>';
    const a = root.getElementById('a'), b = root.getElementById('b'), L = [], K = [];
    for (const n of ['transitionrun', 'transitionstart', 'transitionend', 'transitioncancel']) { a.addEventListener(n, ev => L.push(n + ':' + ev.propertyName)); b.addEventListener(n, ev => K.push(n + ':' + ev.propertyName)); }
    cs(a).left; a.style.left = '50px'; a.style.top = '50px'; b.style.left = '50px';
    setTimeout(() => { b.style.display = 'none'; }, 30);
    setTimeout(() => { host.remove(); res([L, K]); }, 600);
  });

  (async () => {
    const [L, K] = await events();
    const ends = L.filter(x => x.startsWith('transitionend'));
    check('17 two transitions on one element: each gets run, start and end events (left ends before top); display:none during a transition gives transitioncancel and no end',
      L.filter(x => x.startsWith('transitionrun')).length === 2 && L.filter(x => x.startsWith('transitionstart')).length === 2 && eq(ends, ['transitionend:left', 'transitionend:top']) && eq(K, ['transitionrun:left', 'transitionstart:left', 'transitioncancel:left']), [L.join(' '), K.join(' ')]);

    // 18. The page audits its own motion (CSSOM)
    window.motionReport = () => {
      const found = [], walk = (rules) => { for (const r of rules) {
        if (r.style && r.style.transitionProperty) found.push({ selector: r.selectorText, properties: r.style.transitionProperty, transition: r.style.transition });
        if (r.cssRules) walk(r.cssRules); } };
      for (const s of document.styleSheets) { try { walk(s.cssRules); } catch (e) {} }
      const layout = /\b(width|height|top|left|right|bottom|margin|padding)\b/;
      return { transitions: found, usingAll: found.filter(f => /\ball\b/.test(f.properties)).length,
        layoutProps: found.filter(f => layout.test(f.properties)).map(f => f.selector), running: document.getAnimations().length,
        note: 'Static scan of stylesheet rules only; which properties are expensive to animate is not measured here.' };
    };
    const rep = window.motionReport();
    check('18 motionReport(): finds this page\'s one transition rule (.chip), no transition: all, no layout properties',
      rep.transitions.length === 1 && rep.usingAll === 0 && rep.layoutProps.length === 0 && rep.transitions[0].selector === '.chip', [rep.transitions.length, rep.usingAll, rep.layoutProps.length]);

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
    console.log(rep);
  })();
</script>
```

How to use it: swap the order of two functions and watch check 3 fail; set the chip's transition to `all` and watch check 18; change an easing and compare section 4.10.

---

## 8. Real-world applications

- **Hover and focus feedback** with `translate`, `scale` and `opacity`.
- **Menus and drawers**: slide with `translate`, fade with `opacity`; for show and hide, `allow-discrete` or `@starting-style` (L38).
- **Card flips and carousels**: `perspective`, `preserve-3d`, `backface-visibility`.
- **Accordions**: height to `auto` with `interpolate-size` (check support) or a grid-row trick (not measured here).
- **Design systems**: motion tokens (duration and easing) as custom properties; remember L35 about registration when you want to animate them.
- **Angular/React/Next.js**: animation libraries toggle classes or inline `transform`s; the same rules apply.

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| Transition | one line, state-to-state | needs a before-change style; interruptible but not sequenced |
| Keyframe animation (L37) | multi-step, autoplay, sequencing | more code |
| Web Animations API / JS | full control | more JavaScript |
| `transform` vs `top`/`left` | no layout change | layout and scrollable overflow follow only partly (4.1) |
| Individual properties vs `transform` | independent changes and transitions | newer; Chrome 104 first |
| `linear()` | any curve | long values; Newly available |
| Scroll-driven animation and view transitions (L38) | scroll and page-level effects | separate lesson |

---

## 10. Common mistakes and misconceptions

1. **Expecting a transform to change layout** (siblings, `offsetWidth`).
2. **Wrong function order** (`rotate` then `translate` moves along the rotated axis).
3. **Forgetting that `transform` creates a stacking context and a containing block for fixed children** (L19, L20).
4. **Applying a transform to a non-replaced inline element.**
5. **Mixing `transform: scale()` and `scale:`** and getting a product.
6. **Putting `perspective` on a grandparent.**
7. **Using `overflow: hidden` or `opacity < 1` on a `preserve-3d` parent.**
8. **Expecting a transition on a new element, from `auto`, or from `display: none`.**
9. **Using `transition: all`** (animates unintended properties).
10. **Expecting a 360° rotation to spin when the function lists do not match.**
11. **Animating layout properties** (cost not measured here, but it changes layout every frame, judgment).
12. **Ignoring `prefers-reduced-motion`.**

---

## 11. Debugging techniques

1. DevTools Animations panel and `el.getAnimations()`: is there a `CSSTransition`, for which property, with what duration and easing?
2. `getComputedStyle(el).transform`: a matrix tells you what is applied; `none` means nothing is.
3. If nothing animates: was there a before-change style (new element, `display: none`)? Was the value interpolable (not `auto`)? Did a style flush happen between the two values?
4. If a rotation does not spin: compare the function lists.
5. If a 3D scene is flat: look for `overflow`, `opacity`, `filter` or `clip-path` on a `preserve-3d` ancestor.
6. If a fixed child moved: look for a transformed ancestor.
7. Pause and scrub: `getAnimations().forEach(a => { a.pause(); a.currentTime = 250; })`.
8. Run `motionReport()`.

---

## 12. Best practices

- Transition the property you mean: `transition: transform .2s, opacity .2s`, not `all`.
- Prefer `translate`, `rotate`, `scale` when states change independently.
- Keep durations short for feedback (a few hundred ms, judgment) and consistent via tokens.
- Match function lists when you need a turn of more than 180°.
- Keep `preserve-3d` scenes free of flattening properties.
- Provide a reduced-motion alternative.
- Verify the support of `allow-discrete`, `interpolate-size` and `linear()` for your Baseline target.

---

## 13. Exercises

Predict first, then check. E1–E10 were measured in Chrome 153.

**E1.** A `100×50` box with `transform: translate(30px, 20px) scale(2)`. Its `offsetWidth`, the painted width, and where the next sibling is?
<details markdown="1"><summary>Answer</summary>`offsetWidth` 100; painted width 200 (box `[-20, -5, 200, 100]`); the sibling does not move.</details>

**E2.** A 20px box at (100, 100): where is its centre after `translate(100px) rotate(90deg)`? After `rotate(90deg) translate(100px)`?
<details markdown="1"><summary>Answer</summary>(210, 110); (110, 210).</details>

**E3.** `rotate(90deg)` on a `100×50` box: painted box with the default origin? With `transform-origin: top left`?
<details markdown="1"><summary>Answer</summary>`[25, -25, 50, 100]`; `[-50, 0, 50, 100]`.</details>

**E4.** `scale: 2; transform: scale(3)` on a 100px box. Painted width? What is the computed `transform`?
<details markdown="1"><summary>Answer</summary>600px; `matrix(3, 0, 0, 3, 0, 0)`.</details>

**E5.** A fixed child (`left: 10px; top: 10px`) in a parent with `transform: translate(0)`. Relative to what?
<details markdown="1"><summary>Answer</summary>The parent (10px from it), not the viewport.</details>

**E6.** `perspective: 200px` on a grandparent versus on the parent of a `rotateY(45deg)` 100×100 box. Painted width in each case?
<details markdown="1"><summary>Answer</summary>Grandparent: 70.71 (no effect). Parent: 72.99.</details>

**E7.** A `preserve-3d` parent with children `k1` (`translateZ(50px)`, first) and `k2`. Which is on top? And with `overflow: hidden` on the parent?
<details markdown="1"><summary>Answer</summary>`k1`; `k2` (flattened).</details>

**E8.** `left: 0 → 100px` in 1 s with `ease`. Value at 250 ms? With `linear(0, 1.2, 1)` at 500 ms?
<details markdown="1"><summary>Answer</summary>40.85; 120.</details>

**E9.** `left: 50px` then `left: 100px` in the same task, from `0`, with `transition: left 1s`. What transitions run, and from where?
<details markdown="1"><summary>Answer</summary>One, from 0px to 100px; 50px is never shown.</details>

**E10.** `transform: translateX(0) rotate(0)` transitions to `rotate(360deg)`; and `rotate(0)` to `rotate(360deg)`. What is the matrix at the midpoint of each?
<details markdown="1"><summary>Answer</summary>First: identity `matrix(1, 0, 0, 1, 0, 0)` (mismatched, no spin). Second: `matrix(-1, 0, 0, -1, 0, 0)` (180°).</details>

---

## 14. Active recall (without looking)

1. What does a transform change, and what does it leave alone?
2. Which direction of translation extends scrollable overflow?
3. What is the order of the individual properties and `transform`?
4. What does a percentage in `translate()` refer to?
5. What flattens a `preserve-3d` scene?
6. What does a transition need to start, and what stops one from starting?
7. How is a transition reversed halfway, and how long does it take?
8. When does a rotation turn more than 180°?
9. What is `getAnimations()` used for?

---

## 15. Interview preparation

1. **Why use `transform` instead of `top` and `left` to move something?** It does not change layout; neighbours and the box's `offsetLeft` stay. (Performance claims need measurement; I did not measure them here.)
2. **Why did my fixed element stop being fixed?** A transformed ancestor became its containing block.
3. **Why does my transition not run on a new element?** There was no before-change style; use a class toggle after a frame or `@starting-style` (L38).
4. **Why does my rotation not spin 360°?** The transform lists differ in function type or order, so the browser interpolates matrices.
5. **How do you build a card flip?** `perspective` on the parent, `preserve-3d` on the card, `backface-visibility: hidden` on the faces, and no flattening properties.
6. **How do you animate a height to `auto`?** `interpolate-size: allow-keywords` (check support), or a different technique.
7. **What is the difference between `transform: scale()` and `scale:`?** They multiply; the individual properties apply first in a fixed order and can transition separately.

---

## 16. Key takeaways

- A transform changes paint and scrollable overflow in one direction; not layout.
- Function order and origin decide the result; percentages refer to the element's own box; the computed value is a matrix.
- Individual properties apply in the fixed order translate, rotate, scale, transform, and transition independently.
- `perspective` reaches direct children; `preserve-3d` is flattened by `overflow` and `opacity`; `backface-visibility: hidden` also affects hit-testing.
- A transition needs a before-change style and an interpolable value; intermediate values within one task never show; reversing takes only the elapsed fraction of the duration.
- Matched transform lists can turn more than 180°; mismatched ones interpolate as matrices.
- Name the properties you transition, and respect reduced motion.

---

## 17. References

- MDN: [`transform`](https://developer.mozilla.org/en-US/docs/Web/CSS/transform), [`transform-origin`](https://developer.mozilla.org/en-US/docs/Web/CSS/transform-origin), [`translate`](https://developer.mozilla.org/en-US/docs/Web/CSS/translate), [`perspective`](https://developer.mozilla.org/en-US/docs/Web/CSS/perspective), [`transform-style`](https://developer.mozilla.org/docs/Web/CSS/transform-style), [`transition`](https://developer.mozilla.org/en-US/docs/Web/CSS/transition), [`linear()`](https://developer.mozilla.org/en-US/docs/Web/CSS/easing-function/linear).
- Specifications: [CSS Transforms Module Level 1](https://www.w3.org/TR/css-transforms-1/), [Level 2](https://www.w3.org/TR/css-transforms-2/), [CSS Transitions Module Level 2](https://www.w3.org/TR/css-transitions-2).
- Support: [explorer: 3D transforms](https://web-platform-dx.github.io/web-features-explorer/features/transforms3d), [individual transforms](https://web-platform-dx.github.io/web-features-explorer/features/individual-transforms), [`linear()` easing](https://web-platform-dx.github.io/web-features-explorer/features/linear-easing), [web.dev: individual transform properties](https://web.dev/articles/css-individual-transform-properties).

*Say `next` for Lesson 37 — Keyframe Animations and Motion Design.*
