---
layout: default
title: "Review R07 — Internals, Performance, Debugging (Lessons 45–52)"
---
# Review R07 — Internals, Performance, Debugging (Lessons 45–52)

> Modules 17–20 — Accessibility, browser internals, performance, debugging · Review session
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Covers: [45](45_a11y_visual.md) · [46](46_a11y_structure_audits.md) · [47](47_parsing_dom_cssom_style.md) · [48](48_layout_paint_composite.md) · [49](49_rendering_in_devtools.md) · [50](50_loading_performance.md) · [51](51_rendering_performance.md) · [52](52_debugging_methodology.md)

**How to use this review (it only works if you do it *without* the lessons open):**

1. Set a timer. Parts A–B are closed-book: write answers on paper or in a scratch file. **Do not scroll to the answers.**
2. Parts C–G need a browser + DevTools. Predict first, then run.
3. Only then open the answers. For every miss, write *why you were wrong* (error-based learning) and keep that list; it is the raw material for the "Lessons learned from exercises" section of your notes.
4. Total time: about 3.5 hours. **Split it across three sittings** (A+B, then C+D, then E+F+G). The second and third sittings double as delayed retrieval tests of the earlier ones.

Nothing in this document is marked as "done" until you tell me you completed it.

**How this review was checked.** Every answer to Part B was produced by running its snippet in Chrome for Testing 153.0.8010.12 (Linux, Playwright) on 2026-11-26 in a 1000×700 viewport at DPR 1; the numbers are one-machine results, not a standard. The Part A answers restate what Lessons 45–52 measured or what the standards say; they were **not** re-run today, apart from the items that reappear in Part B. The Part C page was run three ways: as given it passes **0 / 8** of its own checks; applying any single fix on its own passes exactly **1 / 8** (the check for that defect); applying all eight passes **8 / 8**. Two checks were rewritten after testing: check 1 now also rejects a transparent outline (a "fix" of `outline: 2px solid transparent` had passed), and check 6 tests the declaration instead of a row height, because in this statically parsed page the skipped rows kept their real 92 px height without a placeholder (**measured, unexplained**; the L51 fixture behaved differently). Part G's reference passes 8 / 8 and the starter 0 / 8; I broke the reference 16 ways and report below which check reacted; one break fails no check and is disclosed there. Check 4 of Part G first failed on the correct reference because Chrome serialises `animation: none` inside a media rule as a long-form string; the check now reads `animationName` instead.

---

## 0. What this review is testing

| Skill | Lessons | Parts |
|---|---|---|
| Contrast, focus rings, relative units, reflow, target size, reduced motion | 45 | A, B, C, D, G |
| What "hidden" means, focus order, `inert`, `[hidden]`, sticky UI and anchors | 46 | A, B, C, D, E |
| Parser repair, error recovery, CSSOM normalisation, encoding, blocking | 47 | A, B, C, E, F |
| Layout, paint, composite; what transforms and layers change | 48 | A, B, C, D, F |
| Performance panel, layout shifts, long animation frames | 49 | A, B, C, E, F |
| Loading: `@import`, preload, `font-display`, fallbacks | 50 | A, B, C, D, G |
| Rendering cost: containment, `content-visibility`, thrashing | 51 | A, B, C, D, G |
| Debugging: cascade order, reduction, DevTools protocol, flex min size | 52 | A, B, C, D, E, F |
| **Spiral back to Lessons 02–44** (box model, cascade, stacking, flex, grid, custom properties, layers) | 02–44 | A (last block), D, F |

---

## Part A — Closed-book retrieval (≈ 45 min)

Answer in your own words, in one to three sentences. Aim for the mechanism, not the definition.

### A1 — Visual accessibility ([45](45_a11y_visual.md))

1. What are the minimum contrast ratios for normal text, large text and UI components?
2. Why draw a focus ring with `outline` rather than `box-shadow`, and what does `outline: none` do on its own?
3. Which units and which `line-height` form let text respond to the user's size settings?
4. What does the reflow criterion at 320 CSS pixels require, and what is the minimum target size you should meet?
5. How should `prefers-reduced-motion` be applied to an infinite animation?

### A2 — Structure and audits ([46](46_a11y_structure_audits.md))

1. What are the five questions to ask before you hide something?
2. Which common hiding methods leave an element focusable, and which remove it from focus?
3. Why is `aria-hidden="true"` on a tabbable control a defect?
4. Why does `[hidden]` sometimes not hide?
5. What problem does `scroll-padding` solve for sticky UI, and what does `reading-flow` change?

### A3 — Parsing, DOM, CSSOM ([47](47_parsing_dom_cssom_style.md))

1. Which of `innerHTML` and DOM methods repairs `<p><div>`, and what do the other ones do?
2. How does CSS error recovery treat a bad declaration, a bad selector in a plain list, and a bad selector inside `:is()`?
3. Name two ways the CSSOM normalises a value you wrote.
4. In which order does the browser choose a stylesheet's encoding?
5. Where must an `@import` sit, and what happens to it elsewhere?

### A4 — Layout, paint, composite ([48](48_layout_paint_composite.md))

1. What does a transform leave unchanged (offsets, siblings, scrollable overflow)?
2. Which properties can animate on the compositor without layout or paint?
3. Name three things that make an element a containing block for fixed-position descendants, and one that does not.
4. What did layout thrashing cost in the lesson's fixture compared with batching reads and writes?
5. Why is `will-change` not free?

### A5 — Rendering in DevTools ([49](49_rendering_in_devtools.md))

1. Which layout changes does the Layout Shift API report, and which does it ignore?
2. What does `styleAndLayoutStart` in a long animation frame tell you?
3. How do you recognise layout thrashing in a trace?
4. Why does script attribution in LoAF need an http page?
5. What do you read first in a trace to decide whether a problem is layout, paint or script?

### A6 — Loading performance ([50](50_loading_performance.md))

1. Why does an `@import` chain hurt, and what replaces it?
2. What does `<link rel="preload" as="style">` do to the page's styling?
3. What do `font-display: swap`, `fallback` and `optional` trade off?
4. What do `size-adjust` and the metric overrides do on a fallback face?
5. Why can `insertRule('@import …')` fail, and what are the two error types?

### A7 — Rendering performance ([51](51_rendering_performance.md))

1. What does each of `contain: size`, `layout`, `paint` and `style` promise?
2. What do `contain: content` and `contain: strict` stand for, and how does Chrome serialise `layout paint style`?
3. What does `content-visibility: auto` skip, and why pair it with `contain-intrinsic-size`?
4. How does `contain: layout` change margin collapsing and floats?
5. When is containment a bad idea?

### A8 — Debugging methodology ([52](52_debugging_methodology.md))

1. In what order does the cascade resolve normal and important declarations across layers and inline style?
2. How does reducing a bug with delta debugging (ddmin) work, and what did it cost on 16 items?
3. Why does a flex item with a long word overflow, and what does `min-width: 0` fix and not fix?
4. Which protocol call lists matched rules, and which forces `:hover` or `:focus`?
5. Why does `z-index` do nothing on a static element, and how do you find what is on top at a point?

### A9 — Spiral back (Lessons 02–44)

1. What does `box-sizing: border-box` change in the width calculation?
2. When do adjacent vertical margins collapse, and name two things that stop it.
3. What is the specificity of `:where(.a .b)` and of `:is(#x, .y)`?
4. List four things that create a stacking context.
5. What does `minmax(0, 1fr)` solve that `1fr` does not?
6. Do custom properties inherit, and what does registering one with `@property` add?
7. What is the order of precedence between unlayered and layered normal rules?
8. Which anchor-positioning or popover feature would you use for a tooltip, and what is the failure mode in an old browser?

---

## Part B — Predict the result (closed-book, ≈ 45 min)

Write the result for each snippet, then check. Give numbers where numbers are asked.

**B1.** `body.innerHTML = '<p>a<div>b</div></p>'` — how many element children does `body` have and what is its `innerHTML`? Then `p.append(div)` through the DOM API: what is the result?

**B2.** Parse each with `new CSSStyleSheet().replaceSync`: `a{color:red;color:bogus;width:10px}`, `b,:bogus{color:red}`, `c:is(:bogus,.x){color:red}`, `d{color:red;;width:}`. How many rules and what serialisation?

**B3.** What does `.a{margin:0 0 0 0;color:#FF0000;width:calc(10px + 5px);background:url(x.png) no-repeat}` serialise to?

**B4.** Three 100 px boxes: (a) `transform: translateX(30px)`, (b) `margin-left: 30px`, (c) `transform: scale(2)` with origin 0 0, followed by a div. Give `offsetLeft`, `offsetWidth` and the rect width, and say whether the following div moves.

**B5.** A `position: fixed` child (left/top 10px) sits inside an absolute parent at (100, 100). With which of these on the parent is the child at (10, 10) and with which at (110, 110): none, `will-change: opacity`, `opacity: .99`, `transform`, `filter`, `contain: paint`, `contain: layout`?

**B6.** Which of these produce a `layout-shift` entry for the element below: raising the height of the element above from 50 to 110, `transform: translateY(60px)` on it, `position: relative; top: 60px`, `margin-top: 60px`?

**B7.** What happens with `<style>a{color:red}@import url(...)</style>`, with `insertRule('@import …', 0)` on a constructed sheet, and with `insertRule('@import …', 1)` on a normal sheet that has one rule?

**B8.** A `<link rel="preload" as="style">` for a stylesheet: what is `link.sheet`, and does the colour change? What after switching `rel` to `stylesheet`?

**B9.** `contain: size` around a 50 px child: height? Add `contain-intrinsic-size: 80px`: height? `contain: layout` around an 80 px float: height? With a child `margin-top: 30px`, does the margin collapse through with and without `contain: layout`?

**B10.** What does computed `contain` return for `layout paint style`, `size layout paint style`, `layout paint`, `size layout paint`, `content`, `strict`?

**B11.** `@layer a, b;` Colours of the paragraph in each case: (A) `a`: `!important` red; `b`: `!important` blue; unlayered `!important` green. (B) the same, without `!important`. (C) layer `a` `!important` red plus an inline normal black. (D) an id selector in a layer: red; `.x` unlayered blue; unlayered `p` green. (E) layer `b` normal blue; layer `a` `#p` red.

**B12.** What does `document.elementsFromPoint(20, 20)` list for an overlay above an inner element, and what is the computed `z-index` of a static element with `z-index: 5`; does it take effect?

**B13.** A flex item (`flex: 1 1 0`) after a 200 px item in a 300 px row contains a long unbreakable word. Width? The row's `scrollWidth`? Then with `min-width: 0`? What is computed `min-width` for the flex item and for a block?

**B14.** Does `focus()` succeed on a button with: `display: none`, `visibility: hidden`, `opacity: 0`, `inert`, `aria-hidden="true"`, `hidden` plus an author `display: block`, plain `hidden`?

**B15.** Contrast against white for `#767676`, `#777777`, `#757575`, `#949494`, `#0066cc`. Which pass 4.5:1 and which pass 3:1?

---

## Part C — Debug a broken page (≈ 45 min, in the browser)

Save this as `broken.html`. It has **eight defects**, one numbered CSS rule each. The script at the bottom lists a check for each; they print PASS or FAIL in the console, and the last line is `N / 8 checks pass`. Find each defect with DevTools, fix it in CSS only, and aim for 8 / 8.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R07 — Broken dashboard</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 Arial, sans-serif; }

  /* 1 */ .field { display: block; width: 200px; padding: 6px; border: 1px solid #999; outline: none; }

  /* 2 */ .drawer { width: 200px; padding: 8px; background: #eee; }
          .drawer.closed { opacity: 0; }

</style>
<style>
  .imp { color: #000; }
  /* 3 */ @import url("data:text/css,.imp.on%7Bcolor%3Argb(1%2C2%2C3)%7D");
</style>
<style>
  .lane { position: relative; height: 30px; }
  /* 4 */ .mover { position: absolute; top: 0; width: 20px; height: 20px; background: #357; animation: slide 1s linear infinite alternate; }
          @keyframes slide { from { left: 0; } to { left: 200px; } }

  /* 5 */ .banner { background: #def; }

  /* 6 */ .row { content-visibility: auto; padding: 12px; border-bottom: 1px solid #ccc; }
          .row p { margin: 0; }

  .layer { position: relative; z-index: 1; width: 100px; height: 60px; background: #fc9; }
  /* 7 */ .tip { z-index: 10; width: 80px; height: 30px; margin-top: -40px; background: #357; color: #fff; }

  /* 8 */ .item-row { display: flex; width: 300px; border: 1px solid #999; }
          .item-row .qty { flex: 0 0 200px; }
          .item-row .name { flex: 1; }
</style>

<input class="field" id="field" aria-label="Search">
<div class="drawer closed" id="drawer"><button id="close">Close</button></div>
<p class="imp on" id="imp">Imported colour</p>
<div class="lane"><div class="mover" id="mover"></div></div>
<div class="banner" id="banner"></div>
<div id="after">After the banner</div>
<div class="layer" id="layer"></div>
<div class="tip" id="tip">Tip</div>
<div class="item-row" id="irow"><div class="qty">2 x</div><div class="name">Unbreakable_product_name_that_is_long</div></div>
<div class="row" id="row0"><p>Row 0</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row1"><p>Row 1</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row2"><p>Row 2</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row3"><p>Row 3</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row4"><p>Row 4</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row5"><p>Row 5</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row6"><p>Row 6</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row7"><p>Row 7</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row8"><p>Row 8</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row9"><p>Row 9</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row10"><p>Row 10</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row11"><p>Row 11</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row12"><p>Row 12</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row13"><p>Row 13</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row14"><p>Row 14</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row15"><p>Row 15</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row16"><p>Row 16</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row17"><p>Row 17</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row18"><p>Row 18</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row19"><p>Row 19</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row20"><p>Row 20</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row21"><p>Row 21</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row22"><p>Row 22</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row23"><p>Row 23</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row24"><p>Row 24</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row25"><p>Row 25</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row26"><p>Row 26</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row27"><p>Row 27</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row28"><p>Row 28</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row29"><p>Row 29</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row30"><p>Row 30</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row31"><p>Row 31</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row32"><p>Row 32</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row33"><p>Row 33</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row34"><p>Row 34</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row35"><p>Row 35</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row36"><p>Row 36</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row37"><p>Row 37</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row38"><p>Row 38</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row39"><p>Row 39</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row40"><p>Row 40</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row41"><p>Row 41</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row42"><p>Row 42</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row43"><p>Row 43</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row44"><p>Row 44</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row45"><p>Row 45</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row46"><p>Row 46</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row47"><p>Row 47</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row48"><p>Row 48</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row49"><p>Row 49</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row50"><p>Row 50</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row51"><p>Row 51</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row52"><p>Row 52</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row53"><p>Row 53</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row54"><p>Row 54</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row55"><p>Row 55</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row56"><p>Row 56</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row57"><p>Row 57</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row58"><p>Row 58</p><p>Second line of the row</p><p>Third line of the row</p></div><div class="row" id="row59"><p>Row 59</p><p>Second line of the row</p><p>Third line of the row</p></div>

<script>
  const $ = (s) => document.querySelector(s), cs = (e) => getComputedStyle(e);
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  let topBefore = null;
  setTimeout(() => { topBefore = $('#after').getBoundingClientRect().top; }, 100);
  setTimeout(() => { $('#banner').innerHTML = '<div style="height: 60px">Loaded content</div>'; }, 250);
  const keyframeProps = () => { const out = []; for (const s of document.styleSheets) for (const r of s.cssRules) if (r instanceof CSSKeyframesRule && r.name === 'slide') for (const k of r.cssRules) for (const p of k.style) out.push(p); return out; };
  const checks = [
    ['1 a focused field has a visible focus indicator', async () => { $('#field').focus(); const c = cs($('#field')); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0 && c.outlineColor !== 'rgba(0, 0, 0, 0)'; }],
    ['2 a control inside the closed drawer cannot take focus', async () => { $('#close').focus(); const ok = document.activeElement !== $('#close'); document.activeElement.blur && document.activeElement.blur(); return ok; }],
    ['3 the imported rule applies to .imp.on', async () => { await settle(300); return cs($('#imp')).color === 'rgb(1, 2, 3)'; }],
    ['4 the mover animation changes only transform-class properties', async () => { const p = keyframeProps(); return p.length > 0 && p.every((x) => x === 'transform' || x === 'translate' || x === 'opacity'); }],
    ['5 the content after the banner does not move when the banner loads', async () => { await settle(500); return topBefore !== null && Math.abs($('#after').getBoundingClientRect().top - topBefore) < 0.5; }],
    ['6 the content-visibility rows declare a placeholder size', async () => { const v = cs($('#row40')).containIntrinsicHeight.replace(/^auto\s*/, ''); return cs($('#row40')).contentVisibility === 'auto' && v !== 'none' && parseFloat(v) > 0; }],
    ['7 the tip is painted above the layer', async () => { const r = $('#tip').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === $('#tip'); }],
    ['8 the item row does not overflow its width', async () => { const r = $('#irow'); return r.scrollWidth <= r.clientWidth + 1; }],
  ];
  addEventListener('load', async () => {
    let ok = 0;
    for (const [n, f] of checks) { let v = false; try { v = await f(); } catch (e) { console.log(e.message); } ok += v; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass');
  });
</script>
```

**Rules of the game:** fix the CSS, not the checks. After each fix reload and watch the count. Write the cause in one sentence before you look at the answers.

---

## Part D — Code review (≈ 20 min)

Each snippet came from a pull request. Say what is wrong, what it costs, and give the smallest fix.

**D1.** `button:focus { outline: none; }`

**D2.** `.modal { opacity: 0; transition: opacity .2s; } .modal.open { opacity: 1; }` (the modal contains links and a form)

**D3.** `*, *::before, *::after { transition: all .3s; }`

**D4.** `.card { will-change: transform; }` on each of 300 cards in a list

**D5.** A bundle ends with `@import url("theme.css");` and another `@import` inside `theme.css` for fonts.

**D6.** `<img src="hero.jpg" class="hero">` with `.hero { width: 100%; height: auto; }` and no other size information

**D7.** `.post { content-visibility: auto; }` on a long article feed that supports `#anchor` links and scroll restoration

**D8.** `.sidebar { z-index: 999; }` and the sidebar still sits under the header

---

## Part E — Explain it (Feynman, ≈ 25 min)

Explain each to a colleague who writes React but has never opened the Performance panel. Two minutes each, no jargon you have not defined.

1. Why a transformed element's neighbours do not move but a margin change shifts the whole page. ([48](48_layout_paint_composite.md), [49](49_rendering_in_devtools.md))
2. What the browser does with a bad CSS rule, and why that makes a typo silent. ([47](47_parsing_dom_cssom_style.md))
3. How you decide whether something is hidden from sight, from the keyboard, from screen readers, or all three. ([46](46_a11y_structure_audits.md))
4. Your debugging routine: from "it looks wrong" to a three-line reproduction. ([52](52_debugging_methodology.md))

---

## Part F — Interview rapid fire (≈ 20 min, out loud)

Thirty seconds each.

1. A button has `outline: none`. What do you say in review?
2. `opacity: 0` versus `visibility: hidden` versus `display: none` versus `inert` — which and when?
3. Why do some CSS errors fail silently, and how do you catch them?
4. Which properties are safe to animate and why?
5. A transform-based tooltip is clipped inside a `contain: paint` card. Why?
6. What is CLS, which of your CSS decisions raise it, and how do you lower it?
7. `@import` in production CSS: yes or no?
8. How do you stop a font swap from shifting the layout?
9. When does `content-visibility: auto` help and when does it bite?
10. A flex child overflows. First three things you check?
11. Your fix did not change anything. What do you check about the cascade?
12. How would you hand a bug to a colleague so they can fix it in ten minutes?

---

## Part G — Cumulative build with self-checking tests (≈ 60 min)

Build the CSS for a notification panel. The page and the checks are given; only the CSS block is yours. The starter passes **0 / 8**.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R07 — Notification panel</title>
<style>
  /* given by a component library: do not edit */
  .panel { display: flex; padding: 8px; background: #eef; }
  .item.pinned { position: relative; z-index: 5; background: #ffd; }
  /* TODO: your CSS. Required: a reset, a sticky header that stays above the content, a closed panel that stays closed,
     a visible focus ring, a 24px minimum target, a motion-safe pulse, a list that does not shift when the banner loads,
     a long list that skips off-screen rows, and a web font declaration with an adjusted fallback. */
</style>

<header id="hdr"><span>Notifications <span class="dot" id="dot"></span></span><button id="icon" aria-label="Settings">&#9881;</button></header>
<main id="main">
  <div id="banner"></div>
  <div id="panel" class="panel" hidden>Filters</div>
  <ul id="list"><li class="item" id="i0">Notification 0</li><li class="item" id="i1">Notification 1</li><li class="item" id="i2">Notification 2</li><li class="item pinned" id="i3">Notification 3</li><li class="item" id="i4">Notification 4</li><li class="item" id="i5">Notification 5</li><li class="item" id="i6">Notification 6</li><li class="item" id="i7">Notification 7</li><li class="item" id="i8">Notification 8</li><li class="item" id="i9">Notification 9</li><li class="item" id="i10">Notification 10</li><li class="item" id="i11">Notification 11</li><li class="item" id="i12">Notification 12</li><li class="item" id="i13">Notification 13</li><li class="item" id="i14">Notification 14</li><li class="item" id="i15">Notification 15</li><li class="item" id="i16">Notification 16</li><li class="item" id="i17">Notification 17</li><li class="item" id="i18">Notification 18</li><li class="item" id="i19">Notification 19</li><li class="item" id="i20">Notification 20</li><li class="item" id="i21">Notification 21</li><li class="item" id="i22">Notification 22</li><li class="item" id="i23">Notification 23</li><li class="item" id="i24">Notification 24</li><li class="item" id="i25">Notification 25</li><li class="item" id="i26">Notification 26</li><li class="item" id="i27">Notification 27</li><li class="item" id="i28">Notification 28</li><li class="item" id="i29">Notification 29</li></ul>
</main>

<script>
  const $ = (s) => document.querySelector(s), cs = (e) => getComputedStyle(e);
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const rules = (list) => [...list].flatMap((r) => [r, ...(r.cssRules ? rules(r.cssRules) : [])]);
  const all = () => [...document.styleSheets].flatMap((s) => { try { return rules(s.cssRules); } catch (e) { return []; } });
  const inside = (rule, re) => { for (let p = rule.parentRule; p; p = p.parentRule) if (re.test(p.cssText.split('{')[0])) return true; return false; };
  let listTop = null;
  setTimeout(() => { listTop = $('#list').getBoundingClientRect().top; }, 100);
  setTimeout(() => { $('#banner').innerHTML = '<div style="height: 60px">New: filters</div>'; }, 250);
  const checks = [
    ['1 rows skip off-screen work and declare a placeholder size', async () => { const c = cs($('#i20')); const v = c.containIntrinsicHeight.replace(/^auto\s*/, ''); return c.contentVisibility === 'auto' && v !== 'none' && parseFloat(v) > 0; }],
    ['2 the closed panel is not rendered although the library sets display:flex', async () => $('#panel').hidden === true && $('#panel').offsetHeight === 0],
    ['3 the settings button shows a solid, visible focus ring at least 2px wide', async () => { $('#icon').focus(); const c = cs($('#icon')); const ok = c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2 && c.outlineColor !== 'rgba(0, 0, 0, 0)'; $('#icon').blur(); return ok; }],
    ['4 the pulse animates only transform or opacity and is removed for reduced motion', async () => { const props = []; for (const r of all()) if (r instanceof CSSKeyframesRule) for (const k of r.cssRules) for (const p of k.style) props.push(p);
        const rm = all().some((x) => x instanceof CSSStyleRule && /dot/.test(x.selectorText) && x.style.animationName === 'none' && inside(x, /prefers-reduced-motion:\s*reduce/));
        return props.length > 0 && props.every((p) => ['transform', 'scale', 'opacity'].includes(p)) && rm; }],
    ['5 the list does not move when the banner loads', async () => { await settle(500); return listTop !== null && Math.abs($('#list').getBoundingClientRect().top - listTop) < 0.5; }],
    ['6 the sticky header stays above a pinned item that scrolls under it', async () => { const p = $('#i3'); scrollTo(0, p.getBoundingClientRect().top + scrollY - 10); await settle(80);
        const h = $('#hdr').getBoundingClientRect(); const e = document.elementFromPoint(h.left + 40, h.top + h.height / 2); const ok = !!e && $('#hdr').contains(e) && cs($('#hdr')).position === 'sticky'; scrollTo(0, 0); return ok; }],
    ['7 the settings button is at least 24 by 24 CSS pixels', async () => { const r = $('#icon').getBoundingClientRect(); return r.width >= 24 && r.height >= 24; }],
    ['8 a web font has font-display and an adjusted fallback face exists', async () => { const ff = all().filter((x) => x instanceof CSSFontFaceRule); const fd = ff.filter((x) => ['swap', 'fallback', 'optional'].includes(x.style.getPropertyValue('font-display'))); const sa = ff.filter((x) => x.style.getPropertyValue('size-adjust') !== ''); return fd.length > 0 && sa.some((x) => fd.every((y) => y.style.getPropertyValue('font-family') !== x.style.getPropertyValue('font-family'))); }],
  ];
  addEventListener('load', async () => {
    let ok = 0;
    for (const [n, f] of checks) { let v = false; try { v = await f(); } catch (e) { console.log(e.message); } ok += v; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass');
  });
</script>
```

The checks are about behaviour you can verify: the closed panel stays closed although the library sets `display: flex`; the settings button shows a solid focus ring at least 2 px wide; the pulse animates only `transform` or `opacity` and stops under reduced motion; the list does not move when the banner loads; the sticky header stays above a pinned item that scrolls under it; the button is at least 24 × 24; the rows skip work and declare a placeholder; a web font has `font-display` and a separate fallback face with `size-adjust`.

**Written questions (4):**

- **G-W1.** Why does `min-height: 60px` on the banner prevent the shift, and why would `transform` not help?
- **G-W2.** The header has `z-index: 1` and the pinned item has `z-index: 5`, yet the header wins. What makes it work, and what breaks if you remove it?
- **G-W3.** Why does the fallback face carry `size-adjust` while the web-font face carries `font-display`?
- **G-W4.** Which check would you add to catch a regression in the row placeholder?

---

## Answers (open only after you have attempted every part)

<details markdown="1">
<summary><strong>Part A answers</strong></summary>

**A1 ([45](45_a11y_visual.md))**

1. 4.5:1 for normal text; 3:1 for large text and for UI components and graphical objects.
2. `outline` survives forced-colors mode, which keeps outlines and removes shadows; `outline: none` removes the indicator for every state unless something else replaces it.
3. `rem`/`em` for sizes and a unitless `line-height`, so text scales with the user's font size and spacing follows.
4. Content must reflow into one column at 320 CSS px (a 1280 px viewport at 400% zoom) with no horizontal scrolling, except for data that needs two dimensions. Aim for at least 24 × 24 CSS px targets (WCAG 2.2 level AA minimum).
5. Wrap the infinite animation in `@media (prefers-reduced-motion: reduce) { … animation: none }`, or serve it only inside `no-preference`.

**A2 ([46](46_a11y_structure_audits.md))**

1. Hidden from sight? From the pointer? From the keyboard? From assistive tech? Still in layout?
2. `opacity: 0` and visually-hidden techniques stay focusable; `display: none`, `visibility: hidden` and `inert` do not.
3. It removes a control from the accessibility tree while keyboard users can still reach it, so focus lands on something unannounced.
4. `[hidden]` is a user-agent `display: none` rule, so any author `display` value overrides it (measured in B14).
5. `scroll-padding` offsets anchor and focus scrolling so targets are not hidden behind sticky UI; `reading-flow` lets focus and reading order follow the visual order of flex and grid.

**A3 ([47](47_parsing_dom_cssom_style.md))**

1. `innerHTML` runs the HTML parser, which closes `<p>` when it meets `<div>`; the DOM API does what you tell it, so `<p><div>` survives (B1).
2. A bad declaration is dropped alone; a bad selector in a plain list drops the whole rule; inside `:is()` the invalid part is forgiven (B2).
3. `margin: 0 0 0 0` → `margin: 0px`; `#FF0000` → `rgb(255, 0, 0)`; `calc(10px + 5px)` → `calc(15px)` (B3).
4. BOM, then HTTP header, then `@charset`, then the referring document's encoding, then UTF-8 as the lesson lists it.
5. Before every other rule except `@charset` (and `@layer` statements); later it is dropped (B7).

**A4 ([48](48_layout_paint_composite.md))**

1. Offsets and sibling positions and scrollable overflow layout are unchanged; only paint-time geometry (the rect) moves (B4).
2. Transform, opacity and, in the lesson's measurements, background-color, because they are driven from the compositor.
3. `transform`, `filter`, `contain: paint`, `contain: layout`; `will-change: opacity` and `opacity: .99` do not (B5).
4. 4,989 ms of thrash versus 18.8 ms batched in that fixture: one machine, not a rule.
5. It asks the browser to keep extra layers, which costs memory and can add compositing work; use it on the element about to change, not on everything.

**A5 ([49](49_rendering_in_devtools.md))**

1. Shifts caused by position changes in layout, such as height, margin and relative offsets; it ignores transforms (B6).
2. The time spent in style and layout work within that frame.
3. Repeated forced Layout events in one task (1,957 events versus 1 in the lesson's fixture), each following a style write and a layout read.
4. Without an http origin the script URL is not available to attribute.
5. The summary breakdown by category (scripting, rendering, painting) of the task.

**A6 ([50](50_loading_performance.md))**

1. Each import is discovered only after the parent loads, so downloads are serial; use `<link>` or a bundler.
2. It fetches but does not apply: `sheet` stays `null` and the colour does not change (B8).
3. `swap` shows fallback text at once and swaps whenever the font arrives; `fallback` gives a short swap window; `optional` may never swap. They trade flash of unstyled text and layout movement against branding.
4. They scale and position the fallback face so its metrics match the web font, reducing the layout shift at swap.
5. Constructed sheets throw `SyntaxError`; normal sheets throw `HierarchyRequestError` when the import is not first (B7).

**A7 ([51](51_rendering_performance.md))**

1. `size`: the box size does not depend on its contents; `layout`: internals do not affect outside layout; `paint`: descendants do not paint outside; `style`: scoped counters and quotes.
2. `content` = `layout paint style`; `strict` = `size layout paint style` (B10).
3. It skips layout and paint of off-screen subtrees; the placeholder size keeps the scrollbar stable.
4. The box becomes a formatting context: a child margin no longer collapses through, and floats are contained (B9).
5. When descendants must overflow visibly, for example tooltips and shadows, or when you contain unmeasured content.

**A8 ([52](52_debugging_methodology.md))**

1. Important beats normal. Normal: unlayered > later layer > earlier layer. Important: layer order reverses, layered important beats unlayered important, inline `!important` is highest (B11).
2. Remove chunks, keep any subset that still fails, shrink; 16 items reduced to 2 in 49 calls in the lesson's fixture.
3. A flex item's automatic minimum is its content size; `min-width: 0` lets the item shrink but the text still overflows the item (B13).
4. `CSS.getMatchedStylesForNode`; `CSS.forcePseudoState`.
5. `z-index` applies to positioned and flex/grid items; `elementsFromPoint` lists elements top-down (B12).

**A9 (spiral)**

1. Width and height include padding and border.
2. Adjacent block margins in normal flow collapse; stopped by padding or border, a new formatting context, `display: flow-root`, flex or grid parents.
3. `:where()` has specificity 0; `:is(#x, .y)` takes its most specific argument, an id.
4. Positioned with z-index, opacity < 1, transform, filter, `isolation: isolate`, fixed/sticky, containment.
5. The automatic minimum of a track, which lets content stretch it.
6. They inherit; `@property` adds a type, an initial value and optional non-inheritance, so values can transition.
7. Layered normal rules lose to unlayered ones.
8. Anchor positioning with popover; in old browsers it falls back to normal flow positioning if you provide it.

</details>

<details markdown="1">
<summary><strong>Part B answers (all run in Chrome 153)</strong></summary>

**B1.** `body` gets 3 children: `<p>a</p><div>b</div><p></p>`. The DOM API gives `<p><div></div></p>` with 1 child.

**B2.** `a`: 1 rule, `a { color: red; width: 10px; }`. `b,:bogus`: 0 rules. `c:is(:bogus,.x)`: 1 rule, `c:is(.x) { color: red; }`. `d`: `d { color: red; }`.

**B3.** `.a { margin: 0px; color: rgb(255, 0, 0); width: calc(15px); background: url("x.png") no-repeat; }`

**B4.** (a) offsetLeft 0, offsetTop 0, offsetWidth 100, rect left 30. (b) offsetLeft 30, offsetTop 50. (c) offsetWidth 100, rect width 200. The following div had offsetTop 150 and does not move.

**B5.** (10, 10): no property, `will-change: opacity`, `opacity: .99`. (110, 110): `transform`, `filter`, `contain: paint`, `contain: layout`.

**B6.** Height change: one entry. `transform`: none. `position: relative; top: 60px`: one entry. `margin-top: 60px`: one entry. Each had value 0.014 in this fixture.

**B7.** The trailing `@import` is dropped (1 rule). Constructed sheet: `SyntaxError`. Normal sheet at index 1: `HierarchyRequestError`.

**B8.** `sheet === null` and the colour stays `rgb(0, 0, 0)`. After `rel="stylesheet"` the sheet exists and the colour is `rgb(1, 2, 3)`.

**B9.** `contain: size`: 0. With `contain-intrinsic-size: 80px`: 80. `contain: layout` with an 80 px float: 80. Child margin-top 30 with `contain: layout`: height 40, top 160 (margin kept inside). Without containment the margin collapses through: height 10, top 230.

**B10.** `content`, `strict`, `layout paint`, `size layout paint`, `content`, `strict` respectively (`layout paint style` collapses to `content`; `size layout paint style` to `strict`; the two without `style` stay as written).

**B11.** (A) red. (B) green. (C) red. (D) green. (E) blue.

**B12.** `["over", "inner"]`. The computed value is `z-index: 5` but it is ignored on a static element.

**B13.** The item is 229.5 px wide and the row's `scrollWidth` is 430. With `min-width: 0` the item is 100 px but `scrollWidth` is still 430. Computed `min-width`: `auto` for the flex item, `0px` for a block.

**B14.** `display: none` false; `visibility: hidden` false; `opacity: 0` true; `inert` false; `aria-hidden="true"` true; `hidden` plus `display: block` true; plain `hidden` false.

**B15.** `#767676` 4.54 (pass both); `#777777` 4.48 (fails 4.5, passes 3); `#757575` 4.61 (pass both); `#949494` 3.03 (fails 4.5, passes 3); `#0066cc` 5.57 (pass both).

</details>

<details markdown="1">
<summary><strong>Part C answers</strong></summary>

| # | Defect | Cause | Fix |
|---|---|---|---|
| 1 | No focus indicator on the field | `outline: none` removes the only indicator | Delete `outline: none` (or replace it with a visible `:focus-visible` outline; a transparent one fails check 1) |
| 2 | A closed drawer's button still takes focus | `opacity: 0` hides pixels only | `visibility: hidden` (or `inert`) |
| 3 | The imported colour never applies | `@import` after a rule is dropped | Move the `@import` above every other rule in the sheet |
| 4 | Animating `left` | Layout on every frame | Animate `transform: translateX()` |
| 5 | Content jumps when the banner fills | The banner has no reserved size | `min-height: 60px` |
| 6 | `content-visibility` rows with no placeholder | Skipped rows would collapse and the scrollbar would jump | `contain-intrinsic-size: auto 100px` |
| 7 | Tooltip under the layer | `z-index` on a static element is ignored | `position: relative` |
| 8 | Long word overflows the row | Flex item minimum size is `auto` | `min-width: 0; overflow-wrap: anywhere` |

**Fully fixed CSS (changed lines only):**

```css
.field { display: block; width: 200px; padding: 6px; border: 1px solid #999; }              /* 1 */
.drawer.closed { visibility: hidden; }                                                       /* 2 */
@import url("data:text/css,.imp.on%7Bcolor%3Argb(1%2C2%2C3)%7D");                              /* 3: first in its sheet */
@keyframes slide { from { transform: translateX(0); } to { transform: translateX(200px); } }  /* 4 */
.banner { background: #def; min-height: 60px; }                                               /* 5 */
.row { content-visibility: auto; contain-intrinsic-size: auto 100px; padding: 12px; border-bottom: 1px solid #ccc; }  /* 6 */
.tip { position: relative; z-index: 10; width: 80px; height: 30px; margin-top: -40px; background: #357; color: #fff; }  /* 7 */
.item-row .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }                          /* 8 */
```

Note for 6: the check tests the declaration. In this page the rows kept their real height without a placeholder (measured, unexplained), so a height check would have passed the defect.

</details>

<details markdown="1">
<summary><strong>Part D answers</strong></summary>

1. **D1.** Keyboard users lose the indicator. Remove it; use `:focus-visible { outline: 2px solid …; outline-offset: 2px; }`.
2. **D2.** An `opacity: 0` modal is invisible but focusable and clickable. Use `visibility: hidden` (transition `visibility` with a delay) or `inert`.
3. **D3.** `transition: all` animates layout and paint properties by accident and costs work on every state change. List the properties.
4. **D4.** 300 permanent layers cost memory. Set `will-change` on interaction (or hover) and remove it afterwards.
5. **D5.** Chained `@import`s download serially, and a late import is dropped. Use `<link>` tags or bundle at build time.
6. **D6.** Without dimensions the image has no box until it loads, so the page shifts. Add `width`/`height` attributes (or `aspect-ratio`).
7. **D7.** Without `contain-intrinsic-size` skipped posts collapse; anchors and scroll restoration land wrong and the scrollbar jumps. Add `contain-intrinsic-size: auto <estimate>`.
8. **D8.** The sidebar is static, so `z-index` is ignored; or it sits in a lower stacking context. Add `position`, then inspect the stacking contexts of its ancestors.

</details>

<details markdown="1">
<summary><strong>Part E answers: check your explanations</strong></summary>

1. A transform changes paint, not layout, so nothing around it moves; a margin changes layout, so everything after it is repositioned, and layout shift reports that.
2. The parser throws away only the invalid part and keeps going, so the page renders and no error appears; check in DevTools for crossed-out declarations and validate against the CSSOM.
3. Five questions: sight, pointer, keyboard, assistive tech, layout. Each hiding method answers them differently (B14).
4. Reproduce, reduce (delete halves until it still fails), inspect the cascade with Computed and the Styles pane, change one thing, write the minimal case.

</details>

<details markdown="1">
<summary><strong>Part F answers: rapid-fire pointers</strong></summary>

1. Request a visible replacement, `:focus-visible`. 2. Table in B14. 3. Error recovery drops the rule; lint and DevTools. 4. `transform`, `opacity` (compositor). 5. `contain: paint` clips descendants to the box. 6. Layout shift from size-less media and late content; reserve space. 7. No in production; use `<link>` or bundling. 8. `size-adjust` and overrides on a fallback face plus `font-display`. 9. Long feeds help; anchors and find-in-page need placeholders. 10. `min-width`, `flex-basis`, `overflow`. 11. Layers, specificity, `!important`, inline. 12. A three-line reproduction plus expected and actual.

</details>

<details markdown="1">
<summary><strong>Part G answers</strong></summary>

**Reference CSS (the page below is the starter with the CSS added; it passes 8 / 8):**

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R07 — Notification panel</title>
<style>
  /* given by a component library: do not edit */
  .panel { display: flex; padding: 8px; background: #eef; }
  .item.pinned { position: relative; z-index: 5; background: #ffd; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 Arial, sans-serif; }

  @font-face { font-family: "Brand"; src: local("Arial"); font-display: swap; }
  @font-face { font-family: "Brand Fallback"; src: local("Arial"); size-adjust: 104%; ascent-override: 92%; descent-override: 24%; line-gap-override: 0%; }
  body { font-family: "Brand", "Brand Fallback", sans-serif; }

  #hdr { position: sticky; top: 0; z-index: 1; display: flex; justify-content: space-between; align-items: center; height: 40px; padding-inline: 8px; background: #357; color: #fff; }
  #icon { width: 32px; height: 32px; }
  #icon:focus-visible { outline: 3px solid #fc0; outline-offset: 2px; }
  #main { isolation: isolate; }

  .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #fc0; animation: pulse 1s ease-in-out infinite alternate; }
  @keyframes pulse { to { transform: scale(1.4); opacity: .5; } }
  @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }

  #banner { min-height: 60px; }
  .panel[hidden] { display: none; }
  .item { content-visibility: auto; contain-intrinsic-size: auto 48px; padding: 12px; border-bottom: 1px solid #ccc; }

</style>

<header id="hdr"><span>Notifications <span class="dot" id="dot"></span></span><button id="icon" aria-label="Settings">&#9881;</button></header>
<main id="main">
  <div id="banner"></div>
  <div id="panel" class="panel" hidden>Filters</div>
  <ul id="list"><li class="item" id="i0">Notification 0</li><li class="item" id="i1">Notification 1</li><li class="item" id="i2">Notification 2</li><li class="item pinned" id="i3">Notification 3</li><li class="item" id="i4">Notification 4</li><li class="item" id="i5">Notification 5</li><li class="item" id="i6">Notification 6</li><li class="item" id="i7">Notification 7</li><li class="item" id="i8">Notification 8</li><li class="item" id="i9">Notification 9</li><li class="item" id="i10">Notification 10</li><li class="item" id="i11">Notification 11</li><li class="item" id="i12">Notification 12</li><li class="item" id="i13">Notification 13</li><li class="item" id="i14">Notification 14</li><li class="item" id="i15">Notification 15</li><li class="item" id="i16">Notification 16</li><li class="item" id="i17">Notification 17</li><li class="item" id="i18">Notification 18</li><li class="item" id="i19">Notification 19</li><li class="item" id="i20">Notification 20</li><li class="item" id="i21">Notification 21</li><li class="item" id="i22">Notification 22</li><li class="item" id="i23">Notification 23</li><li class="item" id="i24">Notification 24</li><li class="item" id="i25">Notification 25</li><li class="item" id="i26">Notification 26</li><li class="item" id="i27">Notification 27</li><li class="item" id="i28">Notification 28</li><li class="item" id="i29">Notification 29</li></ul>
</main>

<script>
  const $ = (s) => document.querySelector(s), cs = (e) => getComputedStyle(e);
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const rules = (list) => [...list].flatMap((r) => [r, ...(r.cssRules ? rules(r.cssRules) : [])]);
  const all = () => [...document.styleSheets].flatMap((s) => { try { return rules(s.cssRules); } catch (e) { return []; } });
  const inside = (rule, re) => { for (let p = rule.parentRule; p; p = p.parentRule) if (re.test(p.cssText.split('{')[0])) return true; return false; };
  let listTop = null;
  setTimeout(() => { listTop = $('#list').getBoundingClientRect().top; }, 100);
  setTimeout(() => { $('#banner').innerHTML = '<div style="height: 60px">New: filters</div>'; }, 250);
  const checks = [
    ['1 rows skip off-screen work and declare a placeholder size', async () => { const c = cs($('#i20')); const v = c.containIntrinsicHeight.replace(/^auto\s*/, ''); return c.contentVisibility === 'auto' && v !== 'none' && parseFloat(v) > 0; }],
    ['2 the closed panel is not rendered although the library sets display:flex', async () => $('#panel').hidden === true && $('#panel').offsetHeight === 0],
    ['3 the settings button shows a solid, visible focus ring at least 2px wide', async () => { $('#icon').focus(); const c = cs($('#icon')); const ok = c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2 && c.outlineColor !== 'rgba(0, 0, 0, 0)'; $('#icon').blur(); return ok; }],
    ['4 the pulse animates only transform or opacity and is removed for reduced motion', async () => { const props = []; for (const r of all()) if (r instanceof CSSKeyframesRule) for (const k of r.cssRules) for (const p of k.style) props.push(p);
        const rm = all().some((x) => x instanceof CSSStyleRule && /dot/.test(x.selectorText) && x.style.animationName === 'none' && inside(x, /prefers-reduced-motion:\s*reduce/));
        return props.length > 0 && props.every((p) => ['transform', 'scale', 'opacity'].includes(p)) && rm; }],
    ['5 the list does not move when the banner loads', async () => { await settle(500); return listTop !== null && Math.abs($('#list').getBoundingClientRect().top - listTop) < 0.5; }],
    ['6 the sticky header stays above a pinned item that scrolls under it', async () => { const p = $('#i3'); scrollTo(0, p.getBoundingClientRect().top + scrollY - 10); await settle(80);
        const h = $('#hdr').getBoundingClientRect(); const e = document.elementFromPoint(h.left + 40, h.top + h.height / 2); const ok = !!e && $('#hdr').contains(e) && cs($('#hdr')).position === 'sticky'; scrollTo(0, 0); return ok; }],
    ['7 the settings button is at least 24 by 24 CSS pixels', async () => { const r = $('#icon').getBoundingClientRect(); return r.width >= 24 && r.height >= 24; }],
    ['8 a web font has font-display and an adjusted fallback face exists', async () => { const ff = all().filter((x) => x instanceof CSSFontFaceRule); const fd = ff.filter((x) => ['swap', 'fallback', 'optional'].includes(x.style.getPropertyValue('font-display'))); const sa = ff.filter((x) => x.style.getPropertyValue('size-adjust') !== ''); return fd.length > 0 && sa.some((x) => fd.every((y) => y.style.getPropertyValue('font-family') !== x.style.getPropertyValue('font-family'))); }],
  ];
  addEventListener('load', async () => {
    let ok = 0;
    for (const [n, f] of checks) { let v = false; try { v = await f(); } catch (e) { console.log(e.message); } ok += v; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass');
  });
</script>
```

**What I changed in the reference, and which checks reacted.** I broke the reference 16 ways and ran the checks each time.

| Break | Result | Check that reacted |
|---|---|---|
| Remove `font-display` | 7 / 8 | 8 |
| Remove `size-adjust` | 7 / 8 | 8 |
| Header `position: relative` instead of sticky | 7 / 8 | 6 |
| Remove `isolation: isolate` on `#main` | 7 / 8 | 6 |
| Remove the header `z-index` | 7 / 8 | 6 |
| Header `z-index: 0` | 7 / 8 | 6 |
| Settings button 20 × 20 | 7 / 8 | 7 |
| Focus ring 1 px | 7 / 8 | 3 |
| Remove the reduced-motion rule | 7 / 8 | 4 |
| Animate `width` in the pulse | 7 / 8 | 4 |
| Remove the banner `min-height` | 7 / 8 | 5 |
| Remove `.panel[hidden]` | 7 / 8 | 2 |
| Remove `contain-intrinsic-size` | 7 / 8 | 1 |
| Remove `content-visibility` | 7 / 8 | 1 |
| Move `size-adjust` from the fallback face to the web-font face | 7 / 8 | 8 |
| **Add** `size-adjust` to the web-font face and keep it on the fallback | **8 / 8** | none |

The last break fails no check, and I do not consider it a defect: the fallback face still carries the metric adjustment, so the page behaves correctly; the extra property is simply not what the check looks for. The check does not measure the layout shift at swap, only the declarations (Engineering judgment; not measured with a real web font).

- **G-W1.** The banner's content arrives late; without reserved space the list is pushed down, a layout shift. A transform would only move paint and leave the space unreserved.
- **G-W2.** `#main` with `isolation: isolate` makes the pinned item's `z-index: 5` local to `main`, which paints at level 0, below the header's `z-index: 1`. Without it the pinned item joins the root stacking context and covers the header (break 4 in the table).
- **G-W3.** `font-display` belongs to the face that downloads; `size-adjust` belongs to the local fallback face, which is what is shown before the swap.
- **G-W4.** Assert that computed `contain-intrinsic-size` is not `none` for a row that is off-screen, or compare scroll height before and after scrolling.

</details>

---

## Score yourself and plan the next steps

Count correct answers (give half credit for partly right). Be strict: a recognition ("oh yes, I knew that") is not a correct answer.

| Part | Max | Your score |
|---|---|---|
| A (48 items) | 48 | |
| B (15 items) | 15 | |
| C (8 defects) | 8 | |
| D (8 problems) | 8 | |
| G (8 checks + 4 written) | 12 | |

- **≥ 85%:** move on; the spaced queue in the notes will re-ask the weak items.
- **65–85%:** redo the missed items after 48 hours (without notes), then continue.
- **< 65%:** re-read the lessons for the themes you missed, then redo Parts A and B before moving on.

**Misses by theme → re-read:** contrast, focus, targets, motion → [45](45_a11y_visual.md) · hiding, focus order, inert → [46](46_a11y_structure_audits.md) · parsing, error recovery, CSSOM → [47](47_parsing_dom_cssom_style.md) · layout, paint, composite → [48](48_layout_paint_composite.md) · layout shift, traces → [49](49_rendering_in_devtools.md) · `@import`, preload, fonts → [50](50_loading_performance.md) · containment, `content-visibility` → [51](51_rendering_performance.md) · cascade order, reduction, protocol → [52](52_debugging_methodology.md)

**Key takeaways of Modules 17–20**

- Accessibility is measurable: contrast ratios, a focus ring that survives forced colors, text that scales, reflow at 320 px, targets of at least 24 px, and a reduced-motion path.
- "Hidden" is five questions; `opacity: 0` and visually-hidden stay focusable, `inert` and `visibility: hidden` do not.
- The parser repairs HTML but drops invalid CSS silently; the CSSOM shows what the browser actually kept.
- Transforms change paint, not layout; layout changes cost layout and show up as layout shift.
- Loading cost lives in order and discovery: `@import` goes first or nowhere, preload does not apply, and fallback faces cut font-swap shift.
- Containment and `content-visibility` save work only with a placeholder size and without needed overflow.
- Debug by reduction: reproduce, cut, name the cascade layer, change one thing, and trust measurements over memory.

---

## References

- Lessons [45](45_a11y_visual.md) · [46](46_a11y_structure_audits.md) · [47](47_parsing_dom_cssom_style.md) · [48](48_layout_paint_composite.md) · [49](49_rendering_in_devtools.md) · [50](50_loading_performance.md) · [51](51_rendering_performance.md) · [52](52_debugging_methodology.md)
- MDN: [Cascade layers](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [CSS containment](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment), [content-visibility](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility), [font-display](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/font-display)
- web.dev: [Cumulative Layout Shift](https://web.dev/articles/cls), [Optimize web fonts](https://web.dev/learn/performance/optimize-web-fonts)
- WCAG 2.2: <https://www.w3.org/TR/WCAG22/>
- Chrome DevTools Protocol, CSS domain: <https://chromedevtools.github.io/devtools-protocol/tot/CSS/>

---

*Say `next` for Lesson 53 — Compatibility, `@supports`, PostCSS, Sass and Build Tooling (see the roadmap).*
