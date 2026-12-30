---
layout: default
title: "Review R06 — Motion, Interaction, Sizing, Modern CSS (Lessons 36–44)"
---
# Review R06 — Motion, Interaction, Sizing, Modern CSS (Lessons 36–44)

> Modules 13–16 — Motion, interaction and states, advanced sizing, modern platform · Review session
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Covers: [36](36_transforms_transitions.md) · [37](37_keyframes_motion.md) · [38](38_scroll_and_view_transitions.md) · [39](39_generated_content_and_states.md) · [40](40_form_controls.md) · [41](41_sizing_algorithms.md) · [42](42_aspect_ratio_scroll_snap.md) · [43](43_logical_writing_multicol.md) · [44](44_emerging_platform.md)

**How to use this review (it only works if you do it *without* the lessons open):**

1. Set a timer. Parts A–B are closed-book: write answers on paper or in a scratch file. **Do not scroll to the answers.**
2. Parts C–G need a browser + DevTools. Predict first, then run.
3. Only then open the answers. For every miss, write *why you were wrong* (error-based learning) and keep that list; it is the raw material for the "Lessons learned from exercises" section of your notes.
4. Total time: about 3.5 hours. **Split it across three sittings** (A+B, then C+D, then E+F+G). The second and third sittings double as delayed retrieval tests of the earlier ones.

Nothing in this document is marked as "done" until you tell me you completed it.

**How this review was checked.** Every answer to Part B was produced by running the snippet in Chrome for Testing 153.0.8010.12 (Linux, Playwright) on 2026-11-26, in a 1000×700 viewport at DPR 1, with `* { box-sizing: border-box }`, `body { margin: 0; font: 16px Arial }` and classic (15px) scrollbars; B8 and B9 used real mouse and keyboard input, the others are script-driven. Animation and transition answers were read by pausing the animation and setting `currentTime`. The Part C page was run in three ways: as given (0/8), with each defect fixed alone (each fix made exactly its own check pass, 1/8 every time) and fully fixed (8/8). The Part G reference passes 8/8; I broke it 11 ways and every break made at least one check fail, and one break (removing the reset from a `position-area` popover) made **none** fail, which led to a correction in Lesson 44 (see Part B, B16). The starter passes 1/8; check 8 passes from the markup and only guards against someone changing `popover="hint"`. **Chrome only was measured.** Support statements come from the lessons' reported tables, not from this review.

---

## 0. What this review is testing

| Skill | Lessons | Parts |
|---|---|---|
| Transforms, origin, order, individual properties, 3D, transitions, easing, reversal | 36 | A, B, C, D, F |
| Keyframes, fill modes, composition, events, reduced motion | 37 | A, B, C, D, F |
| Scroll-driven animation, `@starting-style`, `allow-discrete`, view transitions | 38 | A, B, C, E, F |
| Generated content, `::marker`, focus pseudo-classes, `pointer-events` | 39 | A, B, C, D, F |
| Form controls: `appearance`, validation states, `field-sizing`, `base-select` | 40 | A, B, D, E |
| Intrinsic vs extrinsic sizing, percentages, `stretch`, `calc-size()` | 41 | A, B, C, E, F |
| `aspect-ratio`, `object-fit`, scroll snap and padding | 42 | A, B, C, D, G |
| Logical properties, writing modes, bidi, multicol | 43 | A, B, C, D, G |
| Anchor positioning, popover kinds, `interpolate-size`, support tiers | 44 | A, B, D, E, G |
| **Spiral back to Lessons 02–35** (cascade, box model, flex, grid, layers, tokens) | 02–35 | A (last block), D, F |

---

## Part A — Closed-book retrieval (≈ 45 min)

Answer in your own words, in one to three sentences. Aim for the mechanism, not the definition.

### A1 — Transforms and transitions (Lesson 36)

1. What does a transform change, and what does it leave alone (layout, siblings, `offsetWidth`, scrollable overflow)?
2. Why does `translate(100px) rotate(90deg)` differ from `rotate(90deg) translate(100px)`?
3. What are the individual `translate`, `rotate` and `scale` properties and in what order are they applied with `transform`?
4. What makes a transform a containing block, and what does it do to `position: fixed` children?
5. When does a transition start, and in which three situations does it not?
6. What happens if you reverse a running transition, and what event fires if you set `display: none` mid-way?

### A2 — Keyframes and motion design (Lesson 37)

{:start="7"}
7. Where does an omitted `from` or `to` take its value from?
8. Does `animation-timing-function` apply to the whole animation or each interval?
9. For a delayed animation, what do `none`, `forwards`, `backwards` and `both` show before, during and after?
10. What happens when two animations set `transform`, and when `translate` and `rotate`?
11. What does `animation-composition: add` do?
12. How do you honour reduced motion, and why does an infinite animation need an explicit override?

### A3 — Scroll-driven animation, `@starting-style`, view transitions (Lesson 38)

{:start="13"}
13. What drives progress under `animation-timeline: scroll()`, and what happens to `animation-duration`?
14. Why must `animation-timeline` come after the `animation` shorthand?
15. What are the cover, entry, contain and exit ranges of `view()`?
16. What does `@starting-style` provide, and what does `transition-behavior: allow-discrete` change for `display`?
17. In what order do the promises of `startViewTransition()` settle, and which pseudo-elements are made?
18. What happens with duplicate `view-transition-name` values?

### A4 — Generated content and interaction states (Lesson 39)

{:start="19"}
19. When does a `::before` get a box at all, and is it in the DOM, in `textContent`, in the selection?
20. What does the `/ "alt"` form of `content` do for accessible names?
21. After a mouse click on a button, which of `:focus` and `:focus-visible` match? After Tab? On a text input after a click?
22. What does `:focus-within` match that `:focus` does not, and what does `pointer-events: none` leave working?
23. Which properties apply to `::marker` and `::selection`?

### A5 — Form controls (Lesson 40)

{:start="24"}
24. What does `appearance: none` do to a checkbox's size, and what must you rebuild?
25. What is the difference between `:invalid` and `:user-invalid`, and what triggers the latter?
26. What does `accent-color` tint, and does it inherit?
27. Which state does `:indeterminate` read, and can HTML set it?
28. What do `field-sizing: content` and `appearance: base-select` do?

### A6 — Sizing algorithms (Lesson 41)

{:start="29"}
29. What are min-content, max-content and a contribution? What does a child contribute?
30. Why can a percentage width not make its max-content parent bigger?
31. When does a percentage height resolve, and when does it behave as `auto`?
32. How does `stretch` differ from `width: 100%`?
33. What does `calc-size(auto, size + 20px)` give and what does `contain-intrinsic-size` do?

### A7 — Aspect ratio, `object-fit`, scroll snap (Lesson 42)

{:start="34"}
34. When is `aspect-ratio` ignored, and why can content break it?
35. What do `width`/`height` attributes on an image compute to, and what does `auto 16 / 9` do?
36. What do `fill`, `contain`, `cover` and `none` do to the box and the picture?
37. What is the difference between `scroll-padding` and `scroll-margin`, and which element gets which?
38. How do `mandatory` and `proximity` differ, and what happens to an oversized snap area?
39. What do `scrollbar-gutter: stable` and `scrollbar-width` do to the available width?

### A8 — Logical properties, writing modes, multicol (Lesson 43)

{:start="40"}
40. Which physical side is `margin-inline-start` in horizontal ltr, rtl and `vertical-rl`?
41. What do percentage padding and margin refer to?
42. What do `writing-mode` and `direction` each control?
43. What does `<bdi>` fix, and what do `:dir()` and `:lang()` match?
44. How are the number and width of columns decided with `column-count` and `column-width`, and what happens in a fixed-height multicol box?

### A9 — Modern platform (Lesson 44)

{:start="45"}
45. What are the two ways to position against an anchor?
46. Why do repeated anchor names stick to the last anchor, and what fixes it?
47. Which popovers get an implicit anchor?
48. How do `auto`, `hint` and `manual` popovers interact?
49. What does `interpolate-size: allow-keywords` animate and not animate?
50. What are the two questions you ask of any new feature, and which patterns follow?

### A10 — Spiral back (Lessons 02–35)

{:start="51"}
51. Which wins, an unlayered `.a` rule or a layered `#a` rule, and what changes with `!important`?
52. What does `margin: auto` do to a block, a flex item and an absolutely positioned box?
53. What creates a stacking context and what does `z-index` compare?
54. What does `flex: 1` expand to, and why can flex items overflow with long words?
55. What does `1fr` mean in grid and how does `minmax(0, 1fr)` differ?
56. Where is a custom property resolved, and what does a registered one change?

---

## Part B — Predict the result (closed-book, ≈ 45 min)

Write your prediction before reading the answers. Assume a 1000×700 viewport, DPR 1, `* { box-sizing: border-box }`, `body { margin: 0; font: 16px Arial }`. A box is `<div id=a>` unless stated.

**B1.** `#a { position: absolute; left: 0; top: 0; width: 100px; height: 50px }`. Give the bounding rectangle `[left, top, width, height]` for `transform: translate(100px) rotate(90deg)` and for `transform: rotate(90deg) translate(100px)`.

**B2.** Same box. (a) `scale: 2; transform: scale(3)`: rectangle? (b) `rotate: 90deg; transform: translate(100px)` and (c) `transform: translate(100px); rotate: 90deg`: do they differ?

**B3.** `#a { width: 0; transition: width 1s linear }` becomes `100px`. At 400 ms you remove the class. What is the width, and what `duration` does the reversing transition have?

**B4.** `#a { width: 20px; animation: k 2s 1s linear X }` with `@keyframes k { from { width: 0 } to { width: 100px } }`. For `X` = none, forwards, backwards, both: width at 500 ms (in the delay), 2000 ms and 3500 ms (after the end).

**B5.** Base `width: 40px`, `animation: k 1s linear` paused at 500 ms, keyframes `from 0` to `100px`. Width with the default composition and with `animation-composition: add`?

**B6.** A 200 × 300 scroller with 1300px of content (scrollable range 1000) has a child with `@keyframes k { to { width: 100px } }`. At `scrollTop: 250`, what is its width and timeline class for (a) `animation: k 1s linear both; animation-timeline: scroll()` and (b) the same two declarations in the opposite order?

**B7.** `<p id=p>a</p>` with `p { width: 300px } p::before { content: ""; display: block } p::after { content: "x" }`. What are `getComputedStyle(p, '::before').width`, `p.textContent.length` and `p.innerText`?

**B8.** Two buttons. You click the first with the mouse, then press Tab. After the click, do `:focus` and `:focus-visible` match the first? After Tab, does `:focus-visible` match the second? Does `:focus-visible` match a text input after a click?

**B9.** `<form><input id=i required></form>`. At load: `:invalid`? `:user-invalid`? After `i.focus(); i.blur()`? After `form.requestSubmit()`?

**B10.** Heights for: (a) `width: 320px; aspect-ratio: 16/9`; (b) `width: 320px; height: 100px; aspect-ratio: 16/9`; (c) `width: 100px; aspect-ratio: 1` containing a 150px-tall child; (d) the same with `overflow: hidden`.

**B11.** `#k { height: 50% }` holds a 30px-tall child. What is `#k`'s height when the parent `#p` has (a) `height: 200px`, (b) `min-height: 200px`, (c) `height: 200px; display: flex; flex-direction: column`?

**B12.** A 300px-wide flex scroller holds five `flex: none; width: 300px; scroll-snap-align: start` items. After `scrollLeft = 430`, what is `scrollLeft` with (a) `x mandatory`, (b) `x proximity`, (c) `x mandatory; scroll-padding-left: 50px`, (d) no snap?

**B13.** `#v { writing-mode: vertical-rl; width: 300px; height: 100px }` inside a 400 × 200 box, holding `#m { margin-inline-start: 10px; padding-top: 10%; inline-size: 100px; block-size: 50px }`. Which physical margin is 10px, what is the padding-top, and the used width and height of `#m`?

**B14.** `#c` (font 16px) holds `#k { break-inside: avoid; height: 40px }`. Width of `#k` in: (a) a 600px `#c` with `column-count: 3`; (b) a 300px `#c` with `columns: 150px 3; column-gap: 20px`; (c) a 600px `#c` with the same `columns`; (d) a 600px `#c` with `column-count: 3; column-gap: 30px`.

**B15.** `#a { overflow: clip; height: 0; transition: height 1s linear }` becomes `height: auto` (content 100px). At 500 ms: (a) with `interpolate-size: allow-keywords`; (b) with nothing set; (c) with `height: calc-size(auto, size)` as the end value; (d) from `auto` to `max-content` with `allow-keywords`. How many animations exist in each?

**B16.** A button at (300, 200), 100 × 40, with `popovertarget=t` and no `anchor-name`; `#t { position-area: bottom; width: 80px; height: 30px }` with the UA popover rules untouched. Where is `#t` after a click on the button? Second case: an anchor at (300, 300), 100 × 40, and a popover with `top: anchor(bottom); left: anchor(left)` opened by script: where does it end up with the UA `margin: auto` untouched, and with `inset: auto; margin: 0` added?

---

## Part C — Debug a broken page (≈ 45 min, in the browser)

A page was assembled by several people and has **eight defects**, one per numbered CSS rule. Save it as `broken.html`, open it in Chrome (1000×700 viewport), read the console and fix the page until every check passes. **Keep each fix minimal and explain it in a comment.**

**Rules of the exercise**

- Do not edit the script.
- Change only the numbered CSS rule that the failing check names (a fix may add one rule next to it).
- Each check passes only when its own defect is fixed.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R06 — Broken product page</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 Arial, sans-serif; }

  /* 1 */ .card { display: block; width: 200px; padding: 8px; border: 1px solid #999; }
          .card:hover { transform: translateY(-4px); transition: transform .3s; }

  /* 2 */ .spinner { width: 20px; height: 20px; border: 3px solid #357; border-top-color: transparent; border-radius: 50%; animation: spin 1s linear infinite; }
          @keyframes spin { to { rotate: 360deg; } }

  /* 3 */ .toast { padding: 8px; background: #eee; animation: fade-in .5s 1s ease-out; }
          @keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }

  /* 4 */ .sheet { opacity: 1; transition: opacity .3s, display .3s; }
          .sheet.closed { opacity: 0; display: none; }

  /* 5 */ .field { padding: 6px; border: 1px solid #999; outline: none; }

  /* 6 */ .thumb { width: 320px; height: 100px; aspect-ratio: 16 / 9; background: #cde; }

  /* 7 */ .wrap { min-height: 400px; background: #fee; }
          .hero { height: 50%; background: #def; }

  /* 8 */ .note { margin-left: 1rem; border-left: 4px solid #357; padding-left: 8px; text-align: left; }
</style>

<div class="card" id="card">Card</div>
<div class="spinner" id="spinner"></div>
<div class="toast" id="toast">Saved</div>
<div class="sheet closed" id="sheet">Sheet</div>
<input class="field" id="field" aria-label="Name">
<div class="thumb" id="thumb"></div>
<div class="wrap" id="wrap"><div class="hero" id="hero"></div></div>
<div dir="rtl" id="rtl"><p class="note" id="note">ملاحظة</p></div>

<script>
  const $ = (s) => document.querySelector(s), cs = (e) => getComputedStyle(e);
  const rules = (list) => [...list].flatMap((r) => [r, ...(r.cssRules ? rules(r.cssRules) : [])]);
  const all = () => [...document.styleSheets].flatMap((s) => { try { return rules(s.cssRules); } catch (e) { return []; } });
  const checks = [
    ['1 the card has a transition at rest (so it animates back down as well as up)', () => parseFloat(cs($('#card')).transitionDuration) > 0 && cs($('#card')).transitionProperty.includes('transform')],
    ['2 a reduced-motion rule switches the spinner animation off', () => all().some((r) => r instanceof CSSMediaRule && /prefers-reduced-motion/.test(r.conditionText) && rules(r.cssRules).some((x) => x.selectorText && /spinner/.test(x.selectorText) && (x.style.animationName === 'none' || x.style.animation === 'none')))],
    ['3 the delayed toast is hidden during its delay (no flash)', () => /backwards|both/.test(cs($('#toast')).animationFillMode)],
    ['4 the sheet can transition display (allow-discrete is applied)', () => /allow-discrete/.test(cs($('#sheet')).transitionBehavior)],
    ['5 a focused field has a visible indicator', () => { const f = $('#field'); f.focus(); const c = cs(f); const ok = f.matches(':focus-visible') && (c.outlineStyle !== 'none' || c.boxShadow !== 'none'); f.blur(); return ok; }],
    ['6 the 320px-wide thumb is 180px tall', () => Math.abs($('#thumb').getBoundingClientRect().height - 180) < 0.5],
    ['7 the hero is half of its 400px wrapper', () => Math.abs($('#hero').getBoundingClientRect().height - 200) < 0.5],
    ['8 in RTL the note’s accent border is on the right and it is aligned to the start', () => { const c = cs($('#note')); return c.borderRightWidth === '4px' && c.borderLeftWidth === '0px' && c.textAlign === 'start'; }],
  ];
  addEventListener('load', () => {
    let ok = 0;
    checks.forEach(([n, f]) => { let v = false; try { v = f(); } catch (e) {} ok += v; console.log(v ? 'PASS' : 'FAIL', n); });
    console.log(ok + ' / ' + checks.length + ' checks pass');
    document.title += ' ' + ok + '/' + checks.length;
  });
</script>
```

---

## Part D — Code review (≈ 20 min)

Review this stylesheet as if it were a pull request. List every problem, say which lesson it comes from, and write the fix. (There are 15 problems and one rule that is correct; find the correct one and say why.)

```css
.menu-btn { anchor-name: --btn; }
.menu { position: fixed; top: anchor(bottom); left: anchor(left); position-anchor: --btn; }   /* 1 */
.item { anchor-name: --item; }
.item .tip { position-anchor: --item; position-area: top; }                                   /* 2 */
:root { interpolate-size: allow-keywords; }                                                    /* 3 */
.panel { height: 0; overflow: hidden; transition: height .3s, display .3s; }                   /* 4 */
.panel.open { height: auto; display: block; }
.fade { animation: in .4s 1s ease-out; }                                                        /* 5 */
@keyframes in { from { opacity: 0 } to { opacity: 1 } }
.spin { animation: spin 1s linear infinite; }                                                   /* 6 */
.btn:focus { outline: none; }                                                                  /* 7 */
.btn:hover { background: #357; }                                                               /* 8 */
.thumb { width: 100%; height: 200px; aspect-ratio: 16 / 9; }                                    /* 9 */
.hero { height: 100%; }                                                                        /* 10 */
.note { margin-left: 1rem; text-align: left; border-left: 4px solid; }                         /* 11 */
.slider { overflow-x: auto; scroll-snap-type: x mandatory; }                                   /* 12 */
.slide { scroll-snap-align: start; }
.section { scroll-margin-top: 0; }                                                              /* 13 */
.tick { content: "✓"; }                                                                        /* 14 */
.icon::before { content: "✖"; }                                                                /* 15 */
.cols { column-count: 3; height: 200px; }                                                      /* 16 */
```

---

## Part E — Explain it (Feynman, ≈ 25 min)

Explain in plain language, as if to a colleague who knows CSS but not these features. One paragraph each; use an example.

1. Why does a transition run in only one direction when the transition property is only on `:hover`, and how would you fix it?
2. Why does a delayed fade-in flash, and what exactly does `backwards` change?
3. Why can a percentage height be `auto`, and what turns it into a real number?
4. What is the difference between a feature's support tier and its failure mode, and how do they decide how you ship it?

---

## Part F — Interview rapid fire (≈ 20 min, out loud)

Answer each in two sentences or fewer.

1. Transform vs `top`/`left` for movement?
2. What does `will-change` cost? (Lesson-level claim: performance was **not measured** in this course; answer from judgment and say so.)
3. How do you animate an element's entrance and exit including `display`?
4. `:focus` vs `:focus-visible` vs `:focus-within`?
5. Why must a custom checkbox keep the real input?
6. `aspect-ratio` vs the padding hack?
7. `scroll-padding` vs `scroll-margin`?
8. Which logical property replaces `margin-left`? `text-align: left`? `float: right`?
9. How do you position a tooltip with anchor positioning, and what is your fallback?
10. How do you decide whether to adopt a new CSS feature?

---

## Part G — Cumulative build with self-checking tests (≈ 60 min)

Build a **catalog strip**: 16:9 slides in a mandatory snap strip, a logical badge that works in RTL, a `<details>` that animates its content, and an anchored hint tooltip that is progressive enhancement. Start from the skeleton, write the CSS where marked, and use the test script. Target: all 8 checks pass in Chrome.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R06 — Catalog strip</title>
<style>
  /* TODO: your CSS. Required: 16:9 slides without a height declaration, a mandatory snap strip with scroll-padding,
     a logical badge, an animated <details> opted in safely, and an anchored hint tooltip that is progressive enhancement. */
</style>

<div id="strip"><div class="slide" id="s1">1</div><div class="slide">2</div><div class="slide">3</div><div class="slide">4</div></div>

<div dir="rtl"><div class="card" id="card"><span class="badge" id="badge">new</span>بطاقة</div></div>

<details id="acc"><summary>More</summary><div class="body" style="height: 100px">Content</div></details>

<div id="spacer"></div>
<button id="tipbtn" style="margin-inline-start: 200px">Help</button>
<div id="menu" popover>Menu</div>
<div id="tip" popover="hint">Tooltip</div>

<script>
  const $ = (s) => document.querySelector(s), cs = (e) => getComputedStyle(e);
  const rules = (list) => [...list].flatMap((r) => [r, ...(r.cssRules ? rules(r.cssRules) : [])]);
  const all = () => [...document.styleSheets].flatMap((s) => { try { return rules(s.cssRules); } catch (e) { return []; } });
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const inside = (rule, re) => { for (let p = rule.parentRule; p; p = p.parentRule) if (re.test(p.cssText.split('{')[0])) return true; return false; };
  const checks = [
    ['1 a slide is 16:9 with no height declared', async () => { const r = $('#s1').getBoundingClientRect(); return Math.abs(r.width / r.height - 16 / 9) < 0.01 && !all().some((x) => x.selectorText && /slide/.test(x.selectorText) && x.style.height); }],
    ['2 the strip snaps mandatorily to slide starts with scroll-padding', async () => { const s = $('#strip'); s.scrollLeft = 430; await settle(50);
        const sr = s.getBoundingClientRect(), pad = parseFloat(cs(s).scrollPaddingLeft) || 0;
        return cs(s).scrollSnapType.includes('mandatory') && pad > 0 && [...s.children].some((c) => Math.abs((c.getBoundingClientRect().left - sr.left + s.scrollLeft - pad) - s.scrollLeft) < 1 || (s.scrollLeft === 0)) && s.scrollLeft !== 430; }],
    ['3 in RTL the badge sits on the card’s inline-end (its left edge) and no physical inset is used', async () => { const c = $('#card').getBoundingClientRect(), b = $('#badge').getBoundingClientRect();
        return Math.abs(b.left - c.left) < 2 && !all().some((x) => x.selectorText && /badge/.test(x.selectorText) && /(^|;|\s)(left|right)\s*:/.test(x.style.cssText)); }],
    ['4 opening the details animates its content height', async () => { const d = $('#acc'), h = () => d.getBoundingClientRect().height, closed = h(); d.open = true; h(); await settle(250); const mid = h(); d.open = false; return mid > closed + 3 && mid < closed + 97; }],
    ['5 interpolate-size is only declared inside a prefers-reduced-motion: no-preference block', async () => { const rs = all().filter((x) => x.style && x.style.cssText.includes('interpolate-size')); return rs.length > 0 && rs.every((x) => inside(x, /prefers-reduced-motion:\s*no-preference/)); }],
    ['6 the hint tooltip is centred above the button, not at the origin', async () => { $('#tip').showPopover(); await settle(50); const t = $('#tip').getBoundingClientRect(), b = $('#tipbtn').getBoundingClientRect(); $('#tip').hidePopover();
        return Math.abs((t.left + t.width / 2) - (b.left + b.width / 2)) < 1 && Math.abs(t.bottom - b.top) < 1; }],
    ['7 anchor rules live only inside @supports and a plain fallback position exists', async () => { const top = all().filter((x) => x instanceof CSSStyleRule && /(position-area|anchor-name|position-anchor)/.test(x.style.cssText));
        return top.length >= 2 && top.every((x) => inside(x, /@supports/)) && all().some((x) => x instanceof CSSStyleRule && /#tip\b/.test(x.selectorText) && !inside(x, /@supports/) && /position\s*:/.test(x.style.cssText)); }],
    ['8 the hint opens beside an open auto popover', async () => { $('#menu').showPopover(); $('#tip').showPopover(); const ok = $('#menu').matches(':popover-open') && $('#tip').matches(':popover-open'); $('#tip').hidePopover(); $('#menu').hidePopover(); return ok; }],
  ];
  addEventListener('load', async () => {
    let ok = 0;
    for (const [n, f] of checks) { let v = false; try { v = await f(); } catch (e) { console.log(e.message); } ok += v; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass');
    document.title += ' ' + ok + '/' + checks.length;
  });
</script>
```

**Written questions (answer after the checks pass):**

1. Why does check 1 forbid a `height` on `.slide`, and what would a `height: 157px` do on a screen where the slide's width changes?
2. What does `scroll-padding-inline` change about the snap positions, and why is it set on the strip and not on the slides?
3. Why is `interpolate-size` placed in a `prefers-reduced-motion: no-preference` block?
4. Which rule gives the tooltip a fallback, and what does a browser without `position-area` show?

---

## Answers (open only after you have attempted every part)

<details markdown="1">
<summary><strong>Part A answers</strong></summary>

**A1.** 1. It changes where the box is **painted** (a matrix around the origin); layout, siblings, `offsetWidth` stay; positive translation grows scrollable overflow, negative does not. 2. Functions apply right to left in the coordinate system they build: translate then rotate moves along the screen x-axis, rotate then translate moves along the rotated axis (B1). 3. Separate properties applied in fixed order translate, rotate, scale, then `transform`, whatever order you write them (B2). 4. A transform makes the element a containing block for fixed and absolute descendants; a fixed child is positioned from the transformed ancestor. 5. It starts when a computed value changes between two style recalculations; not on a new element, not from `auto`, not from `display: none`. 6. Reversal starts a new transition from the current value with a duration shortened to the distance travelled (B3); `display: none` cancels it (`transitioncancel`, no `transitionend`). (L36)

**A2.** 7. From the element's underlying value (base 50px with only `to: 100px` goes 50 to 100 and back to 50 at the end). 8. Per keyframe interval, not the whole animation (it can be overridden inside a keyframe). 9. Before/during/after with a base: `none` base/animated/base, `forwards` base/animated/final, `backwards` first keyframe/animated/base, `both` first/animated/final (B4). 10. Two `transform` animations replace each other; `translate` and `rotate` animations combine. 11. It adds the animated value to the underlying one (B5). 12. `@media (prefers-reduced-motion: reduce)` with `animation: none` or a gentler version; an infinite animation otherwise keeps running even under reduce. (L37)

**A3.** 13. Scroll position drives progress; the duration is ignored (B6). 14. The `animation` shorthand resets `animation-timeline` to `auto`, so a timeline written before it is lost (B6b). 15. Cover is the whole pass of the subject through the port; entry, contain and exit are its phases (for a 50px subject in a 100px port: cover 200–350, entry 200–250, contain 250–300, exit 300–350). 16. It supplies the "before" style for a new element so a transition can run; `allow-discrete` lets `display` flip at the end of an exit transition instead of at the start. 17. Update callback, `updateCallbackDone`, `ready`, `finished`; pseudo-elements group/old/new for `root` and each named element. 18. Duplicate names: `ready` rejects with `InvalidStateError`, the update still runs, `finished` resolves. (L38)

**A4.** 19. Only when `content` is not `none`/`normal`; not a DOM child, not in `textContent`, `innerText` or the selection (B7). 20. The text after `/` replaces the content in the accessible name (`"★" / ""` leaves just the label; icon-only `"✖" / "Close"` gives `Close`). 21. Mouse click on a button: `:focus` yes, `:focus-visible` no; Tab: both; text input after a click: both (B8). 22. `:focus-within` matches ancestors of the focused element; `pointer-events: none` leaves focus, `click()` and keyboard activation working and only removes pointer hit testing and `:hover`. 23. `::marker`: colour, font-size, `content` (no background); `::selection`: background and colour, no layout changes. (L39)

**A5.** 24. A checkbox with no size computes `0 × 0`; give it width and height and rebuild the check, focus ring, states and forced-colours behaviour; label click and `:checked` still work. 25. `:invalid` is current validity at any time; `:user-invalid` also requires user interaction (typing then leaving, or a submit attempt); script `value` and a bare focus/blur do not trigger it (B9). 26. `accent-color` tints checkbox, radio, range and progress; it inherits. 27. The `indeterminate` script property, cleared by a click; no HTML attribute sets it. 28. `field-sizing: content` makes inputs and textareas grow with their value; `appearance: base-select` unlocks styling of `select` and `::picker(select)`. (L40)

**A6.** 29. Min-content is the smallest size without overflow, max-content the size on one line; a child contributes its **margin box**. 30. A percentage cannot be resolved in the first (intrinsic) pass, so it is treated as `auto`/zero there and only honoured afterwards. 31. When the containing block's height is definite (fixed height, or a stretched/definite flex or grid track, or an absolute box with top and bottom); otherwise `auto` (B11). 32. `stretch` fills the available space **after margins** (a 10px-margin box in 300px gets 280), `width: 100%` ignores them and overflows. 33. `calc-size(auto, size + 20px)` is the content size plus 20px; `contain-intrinsic-size` gives a size-contained box an intrinsic size. (L41)

**A7.** 34. Ignored when both width and height are definite; `min-height: auto` lets content grow a ratio box (B10c), `min-height: 0` or `overflow: hidden` stops it (B10d). 35. `width="300" height="100"` computes `aspect-ratio: auto 300 / 100`; `auto 16 / 9` uses the image's natural ratio and falls back to 16/9 until it loads. 36. The box never changes: `fill` stretches the picture, `contain` letterboxes it, `cover` crops it, `none` keeps the natural size. 37. `scroll-padding` goes on the scroll container (the snapport inset), `scroll-margin` on the target (outset of its snap area). 38. `mandatory` always rests on a snap point, `proximity` only when close (B12); an oversized area rests anywhere inside it. 39. `stable` reserves the gutter; `thin` shrinks it, `none` removes it; classic scrollbars take 15px, overlay ones none. (L42)

**A8.** 40. ltr: left; rtl: right; `vertical-rl`: top (B13). 41. The containing block's **inline size**. 42. `writing-mode` rotates the axes; `direction` flips which end of the inline axis is the start. 43. `<bdi>` isolates a run of unknown direction so it does not reorder its neighbours; `:dir()` matches the computed direction including inheritance, `:lang()` matches the language including inherited `lang`. 44. `column-count` is a maximum and `column-width` an ideal width; the browser fits as many as it can (B14); with a fixed height and `column-fill: auto` extra columns overflow sideways. (L43)

**A9.** 45. `anchor()` edges (lengths you compute) and `position-area` cells (a 3×3 grid around the anchor). 46. They resolve to the **last** same-named anchor; `anchor-scope` or unique names fix it. 47. Popovers opened by their invoker (`popovertarget`), not by `showPopover()` (B16). 48. `hint` coexists with an open `auto` popover; a new `auto` closes `auto` and `hint`; `manual` is never light-dismissed; a second `hint` replaces the first. 49. It animates between a length and `auto`/`max-content`/`fit-content`; it does not animate keyword to keyword (B15). 50. Tier (who has it, dated sources) and failure mode (cosmetic, degraded, broken); patterns: cascade fallback, `@supports`, JS gate, polyfill. (L44)

**A10.** 51. Unlayered beats layered regardless of specificity; with `!important` the order reverses (layered `!important` beats unlayered `!important`). 52. Block: centres with a width; flex item: absorbs free space on that side; absolute: centres only when both insets are set. 53. `opacity < 1`, transforms, `position` + `z-index`, `isolation` and more; `z-index` compares only within the same stacking context. 54. `flex: 1 1 0%`; `min-width: auto` stops items shrinking below their content, so long words overflow. 55. A fraction of the leftover space; `1fr` has a min of `auto`, `minmax(0, 1fr)` allows shrinking to zero. 56. Where it is **used**, inherited as text; a registered property is typed, computed where declared and animatable. (L02–L35)

</details>

<details markdown="1">
<summary><strong>Part B answers (all run in Chrome 153)</strong></summary>

**B1.** `translate(100px) rotate(90deg)` → **[125, -25, 50, 100]** (rotated about the box centre after moving 100 right). `rotate(90deg) translate(100px)` → **[25, 75, 50, 100]** (the translation follows the rotated axis, so it moves down). (L36)

**B2.** (a) **[-250, -125, 600, 300]**: `scale` and `transform: scale()` multiply to 6×. (b) and (c) are the **same**, **[25, 75, 50, 100]**: the individual properties are applied before `transform` whatever the written order. (L36)

**B3.** The width at 400 ms is **40**; the reversing transition starts at **40** with a duration of **400 ms** (shortened). (L36)

**B4.**

| `X` | 500 ms | 2000 ms | 3500 ms |
|---|---|---|---|
| none | 20 | 50 | 20 |
| forwards | 20 | 50 | 100 |
| backwards | **0** | 50 | 20 |
| both | 0 | 50 | 100 |

(L37)

**B5.** Default **50**; with `add` **90** (40 + 50). (L37)

**B6.** (a) **25**, `ScrollTimeline`: progress is 250/1000, the duration is irrelevant. (b) `DocumentTimeline`, width **1.66** at the moment of the read (time-driven, so the number varies): the shorthand written second reset the timeline. (L38)

**B7.** `getComputedStyle(p, '::before').width` is **300px** (`display: block` fills the box), `textContent.length` is **1**, `innerText` is **"a"**: neither pseudo-element is in the DOM or in the text. (L39)

**B8.** After the click: `:focus` **yes**, `:focus-visible` **no**. After Tab the second button: `:focus-visible` **yes**. A text input after a click: **yes**. (L39, real input)

**B9.** At load `:invalid` **true**, `:user-invalid` **false**. After `focus(); blur()` **false** (no interaction with a value). After `requestSubmit()` **true**. (L40)

**B10.** (a) **180** high. (b) **100**: both sizes are definite so the ratio is ignored. (c) **150**: the child grows the box (`min-height: auto`). (d) **100** with `overflow: hidden`. (L42)

**B11.** (a) **100** (50% of 200). (b) **30**: `min-height` does not make the height definite, so the percentage is `auto` and the child is its content height. (c) **100**: a definite flex container height works as well. (L41)

**B12.** (a) **300**, (b) **430** (proximity does not move), (c) **550** (snap positions with the 50px padding are 250, 550, 850…; 430 is closer to 550), (d) **430**. (L42) *Not shown:* a jump to 300 with the padding in (c) returned 300 here, not 250; I did not investigate it, so do not use that case as a rule.

**B13.** `margin-top` is **10px** (right and left 0). `padding-top` is **10px**: 10% of the containing block's **inline size**, which is the 100px height of `#v`. `#m` is **50px wide and 100px tall** (inline-size becomes height). (L43)

**B14.** (a) **189.33**: gap `normal` is 1em = 16px, so (600 − 2×16)/3. (b) **300**: one column fits (150 + 20 + 150 > 300). (c) **186.66**: the count is limited to 3 and the width grows to fill. (d) **180**: (600 − 2×30)/3. (L43)

**B15.** (a) **50**, 1 animation. (b) **no animation**, height 100. (c) **50**, 1 animation: `calc-size()` opts in by itself. (d) **no animation**, 100. (L41, L44)

**B16.** After a click on the invoker: **(310, 240)** and `:popover-open`, with the UA `inset: 0; margin: auto` untouched: **`position-area` did not need a reset** (measured in the playground of Lesson 44 too, check 33). With `showPopover()` from script (no invoker) it would stay at (0, 0). For the `anchor()` offsets: with the UA margin untouched the box was displaced (**[610, 505]** in the probe, because auto margins centred it in the over-constrained box); with `inset: auto; margin: 0` it was at **[300, 340]**, directly under the anchor (second case). **Correction:** the first version of Lesson 44 claimed `position-area` needs the reset. This review's Part G exposed it (removing the reset changed nothing), and Lesson 44 and the notes were corrected. (L44)

</details>

<details markdown="1">
<summary><strong>Part C answers</strong></summary>

**Defects and fixes (each makes exactly one check pass; the fully fixed page passes 8/8).**

| # | Defect | Fix |
|---|---|---|
| 1 | The transition is on `:hover` only, so the card snaps back | move `transition: transform .3s` to `.card` |
| 2 | An infinite animation with no reduced-motion override | `@media (prefers-reduced-motion: reduce) { .spinner { animation: none } }` |
| 3 | A 1s delay with no `backwards` fill: the toast is visible, then flashes to 0 | `animation: fade-in .5s 1s ease-out backwards` |
| 4 | `display` in the transition list without `allow-discrete` | `transition: opacity .3s, display .3s allow-discrete` |
| 5 | `outline: none` removed the focus indicator | delete it (or replace it with a visible `:focus-visible` style) |
| 6 | Width and height both set, so `aspect-ratio` is ignored | remove `height: 100px` (the thumb becomes 180px tall) |
| 7 | `min-height` does not make the wrapper's height definite, so `height: 50%` is auto | `height: 400px` on `.wrap` |
| 8 | Physical left margin, border, padding and `text-align: left` in an RTL block | `margin-inline-start`, `border-inline-start`, `padding-inline-start`, `text-align: start` |

The fully fixed CSS rules:

```css
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 Arial, sans-serif; }

  /* 1 */ .card { display: block; width: 200px; padding: 8px; border: 1px solid #999; }
          .card { transition: transform .3s; }
          .card:hover { transform: translateY(-4px); }

  /* 2 */ .spinner { width: 20px; height: 20px; border: 3px solid #357; border-top-color: transparent; border-radius: 50%; animation: spin 1s linear infinite; }
          @keyframes spin { to { rotate: 360deg; } }
          @media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }

  /* 3 */ .toast { padding: 8px; background: #eee; animation: fade-in .5s 1s ease-out backwards; }
          @keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }

  /* 4 */ .sheet { opacity: 1; transition: opacity .3s, display .3s allow-discrete; }
          .sheet.closed { opacity: 0; display: none; }

  /* 5 */ .field { padding: 6px; border: 1px solid #999; }

  /* 6 */ .thumb { width: 320px; aspect-ratio: 16 / 9; background: #cde; }

  /* 7 */ .wrap { height: 400px; background: #fee; }
          .hero { height: 50%; background: #def; }

  /* 8 */ .note { margin-inline-start: 1rem; border-inline-start: 4px solid #357; padding-inline-start: 8px; text-align: start; }
```

</details>

<details markdown="1">
<summary><strong>Part D answers (15 problems and one correct rule)</strong></summary>

1. Anchor offsets with no `position-try-fallbacks`, no `@supports` guard and no base position; and if `.menu` is a popover it also needs `inset: auto; margin: 0` (the UA margin displaces `anchor()` offsets; `position-area` does not need it) (L44).
2. `.item { anchor-name: --item }` repeated in a list: every `.tip` follows the last item; add `anchor-scope: --item` on the item or use unique names (L44).
3. `:root { interpolate-size: allow-keywords }` is unguarded: wrap it in `@media (prefers-reduced-motion: no-preference)`, and remember it is Chromium-only in the lessons' reported tables (L41, L44).
4. `display` in the transition list needs `allow-discrete`, and `height: auto` needs `interpolate-size` or `calc-size()` (L38, L44); `overflow: hidden` is fine but `clip` avoids a scroll container.
5. A delayed fade without `backwards` flashes (L37).
6. An infinite spin without a reduced-motion override (L37).
7. `outline: none` on `:focus` removes the indicator for keyboard users; use `:focus-visible` and keep an indicator (L39).
8. A hover style with no `:focus-visible` twin: keyboard users never see it (L39).
9. `width: 100%; height: 200px; aspect-ratio` is ignored because both are definite (L42).
10. `height: 100%` without a definite parent height is `auto` (L41).
11. Physical `margin-left`, `text-align: left` and `border-left` break RTL (L43).
12. **Not a defect:** `scroll-snap-type: x mandatory` on the container with `scroll-snap-align: start` on the children is a complete pair. Add `scroll-padding-inline` only if the strip has an inset or an overlay (L42).
13. `scroll-margin-top: 0` on sections under a sticky header does nothing; it should equal the header height (L42).
14. `content` on a non-pseudo element (`.tick`) is ignored; it only generates boxes on `::before`/`::after` (and `::marker`) (L39).
15. Icon content with no alt text (`"✖"`) is read as the character; use `content: "✖" / "Close"` or hide it from the name (L39).
16. A fixed-height multicol box with `column-count: 3` overflows sideways if the content is longer; set `column-fill: balance` with auto height or `column-wrap` (L43).

</details>

<details markdown="1">
<summary><strong>Part E answers: check your explanations</strong></summary>

1. A transition belongs to the **destination** state: the `:hover` rule carries it, so un-hovering uses the rule without it and snaps. Put `transition` on the base rule. (L36)
2. During the delay the animation has no effect without a backward fill, so the element shows its base style (visible), then jumps to the first keyframe (`opacity: 0`) and fades. `backwards` applies the first keyframe during the delay. (L37)
3. A percentage height needs a definite containing-block height; with an auto or `min-height`-only parent the first pass cannot resolve it, so it behaves as `auto`. A fixed height, a stretched flex item or an absolute box with top and bottom supplies the number. (L41)
4. The tier says who supports it (from dated sources, e.g. Chrome-only `interpolate-size`); the failure mode says what everyone else sees (a snap, versus a broken layout). Together they pick the pattern: a cosmetic loss on a limited feature ships as an enhancement behind `@supports`, a broken-without-it feature needs a tested fallback or a library. (L44)

</details>

<details markdown="1">
<summary><strong>Part F answers: rapid-fire pointers</strong></summary>

1. `transform` does not change layout and is the usual choice for movement; performance claims were **not measured** here. 2. Not measured; say that. 3. `@starting-style` plus `transition-behavior: allow-discrete`. 4. `:focus` any focus; `:focus-visible` keyboard-like focus; `:focus-within` any descendant focus. 5. Native keyboard, label and form behaviour. 6. `aspect-ratio` is one declaration, ignored when both sizes are set. 7. Padding on the container, margin on the target. 8. `margin-inline-start`, `text-align: start`, `float: inline-end`. 9. `position-area` plus `flip-block`, behind `@supports`, with a plain absolute fallback. 10. Tier plus failure mode plus audience data. (L36–L44)

</details>

<details markdown="1">
<summary><strong>Part G answers</strong></summary>

**Reference solution** (replace the TODO comment in the starter's `<style>` with this; all 8 checks pass):

```css
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 Arial, sans-serif; }

  #strip { display: flex; gap: 16px; width: 400px; overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: 16px; padding-inline: 16px; }
  .slide { flex: none; width: 280px; aspect-ratio: 16 / 9; scroll-snap-align: start; background: #cde; }

  .card { position: relative; width: 200px; padding: 8px; border: 1px solid #999; }
  .badge { position: absolute; inset-block-start: 0; inset-inline-end: 0; background: #357; color: #fff; padding-inline: 4px; }

  details::details-content { height: 0; overflow: clip; transition: height 1s linear, content-visibility 1s allow-discrete; }
  details[open]::details-content { height: auto; }
  @media (prefers-reduced-motion: no-preference) { :root { interpolate-size: allow-keywords; } }

  #spacer { height: 200px; }
  #tip { position: fixed; inset-block-start: 8px; inset-inline-start: 8px; margin: 0; width: 100px; height: 30px; }
  @supports (position-area: top) {
    #tipbtn { anchor-name: --tip; }
    #tip { inset: auto; margin: 0; position-anchor: --tip; position-area: top; position-try-fallbacks: flip-block; }
  }
```

**What I changed in the reference, and which checks reacted:** `aspect-ratio: 1 / 1` failed check 1; adding `height: 100px` to `.slide` failed 1; `x proximity` failed 2; removing `scroll-padding-inline` failed 2; `right: 0` instead of `inset-inline-end` failed 3; replacing `interpolate-size` with another declaration failed 4 **and** 5; moving `interpolate-size` out of the media block failed 5; moving the anchor rules out of `@supports` failed 7; removing the base `#tip` position failed 7; `popover` instead of `popover="hint"` failed 8. **One edit failed no check:** deleting `inset: auto; margin: 0` from the `position-area` tooltip, which is why the reset is not claimed to be required there (B16).

**Written answers.** 1. A declared height would fight `aspect-ratio` (both definite, ratio ignored); 157px is right at 280px wide and wrong at any other width. 2. It shrinks the snapport, so snapped slides rest 16px from the edge; set on the container because it describes the container's viewport, while `scroll-margin` describes the target. 3. Animating to `auto` moves a lot of layout, so only people who allow motion get it; others get a jump. 4. The base `#tip` rule with a plain `position: fixed` and insets, outside `@supports`; a browser without `position-area` shows the tooltip at that fixed spot.

</details>

---

## Score yourself and plan the next steps

Count correct answers (give half credit for partly right). Be strict: a recognition ("oh yes, I knew that") is not a correct answer.

| Part | Max | Your score |
|---|---|---|
| A (56 items) | 56 | |
| B (16 items) | 16 | |
| C (8 defects) | 8 | |
| D (15 problems + the correct rule) | 16 | |
| G (8 checks + 4 written) | 12 | |

- **≥ 85%:** move on; the spaced queue in the notes will re-ask the weak items.
- **65–85%:** redo the missed items after 48 hours (without notes), then continue.
- **< 65%:** re-read the lessons for the themes you missed, then redo Parts A and B before moving on.

**Misses by theme → re-read:** transforms and transitions → [Lesson 36](36_transforms_transitions.md) · keyframes and reduced motion → [Lesson 37](37_keyframes_motion.md) · scroll and view transitions → [Lesson 38](38_scroll_and_view_transitions.md) · generated content and states → [Lesson 39](39_generated_content_and_states.md) · form controls → [Lesson 40](40_form_controls.md) · sizing → [Lesson 41](41_sizing_algorithms.md) · aspect ratio and snap → [Lesson 42](42_aspect_ratio_scroll_snap.md) · logical and multicol → [Lesson 43](43_logical_writing_multicol.md) · anchors, popovers, support tiers → [Lesson 44](44_emerging_platform.md).

**Key takeaways of Modules 13–16**

- A transform is a paint-time matrix; a transition starts from a computed-value change; an animation is a named function plus a clock, and the fill mode decides what shows outside it.
- Every animation has a timeline: the clock, a scroll position, or a view transition; `@starting-style` and `allow-discrete` let entry and exit use ordinary transitions.
- Pseudo-elements are boxes, not nodes; focus, hit testing and accessibility are three separate questions.
- A form control is a native widget with a skin switch; rebuild everything you un-skin.
- Sizing is two passes; percentages are promises about the second pass.
- `aspect-ratio` fills a missing dimension and gives way to content and to two definite sizes; snap aligns snap areas to the snapport.
- Write layout in flow terms; `writing-mode` rotates axes and `direction` flips the inline start.
- Ship new features by tier and failure mode, measure behaviour instead of assuming it, and correct yourself when a measurement disagrees with a claim.

---

## References

- Lessons [36](36_transforms_transitions.md) · [37](37_keyframes_motion.md) · [38](38_scroll_and_view_transitions.md) · [39](39_generated_content_and_states.md) · [40](40_form_controls.md) · [41](41_sizing_algorithms.md) · [42](42_aspect_ratio_scroll_snap.md) · [43](43_logical_writing_multicol.md) · [44](44_emerging_platform.md) and their reference lists.
- MDN: [Using CSS transforms](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_transforms/Using_CSS_transforms), [CSS animations](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_animations), [Scroll snap](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_scroll_snap), [CSS logical properties](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_Logical_Properties), [CSS anchor positioning](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning)
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 45 — the first lesson of Module 17 (see the roadmap).*
