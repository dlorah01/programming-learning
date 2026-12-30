---
layout: default
title: "Lesson 38 — Scroll-Driven Animations and View Transitions"
---
# Lesson 38 — Scroll-Driven Animations and View Transitions

> Module 13 — Motion · Lesson 3 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 37](37_keyframes_motion.md) · Next: Lesson 39 — Generated Content and Interaction States *(say `next`)*

**Prerequisites:** [Lesson 37](37_keyframes_motion.md) (keyframes, fill modes, `getAnimations()`), [Lesson 36](36_transforms_transitions.md) (transitions and the before-change style), [Lesson 21](21_overlays_and_top_layer.md) (top layer, `<dialog>`, popover), [Lesson 29](29_media_queries.md) (`prefers-reduced-motion`).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getComputedStyle()` and the Web Animations API. Scroll positions are set by script and read after two animation frames; transitions and animations are paused and sampled at fixed times, except checks 18–23, which run real view transitions. The playground in section 7 is one page with a **self-checking console script**: it passes 24/24 with and without emulated reduced motion, and twenty-eight deliberate edits (a changed easing, a changed scroll axis, a swapped shorthand order, a changed base value, a changed scroller position, a changed box size, a changed range name, a changed range length, a changed fill mode, a missing `timeline-scope`, a changed WAAPI axis, a wrong reduced-motion query, changed `@starting-style` values, a removed `allow-discrete` in three places, a removed `overlay` transition, a moved `await`, a changed global transition duration, a changed author duration, a changed view-transition name, a removed `skipTransition()`, changed transition types, a narrowed override selector, an unguarded `@supports`, a removed `@starting-style`, and a disabled reduced-motion block) each make a check fail. Two of my first edits were not real catches (an equivalent fill-mode edit, because the base value equalled the first keyframe, and a selector edit, because one `animation: none` on the group already removes every pseudo-element animation); I fixed the checks and re-ran. Only Chrome was measured; support for other browsers comes from the sources cited. I did not measure performance or main-thread versus compositor behaviour.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L37)* With `animation: k 1s linear 1s` and no fill mode, what does the element show during the delay?
2. *(L37)* How do you freeze a CSS animation at 500 ms to read its value?
3. *(L36)* Why does a newly inserted element not transition, and what would fix that without `@starting-style`?
4. *(L36)* Does `transition: all 1s` animate `display`?
5. *(L21)* What does `<dialog>.showModal()` put the dialog into?
6. *(L37)* What does `prefers-reduced-motion` do by itself?

(Answers: 1. its ordinary style (the flash), unless fill is `backwards` or `both` · 2. `el.getAnimations().forEach(a => { a.pause(); a.currentTime = 500 })` · 3. there was no before-change style; add the class after a style flush or a frame · 4. `all` includes only animatable properties, and `display` is discrete, so by default no (this lesson measures the opt-in) · 5. the top layer, with a `::backdrop` · 6. nothing: it reports a preference.)

---

## 1. Learning objectives

After this lesson you can:

1. Drive a keyframe animation from scroll with `animation-timeline: scroll()`, a named `scroll-timeline`, or a `ViewTimeline`, and predict the value at a scroll position.
2. Choose the right range (`cover`, `entry`, `contain`, `exit`, lengths, percentages) and the right fill mode.
3. Explain why `animation-timeline` before the `animation` shorthand is lost, and when `timeline-scope` is needed.
4. Use `@starting-style` and `transition-behavior: allow-discrete` for entry and exit effects, including from `display: none` and on dialogs.
5. Use `document.startViewTransition()`: its promise order, the pseudo-element tree, naming, failure modes and customization.
6. Explain what a cross-document view transition needs.
7. Decide, with support data, what needs a fallback.
8. Handle reduced motion for all three features.
9. Audit a page with `scrollMotionReport()`.

---

## 2. Context and motivation

Lessons 36 and 37 gave you two clocks: a transition starts when a value changes, and a keyframe animation runs on the document clock. This lesson adds three more triggers for the same machinery. A scroll position can be the clock (progress bars, parallax, reveal-on-scroll). The *first style* of an element can be the starting state (entry effects, from `display: none`, in the top layer). And the *difference between two page states* can be animated for you by the browser (view transitions).

For Angular, React and Next.js, these replace a lot of JavaScript: `IntersectionObserver` reveal code, scroll listeners, mount/unmount animation libraries and shared-element transitions. They also have sharp edges: a timeline lost by shorthand order, a named timeline that does not reach a sibling, a view transition that fails because two elements share a name, and exit animations that need an explicit opt-in for `display`.

---

## 3. Conceptual explanation (mental model)

**Mental model: an animation always has a timeline. The default timeline is the document clock; a scroll timeline maps scroll position to progress; a view transition is a browser-made animation between a "before" snapshot and an "after" live page; `@starting-style` supplies the missing "before" for a transition.**

1. **Same animation, different clock.** A scroll-driven animation is a normal `@keyframes` animation (L37) whose time comes from scroll progress, not seconds. Fill modes, easing, `getAnimations()`, composition: all the same.
2. **Progress is a range.** A scroll timeline spans the whole scroll range. A view timeline spans from the moment a subject starts entering the scrollport to the moment it has left; named sub-ranges (`entry`, `contain`, `exit`) cut that into parts.
3. **A transition needs a before and an after.** For a new element the before does not exist; `@starting-style` provides it. For `display`, a discrete property, `allow-discrete` opts in to transitioning it.
4. **A view transition is a snapshot, a swap and a cross-fade.** The browser captures the old state as images, runs your update, captures the new state live, and animates pseudo-elements between them. You style that pseudo-element tree with ordinary CSS animations.
5. **Everything is still observable.** Animations are `CSSAnimation`, `CSSTransition`, and, for view transitions, animations whose `effect.pseudoElement` names the pseudo-element.

---

## 4. Technical explanation

### 4.1 Scroll progress timelines: `scroll()`

```css
@keyframes grow { from { scale: 0 1; } to { scale: 1 1; } }
.bar { animation: grow linear both; animation-timeline: scroll(root); }
```

On a 200×100 scroller whose content scrolls 900px, an element animated 0→100px with `animation-timeline: scroll()` had the values 0, 25, 50, 100 at 0, 25%, 50% and 100% of the scroll range; `getAnimations()[0].timeline` was a `ScrollTimeline` (check 1). My test animation had `1s` as duration; the progress followed scroll over the whole range, not the clock.

- `scroll()` takes an optional scroller (`nearest` default, `root`, `self`) and axis (`block` default, `inline`, `x`, `y`). `scroll(self inline)` on a scroller animating itself gave 0, 50, 100 across the horizontal range (check 2).
- A **named** timeline: `scroll-timeline: --t block` on the scroller, `animation-timeline: --t` on a descendant; value 50 at half (check 2).
- **"Nearest" follows the containing-block chain.** With a positioned scroller the timeline's source was the scroller; with a *static* scroller and an absolutely positioned child, the source was the page's root scroller (check 5). If a scroll animation follows the wrong scroller, look at `position`.
- **A scroller that cannot scroll** leaves the timeline without a time (`currentTime` null) and the element at its base value (7px in my test) (check 4).
- **Shorthand order.** `animation` resets `animation-timeline` to `auto`. With `animation-timeline: scroll(); animation: …` the computed timeline was `auto` and the animation ran on a `DocumentTimeline`; written after the shorthand, it held (check 3). The same applies to `animation-range`, which the shorthand also resets in the spec; I measured only `animation-timeline`.
- **JavaScript.** `el.animate(keyframes, { timeline: new ScrollTimeline({ source, axis }), fill: 'both' })` gave 50 at half (check 11). `CSS.supports('animation-timeline: scroll()')` and `CSS.supports('animation-range: entry 0% exit 100%')` were true in Chrome 153 and a bogus value was false.

### 4.2 View progress timelines: `view()` and ranges

`animation-timeline: view()` ties progress to the element's own position in its scroller. In my test the scroller was 100px high and the 50px subject started 300px into the content, so the **cover** range (from the subject's leading edge touching the scrollport to its trailing edge leaving) ran from `scrollTop` 200 to 350 (check 6).

| Range | Meaning (this test) | `scrollTop` span | 0 → 50 → 100 at |
|---|---|---|---|
| `cover` (default) | whole pass | 200–350 | 200, 275, 350 |
| `entry` | leading edge entering until fully inside | 200–250 | 200, 225, 250 |
| `contain` | fully inside the scrollport | 250–300 | 250, 275, 300 |
| `exit` | starting to leave until gone | 300–350 | 300, 325, 350 |

(Check 6 for `cover`, check 7 for the other three.) With `fill: both` the first value is held before the range and the last after it; with no fill mode, the effect applies only inside the range and the element has its base value outside (check 9). Base `left: 20px`, no fill: 20 outside, 16.7 at 225.

`animation-range` accepts lengths and percentages. In my test `animation-range: 100px 200px` counted from the **start of the cover range**: 0 at `scrollTop` 300, 50 at 350, 100 at 400. `25% 75%` of cover put the start at 237.5 (16.7 at 250, 83.3 at 300) (check 8). The longhands compute as `animationRangeStart` and `animationRangeEnd`: `animation-range: entry 20% cover 80%` gave `entry 20%` and `cover 80%`.

- **Named view timelines and `timeline-scope`.** `view-timeline: --v block` on the subject is visible to its own descendants and, by default, not to siblings of the scroller. A sibling animated with `animation-timeline: --v` had no timeline until a common ancestor declared `timeline-scope: --v`; then it was a `ViewTimeline` with value 50 (check 10).
- Not measured: `view-timeline-inset`, `animation-range` with both the `entry-crossing` and `exit-crossing` names beyond one sample (identical to `entry` in my layout), and `scroll-timeline-axis` combinations.

### 4.3 Feature detection and reduced motion for scroll-driven animations

- **Detection.** Wrap scroll-driven rules in `@supports (animation-timeline: scroll())`; Chrome's guidance recommends testing both `animation-timeline` and `animation-range`. The playground's own `.bar` rule does this (check 24 audits it).
- **Reduced motion.** An unmodified scroll-driven animation still ran under emulated reduced motion (1 animation, value 50); an `animation: none` override inside `@media (prefers-reduced-motion: reduce)` removed it (check 12). Scroll-linked motion is exactly the motion that vestibular settings are about (judgment), so give it a reduced alternative.

### 4.4 `@starting-style`: the missing before-change style

L36 measured that a new element does not transition. With `@starting-style`:

```css
.e { opacity: 1; transition: opacity 1s linear; }
@starting-style { .e { opacity: 0; } }
```

a new `.e` created a `CSSTransition` on `opacity`, with value 0.5 at 500 ms; without the rule, no animation; the nested form (`.e { @starting-style { opacity: 0 } }`) behaved the same (check 13). From `display: none`: with `.e { display: none; … } .e.on { display: block; opacity: 1 }` and `@starting-style { .e.on { opacity: 0 } }`, adding `on` started 1 transition (0.5 at 500 ms); without the starting rule, none (check 14). Later changes use ordinary transitions: toggling a class that set `opacity: .2` gave a normal transition (0.6 at 500 ms; measured outside the playground).

### 4.5 `transition-behavior: allow-discrete`: exit effects and `display`

`display` is not interpolable, so by default it flips and takes the animation with it. With the opt-in:

```css
.e { transition: opacity 1s linear, display 1s linear allow-discrete; }
.e.off { display: none; opacity: 0; }
```

transitions ran on `display` and `opacity`; at 0, 500 and 1000 ms the values were `block, 1`, `block, 0.5` and `none, 0`; display flipped to `none` only at the end. Without `allow-discrete` the display was `none` immediately and nothing transitioned. `all 1s linear allow-discrete` also worked (check 15). The spec's general rule is that discrete values flip at 50% progress; for `display` I measured "at the end" (display was still `block` at 999 ms in my first run), so I do not generalize to other discrete properties.

- **Order matters.** `transition-behavior: allow-discrete` written *before* the `transition` shorthand was reset to `normal` and nothing transitioned; after the longhands it worked (check 16). Putting `allow-discrete` inside the shorthand, per property, avoids the problem (web.dev recommends this).
- **Dialogs and top layer.** For a modal `<dialog>` with `@starting-style` on `dialog[open]`, entry transitioned `opacity` only (0.5 at 500 ms). On `close()`, `display`, `opacity` and `overlay` all started transitions, `display` was still `block` at 500 ms and `open` was already false (check 17). I did not measure whether the dialog stays visually in the top layer and above other content for the whole exit; the `overlay` property and `display` animation were not Baseline when web.dev wrote about them in August 2024, and still are not: `overlay` is Chrome/Edge only, and Firefox 162 does not transition `display`.

### 4.6 Same-document view transitions

```js
const vt = document.startViewTransition(() => updateDOM());
await vt.ready;      // pseudo-elements exist, animations are starting
await vt.finished;   // animations done
```

- **Order.** The call returned first, then the update callback ran, then `updateCallbackDone` resolved, then `ready`, then `finished`. `:active-view-transition` matched the root element during the transition and not after (check 18).
- **The pseudo-element tree.** For a page with one element named `card`, the animations in `document.getAnimations({ subtree: true })` included `::view-transition-group(root)`, `::view-transition-group(card)`, and `::view-transition-old(...)` and `::view-transition-new(...)` for both. Every default animation lasted 250 ms (check 19). The default for `root` is a cross-fade of old and new.
- **Naming.** `view-transition-name: card` makes an element its own group; the same name on an old and a new element (one in each state) makes them one group that morphs. Names must be unique among elements being captured: with two `card` elements, `ready` rejected with `InvalidStateError`, but the update still ran and `finished` resolved (check 21).
- **Customizing.** Ordinary CSS targets the pseudo-elements: `::view-transition-group(*) { animation-duration: 2s }` changed the group animations to 2000 ms (check 20).
- **Skipping and failing.** `skipTransition()` made `ready` reject with `AbortError`; the update still ran; `finished` resolved (check 21). If the update callback throws, `ready`, `updateCallbackDone` and `finished` all reject with that error (measured outside the playground).
- **Types.** `startViewTransition({ update, types: ['slide'] })` made `:active-view-transition-type(slide)` match and `vt.types` equal `["slide"]` in Chrome (check 22). Firefox 144 shipped same-document view transitions without types; it added them in 147 (Chrome 125, Safari 18.2).
- **Turning it off.** `animation: none` on `::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*)` left no pseudo-element animations running once `ready` resolved, and `finished` still resolved; I measured about 50 ms in one run. `animation: none` on `::view-transition-group(*)` alone also left none, which I did not explain, so use all three (check 23). This is the usual reduced-motion override, and the playground page has it.
- **Layout.** In my one test `view-transition-name` on a `position: relative` ancestor did not change where its `position: fixed` child was (7px before and after) and left `isolation` at `auto`. I did not measure stacking in general.

### 4.7 Cross-document view transitions

With two same-origin pages that both contain `@view-transition { navigation: auto; }`, a link click produced a `pagereveal` event on the new page whose `viewTransition` was set, and the transition had 5 pseudo-element animations when `ready` resolved. When only the old page opted in, `pagereveal` fired with no `viewTransition`. (Measured with a fake origin served through request interception; one run.) Not measured: `pageswap`, render blocking, types across documents and cross-origin navigation.

### 4.8 Frameworks

I did not measure Angular, React or Next.js router integrations. The facts above are what they build on: the update callback must make the DOM change synchronously enough for the browser to snapshot it, names must be unique, and the same reduced-motion overrides apply. Treat any framework helper as an implementation detail to verify.

### 4.9 Support status (reported, retrieved 2026-11-25)

| Feature | Status |
|---|---|
| Scroll-driven animations (`animation-timeline`, `scroll-timeline`, `view-timeline`) | explorer: Baseline Newly available since 2026-10-27, Widely expected 2029-04-27; Chrome 115, Edge 115, Firefox 159 (2026-10-27), Safari 26. An older snapshot of the same explorer (surfaced by search) showed limited availability, blocked by Firefox since September 2025 |
| Same-document view transitions (`startViewTransition`, `view-transition-name`) | explorer: Baseline Newly available since 2025-10-14; Chrome 111 (Chrome docs) |
| `view-transition-class`, `match-element`, `:active-view-transition` | web.dev: Baseline Newly available with Firefox 144 (2025-10-14); the explorer shows `:active-view-transition` Newly available since 2026-01-13 |
| View transition types | all engines since Firefox 147 (Chrome 125, Safari 18.2) |
| Cross-document view transitions | Baseline Newly available since 2026-12-08 (Chrome 126, Safari 18.2, Firefox 162) |
| `@starting-style` | explorer: Baseline Newly available since 2024-08-06, Widely expected 2027-02-06; Chrome 117, Safari 17.5, Firefox 129 |
| `transition-behavior: allow-discrete` | explorer: Newly available since 2024-08-06 |
| Animating `display` and `overlay` in all engines | still not Baseline: `display` animates in Chrome 117 and Safari 18 but not in Firefox (the playground's check 15 fails in Firefox 162); `overlay` is Chrome/Edge 117 only |

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Scroll and view timelines, ranges, fill, shorthand order, `timeline-scope`, containing-block rule | Standard | measured |
| `ScrollTimeline` and `CSS.supports` results | Implementation (Chrome 153) | measured |
| `@starting-style`, `allow-discrete`, dialog entry and exit | Standard | measured |
| What `display` does at 999 ms versus the spec's 50% rule | **Implementation behaviour** | one measurement; not generalized |
| Dialog stays in the top layer during exit | **Not measured** | |
| View transition order, tree, names, skipping, errors, types, overrides | Standard | measured |
| Cross-document opt-in | Standard | measured once with a fake origin |
| Why one `animation: none` on the group removes every animation | **Not understood** | observed |
| Framework router behaviour | **Not measured** | |
| Compositor, performance, off-main-thread claims | **Not measured** | |
| Which effects are tasteful, durations, parallax | **Engineering judgment** | |
| Support dates | Reported | explorer, web.dev, Chrome docs |

---

## 5. Syntax and examples

```css
/* 1. Reading progress bar, guarded and with a reduced-motion fallback */
@keyframes grow { to { scale: 1 1; } }
@supports (animation-timeline: scroll()) {
  .progress { scale: 0 1; transform-origin: 0 50%; animation: grow linear both; animation-timeline: scroll(root); }
}
@media (prefers-reduced-motion: reduce) { .progress { animation: none; scale: 1 1; } }

/* 2. Reveal as a card enters the scrollport (timeline AFTER the shorthand) */
@keyframes reveal { from { opacity: 0; translate: 0 24px; } to { opacity: 1; translate: 0 0; } }
.card { animation: reveal linear both; animation-timeline: view(); animation-range: entry 0% entry 100%; }

/* 3. Named timeline reaching a sibling */
.page { timeline-scope: --hero; }
.hero { view-timeline: --hero block; }
.nav  { animation: fade linear both; animation-timeline: --hero; animation-range: exit; }

/* 4. Entry and exit for a popover or dialog */
dialog { opacity: 0; transition: opacity .2s, display .2s allow-discrete, overlay .2s allow-discrete; }
dialog[open] { opacity: 1; }
@starting-style { dialog[open] { opacity: 0; } }

/* 5. View transition with an override */
document.startViewTransition(() => render(next));  /* JS */
::view-transition-group(root) { animation-duration: 200ms; }
@media (prefers-reduced-motion: reduce) {
  ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none; }
}

/* 6. Cross-document opt-in, in both pages */
@view-transition { navigation: auto; }
```

(Example 5 mixes JavaScript and CSS for brevity; they are separate files.) Example 2 keeps `animation-timeline` after the shorthand (4.1), and the `.progress` bar sets its own reduced end state, so no information is lost when the animation is removed.

---

## 6. Step-by-step behavior: a card revealed with `animation-timeline: view()` and `animation-range: entry`

1. Style resolution finds `animation-name: reveal` and a `view()` timeline; the timeline's subject is the card, its source the nearest scroll container (by containing-block chain).
2. The browser computes the card's cover range and, inside it, the `entry` span.
3. Before the card reaches the scrollport the timeline has progress below the range; with `fill: both` the `from` keyframe applies (opacity 0).
4. As you scroll, progress inside `entry` maps linearly to the keyframes (`linear` easing): 50% progress is opacity 0.5, then 1 when the card is fully inside.
5. After the span, `both` holds the last keyframe; scrolling back reverses it exactly, because the time comes from scroll, not a clock.
6. If the timeline's scroller cannot scroll, the animation has no time and the card shows its base style (4.1).

---

## 7. Visual demonstration: the playground and the audit

Save as `scroll-motion-playground.html` and open it. It prints PASS/FAIL per check and `24 / 24` at the end; the checks take a few seconds, and the page flickers once or twice while real view transitions run. The page's own `.bar` is a scroll progress bar (scroll the page) and `.panel` uses `@starting-style` and `allow-discrete`. Run `scrollMotionReport()` in the console: it lists scroll-timeline rules and whether each is inside `@supports`, timelines written before the `animation` shorthand, `display` transitions without `allow-discrete`, the number of `@starting-style` rules and the number of reduced-motion overrides. In my run it found one timeline rule (guarded), no warnings, one `@starting-style` rule and two overrides.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L38 scroll-driven animations, view transitions and starting-style playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; min-height: 150vh; }
  /* The page's own features, so scrollMotionReport() has something real to report. */
  @keyframes grow { from { scale: 0 1; } to { scale: 1 1; } }
  @supports (animation-timeline: scroll()) {
    .bar { position: fixed; inset: 0 0 auto 0; height: 4px; background: #357; transform-origin: 0 50%;
      animation: grow linear both; animation-timeline: scroll(root); }
  }
  .panel { opacity: 1; transition: opacity .2s, display .2s allow-discrete; }
  .panel.hidden { display: none; opacity: 0; }
  @starting-style { .panel { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) {
    .bar { animation: none; }
    ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none; }
  }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<div class="bar"></div>
<p class="panel">panel</p>
<div id="lab" style="position: fixed; left: 0; top: 0; width: 0; height: 0; opacity: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+ /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  const raf = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const cs = (e) => getComputedStyle(e);
  const r1 = (v) => Math.round(parseFloat(v) * 10) / 10;
  // One scenario = one shadow root at the viewport origin, removed afterwards.
  const scene = async (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = await fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  const K = '@keyframes k{from{left:0px}to{left:100px}}';
  const SCROLLER = '#s{position:relative;width:200px;height:100px;overflow:auto}#in{height:1000px}#a{position:absolute;width:10px;height:10px;';
  // Scroll the scroller to each position, wait two frames (timelines update with rendering), read left.
  const sample = async (s, a, ys, prop = 'left') => { const out = []; for (const y of ys) { s.scrollTop = y; await raf(); out.push(r1(cs(a)[prop])); } return out; };

  (async () => {
    // 1. scroll(): nearest scroller, block axis, progress = scroll fraction
    const c1 = await scene(K + SCROLLER + 'animation:k 1s linear both;animation-timeline:scroll()}', '<div id=s><div id=in><div id=a></div></div></div>', async (r, $) => {
      const max = $('s').scrollHeight - $('s').clientHeight;
      return [max, await sample($('s'), $('a'), [0, max / 4, max / 2, max]), $('a').getAnimations()[0].timeline.constructor.name]; });
    check('1 scroll(): at 0, 25%, 50%, 100% of the scroll range the value is 0, 25, 50, 100, driven by a ScrollTimeline (the 1s duration does not set the pace)',
      c1[0] === 900 && eq(c1[1], [0, 25, 50, 100]) && c1[2] === 'ScrollTimeline', JSON.stringify(c1));

    // 2. scroll(self inline) and a named scroll-timeline
    const c2 = await scene('@keyframes k2{from{top:0px}to{top:100px}}#s{position:relative;width:200px;height:100px;overflow:auto;animation:k2 1s linear both;animation-timeline:scroll(self inline)}#in{width:1000px;height:50px}', '<div id=s><div id=in></div></div>', async (r, $) => {
      const s = $('s'), max = s.scrollWidth - s.clientWidth, out = []; for (const x of [0, max / 2, max]) { s.scrollLeft = x; await raf(); out.push(r1(cs(s).top)); } return out; });
    const c2b = await scene(K + '#s{scroll-timeline:--t block;position:relative;width:200px;height:100px;overflow:auto}#in{height:1000px}#a{position:absolute;width:10px;height:10px;animation:k 1s linear both;animation-timeline:--t}', '<div id=s><div id=in><div id=a></div></div></div>', async (r, $) => {
      const s = $('s'); return await sample(s, $('a'), [(s.scrollHeight - s.clientHeight) / 2]); });
    check('2 scroll(self inline) on the scroller\'s own animation: 0, 50, 100 across the horizontal range; a named scroll-timeline: --t block on the scroller drives a descendant (50 at half)', eq(c2, [0, 50, 100]) && eq(c2b, [50]), [c2, c2b]);

    // 3. The animation shorthand resets animation-timeline
    const c3 = await scene(K + SCROLLER + 'animation-timeline:scroll();animation:k 1s linear both}#b{position:absolute;top:20px;width:10px;height:10px;animation:k 1s linear both;animation-timeline:scroll()}', '<div id=s><div id=in><div id=a></div><div id=b></div></div></div>', async (r, $) => {
      $('s').scrollTop = ($('s').scrollHeight - $('s').clientHeight) / 2; await raf();
      return [cs($('a')).animationTimeline, cs($('b')).animationTimeline, $('a').getAnimations()[0].timeline.constructor.name, $('b').getAnimations()[0].timeline.constructor.name, r1(cs($('b')).left)]; });
    check('3 animation-timeline written before the animation shorthand is reset to auto (a DocumentTimeline); written after, it holds (ScrollTimeline, value 50)',
      eq(c3, ['auto', 'scroll()', 'DocumentTimeline', 'ScrollTimeline', 50]), JSON.stringify(c3));

    // 4. A scroller that cannot scroll leaves the animation inactive
    const c4 = await scene(K + '#s{position:relative;width:200px;height:100px;overflow:auto}#a{position:absolute;width:10px;height:10px;left:7px;animation:k 1s linear both;animation-timeline:scroll()}', '<div id=s><div id=a></div></div>', async (r, $) => {
      await raf(); const an = $('a').getAnimations()[0]; return [cs($('a')).left, String(an.currentTime), String(an.timeline.currentTime)]; });
    check('4 scroll() on a scroller with nothing to scroll: the timeline has no time (null) and the element keeps its base value (7px)', eq(c4, ['7px', 'null', 'null']), c4);

    // 4b. "nearest" follows the containing-block chain, not the DOM ancestry
    const SRC = (pos) => scene(K + `#s{${pos}width:200px;height:100px;overflow:auto}#in{height:1000px}#a{position:absolute;width:10px;height:10px;animation:k 1s linear both;animation-timeline:scroll()}`, '<div id=s><div id=in><div id=a></div></div></div>', async (r, $) => {
      const t = $('a').getAnimations()[0].timeline; return t.source === $('s') ? 's' : t.source === document.scrollingElement ? 'root' : String(t.source); });
    const c4b = [await SRC('position:relative;'), await SRC('')];
    check('4b scroll() picks the nearest scroll container along the containing-block chain: with the scroller positioned it is #s; with a static scroller and an absolutely positioned child it is the page (root) scroller', eq(c4b, ['s', 'root']), c4b);

    // 5-8. view(): ranges. a starts at 300 in a 100px scroller, is 50px tall: cover runs from scrollTop 200 to 350
    const VT = (extra, fill = 'both') => K + `#s{position:relative;width:200px;height:100px;overflow:auto}#sp{height:300px}#a{width:50px;height:50px;position:relative;left:20px;animation:k 1s linear ${fill};animation-timeline:view();${extra}}#sp2{height:600px}`;
    const vh = '<div id=s><div id=sp></div><div id=a></div><div id=sp2></div></div>';
    const V = (extra, ys, fill) => scene(VT(extra, fill), vh, async (r, $) => sample($('s'), $('a'), ys));
    const c5 = await V('', [0, 200, 225, 250, 275, 300, 325, 350, 400]);
    check('5 view() default range (cover): 0 until the box touches the scrollport (scrollTop 200), 16.7 at 225, 50 at 275, 100 at 350, held after (fill both)', eq(c5, [0, 0, 16.7, 33.3, 50, 66.7, 83.3, 100, 100]), c5);
    const c6 = [await V('animation-range:entry', [200, 225, 250, 300]), await V('animation-range:contain', [250, 275, 300, 350]), await V('animation-range:exit', [300, 325, 350, 400])];
    check('6 named ranges: entry is 0→100 over scrollTop 200–250, contain over 250–300, exit over 300–350', eq(c6, [[0, 50, 100, 100], [0, 50, 100, 100], [0, 50, 100, 100]]), JSON.stringify(c6));
    const c7 = [await V('animation-range:100px 200px', [300, 350, 400]), await V('animation-range:25% 75%', [237, 250, 275, 300, 325])];
    check('7 animation-range: 100px 200px counts from the start of the cover range (0 at 300, 50 at 350, 100 at 400); 25% 75% of cover starts at scrollTop 237.5 (16.7 at 250, 83.3 at 300)', eq(c7, [[0, 50, 100], [0, 16.7, 50, 83.3, 100]]), JSON.stringify(c7));
    const c8 = await V('', [0, 225, 350, 400], 'none');
    check('8 without a fill mode the effect applies only inside the range: base value (20) before and after (16.7 inside at 225)', eq(c8, [20, 16.7, 20, 20]), c8);

    // 9. A named view-timeline is visible only to descendants of its ancestor unless timeline-scope is set higher
    const TS = (scope) => scene(K + `${scope}#s{position:relative;width:200px;height:100px;overflow:auto}#sp{height:300px}#t{view-timeline:--v block;width:50px;height:50px}#sp2{height:600px}#a{position:absolute;top:0;left:0;animation:k 1s linear both;animation-timeline:--v;animation-range:cover}`,
      '<div id=w><div id=s><div id=sp></div><div id=t></div><div id=sp2></div></div><div id=a></div></div>', async (r, $) => {
        $('s').scrollTop = 275; await raf(); const an = $('a').getAnimations()[0]; return [Math.round(parseFloat(cs($('a')).left)), an && an.timeline ? an.timeline.constructor.name : null]; });
    const c9 = [await TS('#w{timeline-scope:--v}'), await TS('')];
    check('9 the sibling of the scroller sees the named view-timeline only with timeline-scope on a common ancestor: with it ViewTimeline and 50; without it no timeline', eq(c9, [[50, 'ViewTimeline'], [0, null]]), JSON.stringify(c9));

    // 10. The same thing from JavaScript, and feature detection
    const c10 = await scene('#s{width:200px;height:100px;overflow:auto}#in{height:1000px}#a{position:absolute;width:10px;height:10px;left:0}', '<div id=s><div id=in></div></div><div id=a></div>', async (r, $) => {
      const s = $('s'), a = $('a'); a.animate({ left: ['0px', '100px'] }, { timeline: new ScrollTimeline({ source: s, axis: 'block' }), fill: 'both' });
      s.scrollTop = (s.scrollHeight - s.clientHeight) / 2; await raf();
      return [r1(cs(a).left), CSS.supports('animation-timeline: scroll()'), CSS.supports('animation-range: entry 0% exit 100%'), CSS.supports('animation-timeline: bogus()')]; });
    check('10 new ScrollTimeline({ source, axis }) with el.animate() gives 50 at half; CSS.supports() is true for animation-timeline: scroll() and animation-range, false for a bogus value', eq(c10, [50, true, true, false]), c10);

    // 11. Reduced motion does not stop scroll-driven animations by itself
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const c11 = await scene(K + SCROLLER + 'animation:k 1s linear both;animation-timeline:scroll()}#b{position:absolute;width:10px;height:10px;animation:k 1s linear both;animation-timeline:scroll()}@media (prefers-reduced-motion: reduce){#b{animation:none}}', '<div id=s><div id=in><div id=a></div><div id=b></div></div></div>', async (r, $) => {
      $('s').scrollTop = ($('s').scrollHeight - $('s').clientHeight) / 2; await raf(); return [$('a').getAnimations().length, r1(cs($('a')).left), $('b').getAnimations().length]; });
    check(`11 [this run: reduced motion = ${reduce}] an unmodified scroll-driven animation still runs (1 animation, 50); with an override inside the reduce query it has ${reduce ? 0 : 1}`, eq(c11, [1, 50, reduce ? 0 : 1]), c11);

    // 12. @starting-style: entry transitions on insertion
    const SS = (css) => scene(`.e{opacity:1;transition:opacity 1s linear}${css}`, '', async (r) => {
      const e = document.createElement('div'); e.className = 'e'; e.textContent = 'x'; r.append(e); const an = e.getAnimations(); an.forEach(x => { x.pause(); x.currentTime = 500; });
      return [an.map(x => x.constructor.name + ':' + x.transitionProperty), r1(cs(e).opacity)]; });
    const c12 = [await SS('@starting-style{.e{opacity:0}}'), await SS(''), await SS('.e{@starting-style{opacity:0}}')];
    check('12 a new element with @starting-style { opacity: 0 } gets a CSSTransition on opacity (0.5 at 500 ms); without it, none (L36); the nested form works too',
      eq(c12, [[['CSSTransition:opacity'], 0.5], [[], 1], [['CSSTransition:opacity'], 0.5]]), JSON.stringify(c12));

    // 13. Entry from display:none
    const DN = (ss) => scene(`.e{display:none;opacity:0;transition:opacity 1s linear}.e.on{display:block;opacity:1}${ss}`, '<div class=e id=e>x</div>', async (r, $) => {
      const e = $('e'); e.classList.add('on'); const an = e.getAnimations(); an.forEach(x => { x.pause(); x.currentTime = 500; }); return [an.length, r1(cs(e).opacity), cs(e).display]; });
    const c13 = [await DN('@starting-style{.e.on{opacity:0}}'), await DN('')];
    check('13 display: none → block with @starting-style on the shown state: 1 transition, 0.5 at 500 ms; without it, none (opacity is already 1)', eq(c13, [[1, 0.5, 'block'], [0, 1, 'block']]), JSON.stringify(c13));

    // 14. Exit: allow-discrete keeps display until the end
    const EX = (t) => scene(`.e{display:block;opacity:1;transition:${t}}.e.off{display:none;opacity:0}`, '<div class=e id=e>x</div>', async (r, $) => {
      const e = $('e'); cs(e).opacity; e.classList.add('off'); const an = e.getAnimations();
      const at = (ms) => { an.forEach(x => { x.pause(); x.currentTime = ms; }); return [cs(e).display, r1(cs(e).opacity)]; };
      return [an.map(x => x.transitionProperty).sort(), at(0), at(500), at(1000)]; });
    const c14 = [await EX('opacity 1s linear, display 1s linear allow-discrete'), await EX('opacity 1s linear, display 1s linear'), await EX('all 1s linear allow-discrete')];
    check('14 exit: with allow-discrete on display, display stays block (opacity 0.5 at 500 ms) and flips to none at the end; without it display is none at once and nothing transitions; "all … allow-discrete" also works',
      eq(c14[0], [['display', 'opacity'], ['block', 1], ['block', 0.5], ['none', 0]]) && eq(c14[1], [[], ['none', 0], ['none', 0], ['none', 0]]) && eq(c14[2][0], ['display', 'opacity']), JSON.stringify(c14));

    // 15. transition-behavior: longhand, and the shorthand resets it
    const TB = (css) => scene(`.e{display:block;opacity:1;${css}}.e.off{display:none;opacity:0}`, '<div class=e id=e>x</div>', async (r, $) => {
      const e = $('e'); cs(e).opacity; e.classList.add('off'); return [e.getAnimations().map(x => x.transitionProperty).sort(), cs(e).transitionBehavior]; });
    const c15 = [await TB('transition-property:opacity,display;transition-duration:1s;transition-behavior:allow-discrete'), await TB('transition-behavior:allow-discrete;transition:opacity 1s,display 1s')];
    check('15 transition-behavior: allow-discrete after the other longhands works; written before the transition shorthand it is reset to normal and nothing transitions', eq(c15, [[['display', 'opacity'], 'allow-discrete'], [[], 'normal, normal']]), JSON.stringify(c15));

    // 16. dialog entry and exit (document level: the top layer)
    const dlg = document.createElement('dialog'); dlg.textContent = 'hi';
    const dst = document.createElement('style'); dst.textContent = 'dialog.t{opacity:0;transition:opacity 1s linear,display 1s allow-discrete,overlay 1s allow-discrete}dialog.t[open]{opacity:1}@starting-style{dialog.t[open]{opacity:0}}';
    dlg.className = 't'; document.head.append(dst); lab.append(dlg);
    dlg.showModal(); const ea = dlg.getAnimations(); ea.forEach(x => { x.pause(); x.currentTime = 500; }); const emid = r1(cs(dlg).opacity); const ents = ea.map(x => x.transitionProperty).sort();
    ea.forEach(x => x.finish()); await raf(); dlg.close(); const xa = dlg.getAnimations(); xa.forEach(x => { x.pause(); x.currentTime = 500; });
    const c16 = [ents, emid, xa.map(x => x.transitionProperty).sort(), cs(dlg).display, dlg.open];
    xa.forEach(x => x.finish()); dlg.remove(); dst.remove();
    check('16 a modal dialog with @starting-style: entry transitions opacity (0.5 at 500 ms); on close() display, opacity and overlay all transition and display is still block at 500 ms while open is already false',
      eq(c16, [['opacity'], 0.5, ['display', 'opacity', 'overlay'], 'block', false]), JSON.stringify(c16));

    // 17-19. View transitions (document level; the viewport is captured, so the page flickers once)
    const named = document.createElement('div'); named.style.cssText = 'view-transition-name:card;width:100px;height:50px'; lab.append(named);
    const para = document.createElement('p'); para.textContent = 'one'; lab.append(para);
    const pse = () => document.getAnimations({ subtree: true }).filter(a => a.effect && a.effect.pseudoElement).map(a => a.effect.pseudoElement);
    const log = []; const vt = document.startViewTransition(() => { log.push('cb'); para.textContent = 'two'; });
    log.push('returned'); vt.updateCallbackDone.then(() => log.push('updateDone'));
    await vt.ready; log.push('ready'); const ps = pse(); const durs = document.getAnimations({ subtree: true }).filter(a => a.effect && a.effect.pseudoElement).map(a => a.effect.getTiming().duration);
    const active = [document.documentElement.matches(':active-view-transition')];
    await vt.finished; log.push('finished'); active.push(document.documentElement.matches(':active-view-transition'));
    check('17 startViewTransition: the call returns first, then the update callback, updateCallbackDone, ready, finished; :active-view-transition matches during the transition and not after', eq(log, ['returned', 'cb', 'updateDone', 'ready', 'finished']) && eq(active, [true, false]), [log, active]);
    const has = (s) => ps.includes(s);
    check(`18 [this run: reduced motion = ${reduce}] the pseudo-element tree has ::view-transition-group, -old and -new for root and for the element named card, and the default animations last 250 ms (under reduced motion this page's own animation: none override leaves no animations to find)`,
      reduce ? ps.length === 0 : has('::view-transition-group(root)') && has('::view-transition-group(card)') && has('::view-transition-old(card)') && has('::view-transition-new(root)') && durs.length > 0 && durs.every(d => d === 250), [ps.length, [...new Set(durs)]]);

    const sty = document.createElement('style'); sty.textContent = '::view-transition-group(*){animation-duration:2s}'; document.head.append(sty);
    const vt2 = document.startViewTransition(() => {}); await vt2.ready;
    const gd = document.getAnimations({ subtree: true }).filter(a => a.effect && a.effect.pseudoElement && a.effect.pseudoElement.includes('view-transition-group')).map(a => a.effect.getTiming().duration);
    vt2.skipTransition(); await vt2.finished; sty.remove();
    check(`19 [this run: reduced motion = ${reduce}] an author rule ::view-transition-group(*) { animation-duration: 2s } changes the group animations to 2000 ms (under reduced motion animation: none still wins, so there are none)`, reduce ? gd.length === 0 : gd.length > 0 && gd.every(d => d === 2000), gd);

    // 20. Failure and skip behavior
    const settle = async (p) => { try { await p; return 'ok'; } catch (e) { return e.name; } };
    const dup = document.createElement('div'); dup.style.cssText = 'view-transition-name:card;width:10px;height:10px'; lab.append(dup);
    let ran1 = 0; const vt3 = document.startViewTransition(() => { ran1++; });
    const d3 = [await settle(vt3.ready), await settle(vt3.updateCallbackDone), await settle(vt3.finished), ran1]; dup.remove();
    let ran2 = 0; const vt4 = document.startViewTransition(() => { ran2++; }); vt4.skipTransition();
    const d4 = [await settle(vt4.ready), await settle(vt4.updateCallbackDone), await settle(vt4.finished), ran2];
    check('20 two elements with the same view-transition-name: ready rejects with InvalidStateError, but the update still runs and finished resolves; skipTransition(): ready rejects with AbortError, the update still runs, finished resolves',
      eq(d3, ['InvalidStateError', 'ok', 'ok', 1]) && eq(d4, ['AbortError', 'ok', 'ok', 1]), [d3, d4]);

    // 21. Types and the reduced-motion override
    const vt5 = document.startViewTransition({ update: () => {}, types: ['slide'] }); await vt5.ready;
    const c21 = [document.documentElement.matches(':active-view-transition-type(slide)'), [...vt5.types]]; await vt5.finished;
    check('21 startViewTransition({ update, types: ["slide"] }): :active-view-transition-type(slide) matches during the transition and vt.types is ["slide"] (Chrome; Firefox 144 shipped without types, see 4.13)', eq(c21, [true, ['slide']]), c21);
    const nm = document.createElement('style'); nm.textContent = '::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none}'; document.head.append(nm);
    const vt6 = document.startViewTransition(() => {}); await vt6.ready; const left = pse().length; await vt6.finished; nm.remove();
    check('22 with animation: none on the three pseudo-element selectors, no pseudo-element animation is running once ready resolves (0) and finished still resolves; the page below does the same under reduced motion', left === 0, left);
    named.remove(); para.remove();

    // 23. scrollMotionReport(): audit stylesheets
    const scrollMotionReport = () => {
      const out = { timelines: [], unguarded: [], timelineBeforeShorthand: [], displayWithoutDiscrete: [], startingStyle: 0, reducedMotionRules: 0 };
      const walk = (rules, guard, reduced) => { for (const r of rules) {
        if (r instanceof CSSSupportsRule) walk(r.cssRules, guard || /animation-timeline|animation-range/.test(r.conditionText), reduced);
        else if (r instanceof CSSMediaRule) walk(r.cssRules, guard, reduced || /prefers-reduced-motion/.test(r.conditionText));
        else if (r instanceof CSSLayerBlockRule) walk(r.cssRules, guard, reduced);
        else if (typeof CSSStartingStyleRule !== 'undefined' && r instanceof CSSStartingStyleRule) out.startingStyle++;
        else if (r instanceof CSSStyleRule) {
          const t = r.style.animationTimeline;
          if (reduced && (r.style.animationName === 'none' || r.style.animation || /view-transition/.test(r.selectorText))) out.reducedMotionRules++;
          if (t && t !== 'auto' && !reduced) {
            out.timelines.push(r.selectorText); if (!guard) out.unguarded.push(r.selectorText);
            const txt = r.cssText; const ti = txt.search(/animation-timeline/), si = txt.search(/(^|[{;\s])animation\s*:/); if (si > ti && ti >= 0) out.timelineBeforeShorthand.push(r.selectorText); }
          const tp = r.style.transitionProperty; if (tp && /(^|,)\s*display/.test(tp) && !/allow-discrete/.test(r.style.transitionBehavior)) out.displayWithoutDiscrete.push(r.selectorText); } } };
      for (const s of document.styleSheets) { try { walk(s.cssRules, false, false); } catch (e) { /* cross-origin sheet */ } }
      return out; };
    window.scrollMotionReport = scrollMotionReport;
    const rep = scrollMotionReport();
    check('23 scrollMotionReport(): finds this page\'s one scroll-timeline rule inside @supports, no unguarded timeline, no timeline before the shorthand, no display transition without allow-discrete, one @starting-style, and a reduced-motion override',
      eq(rep.timelines, ['.bar']) && rep.unguarded.length === 0 && rep.timelineBeforeShorthand.length === 0 && rep.displayWithoutDiscrete.length === 0 && rep.startingStyle === 1 && rep.reducedMotionRules >= 2, rep);

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
    console.log(rep);
  })();
</script>
```

How to use it: change a range name in check 7 and watch which value breaks; move `animation-timeline` before `animation` in the page's `.bar` rule and run `scrollMotionReport()`; remove the page's `@starting-style` and see check 24.

---

## 8. Real-world applications

- **Reading progress and sticky headers** with a root `scroll()` timeline.
- **Reveal-on-scroll and parallax** with `view()` and ranges; keep it subtle and provide the reduced alternative.
- **Menus, toasts, dialogs and popovers** with `@starting-style` and `allow-discrete`.
- **Route and list-to-detail transitions** with view transitions and shared `view-transition-name`s.
- **Multi-page sites** with `@view-transition { navigation: auto }`.
- **Design systems**: motion tokens (L35); one reduced-motion rule for the three pseudo-element selectors; one place for names.
- **Angular/React/Next.js**: replace scroll-listener and mount-animation code with CSS where support allows; keep a guarded fallback for browsers that lack a feature (4.9).

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| Scroll-driven animation | declarative, tied exactly to scroll | newly Baseline: guard with `@supports`; main-thread cost not measured here |
| `IntersectionObserver` + class toggle | wide support, time-based reveal | JavaScript; not scrubbed by scroll |
| Scroll event listeners | arbitrary logic | main-thread work; manual |
| `@starting-style` | one CSS rule for entry | needs transition properties; newly Baseline |
| Class toggle after a frame | works everywhere | JavaScript and timing |
| `allow-discrete` | exit effects on `display` | Newly Baseline; `overlay` status unknown |
| View transitions | automatic cross-fade and morph | names must be unique; browser snapshots; types less supported |
| Hand-written FLIP / animation libraries | full control | more code |

---

## 10. Common mistakes and misconceptions

1. **`animation-timeline` before the `animation` shorthand.** It is reset to `auto`.
2. **Forgetting the fill mode** on a scroll-driven animation: it applies only inside the range.
3. **Assuming `nearest` means the DOM parent scroller.** It follows the containing-block chain.
4. **A named timeline that a sibling cannot see** (needs `timeline-scope`).
5. **Using `animation-duration` to pace a scroll-driven animation.** Scroll paces it.
6. **No `@supports` guard** (or no fallback state) where support is new.
7. **Expecting an exit transition without `allow-discrete`.**
8. **Putting `transition-behavior` before the `transition` shorthand.**
9. **Duplicate `view-transition-name`s** (the transition is skipped; the update still runs).
10. **Doing slow or asynchronous DOM updates inside the update callback** (not measured; the order in 4.6 shows why the callback matters).
11. **Believing `prefers-reduced-motion` removes scroll or view-transition motion.** You must write the override.
12. **Overriding only some of the three pseudo-element selectors** and wondering why the result differs (4.6).

---

## 11. Debugging techniques

1. `el.getAnimations()[0].timeline.constructor.name`: `ScrollTimeline`, `ViewTimeline` or `DocumentTimeline`? And `.source` for the scroller.
2. If it is a `DocumentTimeline`: check shorthand order.
3. If it is the wrong scroller: check `position` along the containing-block chain.
4. If the timeline is missing: check `timeline-scope` and the name's spelling.
5. If nothing moves: can the scroller scroll? Is there a fill mode? Is the element inside the range at all?
6. Scrub by scroll position: set `scroller.scrollTop` and read `getComputedStyle` after two frames.
7. For entry effects: does the element have a transition on the property, and is `@starting-style` after or nested in the right rule?
8. For exits: `getAnimations()` should list `display`; if not, `allow-discrete` is missing or reset.
9. For view transitions: `document.getAnimations({ subtree: true })` and `effect.pseudoElement`; DevTools Animations panel can pause them; check `vt.ready` rejection reasons.
10. Emulate reduced motion in DevTools and re-test.
11. Run `scrollMotionReport()`.

---

## 12. Best practices

- Guard scroll-driven rules with `@supports (animation-timeline: scroll())`, and decide what the page looks like without them.
- Put `animation-timeline` and `animation-range` after the `animation` shorthand.
- Use `both` on view-timeline reveals so elements are not visible before their range.
- Use `timeline-scope` deliberately, on the nearest common ancestor.
- Put `allow-discrete` on the specific property inside the `transition` shorthand.
- Keep view-transition names unique and generated, not hand-typed, when lists are involved.
- Write one reduced-motion rule covering the three view-transition pseudo-element selectors and the scroll-driven rules.
- Keep durations short (judgment); test with reduced motion on.
- Re-check Baseline status before adopting `overlay`, `display` animation, types and cross-document transitions.

---

## 13. Exercises

Predict first, then check. E1–E10 were measured in Chrome 153.

**E1.** A 0→100px animation with `animation-timeline: scroll()` on a scroller that scrolls 900px. Value at `scrollTop` 225, and what is the 1 s duration doing?
<details markdown="1"><summary>Answer</summary>25; nothing: scroll sets the progress.</details>

**E2.** `.a { animation-timeline: scroll(); animation: k 1s linear both }`. Which timeline does it use?
<details markdown="1"><summary>Answer</summary>`auto` (the document timeline): the shorthand reset it.</details>

**E3.** A 50px subject at 300px in a 100px scroller, `animation-timeline: view()`, 0→100px, fill both. Values at `scrollTop` 225 and 275?
<details markdown="1"><summary>Answer</summary>16.7 and 50.</details>

**E4.** Same, with `animation-range: entry`. Values at `scrollTop` 225 and 300?
<details markdown="1"><summary>Answer</summary>50 and 100 (held).</details>

**E5.** Same, with `animation-range: 100px 200px`. Value at `scrollTop` 350?
<details markdown="1"><summary>Answer</summary>50 (lengths count from the start of the cover range, 200).</details>

**E6.** `view-timeline: --v` on a subject inside a scroller; a sibling of the scroller uses `animation-timeline: --v`. What happens, and what fixes it?
<details markdown="1"><summary>Answer</summary>No timeline; add `timeline-scope: --v` on a common ancestor (then a `ViewTimeline`, 50 at the middle).</details>

**E7.** A new `.e { opacity: 1; transition: opacity 1s linear }` with `@starting-style { .e { opacity: 0 } }`: what is the opacity at 500 ms, and without the rule?
<details markdown="1"><summary>Answer</summary>0.5; no animation, opacity 1.</details>

**E8.** An exit `.e.off { display: none; opacity: 0 }`, with `transition: opacity 1s linear, display 1s linear allow-discrete`: display and opacity at 500 ms? Without `allow-discrete`?
<details markdown="1"><summary>Answer</summary>`block` and 0.5; `none` immediately, nothing transitions.</details>

**E9.** In what order do the call, the update callback, `updateCallbackDone`, `ready` and `finished` happen?
<details markdown="1"><summary>Answer</summary>The call returns; the callback runs; `updateCallbackDone`; `ready`; `finished`.</details>

**E10.** Two elements have `view-transition-name: card`. What happens to `ready`, the update and `finished`?
<details markdown="1"><summary>Answer</summary>`ready` rejects with `InvalidStateError`; the update runs; `finished` resolves.</details>

---

## 14. Active recall (without looking)

1. What does a scroll timeline replace, and what stays the same?
2. Which ranges does a view timeline offer, and what does each cover?
3. Why can `animation-timeline` be lost, and how do you prevent it?
4. When do you need `timeline-scope`?
5. What does "nearest" mean for `scroll()`?
6. What does `@starting-style` supply, and where does it not apply?
7. What does `allow-discrete` change for `display`?
8. What is the order of the view-transition promises, and what are the pseudo-elements?
9. What happens with duplicate names, and with `skipTransition()`?
10. What does a cross-document view transition need?
11. What does `prefers-reduced-motion` do for these features by itself?

---

## 15. Interview preparation

1. **How do you make a progress bar without JavaScript?** `animation: grow linear both; animation-timeline: scroll(root)` inside `@supports`, with a reduced-motion fallback.
2. **Why does my scroll animation play over time instead of scroll?** `animation-timeline` was reset by the `animation` shorthand.
3. **How do you animate an element entering the viewport?** `animation-timeline: view()` with `animation-range: entry` and fill `both`.
4. **How do you animate a newly rendered element?** `@starting-style` (and a transition on the property).
5. **How do you animate `display: none`?** `transition: display .2s allow-discrete` plus the property transitions.
6. **How do view transitions work?** Snapshot old state, run the update, snapshot new live, animate the pseudo-element tree; named elements get their own group.
7. **What breaks a view transition?** Duplicate names, a throwing update callback, or skipping it; the update still runs.
8. **What is the support situation?** Scroll-driven animations and same-document view transitions are Baseline Newly available (2026-10-27 and 2025-10-14); cross-document transitions followed on 2026-12-08; `overlay` and animating `display` are still not Baseline.
9. **How do you respect reduced motion?** Remove or replace the animation in `@media (prefers-reduced-motion: reduce)`, including all three view-transition pseudo-element selectors.

---

## 16. Key takeaways

- A scroll-driven animation is a keyframe animation with a different clock; progress follows scroll, so duration does not pace it.
- `view()` ranges (`cover`, `entry`, `contain`, `exit`) cut the pass; lengths count from the start of the cover range; use fill `both`.
- `animation` resets `animation-timeline` and `animation-range`; write them after it. Named timelines need `timeline-scope` to reach outside the subject's tree.
- `@starting-style` supplies the before-change style; `allow-discrete` lets `display` take part, per property, after the shorthand.
- View transitions: the call, the update, `updateCallbackDone`, `ready`, `finished`; unique names; the pseudo-element tree is ordinary CSS.
- Cross-document transitions need both pages to opt in.
- None of these honours reduced motion by itself.
- Re-check support for the newer parts (types, `overlay`, cross-document) and guard with `@supports`.

---

## 17. References

- MDN: [`animation-timeline`](https://developer.mozilla.org/docs/Web/CSS/animation-timeline), [`@starting-style`](https://developer.mozilla.org/docs/Web/CSS/@starting-style), [`transition-behavior`](https://developer.mozilla.org/docs/Web/CSS/transition-behavior), [Using the View Transition API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API/Using), [`ScrollTimeline`](https://developer.mozilla.org/docs/Web/API/ScrollTimeline).
- Specifications: [Scroll-driven Animations](https://www.w3.org/TR/scroll-animations-1/), [CSS Transitions Level 2](https://www.w3.org/TR/css-transitions-2/), [CSS View Transitions](https://www.w3.org/TR/css-view-transitions-1/).
- Guides: [Chrome: scroll-driven animations](https://developer.chrome.com/articles/scroll-driven-animations), [web.dev: entry animations in Baseline](https://web.dev/blog/baseline-entry-animations), [web.dev: same-document view transitions are Baseline Newly available](https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available), [Chrome: view transitions in 2025](https://developer.chrome.com/blog/view-transitions-in-2025).
- Support: [explorer: scroll-driven animations](https://web-platform-dx.github.io/web-features-explorer/features/scroll-driven-animations), [explorer: view transitions](https://web-platform-dx.github.io/web-features-explorer/features/view-transitions), [explorer: `@starting-style`](https://web-platform-dx.github.io/web-features-explorer/features/starting-style), [explorer: `transition-behavior`](https://web-platform-dx.github.io/web-features-explorer/features/transition-behavior).

*Say `next` for Lesson 39 — Generated Content and Interaction States.*
