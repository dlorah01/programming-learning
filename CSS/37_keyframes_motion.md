---
layout: default
title: "Lesson 37 — Keyframe Animations and Motion Design"
---
# Lesson 37 — Keyframe Animations and Motion Design

> Module 13 — Motion · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 36](36_transforms_transitions.md) · Next: Lesson 38 — Scroll-Driven Animations and View Transitions *(say `next`)*

**Prerequisites:** [Lesson 36](36_transforms_transitions.md) (transforms, transitions, `getAnimations()`), [Lesson 33](33_layers_nesting_scope.md) (cascade layers), [Lesson 34](34_custom_properties.md) (`var()` in `calc()`), [Lesson 29](29_media_queries.md) (`prefers-reduced-motion`).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getComputedStyle()` and the Web Animations API (animations are paused and sampled at fixed times, so no result depends on frame timing, except check 20, which uses short real durations and a 600 ms wait). The playground in section 7 is one page with a **self-checking console script**: it passes 20/20 with and without emulated reduced motion, and twenty-two deliberate edits (a changed easing, a removed per-keyframe easing, a changed `steps()` count, a changed fill mode, a changed base value, a removed `alternate`, a changed negative delay, an added property in a middle keyframe, a removed `!important`, a swapped animation order, a removed second animation, a removed `animation-composition`, a changed composition list, a changed restart trigger, swapped layer order, a changed stagger fill, a changed play state, a wrong reduced-motion query, a removed reduced-motion override, a removed fill mode on the page's own animation, a layout property in a keyframe, and a changed event timing) each make a check fail. Only Chrome was measured; support for other browsers comes from the sources cited. I did not measure performance (compositor, layout, paint cost).

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L36)* What does a transition need before it can start? Name two cases where none starts.
2. *(L36)* What does `getAnimations()` return for a transition, and how do you freeze one at 250 ms?
3. *(L36)* Do `translate: 10px` and `transform: translateX(10px)` combine or replace each other?
4. *(L33)* If two cascade layers both declare the same property, which wins, and does source order matter between layers?
5. *(L34)* Can `var(--i)` be used inside `calc()` in a time value such as `animation-delay`?
6. *(L29)* What does `@media (prefers-reduced-motion: reduce)` tell you, and what does it not do by itself?

(Answers: 1. a before-change style and an interpolable value; none starts on a new element or from `display: none`, or from/to `auto` · 2. `CSSTransition` objects; `a.pause(); a.currentTime = 250` · 3. they combine, in the fixed order translate, rotate, scale, then `transform` · 4. the later layer wins for normal declarations, regardless of source order · 5. yes, once substituted it is an ordinary value (measured again in check 16) · 6. the user asked the system to reduce motion; it does not remove any motion by itself, you must write the alternative.)

---

## 1. Learning objectives

After this lesson you can:

1. Write `@keyframes` rules and attach them with the `animation` longhands and shorthand.
2. Predict the value at a given time, including per-interval easing, `steps()`, iteration count, direction and negative delays.
3. Choose the right `animation-fill-mode`, and explain the flash of un-animated content that `backwards` prevents.
4. Predict what wins when animations, normal declarations, inline styles, `!important` and other animations meet on one property.
5. Use `animation-composition` and the individual transform properties to combine animations.
6. Say what restarts an animation and which events it fires.
7. Build a staggered sequence with a custom property.
8. Write a reduced-motion alternative that is not just "remove everything".
9. Audit a page's keyframe animations with `animationReport()`.

---

## 2. Context and motivation

A transition (L36) goes from one state to another when a value changes. A keyframe animation is for everything else: motion that starts by itself, repeats, has more than two steps, or is sequenced. Loading spinners, entrance choreography, attention pulses, skeletons and illustrated sequences are keyframe animations.

For Angular, React and Next.js work, the details that cause bugs are small and specific: elements that flash before a delayed animation starts, an animation that does not restart when you expected, two animations fighting over `transform`, keyframes colliding by name across components (they are looked up by name, 4.2; whether your framework scopes them is framework behaviour, not measured here), and infinite animations that ignore a user's reduced-motion setting.

---

## 3. Conceptual explanation (mental model)

**Mental model: `@keyframes` is a named function from progress to property values; `animation-*` properties attach it to an element and give it a clock. While the clock is inside the active interval, the animation's value sits above the normal cascade.**

1. **Two separate pieces.** The `@keyframes` rule describes *what* changes at which percentage. The `animation-*` properties describe *when and how*: name, duration, delay, easing, count, direction, fill mode, play state.
2. **The clock has three phases.** Before (during the delay), active, and after. Fill mode decides whether the first or last keyframe applies in the before and after phases. With `none`, the element shows its ordinary style in both.
3. **Easing is per interval.** The timing function runs between each pair of keyframes, not across the whole animation. A keyframe can override it for the interval that starts there.
4. **An animation sits above normal declarations.** While it is applying, it beats normal rules and inline style; only `!important` beats it. Between animations on the same property, the later one in the `animation-name` list wins unless composition says otherwise.
5. **Everything is observable.** Every running animation is a `CSSAnimation` object: pause it, set its time, listen to its events. That is how this lesson measures.

---

## 4. Technical explanation

### 4.1 Anatomy

```css
@keyframes pulse {
  from { opacity: 1; transform: scale(1); }
  50%  { opacity: .5; transform: scale(1.2); }
  to   { opacity: 1; transform: scale(1); }
}
.dot { animation: pulse 1.2s ease-in-out infinite; }
```

`getAnimations()` on an element with a CSS animation returns `CSSAnimation` objects (measured; `animationName` is the keyframes name). The longhands are `animation-name`, `-duration`, `-timing-function`, `-delay`, `-iteration-count`, `-direction`, `-fill-mode`, `-play-state` and `-composition`. In the shorthand, the first time value is the duration and the second the delay: `animation: k 2s 1s` computes to duration `2s`, delay `1s` (measured, check 17). `animation-composition` is a longhand but, in my measurement, the shorthand `animation: k 2s ease-in 1s 3 alternate both paused` left it at its initial value `replace`.

### 4.2 Keyframe rules

- **`from` and `to`** are `0%` and `100%`. If a property is in `to` only, the `from` value is the element's underlying value: base `left: 50px` with only `to { left: 100px }` gives 50, 75, then 50 again after the end with no fill (measured, check 5).
- **A property missing from some keyframes** interpolates between the keyframes that have it. With `top` in `0%` and `100%` but not `50%`, `top` is 25, 50, 75 at 250, 500, 750 ms of a 1 s linear animation (check 8). A middle keyframe does not reset properties it does not mention.
- **Duplicate names.** If two `@keyframes k` exist, the later one wins and they are not merged (check 15; MDN states the same, section 4.13).
- **Layers apply.** With `@layer a, b;`, `@keyframes k` in `b` beats `k` in `a` even when `a`'s rule is written later in the source; an unlayered `@keyframes k` written before a layered one still beats it (check 15, three cases). This matches how L33 treats normal declarations.
- **Scope.** A `@keyframes` rule inside a shadow root is used by elements in that root; the playground relies on this. How a framework scopes component stylesheets is framework behaviour (see 4.14).

### 4.3 Time, delay and easing

- **Negative delay** starts the animation part-way: `-500ms` on a 1 s animation is at 50 at time 0 and 75 at 250 ms (check 7).
- **Easing is per interval.** A `0→100→0` animation with `ease-in-out` and 1 s: at 125 ms the value is 12.92 (not 25), at 250 ms 50, at 375 ms 87.08, at 500 ms 100 (check 1). The curve restarts for each half. Compare L36 §4.10: a transition's easing covers the whole transition.
- **Per-keyframe override.** `animation-timing-function` *inside* a keyframe applies to the interval that begins at that keyframe. With `linear` in the `0%` keyframe, the first half is linear (25 at 125 ms, 75 at 375 ms) and the second half keeps the element's `ease-in-out` (87.08 at 625 ms, 12.92 at 875 ms; check 2).
- **`steps(n)`** jumps: `steps(4)` over 100px gives 0, 0, 25, 50, 75 at 0, 249, 250, 500, 999 ms (check 3). Frame-by-frame sprite animation uses this.

### 4.4 Iterations and direction

- `animation-iteration-count` can be fractional or `infinite`. `1.5` with `forwards` ends holding the value of the half iteration: 50 (check 6).
- `alternate` reverses every second iteration: with 3 iterations of 0→100 in 1 s, the values at 250, 1250 and 2250 ms are 25, 75, 25. `reverse` plays backwards (100 at 0, 75 at 250 ms). `alternate-reverse` starts backwards: 75, 25 at 250 and 1250 ms (check 6).

### 4.5 Fill modes and the delay flash

With a delay, there are three phases. Base `left: 20px`, delay 1 s, 1 s duration, values at 500 ms (before), 1500 ms (during), 2500 ms (after), measured in check 4:

| `animation-fill-mode` | before | during | after |
|---|---|---|---|
| `none` | 20 | 50 | 20 |
| `forwards` | 20 | 50 | 100 |
| `backwards` | 0 | 50 | 20 |
| `both` | 0 | 50 | 100 |

`backwards` applies the first keyframe during the delay; `forwards` holds the last keyframe after the end. This is the source of a common bug: a fade-in with a delay and no `backwards` fill is fully visible during the delay, then jumps to opacity 0 when the animation starts, then fades in. With `both`, the third item of a staggered list is invisible (0) during its delay (check 16).

### 4.6 Play state and restarts

- `animation-play-state: paused` gives `playState` `"paused"` (check 17).
- **Changing `animation-duration`** while running keeps the same `CSSAnimation` object and its current time (3000 ms stays at least 3000 in the check) and updates the duration to 5000 (check 14). **Changing `animation-name`** to another keyframes name creates a new `CSSAnimation` that starts from the beginning (check 14).
- Not measured: re-triggering by removing and re-adding the same name in one task (it needs a style flush in between, as in L36 §4.11); toggle a class after a forced reflow is the usual technique, and I did not test alternatives.

### 4.7 The cascade and several animations

- A normal declaration (`left: 10px`) and inline style (`style="left:10px"`) both lose to the running animation (value 50 at 500 ms). `left: 10px !important` beats it (value stays 10) (check 9).
- With `animation: k1 1s, k2 1s` on the same property, the later animation in the list wins: 200 then 250 (k2's values), not k1's (check 10).
- Two animations on `transform` do not combine: the later replaces the earlier, giving `matrix(1, 0, 0, 1, 0, 50)` (only the second one's `translateY(50px)`) (check 10). Two animations on **different** properties do combine, which is why the individual properties help: `translate` (50px) and `rotate` (45deg) both apply at 500 ms (check 11; support of the individual properties is in L36 §4.14).

### 4.8 `animation-composition`

`replace` is the default. `add` adds the animation's value to the underlying value, `accumulate` combines values in a type-specific way.

- Base `left: 40px`, one animation 0→100: `replace` gives 50, `add` gives 90 (check 12).
- Two animations on `left`, `k1` (0→100) and `k2` (200→300) with `animation-composition: replace, add`: 300 (k1's 50 plus k2's 250), where `replace` alone gives 250 (check 12).
- Two rotate animations, `r1` (0→100deg) and `r2` (20→30deg): `replace` gives 25° (the later one), `replace, add` gives 75° (50° + 25°) (check 13).

I measured `replace` and `add`. I did not measure `accumulate` against `add`; for plain lengths I would expect no difference, but I have not checked.

### 4.9 Events

For `animation: k 60ms linear 2` the events and `elapsedTime` (ms) were `animationstart:0`, `animationiteration:60`, `animationend:120`. Setting `display: none` on a running animation fires `animationcancel`, and no `animationend` (check 20).

### 4.10 Orchestration

A sequence is a set of animations with different delays. With a custom property per item, `animation-delay: calc(var(--i) * 100ms)` gives delays 0, 100, 200 ms (check 16) and works because `var()` is substituted before the value is parsed (L34). Choose `both` (or `backwards`) so waiting items stay at the first keyframe; otherwise they flash (4.5).

### 4.11 Reduced motion

`@media (prefers-reduced-motion: reduce)` matches when the user has asked for less motion. In my emulated-reduce run, the bare form `(prefers-reduced-motion)` matched too, `no-preference` did not (check 18; MDN says the bare form is equivalent to `reduce`). The media query changes nothing by itself: an infinite animation with no override was still running (`getAnimations().length` was 1), and the same animation with `@media (prefers-reduced-motion: reduce) { animation: none }` had none (check 18, measured under both settings).

Remove or reduce? That is design judgment. A safe rule of thumb (judgment, not measured): remove large movement, parallax, spinning and infinite loops; keep short opacity changes and state feedback, because they communicate. Code that waits for `animationend` (an unmount after an exit animation, say) needs a fallback: I measured that `display: none` fires `animationcancel` instead of `animationend` (4.9), and I did not measure what `animation: none` or a very short duration fires, so test your own pattern.

### 4.12 Motion design principles (engineering judgment)

- **Purpose first.** Motion should explain a change (where something came from, that it is loading, that it succeeded), not decorate.
- **Short and consistent.** Entrances a few hundred milliseconds, exits shorter than entrances, one set of duration and easing tokens as custom properties (L34, L35).
- **Ease out for entering, ease in for leaving** is a common convention, not a rule.
- **Stagger lightly** (tens of milliseconds per item), and cap the total.
- **Never make essential information depend on an animation** finishing.
- **Test with reduced motion on**, not only by reading the CSS.

### 4.13 Support status

| Feature | Status (reported, retrieved 2026-11-25) |
|---|---|
| CSS animations (`animation`, `@keyframes`) | Baseline Widely available since 2018-03-30 (web-features explorer); MDN: `@keyframes` available across browsers since September 2015 |
| `@keyframes` duplicates | MDN: the last one encountered is used, and they do not cascade |
| `animation-composition` | explorer: Newly available since 2023-07-04 (Chrome 112); the explorer's January 2026 release notes list it as now Widely available; Edge 112 and Firefox 115 support it (caniuse). I did not retrieve a Safari version |
| Web Animations API | Baseline Widely available since 2023-03-16 (explorer) |
| `prefers-reduced-motion` | Baseline Widely available since 2022-07-15 (explorer); MDN: across browsers since January 2020; the bare form is equivalent to `reduce` (MDN) |
| `animation-timeline` and scroll/view timelines | limited availability, Baseline blocked by Firefox since September 2025 (explorer; L38) |

### 4.14 Source classification

| Claim | Class | Basis |
|---|---|---|
| Keyframe syntax, omitted/missing keyframe properties, duplicates, layers | Standard | measured |
| Per-interval easing, `steps()`, delay, iteration, direction, fill modes | Standard | measured |
| Cascade position, several animations on one property, composition | Standard | measured |
| Restart on name change, no restart on duration change | Standard | measured (Chrome 153) |
| Event order and `elapsedTime` | Standard | measured once with real timing; no cross-engine check |
| Stagger with `calc(var(--i) * …)` | Standard | measured |
| Reduced-motion media behaviour | Standard (media query) | measured with emulation |
| Whether framework styles scope `@keyframes` names | Framework behaviour | **not measured** |
| Which properties are cheap to animate (compositor, layout, paint); `will-change` | **Not measured** | |
| `accumulate` versus `add`; re-trigger techniques | **Not measured** | |
| Durations, easings, remove-vs-reduce | **Engineering judgment** | |
| Support dates | Reported | explorer, MDN, caniuse; fetched today |

---

## 5. Syntax and examples

```css
/* 1. Fade and slide in, held at the end */
@keyframes enter { from { opacity: 0; translate: 0 8px; } to { opacity: 1; translate: 0 0; } }
.card { animation: enter 300ms ease-out both; }

/* 2. Staggered list, no flash during the delay */
li { animation: enter 300ms ease-out both; animation-delay: calc(var(--i) * 60ms); }
/* <li style="--i: 0">, <li style="--i: 1">, ... */

/* 3. A frame-by-frame sprite */
@keyframes walk { to { background-position-x: -400px; } }
.sprite { width: 100px; animation: walk 800ms steps(4) infinite; }

/* 4. Independent loops that do not fight over transform */
@keyframes drift { to { translate: 40px 0; } }
@keyframes spin  { to { rotate: 360deg; } }
.badge { animation: drift 2s ease-in-out infinite alternate, spin 6s linear infinite; }

/* 5. Reduced motion: keep the information, drop the movement */
@media (prefers-reduced-motion: reduce) {
  .card, li { animation: fade-only 150ms both; }   /* opacity only */
  .badge    { animation: none; }
}
```

Note in example 4 that `spin` animates `rotate`, not `transform`, so it does not replace `drift` (4.7). Example 1 uses `both`: `backwards` for the delay phase, `forwards` to hold the end state (4.5).

---

## 6. Step-by-step behavior: `animation: k 1s linear 1s both` on `left`, base `20px`

1. Style resolution finds `animation-name: k`, creates a `CSSAnimation` and starts its clock when the style is applied.
2. For the first second (the delay), fill `backwards` applies the `0%` keyframe: `left` is 0, not the base 20 (check 4).
3. During the next second, `left` goes 0 to 100; at 500 ms into it, 50.
4. At the end, `animationend` fires and `forwards` holds `left: 100px`. With `none`, `left` would return to 20.
5. If you change `animation-duration` meanwhile, the object and its time stay; if you change `animation-name`, a new animation starts (4.6).
6. Throughout, a `left: 10px !important` rule would win and the computed `left` would stay 10 (4.7).

---

## 7. Visual demonstration: the playground and the animation audit

Save as `keyframes-playground.html` and open it. It prints PASS/FAIL per check and `20 / 20` at the end (check 20 takes about 600 ms). The page's own `.dot` pulses and `.bar` slides in. Run `animationReport()` in the console: it scans the stylesheets for `@keyframes` and `animation` declarations and lists keyframes that animate layout properties, infinite animations with no reduced-motion override, delays without a `backwards` fill, and animation names with no `@keyframes`. In my run it found 2 keyframes, 2 animation rules and no warnings.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L37 keyframe animations playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  /* The page's own animations, so animationReport() has something real to report. */
  @keyframes pulse { from { opacity: 1; transform: scale(1); } 50% { opacity: .5; transform: scale(1.2); } to { opacity: 1; transform: scale(1); } }
  @keyframes slide-in { from { opacity: 0; translate: -20px 0; } to { opacity: 1; translate: 0 0; } }
  .dot { display: inline-block; width: 12px; height: 12px; border-radius: 50%; background: #357; animation: pulse 1.2s ease-in-out infinite; }
  .bar { display: inline-block; margin-left: 12px; padding: 2px 8px; border: 1px solid #357; animation: slide-in .3s ease-out 200ms both; }
  @media (prefers-reduced-motion: reduce) { .dot { animation: none; } .bar { animation-duration: 1ms; animation-delay: 0s; } }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p><span class="dot"></span><span class="bar">slides in</span></p>
<div id="lab" style="position: fixed; left: 0; top: 0; width: 0; height: 0; opacity: 0"></div>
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
  // One scenario = one shadow root, removed afterwards. Keyframes inside a shadow root belong to that root.
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const cs = (e) => getComputedStyle(e);
  const num = (v) => Math.round(parseFloat(v) * 100) / 100;
  // Pause every animation on el and read prop at fixed timeline times: no result depends on frame timing.
  const at = (el, prop, times) => { const an = el.getAnimations(); an.forEach(a => a.pause());
    return times.map(ms => { an.forEach(a => { a.currentTime = ms; }); return num(cs(el)[prop]); }); };
  const angle = (m) => { const v = m.match(/matrix\(([^)]+)\)/)[1].split(',').map(Number); return Math.round(Math.atan2(v[1], v[0]) * 180 / Math.PI); };
  const K = '@keyframes k{from{left:0px}to{left:100px}}';
  const S = (css, times, extra = '', prop = 'left') => scene(K + css, `<div id=a style="position:absolute;${extra}"></div>`, (r, $) => at($('a'), prop, times));

  // 1. Timing function applies per keyframe interval, not to the whole animation
  const c1 = S('@keyframes m{0%{left:0px}50%{left:100px}100%{left:0px}}#a{animation:m 1s ease-in-out}', [125, 250, 375, 500]);
  check('1 ease-in-out on a 0→100→0 animation is applied to each half: at 125 ms left is 12.92 (not 25), at 250 ms 50, at 375 ms 87.08, at 500 ms 100',
    eq(c1, [12.92, 50, 87.08, 100]), c1);

  // 2. animation-timing-function inside a keyframe overrides it for that interval
  const c2 = S('@keyframes m{0%{left:0px;animation-timing-function:linear}50%{left:100px}100%{left:0px}}#a{animation:m 1s ease-in-out}', [125, 375, 625, 875]);
  check('2 animation-timing-function inside the 0% keyframe makes the first half linear (25 at 125 ms, 75 at 375 ms); the second half keeps the element\'s ease-in-out (87.08 at 625 ms, 12.92 at 875 ms)',
    eq(c2, [25, 75, 87.08, 12.92]), c2);

  // 3. steps()
  const c3 = S('#a{animation:k 1s steps(4)}', [0, 249, 250, 500, 999]);
  check('3 steps(4) over 100px: 0, 0, 25, 50, 75 at 0, 249, 250, 500, 999 ms', eq(c3, [0, 0, 25, 50, 75]), c3);

  // 4. Fill modes, with a 1 s delay, base left 20px; sampled in the delay, mid-run, after the end
  const c4 = scene(K + [['n', 'none'], ['f', 'forwards'], ['b', 'backwards'], ['o', 'both']].map(([i, m]) => `#${i}{left:20px;animation:k 1s linear 1s ${m}}`).join(''),
    ['n', 'f', 'b', 'o'].map(i => `<div id=${i} style="position:absolute"></div>`).join(''),
    (r, $) => ['n', 'f', 'b', 'o'].map(i => at($(i), 'left', [500, 1500, 2500])));
  check('4 fill modes (base 20px, delay 1 s): none [20,50,20], forwards [20,50,100], backwards [0,50,20], both [0,50,100]',
    eq(c4, [[20, 50, 20], [20, 50, 100], [0, 50, 20], [0, 50, 100]]), JSON.stringify(c4));

  // 5. An omitted from keyframe uses the underlying value
  const c5 = scene('@keyframes m{to{left:100px}}#a{left:50px;animation:m 1s linear}', '<div id=a style="position:absolute"></div>', (r, $) => at($('a'), 'left', [0, 500, 1000]));
  check('5 only a to keyframe, base 50px: 50 at start, 75 midway, back to 50 after the end (no fill)', eq(c5, [50, 75, 50]), c5);

  // 6. Iteration count and direction
  const c6 = [S('#a{animation:k 1s linear 3 alternate}', [250, 1250, 2250]), S('#a{animation:k 1s linear reverse}', [0, 250]),
    S('#a{animation:k 1s linear 2 alternate-reverse}', [250, 1250]), S('#a{animation:k 1s linear 1.5 forwards}', [500, 1250, 2000])];
  check('6 alternate ×3: 25, 75, 25; reverse: 100, 75; alternate-reverse ×2: 75, 25; 1.5 iterations with forwards: 50, 25, then 50 (holds the last value)',
    eq(c6, [[25, 75, 25], [100, 75], [75, 25], [50, 25, 50]]), JSON.stringify(c6));

  // 7. A negative delay starts part-way
  const c7 = S('#a{animation:k 1s linear -500ms}', [0, 250]);
  check('7 delay -500ms on a 1 s animation: it starts at 50 and is at 75 after 250 ms', eq(c7, [50, 75]), c7);

  // 8. A property missing from some keyframes interpolates between those that have it
  const c8 = scene('@keyframes m{0%{left:0px;top:0px}50%{left:100px}100%{left:0px;top:100px}}#a{animation:m 1s linear}', '<div id=a style="position:absolute"></div>', (r, $) => at($('a'), 'top', [250, 500, 750]));
  check('8 top is in the 0% and 100% keyframes only: 25, 50, 75 (the 50% keyframe does not reset it)', eq(c8, [25, 50, 75]), c8);

  // 9. Cascade: animations beat normal declarations and inline style; !important beats animations
  const c9 = [S('#a{left:10px;animation:k 1s linear}', [500]), S('#a{animation:k 1s linear}', [500], 'left:10px;'), S('#a{left:10px!important;animation:k 1s linear}', [500])];
  check('9 a normal rule and inline style both lose to the animation (50); !important beats it (10)', eq(c9, [[50], [50], [10]]), JSON.stringify(c9));

  // 10. Two animations on one property: the later one in the list wins; transforms are replaced, not combined
  const c10 = scene('@keyframes k1{from{left:0px}to{left:100px}}@keyframes k2{from{left:200px}to{left:300px}}@keyframes t1{from{transform:translateX(0)}to{transform:translateX(100px)}}@keyframes t2{from{transform:translateY(0)}to{transform:translateY(100px)}}#a{animation:k1 1s linear,k2 1s linear}#b{animation:t1 1s linear,t2 1s linear}',
    '<div id=a style="position:absolute"></div><div id=b style="position:absolute"></div>', (r, $) => [at($('a'), 'left', [0, 500]), (() => { at($('b'), 'transform', [500]); return cs($('b')).transform; })()]);
  check('10 animation: k1, k2 on left gives 200 then 250 (k2 wins); two transform animations: only the second applies, matrix(1, 0, 0, 1, 0, 50)',
    eq(c10[0], [200, 250]) && c10[1] === 'matrix(1, 0, 0, 1, 0, 50)', JSON.stringify(c10));

  // 11. translate and rotate are different properties, so two animations on them combine
  const c11 = scene('@keyframes i1{to{translate:100px 0}}@keyframes i2{to{rotate:90deg}}#a{animation:i1 1s linear,i2 1s linear}', '<div id=a style="position:absolute;width:10px;height:10px"></div>',
    (r, $) => [at($('a'), 'translate', [500])[0], (() => { at($('a'), 'rotate', [500]); return cs($('a')).rotate; })()]);
  check('11 animating translate and rotate in separate animations: both apply (50px and 45deg at 500 ms)', c11[0] === 50 && c11[1] === '45deg', c11);

  // 12. animation-composition on a length
  const c12 = [S('#a{left:40px;animation:k 1s linear}', [500]), S('#a{left:40px;animation:k 1s linear;animation-composition:add}', [500]),
    scene('@keyframes k1{from{left:0px}to{left:100px}}@keyframes k2{from{left:200px}to{left:300px}}#a{animation:k1 1s linear,k2 1s linear;animation-composition:replace,add}', '<div id=a style="position:absolute"></div>', (r, $) => at($('a'), 'left', [500]))];
  check('12 base 40px: replace gives 50, add gives 90 (40 + 50); k1 then k2 with composition replace, add: 300 (250 + 50)',
    eq(c12, [[50], [90], [300]]), JSON.stringify(c12));

  // 13. animation-composition on a transform list
  const rot = (comp) => scene(`@keyframes r1{from{transform:rotate(0)}to{transform:rotate(100deg)}}@keyframes r2{from{transform:rotate(20deg)}to{transform:rotate(30deg)}}#a{animation:r1 1s linear,r2 1s linear;animation-composition:${comp}}`,
    '<div id=a style="position:absolute"></div>', (r, $) => { at($('a'), 'transform', [500]); return angle(cs($('a')).transform); });
  const c13 = [rot('replace'), rot('replace,add')];
  check('13 two rotate animations at 500 ms: replace gives 25°; replace, add gives 75° (50° + 25°)', eq(c13, [25, 75]), c13);

  // 14. What restarts an animation (no waiting: the time is set by script)
  const c14 = scene('@keyframes k2{from{left:0px}to{left:100px}}' + K + '#a{position:absolute;animation:k 10s linear}', '<div id=a></div>', (r, $) => {
    const a = $('a'), x = a.getAnimations()[0]; x.currentTime = 3000;
    a.style.animationDuration = '5s'; const y = a.getAnimations()[0];
    const kept = [y === x, y.currentTime >= 3000, y.effect.getTiming().duration];
    a.style.animationName = 'k2'; const z = a.getAnimations()[0];
    return [kept, [z !== x, z.currentTime < 3000, z.animationName]]; });
  check('14 changing animation-duration keeps the same CSSAnimation and its time; changing animation-name creates a new one that starts again',
    eq(c14[0], [true, true, 5000]) && eq(c14[1], [true, true, 'k2']), JSON.stringify(c14));

  // 15. @keyframes: the last rule with a name wins; layers apply to keyframes
  const kf = (css) => scene(css + '#a{position:absolute;animation:k 1s linear}', '<div id=a></div>', (r, $) => at($('a'), 'left', [500])[0]);
  const c15 = [kf('@keyframes k{from{left:0px}to{left:200px}}@keyframes k{from{left:0px}to{left:100px}}'),
    kf('@layer a,b;@layer b{@keyframes k{from{left:0px}to{left:100px}}}@layer a{@keyframes k{from{left:0px}to{left:200px}}}'),
    kf('@keyframes k{from{left:0px}to{left:100px}}@layer a{@keyframes k{from{left:0px}to{left:200px}}}')];
  check('15 two @keyframes k: the later in source wins (50); with layers b over a, the b one wins even when written first (50); unlayered written first beats a later layer (50)',
    eq(c15, [50, 50, 50]), c15);

  // 16. Stagger with a custom property, and the flash that fill-mode backwards prevents
  const st = (fill) => scene(`@keyframes k{from{opacity:0}to{opacity:1}}li{list-style:none;animation:k 1s linear ${fill};animation-delay:calc(var(--i)*100ms)}`,
    '<ul><li id=l0 style="--i:0">a</li><li id=l1 style="--i:1">b</li><li id=l2 style="--i:2">c</li></ul>',
    (r, $) => [[0, 1, 2].map(i => $('l' + i).getAnimations()[0].effect.getTiming().delay), at($('l2'), 'opacity', [0, 200, 700])]);
  const c16 = [st('both'), st('none')];
  check('16 delay: calc(var(--i)*100ms) gives delays 0, 100, 200; with fill both the third item is invisible during its delay (0, then 0, 0.5); without a backwards fill it is fully visible (1) during the delay and then jumps to 0 when the animation starts (the flash)',
    eq(c16[0], [[0, 100, 200], [0, 0, 0.5]]) && eq(c16[1], [[0, 100, 200], [1, 0, 0.5]]), JSON.stringify(c16));

  // 17. Shorthand order, computed longhands, play state
  const c17 = scene('@keyframes k{to{left:0}}#a{animation:k 2s ease-in 1s 3 alternate both paused}#b{animation:k 2s 1s}', '<div id=a></div><div id=b></div>',
    (r, $) => { const c = cs($('a')), d = cs($('b')); return [[c.animationName, c.animationDuration, c.animationTimingFunction, c.animationDelay, c.animationIterationCount, c.animationDirection, c.animationFillMode, c.animationPlayState, c.animationComposition], $('a').getAnimations()[0].playState, d.animationDuration, d.animationDelay]; });
  check('17 shorthand "k 2s ease-in 1s 3 alternate both paused" expands as expected; with two times the first is the duration (2s) and the second the delay (1s); paused gives playState "paused"',
    eq(c17, [['k', '2s', 'ease-in', '1s', '3', 'alternate', 'both', 'paused', 'replace'], 'paused', '2s', '1s']), JSON.stringify(c17));

  // 18. prefers-reduced-motion: the media query is true or false in this run; an author override must follow it either way
  const mq = (q) => matchMedia(q).matches;
  const reduce = mq('(prefers-reduced-motion: reduce)');
  const c18 = scene('@keyframes k{from{left:0px}to{left:100px}}#a{position:absolute;animation:k 1s linear infinite}@media (prefers-reduced-motion: reduce){#a{animation:none}}', '<div id=a></div>', (r, $) => $('a').getAnimations().length);
  check(`18 [this run: reduced motion = ${reduce}] the bare (prefers-reduced-motion) query equals reduce, no-preference is the opposite, and an animation:none override leaves ${reduce ? 0 : 1} animations`,
    mq('(prefers-reduced-motion)') === reduce && mq('(prefers-reduced-motion: no-preference)') === !reduce && c18 === (reduce ? 0 : 1), [reduce, c18]);

  // 19. animationReport(): scan the stylesheets for keyframes and animation declarations, and flag risks
  const animationReport = () => {
    const keyframes = {}, uses = [], reduced = new Set(); const LAYOUT = /^(width|height|top|left|right|bottom|margin|padding|inset)/;
    const walk = (rules, inReduce) => { for (const r of rules) {
      if (r instanceof CSSKeyframesRule) { const props = new Set(); for (const k of r.cssRules) for (const p of k.style) props.add(p); keyframes[r.name] = [...props]; }
      else if (r instanceof CSSMediaRule) walk(r.cssRules, inReduce || /prefers-reduced-motion/.test(r.conditionText));
      else if (r instanceof CSSLayerBlockRule || r instanceof CSSSupportsRule) walk(r.cssRules, inReduce);
      else if (r instanceof CSSStyleRule && (r.style.animationName || r.style.animation)) {
        if (inReduce) reduced.add(r.selectorText);
        else uses.push({ selector: r.selectorText, name: r.style.animationName, count: r.style.animationIterationCount, delay: r.style.animationDelay, fill: r.style.animationFillMode }); } } };
    for (const s of document.styleSheets) { try { walk(s.cssRules, false); } catch (e) { /* cross-origin sheet */ } }
    return { keyframes: Object.keys(keyframes), uses,
      layoutProps: Object.entries(keyframes).flatMap(([n, ps]) => ps.filter(p => LAYOUT.test(p)).map(p => `${n}:${p}`)),
      infiniteWithoutReduce: uses.filter(u => /infinite/.test(u.count) && !reduced.has(u.selector)).map(u => u.selector),
      delayWithoutBackwards: uses.filter(u => parseFloat(u.delay) > 0 && !/backwards|both/.test(u.fill)).map(u => u.selector),
      undefinedNames: uses.map(u => u.name).filter(n => n !== 'none' && !(n in keyframes)) };
  };
  window.animationReport = animationReport;
  const rep = animationReport();
  check('19 animationReport(): finds this page\'s 2 @keyframes and 2 animation rules; no layout properties, no infinite animation without a reduced-motion override, no delay without a backwards fill, no undefined names',
    rep.keyframes.length === 2 && rep.uses.length === 2 && rep.layoutProps.length === 0 && rep.infiniteWithoutReduce.length === 0 && rep.delayWithoutBackwards.length === 0 && rep.undefinedNames.length === 0,
    [rep.keyframes, rep.uses.length, rep.layoutProps, rep.infiniteWithoutReduce, rep.delayWithoutBackwards, rep.undefinedNames]);

  // 20. Events (real time): start, iteration, end with elapsedTime; display:none cancels
  (async () => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>@keyframes k{from{left:0px}to{left:100px}}div{position:absolute}#a{animation:k 60ms linear 2}#b{animation:k 400ms linear}</style><div id=a></div><div id=b></div>';
    const A = [], B = [];
    for (const n of ['animationstart', 'animationiteration', 'animationend', 'animationcancel']) {
      root.getElementById('a').addEventListener(n, (e) => A.push(`${n}:${Math.round(e.elapsedTime * 1000)}`));
      root.getElementById('b').addEventListener(n, (e) => B.push(n)); }
    setTimeout(() => { root.getElementById('b').style.display = 'none'; }, 40);
    await new Promise(r => setTimeout(r, 600)); host.remove();
    check('20 [real time] 60 ms × 2 iterations fires animationstart:0, animationiteration:60, animationend:120; hiding a running animation with display:none fires animationcancel and no animationend',
      eq(A, ['animationstart:0', 'animationiteration:60', 'animationend:120']) && eq(B, ['animationstart', 'animationcancel']), [A, B]);
    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
    console.log(rep);
  })();
</script>
```

How to use it: remove `both` from `.bar`'s `animation` and watch check 19; delete the reduced-motion block and watch checks 18 and 19; change `ease-in-out` to `linear` in check 1 to see the per-interval curve disappear.

---

## 8. Real-world applications

- **Entrances and exits**: `enter` / `leave` keyframes with `both`; exits that must finish before removal rely on `animationend`, so add a fallback (what `animation: none` fires was not measured).
- **Loaders and skeletons**: infinite loops, which need a reduced-motion alternative.
- **Attention cues**: a short pulse or shake on an error field; one iteration, not infinite.
- **Sequenced onboarding and hero sections**: delays with custom properties.
- **Sprite and icon animation**: `steps()`.
- **Design systems**: duration and easing tokens as custom properties; one reduced-motion strategy applied to all.
- **Angular/React/Next.js**: animation libraries toggle classes or generate keyframes; check how your tool scopes `@keyframes` names (4.14, not measured) and keep one source for shared keyframes.

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| Transition (L36) | state-to-state, interruptible, one line | needs a trigger and a before-change style |
| Keyframe animation | autoplay, multi-step, repeat, sequencing | not reversible by itself; name changes restart it |
| Web Animations API | full control: pause, reverse, `finished` | more JavaScript; separate API (Widely available) |
| Scroll-driven animation (L38) | tied to scroll | limited availability |
| View transitions (L38) | page and state changes | separate lesson |
| JavaScript per-frame updates | arbitrary logic | main-thread cost (not measured here) |

---

## 10. Common mistakes and misconceptions

1. **A delayed entrance without `backwards`/`both`**: the element is visible, then disappears, then fades in.
2. **Expecting easing across the whole animation.** It restarts in each keyframe interval.
3. **Animating `transform` in two animations** and expecting them to combine. The later one replaces the earlier.
4. **Expecting `translate` and `rotate` animations to conflict.** They do not (different properties, check 11).
5. **Trying to override an animation with a normal rule or inline style.** Only `!important` beats it.
6. **Forgetting that keyframes are looked up by name**, with the last (or highest layer) definition winning, so two components can silently collide.
7. **Infinite animations with no reduced-motion override.**
8. **Reduced-motion overrides with code that waits for `animationend`** and no fallback.
9. **Animating layout properties** (`left`, `width`, `margin`); `animationReport()` flags them. Cost is not measured here.
10. **Changing `animation-duration` to restart something.** It does not restart.
11. **Believing `prefers-reduced-motion` stops animations.** It only reports a preference.

---

## 11. Debugging techniques

1. `el.getAnimations()`: is there a `CSSAnimation`, with which `animationName`, in what `playState`?
2. Freeze and scrub: `el.getAnimations().forEach(a => { a.pause(); a.currentTime = 500; })`, then read `getComputedStyle`.
3. If the animation does not run: is the `@keyframes` name spelled exactly the same? (`animationReport().undefinedNames`). Is the duration 0? Is `display: none` set (it cancels)?
4. If the value does not change: look for `!important` on the property.
5. If something flashes before starting: check the fill mode and the delay.
6. If two animations fight: are they on the same property (`transform` twice)? Use individual properties or `animation-composition`.
7. If the wrong keyframes run: search for a second `@keyframes` with the same name, or a layer order issue.
8. Toggle "Emulate CSS media feature prefers-reduced-motion" in DevTools and re-check.
9. Run `animationReport()`.

---

## 12. Best practices

- Always give delayed entrances `both` (or `backwards`).
- Animate `opacity`, `translate`, `rotate`, `scale` rather than layout properties (cost not measured here; judgment).
- Give keyframes distinctive names, shared ones in one place.
- Use individual transform properties when several animations act on one element.
- Write the reduced-motion alternative alongside the animation, and keep essential feedback.
- Do not put essential information in a finishing animation; have a fallback if you rely on `animationend`.
- Verify `animation-composition` support for your Baseline target (Safari not retrieved).

---

## 13. Exercises

Predict first, then check. E1–E10 were measured in Chrome 153.

**E1.** `@keyframes m { 0% {left: 0} 50% {left: 100px} 100% {left: 0} }` with `animation: m 1s ease-in-out`. Value at 125 ms?
<details markdown="1"><summary>Answer</summary>12.92 (the curve applies to each half), not 25.</details>

**E2.** Same animation, but the `0%` keyframe has `animation-timing-function: linear`. Values at 125 ms and at 625 ms?
<details markdown="1"><summary>Answer</summary>25 and 87.08: the first half is linear, the second half keeps `ease-in-out`.</details>

**E3.** Base `left: 20px`, `animation: k 1s linear 1s <fill>` with `k` from 0 to 100px. Values at 500, 1500, 2500 ms for `none`, `forwards`, `backwards`, `both`?
<details markdown="1"><summary>Answer</summary>`none` 20, 50, 20; `forwards` 20, 50, 100; `backwards` 0, 50, 20; `both` 0, 50, 100.</details>

**E4.** `animation: k 1s linear 3 alternate` (0→100px). Value at 1250 ms? With `reverse` instead, at 250 ms?
<details markdown="1"><summary>Answer</summary>75; 75.</details>

**E5.** `animation: k 1s linear 1.5 forwards`. Value after it ends?
<details markdown="1"><summary>Answer</summary>50.</details>

**E6.** `left: 10px; animation: k 1s linear` (0→100px). Value at 500 ms? With `left: 10px !important`?
<details markdown="1"><summary>Answer</summary>50; 10.</details>

**E7.** `animation: k1 1s linear, k2 1s linear`, k1 0→100px, k2 200→300px. Value at 500 ms? With `animation-composition: replace, add`?
<details markdown="1"><summary>Answer</summary>250; 300.</details>

**E8.** Base `left: 40px`, one 0→100px animation. At 500 ms with `replace` and with `add`?
<details markdown="1"><summary>Answer</summary>50; 90.</details>

**E9.** Two animations, one on `transform: translateX(0 → 100px)`, one on `transform: translateY(0 → 100px)`. What is the transform at 500 ms? And with `translate` and `rotate` animations?
<details markdown="1"><summary>Answer</summary>`matrix(1, 0, 0, 1, 0, 50)` (only the second). With `translate` and `rotate`, both apply: 50px and 45deg for a 100px and 90deg animation.</details>

**E10.** An infinite animation under emulated reduced motion with no `@media` override: how many animations does `getAnimations()` report? With `animation: none` inside the reduce query?
<details markdown="1"><summary>Answer</summary>1; 0.</details>

---

## 14. Active recall (without looking)

1. What are the three phases of an animation clock, and what does each fill mode do in each?
2. Where does easing apply, and how do you override it?
3. What is the value when only a `to` keyframe exists?
4. What beats a running animation? What does an animation beat?
5. Why do two `transform` animations not combine, and what combines instead?
6. What restarts a CSS animation, and what does not?
7. Which events fire, and what cancels one?
8. How does `animation-composition: add` change the result?
9. What does `prefers-reduced-motion` do by itself?
10. What does `animationReport()` flag?

---

## 15. Interview preparation

1. **Transition versus animation?** A transition reacts to a change between two values; an animation runs from keyframes by itself and can repeat and have many steps.
2. **Why does my element flash before its delayed fade-in?** No `backwards` fill, so the ordinary style shows during the delay; use `both`.
3. **Where does the timing function apply?** To each keyframe interval, overridable per keyframe.
4. **Why does my second animation replace the first?** Both animate `transform` (or the same property); the later wins. Use individual properties or `animation-composition`.
5. **How do you stagger a list?** `animation-delay: calc(var(--i) * 60ms)` with a fill mode.
6. **How do you respect reduced motion?** `@media (prefers-reduced-motion: reduce)` with a reduced alternative; remove large movement, keep essential feedback.
7. **How do you inspect animations?** `getAnimations()`, DevTools Animations panel, pause and scrub.
8. **How do keyframe names collide?** Last definition wins (layers considered); they do not merge.

---

## 16. Key takeaways

- `@keyframes` describes values; `animation-*` attaches them and gives them a clock; the running animation sits above normal declarations and inline style, and only `!important` beats it.
- Easing applies per keyframe interval; a keyframe can override it.
- Fill modes: `backwards` for the delay phase, `forwards` for after the end; use `both` for entrances.
- The later animation wins on a shared property; `animation-composition` can add instead; individual transform properties avoid conflicts.
- Changing the name restarts; changing the duration does not; hiding the element cancels.
- Reduced-motion queries report a preference; you write the alternative, and code that waits for `animationend` needs a fallback.
- Audit with `getAnimations()` and `animationReport()`.

---

## 17. References

- MDN: [`animation`](https://developer.mozilla.org/en-US/docs/Web/CSS/animation), [`@keyframes`](https://developer.mozilla.org/en-US/docs/Web/CSS/@keyframes), [`animation-fill-mode`](https://developer.mozilla.org/en-US/docs/Web/CSS/animation-fill-mode), [`animation-composition`](https://developer.mozilla.org/en-US/docs/Web/CSS/animation-composition), [`prefers-reduced-motion`](https://developer.mozilla.org/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion), [`getAnimations()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/getAnimations).
- Specifications: [CSS Animations Level 1](https://www.w3.org/TR/css-animations-1/), [Level 2](https://www.w3.org/TR/css-animations-2/), [Web Animations](https://www.w3.org/TR/web-animations-1/), [Media Queries Level 5](https://www.w3.org/TR/mediaqueries-5/#prefers-reduced-motion).
- Support: [explorer: animations (CSS)](https://web-platform-dx.github.io/web-features-explorer/features/animations-css), [explorer: `animation-composition`](https://web-platform-dx.github.io/web-features-explorer/features/animation-composition), [explorer: January 2026 release notes](https://web-platform-dx.github.io/web-features-explorer/release-notes/january-2026), [explorer: web animations](https://web-platform-dx.github.io/web-features-explorer/features/web-animations), [explorer: `prefers-reduced-motion`](https://web-platform-dx.github.io/web-features-explorer/features/prefers-reduced-motion), [caniuse: `animation-composition`](https://caniuse.com/wf-animation-composition).

*Say `next` for Lesson 38 — Scroll-Driven Animations and View Transitions.*
