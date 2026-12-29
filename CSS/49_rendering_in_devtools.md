---
layout: default
title: "Lesson 49 — Rendering Internals in DevTools"
---
# Lesson 49 — Rendering Internals in DevTools

> Module 18 — Browser rendering and CSS internals · Lesson 3 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 48](48_layout_paint_composite.md) · Next: Lesson 50 — CSS Delivery and Loading Performance *(say `next`)*

**Prerequisites:** [Lesson 48](48_layout_paint_composite.md) (required: the stages, compositor-driven animation, layers, forced layout) and [Lesson 47](47_parsing_dom_cssom_style.md) (lazy style recalculation, invalidation). Builds on [Lesson 20](20_stacking_contexts.md).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-26, using Playwright and the DevTools protocol. I cannot operate the DevTools window itself here, so this lesson measures what the panels are *made of*: the trace events behind the Performance panel, the protocol commands behind the Rendering tab, and the page-level APIs (`PerformanceObserver`) that expose the same facts to your own code. Two kinds of evidence are kept apart. **In the page:** the playground in section 7 passes 15/15 and was mutation-tested with 28 deliberate breakages, each failing at least one check; it can check what the page can observe about itself. **Outside the page:** overlays read back from screenshots, trace events, throttling and emulation come from five scripts (section 7), one run each on one machine. **What went wrong on the way:** the first run was 4/8. (1) Layout-shift sources were `null` because I read the node after removing the fixture; (2) the first long frame belonged to the fixture's own first layout, not to my test; (3) I treated `renderStart` as "after scripts", but it comes before `requestAnimationFrame` callbacks, so my "rendering" time included the script, and I switched to `styleAndLayoutStart`; (4) I assumed `blockingDuration` is the frame duration minus 50, but it is computed per task, so for a 120 ms script in a 137 ms frame it was 70; (5) opened from `file://`, the same page produced long-frame entries with **no scripts listed**, so four checks failed there, and check 1 now says so; (6) one mutation survived because my test input was already sorted. I also expected the Layer Borders overlay to show the orange, olive and cyan the documentation describes; the pixels I read were green and grey, so I assert only that they appear and where. **A correction to Lesson 47:** I called the invalidation-set mechanism "Reported, not observed". Section 4.3 observes it, and Lesson 47 carries an update note.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L48)* Name the stages after style, in order.
2. *(L48)* How do you test whether an animation is compositor-driven, and which properties passed in Chrome 153?
3. *(L48)* What does reading `offsetHeight` right after a style write do, and what did it cost in a 3,000-element loop?
4. *(L47)* Does the cost of a class change follow how much changes visually, or what the selectors can reach?
5. *(L47)* Why can `getComputedStyle(el).color` not be used as a timing flush?
6. *(L20)* Name three things that create a stacking context.

(Answers: 1. layout, pre-paint, paint, commit, layerize, raster · 2. block the main thread for a second and see whether it keeps producing frames; `transform`, `opacity`, `background-color` · 3. it forces layout at once; about 4,989 ms against 18.8 ms batched · 4. what the selectors can reach · 5. it does not flush a dirty subtree; use `offsetHeight` · 6. for example `opacity` below 1, `transform`, `isolation: isolate`.)

---

## 1. Learning objectives

After this lesson you can:

1. Say what each DevTools tool is built from (trace events, protocol overlays, the layer tree, page APIs), so you can reproduce it in a script.
2. Read the Performance panel's data: which events a thrash and a batched update produce, and what "forced reflow" looks like.
3. Use invalidation tracking and selector stats to see *why* an element was recalculated.
4. Use paint flashing, layer borders and layout-shift regions, and know what each can and cannot show.
5. Use throttling and emulation honestly, and say what throttling does not reproduce.
6. Observe layout shifts and long animation frames from the page itself, and know their traps (`file://`, `renderStart`, `blockingDuration`).
7. Run `layoutShiftReport()` and `frameReport()` and read their output.
8. Say what is Chrome-only here, what is Reported for Safari and Firefox, and what is not known.

---

## 2. Context and motivation

Lessons 47 and 48 gave you a model and numbers. In practice you meet a slow page, and the question is which stage is slow and why. DevTools answers it, but its panels are summaries; knowing what they are made of lets you (a) believe or distrust them, (b) automate them in CI and in the field, and (c) notice what they cannot show. This lesson ends the module that explains how the browser turns CSS into pixels, and it feeds the review (R07) and the performance capstone work later.

---

## 3. Conceptual explanation (mental model)

**DevTools is a set of views over three data sources.** (1) A *trace*: timestamped events from the engine (style recalculation, layout, paint, commit, script). The Performance panel is a viewer for it. (2) *Commands* to the browser: show paint rectangles, show layer borders, throttle the CPU, emulate a media feature. The Rendering tab is a set of switches for those. (3) *Introspection*: the layer tree, the DOM, computed styles. If a panel shows it, a script can usually fetch it.

**Observation changes what you measure.** Tracing, paint flashing and throttling all have costs; trace categories add overhead (the documentation says so for the paint capture options, Reported). A measurement made with a tool on is a measurement of the page *with the tool on*.

**Lab and field are different instruments.** The panel measures one run on your machine. `PerformanceObserver` in the page can measure every visitor. The same entry types (layout shifts, long animation frames) work in both; that is why this lesson builds its checks on them.

---

## 4. Technical explanation

### 4.1 What each tool is made of (Reported, retrieved 2026-11-26, then tested)

| DevTools feature | Built from | This lesson |
|---|---|---|
| Performance panel (Main thread track, Summary) | trace events (`devtools.timeline` categories) | 4.2 |
| Recalculate Style details, invalidation reasons | trace events with extra categories | 4.3 |
| CSS selector stats | a trace event (setting "Enable CSS selector stats", Reported) | 4.3 |
| Rendering tab: Paint flashing, Layout Shift Regions, Layer Borders, Frame rendering stats | `Overlay` protocol domain | 4.4 |
| Rendering tab: emulate media features, vision deficiencies; CPU throttling | `Emulation` protocol domain | 4.5 |
| Layers panel | `LayerTree` protocol domain | [Lesson 48](48_layout_paint_composite.md) 4.5 |
| Insights, live metrics (LCP, CLS, INP) | analysis over the same trace and page APIs | not measured |

### 4.2 The Performance panel's raw material: thrash against batched (outside the page, `t2.py`)

2,000 width writes over 500 elements, with a read after each write against one read at the end:

| Pattern | Layout events | Total Layout time | Style recalculation events | Total |
|---|---|---|---|---|
| write then read, 2,000 times | 1,957 | 238.2 ms | 1,967 | 7.6 ms |
| 2,000 writes, one read | 1 | 1.5 ms | 1 | 1.0 ms |

This is what the panel draws as a long row of tiny purple (layout) and style events inside one script call, and flags as forced reflow. The Layout event also carries `dirtyObjects`, `totalObjects` and `partialLayout` in its begin data (measured: the key names exist; I did not tabulate values). The panel's screen layout, event colours and its Insights tab are **Reported only**: I could not open the window.

### 4.3 Why was it recalculated? Invalidation tracking and selector stats (outside the page, `t3.py`)

With the extra categories `disabled-by-default-devtools.timeline.invalidationTracking` and `disabled-by-default-blink.debug` the trace names the cause. Page: 50 `.i` elements; rules `.a .i`, `.a .nomatch`, `.z`.

| Change | Scheduled invalidation | Elements recalculated (reason) | Selector stats |
|---|---|---|---|
| add class `a` to the root | `changedClass: a`, selector kind `class`, on the root | 50, "Related style rule" | `.a .i`: 50 attempts, 50 matches; `.a .nomatch` **not attempted** |
| add class `z` to one leaf | `changedClass: z` on that leaf | 1, "Related style rule" | `.z` 1/1; `.i` 1/1; `.a .i` 1 attempt, 0 matches, **1 fast reject** |
| `insertRule('.q{...}')`, matches nothing | none | 0 | none |

Three things are now observed, not Reported. A class change schedules an invalidation keyed on *that class name*, and only the elements the rules mentioning it can reach are recalculated (the root change did not touch the `.nomatch` rule at all). Selector matching has a *fast reject* for ancestor-dependent selectors (the leaf case). And a rule that matches nothing recalculated 0 elements. **Still unresolved from Lesson 47:** that lesson timed `insertRule` at 3.8–5.7 ms for a no-match rule, which this trace does not explain, since it shows no recalculation; the time is spent somewhere the trace categories I used do not show.

### 4.4 The Rendering tab through the protocol (outside the page, `t1.py`)

Overlays are drawn into the page's pixels, so screenshots show them:

| Option | Measured |
|---|---|
| **Paint flashing** | after changing the colour of `#a` (20,20 to 120,120), green pixels appeared in exactly that box (box 20,20–120,120); 1.5 s later, none |
| | a `transform` on a promoted box: no green at all |
| | `left` 300 to 320 on `#b`: green over 300,20–420,120, old and new positions together |
| **Layer Borders** | pixels along the edge of the promoted box differ (greenish values); the unpromoted box's edge is unchanged; turning it off restores the page exactly (0 pixels differ) |
| **Layout Shift Regions** | inserting a paragraph above others: the screenshot differs from the same insertion without the overlay by 84,600 pixels |

What this shows: paint flashing marks *repaint regions*, and the compositor-driven `transform` case repaints nothing, matching Lesson 48. A `left` change repaints both where the box was and where it is. Layer borders show layers only (a hint-created layer here). I did not read the documented colours (orange, olive, cyan, purple) from pixels, so the colour coding is Reported. **Frame rendering stats** (the FPS overlay) and scrolling-issue overlays are **not measured**.

### 4.5 Throttling and emulation (outside the page, `t4.py`)

- **CPU throttling 4×**: the same 3-million-step loop took 6.6 ms normally and 21.5 ms throttled (3.3×) in one run, and 4.4 ms against 18.2 ms (4.1×) in an earlier one. Throttling slows script and main-thread work by a factor near the setting; it does **not** change the network, the GPU or the compositor's real hardware, so it is a rough stand-in for a slow phone, not a measurement of one.
- **Emulated media features**: `prefers-reduced-motion: reduce` and `prefers-color-scheme: dark` switched from false to true in `matchMedia`.
- **Vision deficiency**: a pure red box changed from (238, 0, 0) to (118, 118, 118) under achromatopsia. It is a filter on the output, applied after the page paints; it does not change layout, styles or contrast results computed in the page.

### 4.6 Observing it from the page (in the page, checks 1–11)

- **Layout shifts** (checks 3–7): growing an element above moves the element below, so the browser reports one entry for it (value above 0, the node, the previous and current rectangle: moved 60 px). A `transform` of the same 60 px reports **nothing** (check 4). A **relative offset** of 60 px **is** reported (check 5): it is not a transform and moves the painted box without moving layout neighbours, yet it counts. Making the *last* element taller moves nothing and reports nothing (check 6). Scripted changes carry `hadRecentInput: false` (check 7).
- **Long animation frames** (checks 8–11): a 120 ms script gave a frame of about 137 ms with the script listed (duration 120), a `blockingDuration` of 70 (the script minus 50 ms), and `styleAndLayoutStart` after the script (check 8). The thrash loop (21 passes over 500 elements, a read after each write) gave a frame over 200 ms whose script reported most of its time as `forcedStyleAndLayoutDuration`, invoked as a `user-callback` (check 9). The same writes with one read at the end produced **no long frame** (check 10). A cheap script followed by a heavy style and layout step (a class change over 6,000 elements) produced a long frame with almost no script time, and the time sits after `styleAndLayoutStart` (check 11).
- **`file://` has no script attribution** (check 1, `t5.py`): the same 120 ms script gave an entry of 121 ms with 0 scripts listed from `file://` and 1 listed from `http://`. Serve your test pages. I did not find out why (Reported for similar entries: sources cross-origin or opaque are not attributed; not verified).
- **Pitfalls found by getting them wrong:** `renderStart` comes before `requestAnimationFrame` callbacks, so use `styleAndLayoutStart` to separate script from rendering; `blockingDuration` is per task, not per frame; a layout-shift source node is `null` after the element has been removed from the document.

### 4.7 The two reports (checks 12–15)

- **`layoutShiftReport(entries)`** returns the total, the total that counts (entries with recent input are excluded), how many were ignored, and the worst sources with the node and how far it moved. Check 12 uses synthetic entries (including an entry with no node, named `(unknown)`); check 13 feeds it the real entry from check 3 (`#m`, 60 px).
- **`frameReport(entries)`** classifies each frame: under 50 ms is `ok`; otherwise `forced-layout` (forced time at least half the script time and a quarter of the frame), `script` (script at least half the frame), `rendering` (time after `styleAndLayoutStart` at least half), or `other`. Check 14 uses synthetic frames, check 15 the real ones from checks 8, 9 and 11: `script`, `forced-layout`, `rendering`.
- **They cannot see:** shifts inside iframes, the *cause* of a rendering-dominated frame (use 4.3), GPU or raster time, or anything under the 50 ms frame threshold.

### 4.8 Other engines (Reported; not measured)

| Statement | Source |
|---|---|
| Safari Web Inspector's Timelines tab has a *Layout & Rendering* timeline listing style invalidations or recalculations, layout, composite and paint; red markers for cascade and layout, green for paint and compositing | WebKit Web Inspector reference, Apple Safari developer help |
| Safari's Elements tab has tools to visualise compositing borders and paint operations; most elements do not get their own compositing layer | Apple Safari developer help |
| Safari's *Rendering Frames* timeline groups work by rendering frame | WebKit blog |
| Firefox has its own Performance tools / Profiler with layout and rendering views | Mozilla DevTools wiki (an old page) |
| First Contentful Paint is available in Chrome, Edge, Firefox and Safari but not measured the same way | Catchpoint (Reported) |
| Whether `layout-shift` and `long-animation-frame` exist in Firefox and Safari | **Not researched** |

Everything numeric in this lesson is Chrome 153 on one machine. Do not carry a number or a colour to another engine.

### 4.9 Source classification

| Claim | Class | Basis |
|---|---|---|
| Layout-shift and LoAF entries, shapes and rules (checks 3–11) | Implementation behaviour (web-exposed API), Chrome 153 | measured in the page |
| Report outputs (12–15) | Course tooling | measured in the page |
| Thrash events in the trace | Implementation behaviour | **outside the page** |
| Invalidation tracking, selector stats | Implementation behaviour, Chrome 153 | **outside the page**, trace |
| Overlay effects (paint flashing, borders, shift regions) | Implementation behaviour | **outside the page**, screenshots |
| Throttling and emulation numbers | Implementation behaviour | **outside the page**, one or two runs |
| No script attribution from `file://` | **Measured, unexplained** | one run each |
| `insertRule` timing not explained by the trace | **Unresolved** | |
| Panel layout, colours, Insights, Frame rendering stats, other engines | **Reported or not measured** | |

---

## 5. Syntax and examples

```js
// Layout shifts, from the field (needs no DevTools)
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) if (!e.hadRecentInput) report(e.value, e.sources.map((s) => s.node && s.node.nodeName));
}).observe({ type: 'layout-shift', buffered: true });

// Long frames with script attribution (serve over http or https)
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) report(frameReport([e])[0]);
}).observe({ type: 'long-animation-frame', buffered: true });
```

```python
# Lab: the same questions in a script (Playwright + the protocol)
s = page.context.new_cdp_session(page)
s.send('Emulation.setCPUThrottlingRate', {'rate': 4})
browser.start_tracing(page=page, categories=['devtools.timeline', 'disabled-by-default-blink.debug',
    'disabled-by-default-devtools.timeline.invalidationTracking'])
```

---

## 6. Step-by-step behavior: one investigation of a janky class toggle

1. Observe a long frame in the field (`frameReport`): kind `rendering`, 110 ms, almost no script. So it is not a script or thrash problem.
2. Reproduce in the lab with a trace and the invalidation categories. The trace shows one Recalculate Style with thousands of elements, reason "Related style rule", scheduled by `changedClass: theme-dark` on the root.
3. Selector stats show a `.theme-dark *` rule attempted on every element. That is the cause: the class reaches everything.
4. Narrow the rule or move the class to a wrapper; re-measure with the same trace.
5. Check with paint flashing that the repaint area shrank, and with layer borders that you did not add layers to fix it.
6. Put the field observer on the fixed page to see whether real users' frames improved.

---

## 7. Visual demonstration: the playground and the outside-the-page probes

Serve the folder (`python3 -m http.server`) and open `playground.html` over `http://`. Opened from `file://`, checks 1, 8, 9 and 15 fail and say why. The page waits for frames and runs about ten seconds; keep the tab visible.

### 7.1 Playground

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L49 rendering from inside the page playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  *, *::before, *::after { box-sizing: border-box; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: what the page can observe about its own rendering without DevTools: layout shifts, long animation frames and forced layout, and two small reports built on them. Frames are waited for, so keep the tab visible.</p>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+[a-z]? /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail === undefined ? '' : JSON.stringify(detail)}`; document.getElementById('out').append(d);
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const frames = (n = 2) => new Promise((res) => { const go = (k) => (k ? requestAnimationFrame(() => go(k - 1)) : res()); go(n); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

  // fixture in the light DOM (layout-shift sources are not reported for shadow DOM nodes)
  const withFixture = async (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:200px;width:400px';
    host.innerHTML = `<style>.fx *{margin:0;box-sizing:border-box}${css}</style><div class="fx">${html}</div>`; document.body.append(host);
    try { await frames(3); return await fn((id) => host.querySelector('#' + id)); } finally { host.remove(); }
  };
  const observe = async (type, action) => {
    const got = []; const o = new PerformanceObserver((l) => got.push(...l.getEntries())); o.observe({ type });
    await frames(2); await action(); await frames(3); await sleep(150); got.push(...o.takeRecords()); o.disconnect(); return got;
  };
  const shiftInfo = (e) => ({ value: e.value, recent: e.hadRecentInput, sources: e.sources.map((s) => ({ id: s.node && s.node.id, dy: s.currentRect.y - s.previousRect.y, fromY: s.previousRect.y })) });

  // ---- report 1: layout shifts ----
  const layoutShiftReport = (entries) => {
    const counted = entries.filter((e) => !e.hadRecentInput);
    return {
      total: +entries.reduce((a, e) => a + e.value, 0).toFixed(4),
      counted: +counted.reduce((a, e) => a + e.value, 0).toFixed(4),
      ignoredForInput: entries.length - counted.length,
      worst: counted.flatMap((e) => e.sources.map((s) => ({ node: s.node ? (s.node.id || s.node.nodeName) : '(unknown)', moved: s.currentRect.y - s.previousRect.y, value: e.value })))
        .sort((a, b) => b.value - a.value).slice(0, 5),
    };
  };
  // ---- report 2: long animation frames, classified ----
  const frameReport = (entries) => entries.map((e) => {
    const scriptMs = e.scripts.reduce((a, s) => a + s.duration, 0), forcedMs = e.scripts.reduce((a, s) => a + s.forcedStyleAndLayoutDuration, 0);
    const renderMs = e.duration - (e.styleAndLayoutStart - e.startTime);
    let kind = 'ok';
    if (e.duration >= 50) kind = forcedMs >= 0.5 * scriptMs && forcedMs >= 0.25 * e.duration ? 'forced-layout' : scriptMs >= 0.5 * e.duration ? 'script' : renderMs >= 0.5 * e.duration ? 'rendering' : 'other';
    return { kind, duration: Math.round(e.duration), blocking: Math.round(e.blockingDuration), scriptMs: Math.round(scriptMs), forcedMs: Math.round(forcedMs), renderMs: Math.round(renderMs) };
  });
  window.layoutShiftReport = layoutShiftReport; window.frameReport = frameReport;
  const synth = (o) => ({ startTime: 0, duration: 100, blockingDuration: 50, renderStart: 90, styleAndLayoutStart: 90, scripts: [], ...o });

  (async () => { try {
    check('0 script attribution needs an http(s) origin: serve this file (python3 -m http.server); from file:// the long-animation-frame entries list no scripts, and checks 8, 9 and 15 would fail', location.protocol !== 'file:', location.protocol);
    // ---- 1 layout shifts ----
    check('1 the browser reports the two entry types used here', ['layout-shift', 'long-animation-frame'].every((t) => PerformanceObserver.supportedEntryTypes.includes(t)), PerformanceObserver.supportedEntryTypes.length);
    const FX = '#c{height:60px;background:#ccc}#m{height:200px;background:#9c9}';
    const HTML = '<div id=c></div><div id=m></div>';
    const margin = await withFixture(FX, HTML, async (g) => { const e = await observe('layout-shift', () => { g('c').style.height = '120px'; }); return e.map((x) => ({ entry: x, value: x.value, recent: x.hadRecentInput, sources: x.sources.map((q) => ({ node: q.node, id: q.node && q.node.id, previousRect: q.previousRect, currentRect: q.currentRect, dy: q.currentRect.y - q.previousRect.y })) })); });
    const mi = margin;
    check('2 growing the element above moves the element below: one entry, value above 0, source #m, moved down 60px', margin.length === 1 && mi[0].value > 0 && eq([mi[0].sources.length, mi[0].sources[0].id, mi[0].sources[0].dy], [1, 'm', 60]), mi);
    const tr = await withFixture(FX, HTML, (g) => observe('layout-shift', () => { g('m').style.transform = 'translateY(60px)'; }));
    check('3 a transform that moves the same box by the same 60px reports no layout shift', tr.length === 0, tr.length);
    const rel = await withFixture(FX, HTML, async (g) => (await observe('layout-shift', () => { g('m').style.position = 'relative'; g('m').style.top = '60px'; })).map((x) => ({ value: x.value, sources: x.sources.map((q) => ({ id: q.node && q.node.id, dy: q.currentRect.y - q.previousRect.y })) })));
    check('4 a relative offset of 60px IS reported (it is not a transform): one entry moving #m down 60px', rel.length === 1 && eq(rel[0].sources.map((s) => [s.id, s.dy]), [['m', 60]]), rel);
    const grow = await withFixture(FX, HTML, (g) => observe('layout-shift', () => { g('m').style.height = '400px'; }));
    check('5 making the last element taller moves nothing: no entry', grow.length === 0, grow.length);
    check('6 scripted changes are not input-driven: hadRecentInput is false', mi[0].recent === false);

    // ---- 2 long animation frames ----
    const loaf = async (setup, action) => {
      await frames(3); await sleep(300);
      const got = []; const o = new PerformanceObserver((l) => got.push(...l.getEntries())); o.observe({ type: 'long-animation-frame' });
      await sleep(100); await setup(); await new Promise((x) => requestAnimationFrame(() => { action(); x(); })); await sleep(400); got.push(...o.takeRecords()); o.disconnect(); return got;
    };
    const mk = (n) => { const host = document.createElement('div'); host.innerHTML = `<style>.lf{width:100px;height:20px}.lg .i2{font-size:18px}</style>${'<div class="lf i2">lorem ipsum dolor sit amet consectetur adipiscing elit sed</div>'.repeat(n)}`; host.style.cssText = 'position:absolute;left:0;top:200px'; document.body.append(host); return host; };
    let host = mk(500);
    const busy = await loaf(async () => {}, () => { const t = performance.now(); while (performance.now() < t + 120); });
    const b0 = busy[0], bs = b0 && b0.scripts[0] || { duration: 0, forcedStyleAndLayoutDuration: 99 };
    check('7 a 120ms script makes a long frame: duration at least 100, blockingDuration is the duration of the script minus 50 (within 5), the script spent under 5ms on forced layout, and rendering began after the script', !!b0 && b0.duration >= 100 && Math.abs(b0.blockingDuration - (bs.duration - 50)) <= 5 && bs.forcedStyleAndLayoutDuration < 5 && b0.styleAndLayoutStart - b0.startTime >= 90, b0 && frameReport([b0]));
    const els = () => host.querySelectorAll('.lf');
    const thr = await loaf(async () => {}, () => { for (let k = 0; k < 21; k++) for (const e of els()) { e.style.width = `${100 + ((Math.random() * 50) | 0)}px`; e.offsetHeight; } });
    const t0 = thr[0], ts = t0 && t0.scripts[0] || { duration: 1, forcedStyleAndLayoutDuration: 0 };
    check('8 reading layout after every write (21 passes over 500 elements) is attributed to the script: forcedStyleAndLayoutDuration is at least half the script duration and the frame lasts at least 200ms, invoked as a user-callback', !!t0 && t0.duration >= 200 && ts.forcedStyleAndLayoutDuration >= 0.5 * ts.duration && ts.invokerType === 'user-callback', t0 && frameReport([t0]));
    const bat = await loaf(async () => {}, () => { for (let k = 0; k < 21; k++) for (const e of els()) { e.style.width = `${100 + ((Math.random() * 50) | 0)}px`; } document.body.offsetHeight; });
    const bt = bat[0], bts = bt && bt.scripts[0];
    check('9 the same writes with one read at the end: no long frame at all, or at most a fifth of it forced', !bt || (bts && bts.forcedStyleAndLayoutDuration <= 0.2 * bt.duration), bt ? frameReport([bt]) : 'no long frame');
    host.remove(); host = mk(6000);
    const rend = await loaf(async () => {}, () => { document.body.classList.add('lg'); });
    document.body.classList.remove('lg'); host.remove();
    const r0 = rend[0];
    check('10 a cheap script followed by heavy style and layout in the rendering step: the long frame has about no script time, the time sits after renderStart', !!r0 && r0.duration >= 50 && r0.scripts.reduce((a, s) => a + s.duration, 0) < 0.2 * r0.duration && (r0.duration - (r0.renderStart - r0.startTime)) >= 0.5 * r0.duration, r0 && frameReport([r0]));

    // ---- 3 reports ----
    const sh = layoutShiftReport([{ value: 0.05, hadRecentInput: false, sources: [{ node: null, previousRect: { y: 10 }, currentRect: { y: 20 } }] }, { value: 0.2, hadRecentInput: true, sources: [{ node: { id: 'menu' }, previousRect: { y: 0 }, currentRect: { y: 80 } }] }, { value: 0.1, hadRecentInput: false, sources: [{ node: { id: 'hero' }, previousRect: { y: 0 }, currentRect: { y: 40 } }] }]);
    check('11 layoutShiftReport: total 0.35, counted 0.15 (the entry with recent input is excluded), one ignored, worst-first, a source with no node is named "(unknown)"', sh.total === 0.35 && sh.counted === 0.15 && sh.ignoredForInput === 1 && eq(sh.worst.map((w) => [w.node, w.moved]), [['hero', 40], ['(unknown)', 10]]), sh);
    const shr = layoutShiftReport(margin.map((x) => ({ value: x.value, hadRecentInput: x.recent, sources: x.sources })));
    check('12 layoutShiftReport on the real entry from check 3 names #m and the 60px move', shr.ignoredForInput === 0 && eq(shr.worst.map((w) => [w.node, w.moved]), [['m', 60]]) && shr.counted === shr.total, shr);
    const fr = frameReport([
      synth({ duration: 120, scripts: [{ duration: 100, forcedStyleAndLayoutDuration: 80 }] }),
      synth({ duration: 120, scripts: [{ duration: 100, forcedStyleAndLayoutDuration: 5 }] }),
      synth({ duration: 120, styleAndLayoutStart: 10, scripts: [{ duration: 3, forcedStyleAndLayoutDuration: 0 }] }),
      synth({ duration: 120, styleAndLayoutStart: 100, scripts: [{ duration: 10, forcedStyleAndLayoutDuration: 0 }] }),
      synth({ duration: 30, scripts: [{ duration: 30, forcedStyleAndLayoutDuration: 30 }] }),
    ]);
    check('13 frameReport classifies synthetic frames: forced-layout, script, rendering, other, and ok for a short frame even if all of it was forced layout', eq(fr.map((f) => f.kind), ['forced-layout', 'script', 'rendering', 'other', 'ok']), fr);
    const real = frameReport([b0, t0, r0]);
    check('14 frameReport on the real frames from checks 8, 9 and 11: script, forced-layout, rendering', eq(real.map((f) => f.kind), ['script', 'forced-layout', 'rendering']), real);
    } catch (e) { check('the playground threw: ' + e.message, false); }
    const n = results.filter(Boolean).length;
    document.getElementById('sum').textContent = `${n} / ${results.length}`;
  })();
</script>
```

### 7.2 Outside the page: Rendering-tab overlays (`t1.py`)

```python
# Rendering-tab options through the Overlay protocol domain; effects read back from screenshots
import io
from PIL import Image
from playwright.sync_api import sync_playwright
H="""<style>body{margin:0}.b{width:100px;height:100px;background:#888;position:absolute;top:20px}</style>
<div id=a class=b style="left:20px"></div><div id=b class=b style="left:300px"></div><div id=t class=b style="left:20px;top:200px;will-change:transform"></div>"""
def shot(pg): return Image.open(io.BytesIO(pg.screenshot())).convert('RGB')
def diff(a,b):
    A,B=a.load(),b.load(); w,h=a.size; n=0; bb=[w,h,0,0]
    for y in range(h):
        for x in range(w):
            if A[x,y]!=B[x,y]: n+=1; bb=[min(bb[0],x),min(bb[1],y),max(bb[2],x),max(bb[3],y)]
    return n,(bb if n else None)
green=lambda c:c[1]>150 and c[0]<120 and c[2]<120
def green_box(im):
    px=im.load(); w,h=im.size; xs=[(x,y) for y in range(0,h,2) for x in range(0,w,2) if green(px[x,y])]
    return (len(xs),[min(x for x,_ in xs),min(y for _,y in xs),max(x for x,_ in xs),max(y for _,y in xs)]) if xs else (0,None)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':600,'height':400}); pg.set_content(H); pg.wait_for_timeout(300)
    s=pg.context.new_cdp_session(pg); s.send('DOM.enable'); s.send('Overlay.enable')
    # 1. Paint flashing
    s.send('Overlay.setShowPaintRects',{'result':True}); pg.wait_for_timeout(200)
    pg.evaluate("a.style.background='#a33'");               print('paint flashing, colour change of #a  :',green_box(shot(pg)))
    pg.wait_for_timeout(1500);                              print('  1.5 s later                          :',green_box(shot(pg)))
    pg.evaluate("t.style.transform='translateX(50px)'");    print('  transform on promoted #t             :',green_box(shot(pg)))
    pg.wait_for_timeout(1500)
    pg.evaluate("b.style.left='320px'");                    print('  left change on #b (x 300..400->320..420):',green_box(shot(pg)))
    s.send('Overlay.setShowPaintRects',{'result':False}); pg.wait_for_timeout(1500)
    # 2. Layer borders: differs from plain only where layers are
    pg.set_content(H); pg.wait_for_timeout(300); base=shot(pg)
    s.send('Overlay.setShowDebugBorders',{'show':True}); pg.wait_for_timeout(500)
    on=shot(pg); o=on.load()
    print('layer borders: edge pixels at promoted box x=18..22:',[o[x,250] for x in range(18,23)],'| unpromoted box x=298..302:',[o[x,60] for x in range(298,303)])
    s.send('Overlay.setShowDebugBorders',{'show':False}); pg.wait_for_timeout(300)
    print('  off again, pixels differing from the base page:',diff(base,shot(pg))[0])
    # 3. Layout shift regions: the overlay changes pixels only when something shifts
    SH="<style>body{margin:0}p{margin:0;height:50px;background:#ccc}</style><p>a</p><p>b</p>"
    def shifted(overlay):
        pg.set_content(SH); pg.wait_for_timeout(300); s.send('Overlay.setShowLayoutShiftRegions',{'result':overlay}); pg.wait_for_timeout(200)
        pg.evaluate("document.body.insertAdjacentHTML('afterbegin','<p style=\"height:40px;background:#fff\"></p>')"); pg.wait_for_timeout(60)
        return shot(pg)
    a,c=shifted(False),shifted(True)
    print('layout shift regions: pixels that differ with the overlay on, same insertion:',diff(a,c)[0])
    b.close()
```

### 7.3 Outside the page: trace events, thrash against batched (`t2.py`)

```python
# What the Performance panel's summary is made of: trace events, thrash versus batched
import json, collections
from playwright.sync_api import sync_playwright
DOC="<style>body{margin:0}.i{width:100px;height:20px}</style><div id=r>"+"<div class=i>x</div>"*500+"</div>"
THRASH="(()=>{const els=document.querySelectorAll('.i');for(let k=0;k<4;k++)for(const e of els){e.style.width=(100+Math.random()*50|0)+'px';e.offsetHeight}})()"
BATCH="(()=>{const els=document.querySelectorAll('.i');for(let k=0;k<4;k++)for(const e of els){e.style.width=(100+Math.random()*50|0)+'px'};document.body.offsetHeight})()"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,js in [('thrash (2000 write+read pairs)',THRASH),('batched (2000 writes, one read)',BATCH)]:
        pg=b.new_page(viewport={'width':600,'height':400}); pg.set_content(DOC); pg.wait_for_timeout(300)
        b.start_tracing(page=pg,categories=['devtools.timeline']); pg.evaluate(js); pg.wait_for_timeout(200)
        ev=json.loads(b.stop_tracing()); ev=ev['traceEvents'] if isinstance(ev,dict) else ev; pg.close()
        tot=collections.defaultdict(float); n=collections.Counter()
        for e in ev:
            if e.get('ph')=='X' and e['name'] in ('Layout','UpdateLayoutTree','Paint'): tot[e['name']]+=e.get('dur',0)/1000; n[e['name']]+=1
        print(name,{k:(n[k],round(v,1)) for k,v in tot.items()})
    b.close()
```

### 7.4 Outside the page: invalidation tracking and selector stats (`t3.py`)

```python
# Invalidation tracking and selector stats: the L47 invalidation-set mechanism, observed
import json, collections
from playwright.sync_api import sync_playwright
DOC="<style>body{margin:0}.i{width:100px;height:20px}.a .i{color:#333}.a .nomatch{color:red}.z{background:#eee}</style><div id=r>"+"<div class=i>x</div>"*50+"</div>"
CATS=['devtools.timeline','disabled-by-default-blink.debug','disabled-by-default-devtools.timeline.invalidationTracking']
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,js in [("class a on the root","r.classList.add('a');document.body.offsetHeight"),("class z on one leaf","document.querySelector('.i').classList.add('z');document.body.offsetHeight"),("insertRule .q{} (matches nothing)","document.styleSheets[0].insertRule('.q{color:red}',0);document.body.offsetHeight")]:
        pg=b.new_page(viewport={'width':600,'height':400}); pg.set_content(DOC); pg.wait_for_timeout(300)
        b.start_tracing(page=pg,categories=CATS); pg.evaluate(js); pg.wait_for_timeout(200)
        ev=json.loads(b.stop_tracing()); ev=ev['traceEvents'] if isinstance(ev,dict) else ev; pg.close()
        print('==',name)
        print('  recalculated elements, by reason:',dict(collections.Counter((e['args']['data'].get('reason'),e['args']['data'].get('nodeName','')[:10]) for e in ev if e['name']=='StyleRecalcInvalidationTracking')))
        for e in ev:
            if e['name']=='ScheduleStyleInvalidationTracking':
                d=e['args']['data']; print('  scheduled:',{k:d[k] for k in ('changedClass','invalidatedSelectorId','nodeName') if k in d}); break
        for e in ev:
            if e['name']=='SelectorStats':
                for t in e['args'].get('selector_stats',{}).get('selector_timings',[]):
                    if t['style_sheet_id']!='ua-style-sheet': print('  selector:',t['selector'],'attempts',t['match_attempts'],'matches',t['match_count'],'fast rejects',t['fast_reject_count'])
                break
    b.close()
```

### 7.5 Outside the page: throttling and emulation (`t4.py`)

```python
# DevTools emulation controls through the protocol: CPU throttling, media features, vision deficiency
import io
from PIL import Image
from playwright.sync_api import sync_playwright
WORK="(()=>{const t0=performance.now();let n=0;for(let i=0;i<3e6;i++){n+=i%7}return performance.now()-t0})()"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':400,'height':200}); pg.set_content("<div style='width:100px;height:100px;background:#e00'></div>")
    s=pg.context.new_cdp_session(pg)
    med=lambda: round(sorted(pg.evaluate(WORK) for _ in range(7))[3],1)
    base=med(); s.send('Emulation.setCPUThrottlingRate',{'rate':4}); t4=med(); s.send('Emulation.setCPUThrottlingRate',{'rate':1})
    print('same loop, ms: normal',base,'| 4x throttle',t4,'| ratio',round(t4/base,2))
    q="[matchMedia('(prefers-reduced-motion: reduce)').matches,matchMedia('(prefers-color-scheme: dark)').matches]"
    print('media features before:',pg.evaluate(q))
    s.send('Emulation.setEmulatedMedia',{'features':[{'name':'prefers-reduced-motion','value':'reduce'},{'name':'prefers-color-scheme','value':'dark'}]})
    print('after setEmulatedMedia:',pg.evaluate(q))
    px=lambda: Image.open(io.BytesIO(pg.screenshot())).convert('RGB').getpixel((50,50))
    n0=px(); s.send('Emulation.setEmulatedVisionDeficiency',{'type':'achromatopsia'}); print('red box pixel: normal',n0,'| achromatopsia',px())
    b.close()
```

### 7.6 Outside the page: script attribution, `file://` against `http://` (`t5.py`)

```python
# Does a long-animation-frame entry list its scripts? Same page, file:// versus http://
import http.server, threading, functools, os, tempfile
from playwright.sync_api import sync_playwright
HTML="""<script>
new PerformanceObserver(l=>{window.r=l.getEntries().map(e=>({d:Math.round(e.duration),scripts:e.scripts.length}))}).observe({type:'long-animation-frame'});
setTimeout(()=>requestAnimationFrame(()=>{const t=performance.now();while(performance.now()<t+120);}),300);
</script>"""
d=tempfile.mkdtemp(); open(os.path.join(d,'p.html'),'w').write(HTML)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8793),functools.partial(http.server.SimpleHTTPRequestHandler,directory=d)); threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for url in ('file://'+d+'/p.html','http://127.0.0.1:8793/p.html'):
        pg=b.new_page(); pg.goto(url); pg.wait_for_timeout(1500); print(url.split(':')[0],pg.evaluate("window.r")); pg.close()
    b.close()
```

---

## 8. Real-world applications

- **Field monitoring of CLS and frame health** with the same two observers, sending only aggregated reports.
- **CI performance budgets:** a script that traces a key interaction and fails if Layout events or recalculated elements exceed a limit.
- **Design-system changes:** run the invalidation trace on a theme toggle before and after.
- **Debugging "my fixed header jumps":** layout-shift sources name the node, layer borders and `containingBlockTraps` ([Lesson 48](48_layout_paint_composite.md)) the cause.
- **Cross-device checks:** throttling plus a real device; the former alone is not enough.

---

## 9. Alternatives and trade-offs

| Need | Option | Trade-off |
|---|---|---|
| Find the slow stage once | DevTools Performance panel | rich, one run, tool overhead |
| Monitor every user | `PerformanceObserver` | cheap, lower detail, no stack for rendering-dominated frames |
| Why was it recalculated? | invalidation tracking trace | needs the extra categories; verbose |
| See repaint areas | paint flashing | visual only; flash fades; screenshot-based automation is fragile |
| Simulate a slow device | CPU throttling | scales main-thread work only |
| Real-device truth | remote debugging a phone | closest to users; slowest loop |

---

## 10. Common mistakes and misconceptions

1. **"The panel is the truth."** It is one traced run with the tool on.
2. **"Throttling 4× is a mid-range phone."** It slows the CPU by a factor; it does not model memory, GPU or network.
3. **"A transform animation can shift my layout score."** Not measured to: a transform reports no shift, a relative offset does (check 5).
4. **"Long frame equals slow script."** A rendering-dominated frame can have almost no script (check 11).
5. **"`blockingDuration` is frame minus 50."** It is per task (check 8).
6. **"I opened it from the file system and the field has no scripts."** Serve it over http.
7. **"`renderStart` is when scripts finish."** It comes before animation-frame callbacks.
8. **"Paint flashing shows layout."** It shows repaint; a layout-only change that repaints nothing does not flash.
9. **"The colours in the docs are what you will see."** I could not confirm them from pixels.

---

## 11. Debugging techniques

- **Start from a symptom:** a long frame (`frameReport` kind), a shift (`layoutShiftReport` node), or a repaint area (paint flashing).
- **Script-dominated:** the script list in the entry, or the flame chart (Reported).
- **Forced-layout-dominated:** group reads and writes ([Lesson 48](48_layout_paint_composite.md)).
- **Rendering-dominated:** trace with invalidation tracking and selector stats (4.3).
- **Paint-heavy:** paint flashing, then layer borders.
- **Always:** repeat three times; discard the first; note whether throttling was on.

---

## 12. Best practices

- Record the tool settings with every measurement (throttling, categories, headless or not).
- Prefer a field observer plus a lab trace over either alone.
- Serve test pages over http(s) when you depend on script attribution.
- Do not treat a trace's element count as work (Lesson 47); time it.
- Verify the Chrome behaviour in the other engines you ship to before making a rule out of it (judgment).
- Keep overlays off during timing runs.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in Chrome 153.

**E1.** Growing a 60 px-high element above another: how many layout-shift entries, and what do the sources say?
<details markdown="1"><summary>Answer</summary>One entry; the node below, moved 60 px (check 3).</details>

**E2.** Which reports a shift: `transform: translateY(60px)` or `position: relative; top: 60px`?
<details markdown="1"><summary>Answer</summary>The relative offset only (checks 4, 5).</details>

**E3.** A 120 ms script in a frame: what are the frame's `blockingDuration` and the script's forced layout time, roughly?
<details markdown="1"><summary>Answer</summary>About 70 ms and about 0 (check 8).</details>

**E4.** The thrash loop and the batched loop do the same writes. Which produces a long frame?
<details markdown="1"><summary>Answer</summary>The thrash loop; batched produced none (checks 9, 10).</details>

**E5.** How many Layout events do 2,000 write-read pairs produce against 2,000 writes and one read?
<details markdown="1"><summary>Answer</summary>1,957 against 1 (4.2).</details>

**E6.** Add class `a` to a root with 50 `.i` children under `.a .i` and `.a .nomatch`: how many elements are recalculated, and is `.a .nomatch` tried?
<details markdown="1"><summary>Answer</summary>50; no (4.3).</details>

**E7.** Paint flashing: does a `transform` on a promoted box flash? Does a `left` change?
<details markdown="1"><summary>Answer</summary>No; yes, over the old and new areas (4.4).</details>

**E8.** The same 120 ms script opened from `file://` and `http://`: what differs in the long-frame entry?
<details markdown="1"><summary>Answer</summary>`scripts` has 0 entries from `file://` and 1 from `http://` (4.6).</details>

**E9 (audit).** A frame is 110 ms with 2 ms of script and `styleAndLayoutStart` 5 ms after it began. What does `frameReport` call it, and what do you do next?
<details markdown="1"><summary>Answer</summary>`rendering`; take an invalidation trace and look at selector stats (4.3).</details>

**E10 (design).** Your team wants a CI gate for "no frame over 100 ms in the checkout flow". Which instrument do you use, what does it miss, and what would you not claim?
<details markdown="1"><summary>Suggested answer (judgment)</summary>A Playwright run with a long-animation-frame observer served over http, with CPU throttling noted. It misses GPU and raster time and other engines. Do not claim the result predicts a phone.</details>

*Not confirmed:* none of these are marked completed in the roadmap until you say so.

---

## 14. Active recall (without looking)

1. What three kinds of data do DevTools panels draw on?
2. What did a thrash produce in the trace, and what does a batched update produce?
3. What does invalidation tracking add, and what did it show about a class change?
4. What does paint flashing show, and what did it show for a transform and for `left`?
5. Which kinds of change report a layout shift?
6. Why use `styleAndLayoutStart`, and what is `blockingDuration` computed over?
7. What does CPU throttling not model?
8. What is Chrome-only in this lesson?

---

## 15. Interview preparation

1. *How would you find why a page janks?* Reproduce, trace, classify the long frames (script, forced layout, rendering), then drill into the cause.
2. *How do you monitor CLS in production?* A `layout-shift` observer excluding entries with recent input.
3. *What is forced reflow?* A layout forced by reading geometry after a write; in the trace many Layout events inside one script call.
4. *Does a transform count as a layout shift?* No (measured); a relative offset does.
5. *Is CPU throttling a phone?* No; it scales main-thread work only.
6. *What do you not know?* Other engines' numbers and the cause of the unexplained points (judgment).

---

## 16. Key takeaways

- DevTools panels are views over traces, protocol commands and page APIs; each can be scripted.
- Thrash shows as thousands of Layout events (1,957 against 1 here).
- Invalidation tracking and selector stats show *why*: a class change recalculated only what its rules could reach, with a fast reject for the rest.
- Paint flashing, layer borders and shift regions work through the `Overlay` protocol; a transform on a promoted layer repaints nothing.
- Layout shifts: margin and relative offset report, transform does not, resizing the last element does not.
- Long animation frames separate script, forced layout and rendering, but only over http(s) and with `styleAndLayoutStart`, not `renderStart`.
- Everything numeric here is Chrome 153 on one machine; Safari and Firefox are Reported only.

---

## 17. References

- Chrome DevTools: [Discover issues with rendering performance](https://developer.chrome.com/docs/devtools/rendering/performance), [Performance features reference](https://developer.chrome.com/docs/devtools/performance/reference), [Rendering tab overview](https://developer.chrome.com/docs/devtools/rendering).
- Safari / WebKit: [Web Inspector Timelines tab](https://webkit.org/web-inspector/timelines-tab/), [Improve rendering performance (Safari Developer Help)](https://support.apple.com/en-ie/guide/safari-developer/dev5d2cded95/mac), [Introducing the Rendering Frames Timeline](https://webkit.org/blog/3996/introducing-the-rendering-frames-timeline/).
- Firefox: [Mozilla DevTools/Performance (wiki)](https://wiki.mozilla.org/DevTools/Performance).
- Cross-browser caution: [Catchpoint: why First Contentful Paint doesn't work as a cross-browser metric](https://www.catchpoint.com/blog/why-first-contentful-paint-doesnt-work-as-a-cross-browser-metric).
- In this course: [Lesson 20](20_stacking_contexts.md), [Lesson 47](47_parsing_dom_cssom_style.md), [Lesson 48](48_layout_paint_composite.md).

*Say `next` for Lesson 50 — CSS Delivery and Loading Performance.*
