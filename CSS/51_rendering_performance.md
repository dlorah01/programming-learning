---
layout: default
title: "Lesson 51 — Rendering Performance, Containment, and `content-visibility`"
---
{% raw %}

# Lesson 51 — Rendering Performance, Containment, and `content-visibility`

> Module 19 — Performance · Lesson 2 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 50](50_loading_performance.md) · Next: Lesson 52 — A Systematic CSS Debugging Methodology *(say `next`)*

**Prerequisites:** [Lesson 49](49_rendering_in_devtools.md) (required: you can measure what the browser did) and [Lesson 48](48_layout_paint_composite.md) (stages, containment basics, layers, thrash). Relevant: [Lesson 47](47_parsing_dom_cssom_style.md) (invalidation), [Lesson 50](50_loading_performance.md) (the loading half of performance), [Lesson 31](31_container_queries.md) (`container-type` is containment).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-26. **In the page:** the playground in section 7 passes 17/17 (first run 12/16, see below) and was mutation-tested with 36 deliberate breakages, each failing at least one check after four survivors were repaired; it tests structural facts (what containment and skipped rendering change in geometry, hit testing, events and the CSSOM) and the two audits. **Outside the page:** all timings (render cost, restyle cost, event duration) were measured with Playwright against generated pages of 4,000 cards, medians of five loads, on one machine with a software renderer; they show *ratios and shape*, not what a user's phone will do. Nothing here was measured in Safari or Firefox.
>
> **What went wrong, kept in view.** (1) Check 10 first read the wrong element (an on-screen card, whose real height is not a placeholder), and then a fixture inherited a `contain-intrinsic-size` from its class, so a "no size" box had one. (2) I expected `checkVisibility({contentVisibilityAuto:true})` to be false on the skipped container itself; the probe showed it is about the *content* (true for the container, false for its child). (3) I expected a skipped box without the `auto` keyword to forget its rendered size; Chrome 153 kept it in every test (section 4.5), contradicting what the documentation describes, and I cannot explain it. (4) My counter-scoping check could not read counter values from a pseudo-element's computed `content` (it stays `counter(n)`), so I replaced it. (5) The audit first used the computed `contain-intrinsic-size` as is; for `content-visibility: auto` Chrome computes it as `auto none`, which broke the "has a size" test. (6) Four mutations survived because the fixtures had `startTime: 0`, an already-longest first entry, and no rating between 400 and 500; I repaired the fixtures.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L50)* Which of first paint, DOMContentLoaded and load did a head link hold, and what did an end-of-body link hold?
2. *(L50)* Why did two 400 ms stylesheets chained by `@import` cost about 850 ms?
3. *(L48)* What did 3,000 write-and-read pairs cost compared with the same writes and one read?
4. *(L48)* Name one thing `contain: layout` does besides limiting layout.
5. *(L49)* Which kinds of change report a layout shift?
6. *(L49)* What is `blockingDuration` computed over, and why use `styleAndLayoutStart`?

(Answers: 1. the head link held first paint, the end-of-body link held DOMContentLoaded and load · 2. the second request starts only when the first response is parsed · 3. 4,989 ms against 18.8 ms · 4. it makes a containing block for fixed and absolute descendants and a stacking context · 5. margin and relative offsets, not transforms · 6. per task, script duration minus 50; `renderStart` precedes rAF callbacks.)

---

## 1. Learning objectives

By the end you can:

1. Run a measure-first loop: reproduce, record, change one thing, record again, and say what the number does not show.
2. Name the four kinds of containment (`size`, `layout`, `paint`, `style`), the shorthands, and what each did in Chrome 153.
3. Apply `content-visibility: auto` with a placeholder size, and say what it costs and what it does not change.
4. Predict which operations get cheaper with containment and which do not.
5. Read INP, LCP and CLS correctly: what they measure, the reported thresholds, and which part of an interaction CSS can affect.
6. Run the two audits (`containmentReport`, `inpReport`) and interpret them.
7. Know where a performance claim stops being measured.

---

## 2. Context and motivation

Lesson 48 gave you the stages and Lesson 49 the tools. This lesson is the decision layer: when is rendering the problem, which CSS lever fits, and how do you prove it helped. In Angular, React and Next.js apps the usual victims are long lists, dashboards and tables: thousands of boxes of which a user sees thirty. Containment and `content-visibility` are the two CSS tools made for that, and thrash (L48) is the commonest self-inflicted wound.

A warning that governs the whole lesson: a performance tip is a hypothesis about your page. The numbers below come from a synthetic page; they show what is *possible* and how to measure, not what you will get.

---

## 3. Conceptual explanation (mental model)

**Rendering work is proportional to the boxes the browser has to consider.** Style, layout and paint each walk some subtree. Anything that shrinks the set of boxes considered, or says "this subtree cannot affect the rest", lets the browser stop walking earlier.

**Containment is a promise.** `contain` tells the browser your box is independent in one respect (size, layout, paint, style). The browser may then skip work outside it when something changes inside, and the promise has a price: the box behaves differently (it can clip, collapse, or become a containing block).

**`content-visibility: auto` is containment plus a switch.** It applies layout, style and paint containment, and when the box is far from the viewport it also *skips rendering its contents*. The content stays in the DOM; the work is not done until it is near.

**Responsiveness is a pipeline, not a number.** An interaction has input delay, processing (your handler) and presentation (the next frame). CSS mostly acts on the third, and on how much layout the first two leave behind.

**Measure first, because intuition is poor here.** Which part of a page is slow is rarely the part that looks complicated.

---

## 4. Technical explanation

### 4.1 The measure-first loop (Engineering judgment, built on L49)

1. State the symptom in a metric a user feels (a click that takes half a second, a scroll that stutters, a load that is blank).
2. Reproduce it with fixed conditions (throttling, viewport, data size) and record three or more runs; report the median and the spread.
3. Locate it: is it script, style, layout, paint, or presentation (L49's frame report names the dominant part).
4. Change one thing. Record again under the same conditions.
5. Keep the change only if the number moved by more than the run-to-run spread, and say what it does not show (other devices, other engines).

### 4.2 Containment, the four kinds

| `contain` value | What Chrome 153 did (in the page unless noted) |
|---|---|
| `size` | the box is sized as if empty: height 0 without `contain-intrinsic-size`, the given size with it (check 3) |
| `layout` | contains floats and stops child margins collapsing through the parent (check 4); containing block and stacking context (L48) |
| `paint` | clips to the padding box, including hit testing (check 5) |
| `style` | scopes counters and quotes; **not tested**: my counter test could not read pseudo-element values (so no claim) |
| `content` / `strict` | serialize as keywords: `layout paint style` computes `content`, `size layout paint style` computes `strict`, but `layout paint` alone stays `layout paint` (check 2) |
| `container-type: inline-size` | applies inline-size containment: a float with no width stopped sizing itself from its content (check 6) |

Reported (MDN, W3C Containment Level 1/2): `strict` is `size layout paint style` and `content` is `layout paint style`; `contain: size` needs `contain-intrinsic-size` or the box risks being zero-sized. Level 1 listed `strict` as `size layout paint` and `content` as `layout paint`; the Level 2 draft added style, which is what Chrome serialises (check 2).

### 4.3 What containment bought (outside the page, `t1.py`)

4,000 cards (about 6 elements each), median of 5 loads. "Insert + layout" is `innerHTML` plus a forced `offsetHeight`; "2nd frame" adds two animation frames; restyle is one `font-size` change on a heading followed by a forced layout, median of 15.

| Card style | Insert + layout | To 2nd frame | Restyle far card | Restyle visible card |
|---|---|---|---|---|
| none | 492.4 ms | 582.2 | 2.30 ms | 2.30 |
| `contain: content` | 489.6 | 620.8 | 1.90 | 1.90 |
| `contain: layout` | 480.1 | 568.3 | 1.80 | 1.80 |
| `content-visibility: auto; contain-intrinsic-size: auto 120px` | **61.3** | **102.1** | **0.00** | 1.40 |
| `content-visibility: auto` alone | 61.8 | 108.4 | 0.00 | 1.40 |

Reading it: plain `contain: content` or `layout` changed the initial cost by nothing I could tell apart from run-to-run variation, and a single restyle by a fraction of a millisecond (and my restyle cost already was small, because one heading's font-size change in a card does not reach the other cards). `content-visibility: auto` cut the initial insert-and-layout by a factor of about eight, and a change to a far card cost nothing, because that card's content was not rendered. The factor depends on how much of the page is off-screen and how heavy each card is. Reported (web.dev, 2020 demo): a drop from 232 ms to 30 ms, "7x"; my page differs, the order of magnitude agrees.

### 4.4 What it did for an interaction (outside the page, `t2.py`)

A click toggles a class that changes `font-size` on all 4,000 cards. Event Timing's `duration` includes the presentation of the next frame. Five runs each:

| Cards | Event duration (ms) | Handler processing |
|---|---|---|
| none | 504, 520, 624, 472, 408 (median 504) | 0 to 1 ms |
| `content-visibility: auto` | 56, 64, 48, 56, 64 (median 56) | 0 ms |

The handler itself is nearly free in both; the half second is the style and layout the click causes, paid before the frame. That is the typical INP shape for CSS-driven updates: **presentation delay, not script**. With the cards skipped, only the visible ones are laid out and the interaction costs a ninth. This does not make the change free: the cost reappears when the user scrolls to the cards that were skipped (rendering "just in time").

### 4.5 `content-visibility: auto` in detail

- **Placeholder size.** A never-rendered skipped box is as tall as its border and padding when there is no `contain-intrinsic-size` (2 px in check 10) and as tall as the placeholder plus border and padding with one (102 px for `100px`). Without placeholders the document height is wrong and the scrollbar grows as the user scrolls: 4,000 cards had `scrollHeight` 101,102 px with no placeholder against 568,571 px with `auto 120px` (real height about 743,000 px). Chrome's computed value for `contain-intrinsic-size` under `auto` is `auto none`, so "has a size" must strip the `auto`.
- **Scrolling changes the height.** While scrolling to the bottom the document height crept from 568,547 to 571,720 px as real heights replaced placeholders; the effect is visible as a scrollbar that moves. Without containment it stayed at 735,004.
- **State is observable.** `contentvisibilityautostatechange` fired `skipped=false` on arrival and `skipped=true` on leaving (check 9). `checkVisibility({contentVisibilityAuto: true})` is about the *content*: true for an on-screen child and false for a skipped one (check 7); on the container itself it was true.
- **Still in the DOM and queryable.** A skipped child still has text and a geometry (check 8): in the probe a geometry query on a skipped child returned its real height (19 px) and did not un-skip it. This is also why the content remains in the accessibility tree and findable; reported (MDN): it remains in the DOM and the accessibility tree.
- **Remembered size.** Reported (web.dev, MDN): `contain-intrinsic-size: auto <length>` remembers the last rendered size and uses that instead of the placeholder. In Chrome 153 I could not tell `auto 120px` from plain `120px`: a card that had been rendered and left reported its rendered height (180 px) in both, with or without the keyword, and a box with no size at all kept its rendered height too (check 11). Either `offsetHeight` of a skipped box reports the retained layout or the distinction is not where I looked. **Unexplained.** Do not rely on either behaviour; give every box a placeholder.
- **`hidden="until-found"`** maps to `content-visibility: hidden` in the UA style and the attribute keeps its keyword (check 12); `content-visibility: hidden` skips the subtree entirely (check 13). Reported (Chrome guidance): use `hidden="until-found"` when the content must stay searchable.

### 4.6 Layout thrash is still the first suspect (L48, recalled)

2,000 write-and-read pairs gave 1,957 Layout events (238 ms) against 1 for the batched version (L49); 3,000 elements took 4,989 ms against 18.8 ms (L48). No containment fixes this: containment narrows what each layout walks, thrash multiplies how many layouts run. Fix the loop first (read, then write), then consider containment.

### 4.7 Core Web Vitals: what CSS can and cannot touch (Reported)

Retrieved from web.dev (2026-11-26): the Core Web Vitals are Largest Contentful Paint, Interaction to Next Paint and Cumulative Layout Shift, assessed at the 75th percentile of page views. Reported thresholds: LCP good at 2,500 ms or less and poor above 4,000; INP good at 200 ms or less and poor above 500; CLS good at 0.1 or less and poor above 0.25. INP observes clicks, taps and key presses, takes an interaction's latency from the longest event in its group, and reports the worst interaction while ignoring outliers (the exact rule was not retrieved).

CSS touches the three differently. LCP: render-blocking CSS and fonts (L50). CLS: anything that changes layout late: font swaps, unsized media, `content-visibility` without placeholders (L49 shows which changes report). INP: the presentation part, which is the style, layout and paint your handler provokes (4.4). Field metrics come from real users; the lab numbers above come from one synthetic page.

### 4.8 The two audits (checks 14 to 17)

`containmentReport(root)` flags: `content-visibility: auto` or `contain: size` without a real size, `contain: paint` that clips overflowing content, `content-visibility: hidden` that is not `hidden="until-found"`, and containment on an inline box (no effect). `inpReport(entries)` takes Event Timing entries and groups by interaction id, keeps the longest entry per interaction, ignores entries with no id, splits the worst into input delay, processing and presentation and names the dominant one, and rates the interaction against the reported thresholds. Both are teaching tools, not a substitute for field data.

### 4.9 Other engines (Reported; not measured)

I measured Chrome only. `contain` is Baseline Widely available. `content-visibility` is Newly available: web.dev reported 2024-10-30 and web-features now gives 2025-09-15 (Chrome 108, Firefox 130, Safari 26). Timings, placeholder behaviour and the skipped-state events may differ in Safari and Firefox.

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Containment effects on size, floats, margins, clipping, container-type (checks 2 to 6) | Standard behaviour as implemented in Chrome 153 | measured in the page |
| `content-visibility` states, events, queries (checks 7 to 13) | Implementation behaviour | measured in the page |
| Cost ratios (4.3, 4.4) | Implementation behaviour | **outside the page**, one machine, median of 5 |
| Remembered size not distinguishable | **Measured, unexplained** | three tests |
| Audits (14 to 17) | Course tooling | measured in the page |
| Thresholds, "ignoring outliers", 7x demo, Baseline date | **Reported** | web.dev, MDN, retrieved 2026-11-26 |
| `contain: style` counters, other engines, phones | **Not measured** | |

---

## 5. Syntax and examples

```css
/* long list or feed: skip what is far away, with a placeholder */
.feed-item {
  content-visibility: auto;
  contain-intrinsic-size: auto 180px;   /* a realistic height, not 0 */
}

/* an independent widget: limit what its changes can reach */
.widget { contain: content; }           /* layout paint style */

/* a box whose size you know and that must not depend on children */
.thumb { contain: strict; width: 240px; height: 135px; }
```

```html
<!-- collapsed section that still turns up in find-in-page -->
<details>...</details>
<div hidden="until-found">...</div>
```

Do not put `content-visibility: auto` on the first screen (it only adds a rendering decision), and do not put `contain: paint` on a box whose children are meant to spill (menus, tooltips).

---

## 6. Step-by-step behaviour: one slow click

1. The user clicks. The handler toggles a class on the list; it takes about a millisecond.
2. The class change invalidates style for all 4,000 cards. Style recalculation and layout run for the whole list before the next frame (4.4).
3. The browser paints and presents the frame about half a second after the click. The Event Timing entry's duration covers this; INP will blame the click.
4. With `content-visibility: auto` on the cards, steps 2 and 3 walk only the visible ones (about a ninth of the time in the probe).
5. The user scrolls; the skipped cards render as they approach. Their cost is paid then, in smaller pieces.

---

## 7. Visual demonstration: the playground and the outside-the-page probes

### 7.1 Playground

Save as `play.html` and open it in Chrome (it works from `file://`). It prints `17 / 17`. `containmentReport` and `inpReport` are on `window`.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L51 containment and rendering cost from inside the page playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: what the page can observe about containment, skipped rendering and responsiveness data. Timings are measured outside the page (see the lesson).</p>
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
  const scene = async (html, fn, hostCss = '') => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:600px;font:16px Arial;' + hostCss; document.body.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = '<style data-scene>*{box-sizing:border-box;margin:0}</style>' + html;
    try { return await fn(root); } finally { host.remove(); }
  };


  // ---- audit 1: containment hazards in a subtree ----
  const containmentReport = (root) => {
    const out = [];
    for (const el of root.querySelectorAll('*')) {
      const cs = getComputedStyle(el); const c = cs.contain; const cv = cs.contentVisibility; const real = (v) => v.replace(/^auto\s*/, '') !== 'none'; const hasSize = real(cs.containIntrinsicWidth) || real(cs.containIntrinsicHeight);
      const sizeContained = c !== 'none' || cv !== 'visible';
      if (cv === 'auto' && !hasSize) out.push({ el: el.id || el.localName, issue: 'content-visibility:auto without contain-intrinsic-size (placeholder is 0 high: scrollbar jumps)' });
      if (/\b(size|strict)\b/.test(c) && !hasSize) out.push({ el: el.id || el.localName, issue: 'contain:size without contain-intrinsic-size (collapses to 0)' });
      if (/\b(paint|strict|content)\b/.test(c) && cs.overflow === 'visible' && el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 0) out.push({ el: el.id || el.localName, issue: 'contain:paint clips content that overflows the padding box' });
      if (cv === 'hidden' && !el.hasAttribute('hidden')) out.push({ el: el.id || el.localName, issue: 'content-visibility:hidden: content is not findable and not focusable; use hidden=until-found if it must be searched' });
      if (sizeContained && cs.display === 'inline') out.push({ el: el.id || el.localName, issue: 'containment has no effect on a non-atomic inline box' });
    }
    return out;
  };
  // ---- audit 2: interactions from event-timing entries (INP style) ----
  const inpReport = (entries) => {
    const by = new Map();
    for (const e of entries) {
      if (!e.interactionId) continue;
      const cur = by.get(e.interactionId);
      if (!cur || e.duration > cur.duration) by.set(e.interactionId, e);
    }
    const list = [...by.values()].map((e) => ({ id: e.interactionId, name: e.name, duration: e.duration, inputDelay: e.processingStart - e.startTime, processing: e.processingEnd - e.processingStart, presentation: e.startTime + e.duration - e.processingEnd }));
    list.sort((a, b) => b.duration - a.duration);
    const skip = Math.floor(list.length / 50);
    const inp = list.length ? list[Math.min(skip, list.length - 1)].duration : null;
    const rating = inp === null ? 'no interactions' : inp <= 200 ? 'good' : inp <= 500 ? 'needs improvement' : 'poor';
    const worst = list[0] ? { ...list[0], dominant: ['inputDelay', 'processing', 'presentation'].sort((a, b) => list[0][b] - list[0][a])[0] } : null;
    return { interactions: list.length, inp, rating, worst };
  };
  window.containmentReport = containmentReport; window.inpReport = inpReport;

  (async () => { try {
    const cc = (css) => { const d = document.createElement('div'); d.style.cssText = css; document.body.append(d); const v = getComputedStyle(d); const r = { contain: v.contain, cv: v.contentVisibility }; d.remove(); return r; };
    check('1 the entry types this lesson reads exist', ['event', 'layout-shift', 'largest-contentful-paint', 'long-animation-frame'].every((t) => PerformanceObserver.supportedEntryTypes.includes(t)), PerformanceObserver.supportedEntryTypes);
    check('2 contain shorthands serialize: content, strict; and the list form stays a list', cc('contain:content').contain === 'content' && cc('contain:strict').contain === 'strict' && cc('contain:layout paint').contain === 'layout paint' && cc('contain:layout paint style').contain === 'content' && cc('contain:size layout').contain === 'size layout', [cc('contain:content').contain, cc('contain:strict').contain, cc('contain:layout paint').contain, cc('contain:layout paint style').contain, cc('contain:size layout').contain]);
    await scene('<div id="a" style="contain:size"><p>text</p></div><div id="b" style="contain:size;contain-intrinsic-size:100px"><p>text</p></div><div id="c" style="contain:layout"><p>text</p></div>', async (root) => {
      const h = (id) => root.getElementById(id).offsetHeight;
      check('3 contain:size sizes the box as if it had no children (0), and contain-intrinsic-size gives it a size', h('a') === 0 && h('b') === 100 && h('c') > 0, [h('a'), h('b'), h('c')]);
    });
    await scene('<div id="p1"><div style="float:left;width:50px;height:80px"></div></div><div id="p2" style="contain:layout"><div style="float:left;width:50px;height:80px"></div></div><div id="m1"><div style="margin-top:30px;height:10px"></div></div><div id="m2" style="contain:layout"><div style="margin-top:30px;height:10px"></div></div>', async (root) => {
      const g = (id) => root.getElementById(id).getBoundingClientRect();
      check('4 layout containment contains floats and stops child margins collapsing through the parent', g('p1').height === 0 && g('p2').height === 80 && g('m1').height === 10 && g('m2').height === 40, [g('p1').height, g('p2').height, g('m1').height, g('m2').height]);
    });
    await scene('<div id="o1" style="width:100px;height:50px"><div id="k1" style="width:60px;height:200px;background:red"></div></div><div id="o2" style="width:100px;height:50px;contain:paint"><div id="k2" style="width:60px;height:200px;background:red"></div></div>', async (root) => {
      const r = root.getElementById('o1').getBoundingClientRect(); const r2 = root.getElementById('o2').getBoundingClientRect();
      const hit = (x, y) => { const e = root.elementFromPoint(x, y); return e && e.id; };
      check('5 paint containment clips overflow to the padding box, including hit testing', hit(r.left + 10, r.top + 100) === 'k1' && hit(r2.left + 10, r2.top + 100) !== 'k2', [hit(r.left + 10, r.top + 100), hit(r2.left + 10, r2.top + 100)]);
    });
    await scene('<div id="f1" style="float:left"><div style="width:80px;height:10px"></div></div><div style="clear:both"></div><div id="f2" style="float:left;container-type:inline-size"><div style="width:80px;height:10px"></div></div>', async (root) => {
      const w = (id) => root.getElementById(id).getBoundingClientRect().width;
      check('6 container-type:inline-size applies inline-size containment: a float stops sizing itself from its content', w('f1') === 80 && w('f2') === 0, [w('f1'), w('f2')]);
    });
    // ---- content-visibility ----
    await scene(`<style>.card{content-visibility:auto;contain-intrinsic-size:auto 100px;border:1px solid}</style><div id="top" class="card"><p id="t1">near</p></div><div id="far" class="card" style="position:absolute;top:3000px;left:0;width:500px"><p id="t2" style="height:30px">far</p></div><div style="height:3900px"></div><div id="n" class="card" style="contain-intrinsic-size:none"><p>no size</p></div>`, async (root) => {
      await frames(3); const hEarly = root.getElementById('n').offsetHeight; const hFar = root.getElementById('far').offsetHeight;
      const vis = (id) => root.getElementById(id).checkVisibility({ contentVisibilityAuto: true });
      check('7 inside content-visibility:auto, checkVisibility({contentVisibilityAuto:true}) is true on screen and false far below', vis('t1') === true && vis('t2') === false, [vis('t1'), vis('t2')]);
      check('8 skipped content stays in the DOM and still answers queries', root.getElementById('t2').textContent === 'far' && root.getElementById('t2').getBoundingClientRect().height === 30, root.getElementById('t2').getBoundingClientRect().height);
      const nEv = []; root.getElementById('n').addEventListener('contentvisibilityautostatechange', (e) => nEv.push(e.skipped)); const far = root.getElementById('far'); const evs = []; far.addEventListener('contentvisibilityautostatechange', (e) => evs.push(e.skipped));
      scrollTo(0, 2900); await frames(3); await sleep(100); const onScreen = vis('t2'); scrollTo(0, 0); await frames(3); await sleep(100);
      check('9 scrolling to a skipped box renders it (event skipped=false) and scrolling away skips it again (skipped=true)', onScreen === true && eq(evs, [false, true]), evs);
      const hNo = root.getElementById('n').offsetHeight;
      check('10 without contain-intrinsic-size a never-rendered skipped box has no content height (only the border); with it, the placeholder size', hEarly === 2 && hFar === 102, [hEarly, hFar]);
      check('12 after it has been rendered once and skipped again, offsetHeight still reports the rendered size, with or without the auto keyword (the documented placeholder is not what Chrome 153 reports here)', hNo === 20 && nEv.join() === 'false,true', [hNo, nEv]);
    }, 'height:4400px');
    await scene('<div id="h" hidden="until-found"><p>x</p></div><div id="v" style="content-visibility:hidden"><p id="vp">x</p></div>', async (root) => {
      check('12 hidden=until-found maps to content-visibility:hidden in the UA style, and the attribute keeps its keyword', getComputedStyle(root.getElementById('h')).contentVisibility === 'hidden' && root.getElementById('h').hidden === 'until-found', [getComputedStyle(root.getElementById('h')).contentVisibility, root.getElementById('h').hidden]);
      check('13 content-visibility:hidden skips the subtree: its child is not rendered', root.getElementById('vp').checkVisibility() === false, root.getElementById('vp').checkVisibility());
    });
    // ---- audits ----
    await scene('<div id="a" style="content-visibility:auto"></div><div id="b" style="content-visibility:auto;contain-intrinsic-size:auto 50px"></div><div id="c" style="contain:size"></div><div id="d" style="width:50px;height:20px;contain:paint"><div style="height:100px"></div></div><div id="e" style="content-visibility:hidden"></div><span id="f" style="contain:layout"></span>', async (root) => {
      const rep = containmentReport(root);
      check('14 the containment audit flags auto without a size, size without a size, paint clipping, hidden and inline boxes, and passes a correct one (content-visibility:auto computes contain-intrinsic-size to auto none)', eq(rep.map((r) => r.el).sort(), ['a', 'c', 'd', 'e', 'f']) && !rep.some((r) => r.el === 'b'), rep.map((r) => r.el + ':' + r.issue.slice(0, 12)));
    });
    const E = (o) => ({ name: 'click', interactionId: 1, startTime: 0, processingStart: 10, processingEnd: 20, duration: 100, ...o });
    const r1 = inpReport([E({}), E({ duration: 50, interactionId: 2, name: 'pointerup' }), E({ duration: 300, interactionId: 2 }), E({ interactionId: 0, duration: 900 })]);
    check('15 the INP report keeps the longest entry per interaction, ignores entries without an interaction id, and rates the worst', r1.interactions === 2 && r1.inp === 300 && r1.rating === 'needs improvement', r1);
    const r2 = inpReport([E({ duration: 180 }), E({ duration: 520, interactionId: 3, startTime: 5, processingStart: 405, processingEnd: 415 })]);
    check('16 the report splits a worst interaction into input delay, processing and presentation and names the dominant part', r2.worst.inputDelay === 400 && r2.worst.processing === 10 && r2.worst.presentation === 110 && r2.worst.dominant === 'inputDelay' && r2.rating === 'poor' && inpReport([E({ duration: 450 })]).rating === 'needs improvement', r2.worst);
    const many = Array.from({ length: 60 }, (_, i) => E({ interactionId: i + 1, duration: i === 0 ? 900 : 100 }));
    check('17 with 50 or more interactions the report ignores the single worst one (my approximation of the documented ignoring of outliers; the exact rule was not verified), and with none it says so', inpReport(many).inp === 100 && inpReport(many).rating === 'good' && inpReport([]).rating === 'no interactions', [inpReport(many).inp, inpReport([]).rating]);
  } catch (e) { check('crash ' + e.name + ': ' + e.message, false); }
  document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`; })();
</script>
```

### 7.2 Outside the page: render and restyle cost (`t1.py`)

```python
import statistics as st
from playwright.sync_api import sync_playwright
N=4000
CSS={'none':'', 'contain:content':'.card{contain:content}', 'contain:layout':'.card{contain:layout}',
 'content-visibility:auto':'.card{content-visibility:auto;contain-intrinsic-size:auto 120px}',
 'cv:auto without intrinsic size':'.card{content-visibility:auto}'}
PAGE="""<style>body{margin:0;font:14px Arial}.card{padding:8px;border:1px solid #ccc;margin:4px}.card p{margin:2px 0}.card span{display:inline-block;padding:1px 3px;background:#eef}%s</style><div id=root></div>"""
JS="""async (n)=>{
 const root=document.getElementById('root'); const html=Array.from({length:n},(_,i)=>`<div class=card><h3>Card ${i}</h3><p>Lorem ipsum dolor sit amet <span>a</span><span>b</span><span>c</span> consectetur adipiscing elit</p><p>Second line ${i} with <b>bold</b> and <i>italic</i> text.</p><ul><li>x</li><li>y</li><li>z</li></ul></div>`).join('');
 const t0=performance.now(); root.innerHTML=html; document.body.offsetHeight; const tLayout=performance.now()-t0;
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); const tFrame=performance.now()-t0;
 const mid=root.children[Math.floor(n/2)];  // far offscreen
 const relayout=[]; const near=root.children[3]; const nearT=[];
 for(let i=0;i<15;i++){ let a=performance.now(); mid.querySelector('h3').style.fontSize=(16+(i%2))+'px'; document.body.offsetHeight; relayout.push(performance.now()-a);
   a=performance.now(); near.querySelector('h3').style.fontSize=(16+(i%2))+'px'; document.body.offsetHeight; nearT.push(performance.now()-a); }
 relayout.sort((a,b)=>a-b); nearT.sort((a,b)=>a-b);
 return {tLayout,tFrame,farMed:relayout[7],nearMed:nearT[7],sh:document.documentElement.scrollHeight}}"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    print(f"{N} cards; times in ms, median of 5 loads")
    for name,css in CSS.items():
        rs=[]
        for i in range(5):
            pg=b.new_page(viewport={'width':900,'height':700}); pg.set_content(PAGE%css); rs.append(pg.evaluate(JS,N)); pg.close()
        m=lambda k:st.median(r[k] for r in rs)
        print(f"{name:32s} insert+layout {m('tLayout'):7.1f}  to 2nd frame {m('tFrame'):7.1f}  restyle far card {m('farMed'):6.2f}  restyle visible card {m('nearMed'):6.2f}  scrollHeight {rs[0]['sh']}")
    b.close()
```

### 7.3 Outside the page: click duration and scroll height (`t2.py`)

```python
import statistics as st, time
from playwright.sync_api import sync_playwright
N=4000
CARD="<div class=card><h3>Card {i}</h3><p>Lorem ipsum dolor sit amet <span>a</span><span>b</span> consectetur adipiscing elit</p><p>Second line {i} with <b>bold</b> text.</p><ul><li>x</li><li>y</li><li>z</li></ul></div>"
def page(css,extra=''):
    cards=''.join(CARD.replace('{i}',str(i)) for i in range(N))
    return f"<style>body{{margin:0;font:14px Arial}}.card{{padding:8px;border:1px solid #ccc;margin:4px}}.card p{{margin:2px 0}}.big .card{{font-size:18px}}{css}</style><button id=b style='position:fixed;right:10px;top:10px;z-index:9'>go</button><div id=r>{cards}</div><script>window.__ev=[];new PerformanceObserver(l=>__ev.push(...l.getEntries().map(e=>[e.name,Math.round(e.duration),Math.round(e.processingEnd-e.processingStart),e.interactionId])) ).observe({{type:'event',durationThreshold:16,buffered:true}});b.onclick=()=>document.getElementById('r').classList.toggle('big')</script>"
V={'none':'','content-visibility:auto':'.card{content-visibility:auto;contain-intrinsic-size:auto 120px}'}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for n,css in V.items():
        d=[];pr=[]
        for i in range(5):
            pg=b.new_page(viewport={'width':900,'height':700}); pg.set_content(page(css)); time.sleep(.5)
            pg.click('#b'); time.sleep(.8); ev=pg.evaluate('__ev'); pg.close()
            c=[e for e in ev if e[0]=='click']; d.append(c[0][1] if c else None); pr.append(c[0][2] if c else None)
        print(f"click toggles font-size on {N} cards, {n}: event duration {d}  processing {pr}")
    # scrollHeight jump when scrolling to the bottom
    for n,css in {'none':'', 'cv auto, size 120px':'.card{content-visibility:auto;contain-intrinsic-size:120px}','cv auto, size auto 120px':'.card{content-visibility:auto;contain-intrinsic-size:auto 120px}'}.items():
        pg=b.new_page(viewport={'width':900,'height':700}); pg.set_content(page(css)); time.sleep(.3)
        h0=pg.evaluate('document.documentElement.scrollHeight'); out=[h0]
        for frac in (0.25,0.5,0.75,1.0):
            pg.evaluate(f'scrollTo(0,document.documentElement.scrollHeight*{frac})'); time.sleep(.25); out.append(pg.evaluate('document.documentElement.scrollHeight'))
        pg.evaluate('scrollTo(0,0)'); time.sleep(.3); back=pg.evaluate('document.documentElement.scrollHeight'); print(f"scrollHeight while scrolling, {n}: {out}, after returning to top {back}"); pg.close()
    # events / state
    pg=b.new_page(viewport={'width':900,'height':700}); pg.set_content(page(V['content-visibility:auto'])); time.sleep(.3)
    print(pg.evaluate("""async()=>{const ev=[];const cs=[...document.querySelectorAll('.card')];cs[2000].addEventListener('contentvisibilityautostatechange',e=>ev.push(e.skipped));
     const a=[cs[0].checkVisibility({contentVisibilityAuto:true}),cs[2000].checkVisibility({contentVisibilityAuto:true})];
     cs[2000].scrollIntoView(); await new Promise(r=>setTimeout(r,200));
     const b=[cs[2000].checkVisibility({contentVisibilityAuto:true}),cs[0].checkVisibility({contentVisibilityAuto:true})];return {before:a,after:b,events:ev}}"""))
    b.close()
```

Output (the click lines are in 4.4; the scroll lines follow):

```
scrollHeight while scrolling, none: [735004, 735004, 735004, 735004, 735004], after returning to top 735004
scrollHeight while scrolling, cv auto, size 120px:      [568547, 569424, 570300, 571177, 571720], after returning 571720
scrollHeight while scrolling, cv auto, size auto 120px: [568547, 569424, 570300, 571177, 571720], after returning 571720
```

### 7.4 Outside the page: states and remembered size (`t3.py`)

```python
import time
from playwright.sync_api import sync_playwright
exec(open('/tmp/l51/t2.py').read().split("with sync_playwright")[0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':900,'height':700}); pg.set_content(page(V['content-visibility:auto'])); time.sleep(.3)
    print(pg.evaluate("""async()=>{const ev=[];const cs=[...document.querySelectorAll('.card')];const k=(i)=>cs[i].firstElementChild;
     cs[2000].addEventListener('contentvisibilityautostatechange',e=>ev.push(e.skipped));
     const a=[k(0).checkVisibility({contentVisibilityAuto:true}),k(2000).checkVisibility({contentVisibilityAuto:true})];
     const rectBefore=k(2000).getBoundingClientRect().height; const afterQuery=[k(2000).checkVisibility({contentVisibilityAuto:true})];
     cs[2000].scrollIntoView(); await new Promise(r=>setTimeout(r,300));
     const b=[k(2000).checkVisibility({contentVisibilityAuto:true}),k(0).checkVisibility({contentVisibilityAuto:true})];
     const rendered=cs[2000].getBoundingClientRect().height; scrollTo(0,0); await new Promise(r=>setTimeout(r,500));
     return {before:a,rectOfSkippedChild:rectBefore,afterGeometryQuery:afterQuery,after:b,cardHeightRendered:rendered,cardHeightAfterLeaving:cs[2000].getBoundingClientRect().height,events:ev}}"""))
    # fixed vs auto placeholder after leaving
    for n,css in {'size 120px':'.card{content-visibility:auto;contain-intrinsic-size:120px}','auto 120px':'.card{content-visibility:auto;contain-intrinsic-size:auto 120px}'}.items():
        pg=b.new_page(viewport={'width':900,'height':700}); pg.set_content(page(css)); time.sleep(.3)
        r=pg.evaluate("""async()=>{const c=document.querySelectorAll('.card')[2000];const h0=c.offsetHeight;c.scrollIntoView();await new Promise(r=>setTimeout(r,300));const h1=c.offsetHeight;scrollTo(0,0);await new Promise(r=>setTimeout(r,800));return [h0,h1,c.offsetHeight]}""")
        print(n,'card 2000 height: placeholder, rendered, after leaving ->',r); pg.close()
    b.close()
```

Output: `before [True, False]` (on-screen and far child), `rectOfSkippedChild 19`, `after [True, False]`, `events [False, True]`; card height placeholder, rendered, after leaving: `[138, 180, 180]` for both `size 120px` and `auto 120px`.

---

## 8. Real-world applications

1. Long feeds and tables: `content-visibility: auto` with a measured average height as placeholder.
2. Dashboards: `contain: content` per widget so one widget's update does not restyle the rest (my probe did not show a large gain for plain containment; measure yours).
3. Accordions and tabs: `hidden="until-found"` for searchable collapsed content.
4. Components that depend on their own size: `container-type: inline-size` (and its containment side effects).
5. Admin tables (capstone P4): row containment plus virtualization where the list is far longer than a few thousand.

---

## 9. Alternatives and trade-offs

| Option | Gain | Cost |
|---|---|---|
| `content-visibility: auto` | far less initial and interaction work (about 8x and 9x in the probe) | placeholder sizing, scrollbar drift, render cost moved to scrolling |
| `contain: content` | scoped invalidation | clips overflow, new containing block and stacking context; little gain in my probe |
| Virtualization (JS) | constant DOM size | complexity, accessibility and find-in-page work (judgment; not measured here) |
| Pagination | simplest | navigation cost |
| Fewer, simpler boxes | helps everything | design cost |

---

## 10. Common mistakes and misconceptions

1. Adding `contain` everywhere and expecting speed: plain containment showed no clear gain in the probe.
2. `content-visibility: auto` without a placeholder size (scrollbar jumps; 101,102 px against 568,571 px).
3. Putting it on first-screen content.
4. `contain: paint` clipping a dropdown or a tooltip.
5. Treating INP as a script problem when presentation dominates.
6. Optimizing from a single run or from a desktop.
7. Believing `checkVisibility` on the container reports the skipped state (it is about the content).
8. Expecting `content-visibility: hidden` content to be searchable (use `hidden="until-found"`).
9. Fixing containment before fixing thrash.

---

## 11. Debugging techniques

- Record a Performance trace (L49); read the dominant part of the frame with `frameReport`.
- Toggle `content-visibility` per section in DevTools and compare the same recording.
- `containmentReport(document)` on a suspect subtree.
- `contentvisibilityautostatechange` logging to see what is skipped.
- Compare scrollbar height before and after scrolling to find missing placeholders.
- Use Event Timing entries with `inpReport` to attribute a slow interaction.

---

## 12. Best practices

1. Measure first; change one thing; keep the numbers.
2. Fix thrash and heavy selectors before adding containment.
3. Use `content-visibility: auto` on repeated below-the-fold blocks, each with a realistic placeholder.
4. Use `contain: content` where independence is real, and check for clipping.
5. Keep content findable and accessible (`until-found`).
6. Judge by field metrics when you have them; use lab numbers to explain, not to claim.
7. Re-measure in more than one browser.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in Chrome 153.

**E1.** What did `content-visibility: auto` do to the insert-and-layout cost of 4,000 cards?
<details markdown="1"><summary>Answer</summary>About 492 ms to about 61 ms (section 4.3).</details>

**E2.** Did plain `contain: content` speed up the initial render?
<details markdown="1"><summary>Answer</summary>No difference I could separate from noise (490 against 492 ms).</details>

**E3.** A click that changes `font-size` on all cards: where did the half second go?
<details markdown="1"><summary>Answer</summary>Into presentation (style, layout, paint) after a roughly 1 ms handler.</details>

**E4.** What height does a never-rendered skipped box have with no placeholder?
<details markdown="1"><summary>Answer</summary>Only its border and padding (2 px in check 10).</details>

**E5.** `checkVisibility({contentVisibilityAuto: true})` on the container of a skipped section: true or false?
<details markdown="1"><summary>Answer</summary>True; ask the child (false when skipped).</details>

**E6.** `contain: size` on an empty-looking div with child text and no intrinsic size: its height?
<details markdown="1"><summary>Answer</summary>0 (check 3).</details>

**E7.** What events fire when you scroll to a skipped box and away?
<details markdown="1"><summary>Answer</summary>`contentvisibilityautostatechange` with `skipped=false`, then `true` (check 9).</details>

**E8.** Why does the document height change while you scroll a `content-visibility: auto` list?
<details markdown="1"><summary>Answer</summary>Placeholders are replaced by real heights as boxes render (568,547 to 571,720 px).</details>

**E9 (project; you run it).** On a real list in your app, record the duration of one interaction and the first render with and without `content-visibility: auto` (at least five runs each, throttled), report the median and the spread, and say what it does not show. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. What are the four kinds of containment, and which one gave a visible effect in each check?
2. What does `content-visibility: auto` add to containment?
3. Why must a skipped box have a placeholder size?
4. Which part of an interaction did the click probe show dominating?
5. What did plain `contain: content` buy in the probe?
6. What does `checkVisibility({contentVisibilityAuto: true})` ask?
7. What are the reported thresholds for LCP, INP and CLS?
8. What is unexplained in this lesson?

---

## 15. Interview preparation

1. *What is CSS containment and why does it help?* Isolation promise; narrower invalidation; the costs.
2. *What does `content-visibility: auto` do and what are its pitfalls?* Skipping, placeholders, scroll drift, first-screen use.
3. *How do you approach a slow interaction?* Measure; locate (input delay, processing, presentation); change one thing.
4. *What are the Core Web Vitals and what can CSS change?* The three, thresholds as reported, where CSS acts.
5. *Why can containment not fix layout thrash?* It narrows each layout; thrash multiplies layouts.
6. *How would you keep collapsed content searchable?* `hidden="until-found"`.

---

## 16. Key takeaways

- Rendering cost follows the number of boxes considered; containment and skipping shrink that set.
- `content-visibility: auto` was the large win in the probe: about 8x on first render and 9x on a whole-list click.
- Plain `contain` showed no clear gain; it is a promise with side effects, not a speed switch.
- A click's cost was presentation, not script.
- Give every skipped box a placeholder size, or the scrollbar lies.
- Chrome 153 kept a rendered box's height after it was skipped again, with or without `auto`; unexplained.
- Fix thrash before containment; measure before and after.

---

## 17. References

- web.dev: [content-visibility](https://web.dev/articles/content-visibility), [content-visibility is now Baseline](https://web.dev/blog/css-content-visibility-baseline), [Interaction to Next Paint](https://web.dev/articles/inp), [Optimize INP](https://web.dev/articles/optimize-inp), [How the Core Web Vitals thresholds were defined](https://web.dev/articles/defining-core-web-vitals-thresholds).
- MDN: [Using CSS containment](https://developer.mozilla.org/docs/Web/CSS/Guides/Containment/Using), [`contain`](https://developer.mozilla.org/docs/Web/CSS/contain), [`content-visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility).
- Specifications: [CSS Containment Level 1 (REC)](https://www.w3.org/TR/2022/REC-css-contain-1-20221025), [CSS Containment Level 2 (draft)](https://drafts.csswg.org/css-contain-2/).
- Chrome: [Defer rendering heavy content](https://developer.chrome.com/docs/modern-web-guidance/guides/performance/defer-rendering-heavy-content).
- In this course: [Lesson 31](31_container_queries.md), [Lesson 47](47_parsing_dom_cssom_style.md), [Lesson 48](48_layout_paint_composite.md), [Lesson 49](49_rendering_in_devtools.md), [Lesson 50](50_loading_performance.md).

*Say `next` for Lesson 52 — A Systematic CSS Debugging Methodology.*
{% endraw %}
