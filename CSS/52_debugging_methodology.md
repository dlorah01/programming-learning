---
layout: default
title: "Lesson 52 — A Systematic CSS Debugging Methodology"
---
# Lesson 52 — A Systematic CSS Debugging Methodology

> Module 20 — Debugging and DevTools · Lesson 1 of 1 in this module (the module ends with Review R07)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 51](51_rendering_performance.md) · Next: Review R07 — Internals, Performance, Debugging *(say `next`)*

**Prerequisites:** [Lesson 49](49_rendering_in_devtools.md) (required: reading what the browser did). Relevant: [Lesson 02](02_cascade_and_inheritance.md) and [Lesson 03](03_specificity_and_importance.md) (the cascade this lesson traces), [Lesson 20](20_stacking_contexts.md) (stacking), [Lesson 13](13_overflow_replaced_containing_blocks.md) (overflow), [Lesson 22](22_flexbox_model.md) (flex), [Lesson 47](47_parsing_dom_cssom_style.md), [Lesson 51](51_rendering_performance.md).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-26. **In the page:** the playground in section 7 passes 24/24 and was mutation-tested with 39 deliberate breakages: 38 fail at least one check and one (the subset phase of `ddmin`, section 4.6) is **equivalent**, an optimisation that changes the number of test calls but not the result for the predicates I used. It checks five helpers I wrote: a cascade tracer, an overflow finder, a stacking reporter, a test-case reducer and a flex and grid reporter. **Outside the page:** the DevTools protocol's CSS domain (the source of the Styles and Computed panes), one run on one machine. I cannot operate the DevTools window here, so the panes are described from the retrieved documentation (marked Reported) and the data behind them was measured through the protocol.
>
> **What went wrong, kept in view.** (1) The overflow finder first missed a `nowrap` paragraph: the paragraph's *box* fit, only its *content* overflowed, so it now also compares `scrollWidth`. (2) It then reported "fixed width or min-width" on that paragraph, because Chrome's computed `min-width` for a non-flex block is `0px`, not `auto`; fixed by testing for a value above zero. (3) My first flex fixture did not overflow (the `flex: 1` sibling just shrank), so the check proved nothing until I gave the sibling a fixed basis. (4) Mutation survivors: the 2-element reduction and the `min-width:auto` condition had no fixture; I added both. (5) The protocol listed every declaration twice, with `!important` included in the text of the value, so my first reading of the output was wrong; section 4.3 says how to read it.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L51)* What did `content-visibility: auto` buy in the probe, and what does a skipped box need?
2. *(L51)* Which part of a slow click dominated, and what does INP observe?
3. *(L49)* What is `styleAndLayoutStart` for?
4. *(L50)* Which attachment of a stylesheet held first paint and which held only the load event?
5. *(L20)* Why can a `z-index: 9999` lose to `z-index: 2`?
6. *(L13)* What decides whether an element creates a scroll container?

(Answers: 1. about 8x on first render, a placeholder `contain-intrinsic-size` · 2. presentation (style, layout, paint after a roughly 1 ms handler); INP observes the longest interaction · 3. it marks where rendering work begins in a frame, unlike `renderStart` · 4. a head link held first paint, `media=print` and preload swaps held at most the load event · 5. they live in different stacking contexts, and the parent's order decides · 6. an `overflow` value other than `visible` (and `clip` for clipping only).)

---

## 1. Learning objectives

By the end you can:

1. Run a debugging loop that ends in a minimal reproduction and a verified fix.
2. Trace why a declaration won: origin, importance, layer, specificity, order.
3. Read the Styles and Computed panes and the protocol data behind them, and say what each can and cannot show.
4. Find the element that causes horizontal overflow, and the reason (min-content, nowrap, fixed width).
5. Explain why a `z-index` is ignored or defeated, from the stacking context chain.
6. Reduce a failing page to a minimal case with a mechanical method (delta debugging).
7. Read flex and grid resolution (stuck items, resolved tracks).
8. State what an in-page tool cannot see.

---

## 2. Context and motivation

Most CSS bugs are small and most debugging time goes to guessing. The cure is a method with two properties: it asks the browser instead of your memory, and it shrinks the problem until the cause is the only thing left. In Angular, React and Next.js apps there is a third reason: your CSS arrives from components, libraries, a global sheet and a framework reset, so "which rule?" is a real question.

This lesson reuses everything from the course: the cascade (L02, L03), stacking (L20), overflow (L13), flex and grid (L22 onward), the rendering pipeline (L47 to L49).

---

## 3. Conceptual explanation (mental model)

**A CSS bug is a disagreement between two models: what you think the browser computed and what it did compute.** Debugging is finding the first place the two disagree.

**The browser keeps records; ask for them.** The computed style, the matched rules in cascade order, the layer list, the used font, the box geometry: all are available. Guessing is only needed where records end.

**Bisect, do not browse.** Removing half the suspects and re-testing finds a single cause in logarithmic steps. Browsing the style pane for something suspicious finds it in luck steps.

**Minimal means one-minimal.** A reproduction is minimal when removing any single piece makes the bug vanish. Anything left is part of the cause.

**Every tool has a blind spot.** DevTools shows one element at a time, the page-side API cannot see user-agent rules or adopted sheets, and a protocol call shows what is, not why. Know the blind spot of the tool you are using.

---

## 4. Technical explanation

### 4.1 The loop (Engineering judgment; supported by the sources in section 17)

1. **State the disagreement** in one sentence: "I expect the card to be blue; it is grey."
2. **Freeze it**: same viewport, same state (hover, focus, theme, data), same browser.
3. **Ask the browser** with the cheapest tool that answers: computed value (what), matched rules (which), geometry (where), stacking and overflow chains (why not visible).
4. **Form one hypothesis** that the answer supports. Predict what changing it will do.
5. **Change one thing**, or bisect if you have no hypothesis.
6. **Reduce** to a minimal case once you know the area; keep it (reported advice from WebKit, Mozilla and Servo: delete until the bug disappears, then restore the last deletion).
7. **Fix, then verify** in the original and write down the cause. A regression test is a five-line copy of the reduced case.

### 4.2 Symptom to first measurement

| Symptom | First measurement | Common cause |
|---|---|---|
| "My style does not apply" | cascade trace for that property | lower specificity, earlier layer, `!important` elsewhere, invalid value |
| "Value is not what I wrote" | computed value, then the winner's value | inheritance, custom property fallback, shorthand reset |
| "`z-index` does nothing" | stacking report | static position, or a lower stacking context ancestor |
| "Horizontal scrollbar" | overflow finder | fixed width, `nowrap`, long word in a flex item, `100vw` |
| "Flex item too wide" | flex report (stuck at min-content?) | `min-width: auto`, long unbreakable content |
| "Grid tracks wrong" | resolved track list | `fr` with `min-content`, `auto-fill` count, implicit tracks |
| "Wrong font" | platform fonts for the node | first family missing, `font-display`, wrong weight |
| "Hover style missing" | force the state, re-read computed | selector never matches, `@media (hover)` |
| "Jank or slow" | trace (L49), not CSS reading | thrash, large invalidation (L47 to L51) |

### 4.3 Cascade tracing

**What the panes show (Reported, Chrome DevTools documentation, retrieved 2026-11-26).** The Styles pane shows matched selectors in regular text and unmatched ones in pale text; it crosses out overridden declarations and invalid names or values (with a warning icon), marks "inactive" declarations with a hint (the page's example: `display: block` disables `justify-content` and `align-items`), and shows a specificity tooltip when you hover a selector. The Computed pane shows cascade winners as computed longhand values, with an option to show all properties.

**What the protocol returns (measured, `p1.py`, one run).** `CSS.getMatchedStylesForNode` for an element with an id, two classes, an inline style, two layers and a `:hover` rule returned, in this order: two user-agent rules, then the `base` layer rule, the `theme` layer rule, then the unlayered rules `.t` (width), `.t` (background), `.t.a`, `#x`. So the list is in ascending cascade order for normal declarations, with layers first and unlayered rules last, within unlayered ones by specificity and then source. The `:hover` rule and the rule in a non-matching `@media` were **not** in the list. Each rule carries `layers`, `media`, `supports`, `scopes`, `containerQueries`, `startingStyles` and `ruleTypes`, an `origin` (`user-agent` or `regular`), and a style whose `cssProperties` listed every declaration twice in my run, with the text of `!important` declarations carrying the word `important` inside the value as well as in the `important` flag. Deduplicate and read the flag. `CSS.getLayersForNode` returned the layer tree with order numbers: `base` 0, `theme` 1, the implicit outer layer 2.

`CSS.getPlatformFontsForNode` answered a font question directly: for the stack `"NoSuchFont", L52Local, sans-serif` the used font was `Liberation Sans`, not custom, 5 glyphs. `CSS.forcePseudoState` with `hover` made the `:hover` outline compute as `solid`, and clearing it returned `none`.

**The in-page tracer (checks 1 to 12).** `cascadeTrace(root, el, prop)` walks the stylesheets the page can see, keeps declarations of the property on rules that match the element (media and supports conditions evaluated, layers ordered by first appearance), adds the inline declaration, ranks them and checks the winner against `getComputedStyle`. The rules it applies, all confirmed by agreeing with the browser in the checks:

1. Important beats normal, and an inline `!important` beats everything (check 9).
2. Among normal declarations, an unlayered rule beats any layer, and a later layer beats an earlier one, whatever the specificity (checks 5, 6).
3. Among important declarations the layer order **reverses**: an earlier layer wins, and a layered important declaration beats an unlayered one (checks 7, 8).
4. Then specificity (check 2), then source order (check 3); inline beats an id (check 4).
5. Rules inside a non-matching `@media` or `@supports` are not candidates (check 10), and a longhand is found through a shorthand (check 11).

**What it cannot see (check 12):** adopted (constructed) stylesheets, user-agent rules, animations and transitions, nested rules, `@scope`, and cross-origin sheets that block `cssRules`. When the computed value is set but the trace finds no winner, one of those is the answer; the protocol or DevTools does see them.

### 4.4 Overflow hunting

`overflowCulprits(root, container)` lists descendants whose box or *content* crosses the container's right edge, skips ones clipped by an ancestor with `overflow` not `visible`, and sorts by distance (checks 13, 14). In the fixture it reported the paragraph with `white-space: nowrap` (131.5 px past) before the 400 px-wide div (100.5 px) and ignored a 500 px child inside an `overflow: hidden` parent. The usual causes it hints at: `nowrap` or a long word; a fixed width or positive `min-width`; a flex item with `min-width: auto` (4.7); margins. `100vw` and negative margins are also common and not detected. Chrome's computed `min-width` is `0px` for an ordinary block and `auto` only for flex and grid items, so do not test for `auto` on non-flex elements.

### 4.5 Stacking hunting

`stackingReport(el)` walks ancestors and names each element that creates a stacking context and why (positioned with `z-index`, flex or grid item with `z-index`, opacity below 1, transform, filter, isolation, blend mode, `will-change`, containment, `container-type`, fixed or sticky). It reports whether the element's own `z-index` is ignored (static, not a flex or grid item) and the nearest boundary above it (check 15). Check 16 confirms a flex item honours `z-index` without `position`, and check 17 reproduces the classic: a child with `z-index: 9999` inside a parent context at 1 sits below a sibling context at 2, as `elementsFromPoint` lists the hit order (`over` first, then `inner`). `elementsFromPoint` is the fastest way to see what is on top at a point.

### 4.6 Minimal reproduction by delta debugging

The manual advice from the sources is: copy the page, delete things, keep the bug, stop when any deletion makes it vanish. `ddmin(items, test)` automates it (Zeller's delta debugging, simplified): split the items into parts, try each part alone and each complement, keep any that still fails, and refine the split. Checks 18 to 21:

- 16 items needing both 3 and 11 reduced to `[3, 11]` in 49 test calls (18).
- A non-reproducing input returns null (19), and a result is 1-minimal (20).
- On a real bug, an overflow in a row of three items, ddmin over eight CSS rules returned `.row{width:200px}` and `.long{white-space:nowrap}` and dropped `display:flex`, the gap, padding, border, colour and background rules (21): the flex layout was not needed to reproduce this overflow, which is exactly the kind of thing guessing misses.

Caveats: the test must be deterministic; the reduction removes whole rules, not declarations, so run it again on declarations; interdependent bugs (A or B) reduce to one of them. A *test* that needs layout must wait for it; my helper runs each candidate in a fresh scene and caches the answers, because `ddmin` is synchronous.

### 4.7 Flex and grid

`flexReport(container)` lists each item's basis, grow, shrink, actual size and its min-content size, and marks it **stuck** when it sits at its min-content size with `min-width: auto` (checks 22, 23). In the fixture, an item holding one long word had actual 229.5 px, equal to its min-content, so it could not shrink; the total of the row was 429.5 px in a 300 px container. With `min-width: 0` it shrank. `trackList(grid)` parses the resolved `grid-template-columns`: `100px 1fr 2fr` with a 10 px gap in 600 px resolved to 100, 160 and 320 (check 24), and `repeat(auto-fill, minmax(100px, 1fr))` in 450 px produced four tracks of 105. The protocol's grid overlay (`Overlay.setShowGridOverlays` with track sizes and line numbers) changed a screen region of (8, 26) to (616, 60) around the grid in my screenshot diff; I did not inspect the drawn labels.

### 4.8 What this lesson cannot tell you

DevTools panes themselves (I could not operate them), Firefox and Safari tooling (Reported to exist: Firefox's Inspector and Safari's Web Inspector have rule and layout views; not tested), and any bug that depends on a device, a font file or data I do not have.

### 4.9 Source classification

| Claim | Class | Basis |
|---|---|---|
| Cascade ordering rules (checks 2 to 11), including reversed important layers | Standard behaviour, confirmed in Chrome 153 | in the page, agreement with computed style |
| Protocol output: matched rule order, layers, platform fonts, forced hover | Implementation behaviour | **outside the page**, one run |
| Duplicate declaration entries, `important` inside the value text | **Measured, unexplained** | one run |
| Overflow, stacking, flex and grid helpers (13 to 17, 22 to 24) | Course tooling | in the page |
| `ddmin` results (18 to 21) | Course tooling | in the page |
| Pane appearance, tooltips, inactive hints | **Reported** | Chrome DevTools documentation |
| Test-case reduction advice | **Reported** | WebKit, Mozilla, Servo, others |
| Other engines' tools | **Not measured** | |

---

## 5. Syntax and examples

```js
// which declaration won for color on $0, and why?
const t = cascadeTrace(document, $0, 'color');
console.table(t.candidates.map(c => ({ from: c.from, selector: c.selector, layer: c.layerName, important: c.important, spec: c.spec.join(','), value: c.value })));
console.log('winner:', t.winner?.selector, 'agrees with computed:', t.agrees);

// who makes the page scroll sideways?
overflowCulprits(document, document.documentElement);

// who is on top at this point, and which context boundary is in the way?
document.elementsFromPoint(x, y).slice(0, 5);
stackingReport($0);
```

```js
// reduce a stylesheet to what causes the bug
const rules = [...sheet.cssRules].map(r => r.cssText);
// test(subset) must re-create the page with only those rules and return true if the bug shows
```

---

## 6. Step-by-step behaviour: "the button is not blue"

1. State it: the button should be blue; it is grey. Freeze: light theme, no hover.
2. Ask: `cascadeTrace` shows three candidates; the winner is a library rule in `@layer base` marked important; the author rule in an unlayered sheet is normal.
3. Hypothesis: important layered beats normal unlayered (check 8 in reverse). Predict: removing the library's `!important` or moving mine to important will change it.
4. Change one thing. Adding `!important` to my unlayered rule would **not** help: among important declarations a layered one beats an unlayered one (check 8). What would help: remove the library's `!important`, or put my important rule in a layer declared *before* the library's (earlier layers win for important declarations, check 7).
5. Reduce: ddmin on the page's rules leaves the library rule and mine; keep them as the regression test.
6. Verify in the original page and write the cause in the commit message.

---

## 7. Visual demonstration: the playground and the outside-the-page probe

### 7.1 Playground

Save as `play.html` and open it in Chrome. It prints `24 / 24`. The helpers are on `window`: `cascadeTrace`, `overflowCulprits`, `stackingReport`, `ddmin`, `flexReport`, `trackList`, `specificity`.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L52 CSS debugging helpers playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: debugging helpers that run from the page (cascade trace, overflow, stacking, minimal reproduction, flex and grid). Protocol-level tools are measured outside the page (see the lesson).</p>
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


  // ================= helper 1: cascade trace =================
  const topSplit = (s) => { const out = []; let d = 0, cur = ''; for (const ch of s) { if (ch === '(' || ch === '[') d++; if (ch === ')' || ch === ']') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const cmp3 = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  const specificity = (sel) => {
    let s = sel.replace(/\[[^\]]*\]/g, '.a').replace(/"[^"]*"|'[^']*'/g, '');
    let acc = [0, 0, 0];
    const fn = /:(where|is|not|has|matches)\(((?:[^()]|\([^()]*\))*)\)/;
    let m;
    while ((m = s.match(fn))) {
      if (m[1] !== 'where') { let best = [0, 0, 0]; for (const part of topSplit(m[2])) { const sp = specificity(part); if (cmp3(sp, best) > 0) best = sp; } acc = add(acc, best); }
      s = s.replace(m[0], '');
    }
    s = s.replace(/:nth-[\w-]+\([^)]*\)/g, '.a');
    acc[0] += (s.match(/#[\w-]+/g) || []).length;
    acc[1] += (s.match(/\.[\w-]+/g) || []).length + (s.match(/(^|[^:]):(?!:)[\w-]+/g) || []).length;
    acc[2] += (s.match(/::[\w-]+/g) || []).length + (s.replace(/::?[\w-]+(\([^)]*\))?/g, '').replace(/[.#][\w-]+/g, '').match(/(^|[\s>+~])[a-zA-Z][\w-]*/g) || []).length;
    return acc;
  };
  const normalize = (prop, value) => { const p = document.createElement('div'); p.style.setProperty(prop, value); document.body.append(p); const v = getComputedStyle(p).getPropertyValue(prop); p.remove(); return v; };
  const cascadeTrace = (root, el, prop) => {
    const layers = new Map(); const cands = []; let order = 0;
    const layerIndex = (path) => { const key = path.join('.'); if (!layers.has(key)) layers.set(key, layers.size); return layers.get(key); };
    const walk = (rules, layerPath, ctx) => {
      for (const r of rules) {
        if (r instanceof CSSLayerStatementRule) { for (const n of r.nameList) layerIndex([...layerPath, n]); }
        else if (r instanceof CSSLayerBlockRule) { const p = [...layerPath, r.name || '(anon' + order + ')']; layerIndex(p); walk(r.cssRules, p, ctx); }
        else if (r instanceof CSSMediaRule) { if (matchMedia(r.conditionText).matches) walk(r.cssRules, layerPath, ctx + ' @media'); }
        else if (r instanceof CSSSupportsRule) { if (CSS.supports(r.conditionText)) walk(r.cssRules, layerPath, ctx + ' @supports'); }
        else if (r instanceof CSSStyleRule) {
          order++; const v = r.style.getPropertyValue(prop); if (!v) continue;
          let best = null; for (const s of topSplit(r.selectorText)) { let ok = false; try { ok = el.matches(s); } catch {} if (ok) { const sp = specificity(s); if (!best || cmp3(sp, best.sp) > 0) best = { s, sp }; } }
          if (best) cands.push({ from: 'rule', selector: best.s, spec: best.sp, important: r.style.getPropertyPriority(prop) === 'important', layer: layerPath.length ? layerIndex(layerPath) : null, layerName: layerPath.join('.') || null, value: v, order, ctx: ctx.trim() });
        }
      }
    };
    for (const sh of root.styleSheets) { if (sh.ownerNode && sh.ownerNode.hasAttribute && sh.ownerNode.hasAttribute('data-scene')) continue; try { walk(sh.cssRules, [], ''); } catch {} }
    const iv = el.style.getPropertyValue(prop);
    if (iv) cands.push({ from: 'inline', selector: '(style attribute)', spec: [1, 0, 0], important: el.style.getPropertyPriority(prop) === 'important', layer: null, layerName: null, value: iv, order: ++order, ctx: '' });
    // rank: important beats normal; among normal, unlayered beats layered and later layers beat earlier; among important the layer order reverses and unlayered is weakest, inline is above all
    const rank = (c) => { if (c.from === 'inline') return c.important ? [3, 0] : [1, 1e9]; if (c.important) return [2, c.layer === null ? -1 : -c.layer]; return [0, c.layer === null ? 1e9 : c.layer]; };
    const sorted = [...cands].sort((a, b) => { const ra = rank(a), rb = rank(b); return ra[0] - rb[0] || ra[1] - rb[1] || (a.from === 'inline' ? 1 : 0) - (b.from === 'inline' ? 1 : 0) || cmp3(a.spec, b.spec) || a.order - b.order; });
    const winner = sorted[sorted.length - 1] || null;
    const computed = getComputedStyle(el).getPropertyValue(prop);
    return { prop, candidates: sorted, winner, computed, agrees: winner ? normalize(prop, winner.value) === computed : null };
  };
  // ================= helper 2: horizontal overflow culprits =================
  const overflowCulprits = (root, container) => {
    const limit = container.getBoundingClientRect().right + 0.5; const out = [];
    for (const el of container.querySelectorAll('*')) {
      const r = el.getBoundingClientRect(); const edge = getComputedStyle(el).overflowX === 'visible' ? Math.max(r.right, r.left + el.scrollWidth) : r.right; if (r.width === 0 || edge <= limit) continue;
      let clipped = false; for (let a = el.parentElement; a && a !== container; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o !== 'visible') { clipped = true; break; } }
      if (clipped) continue;
      const cs = getComputedStyle(el); const hints = [];
      if (cs.whiteSpace.startsWith('nowrap') || cs.whiteSpace === 'pre') hints.push('white-space prevents wrapping');
      if (/px$/.test(el.style.width || '') || parseFloat(cs.minWidth) > 0) hints.push('fixed width or min-width');
      if (cs.minWidth === 'auto' && getComputedStyle(el.parentElement).display.includes('flex')) hints.push('flex item with min-width:auto cannot shrink below its content');
      if (parseFloat(cs.marginRight) > 0 || parseFloat(cs.marginLeft) > 0) hints.push('margins');
      out.push({ el: el.id || el.localName, by: Math.round((edge - limit) * 10) / 10, hints });
    }
    return out.sort((a, b) => b.by - a.by);
  };
  // ================= helper 3: stacking =================
  const stackingReason = (el) => {
    const cs = getComputedStyle(el); const pos = cs.position; const parentFlex = el.parentElement && /flex|grid/.test(getComputedStyle(el.parentElement).display);
    if (el === document.documentElement) return 'root element';
    if ((pos === 'fixed' || pos === 'sticky')) return pos;
    if (pos !== 'static' && cs.zIndex !== 'auto') return 'positioned with z-index ' + cs.zIndex;
    if (parentFlex && cs.zIndex !== 'auto') return 'flex or grid item with z-index ' + cs.zIndex;
    if (parseFloat(cs.opacity) < 1) return 'opacity ' + cs.opacity;
    if (cs.transform !== 'none') return 'transform';
    if (cs.filter !== 'none') return 'filter';
    if (cs.isolation === 'isolate') return 'isolation:isolate';
    if (cs.mixBlendMode !== 'normal') return 'mix-blend-mode';
    if (cs.willChange !== 'auto' && /opacity|transform|filter/.test(cs.willChange)) return 'will-change ' + cs.willChange;
    if (/paint|layout|strict|content/.test(cs.contain)) return 'contain ' + cs.contain;
    if (cs.containerType !== 'normal' && cs.containerType !== '') return 'container-type ' + cs.containerType;
    return null;
  };
  const stackingReport = (el) => {
    const chain = []; for (let a = el; a; a = a.parentElement) { const why = stackingReason(a); if (why) chain.push({ el: a.id || a.localName, why }); }
    const cs = getComputedStyle(el); const parentFlex = el.parentElement && /flex|grid/.test(getComputedStyle(el.parentElement).display);
    const zIgnored = cs.zIndex !== 'auto' && cs.position === 'static' && !parentFlex;
    const own = stackingReason(el);
    const ctx = chain.find((c) => c.el !== (el.id || el.localName) || c !== chain[0]) || chain[0];
    return { zIgnored, ownContext: own, contexts: chain, boundary: (own ? chain[1] : chain[0]) || null };
  };
  // ================= helper 4: minimal reproduction =================
  const ddmin = (items, test) => {
    let n = 2; let cur = items.slice(); let calls = 0; const t = (x) => { calls++; return test(x); };
    if (!t(cur)) return { result: null, calls };
    while (cur.length >= 2) {
      const size = Math.ceil(cur.length / n); const parts = []; for (let i = 0; i < cur.length; i += size) parts.push(cur.slice(i, i + size));
      let reduced = false;
      for (const p of parts) if (t(p)) { cur = p; n = 2; reduced = true; break; }
      if (!reduced) for (let i = 0; i < parts.length; i++) { const comp = parts.filter((_, j) => j !== i).flat(); if (comp.length && t(comp)) { cur = comp; n = Math.max(n - 1, 2); reduced = true; break; } }
      if (!reduced) { if (n >= cur.length) break; n = Math.min(cur.length, n * 2); }
    }
    return { result: cur, calls };
  };
  // ================= helper 5: flex and grid =================
  const trackList = (el, axis = 'columns') => getComputedStyle(el)[axis === 'columns' ? 'gridTemplateColumns' : 'gridTemplateRows'].split(/\s+/).filter(Boolean).map(parseFloat);
  const flexReport = (c) => {
    const cs = getComputedStyle(c); const row = cs.flexDirection.startsWith('row'); const prop = row ? 'width' : 'height'; const items = [];
    for (const it of c.children) {
      const s = getComputedStyle(it); const actual = it.getBoundingClientRect()[prop];
      const save = it.style.cssText; it.style.cssText += `;flex:none;${prop}:min-content`; const minC = it.getBoundingClientRect()[prop]; it.style.cssText = save;
      items.push({ el: it.id || it.localName, basis: s.flexBasis, grow: +s.flexGrow, shrink: +s.flexShrink, actual: Math.round(actual * 10) / 10, minContent: Math.round(minC * 10) / 10, minAuto: s[row ? 'minWidth' : 'minHeight'] === 'auto', stuck: Math.abs(actual - minC) < 0.6 && s[row ? 'minWidth' : 'minHeight'] === 'auto' });
    }
    const total = items.reduce((a, i) => a + i.actual, 0); const space = c.getBoundingClientRect()[prop];
    return { axis: row ? 'row' : 'column', container: Math.round(space * 10) / 10, total: Math.round(total * 10) / 10, overflow: total - space > 0.5, items };
  };
  window.cascadeTrace = cascadeTrace; window.overflowCulprits = overflowCulprits; window.stackingReport = stackingReport; window.ddmin = ddmin; window.flexReport = flexReport; window.trackList = trackList; window.specificity = specificity;

  (async () => { try {
    const S = specificity;
    check('1 specificity: ids, classes plus pseudo-classes and attributes, types plus pseudo-elements; :where is 0; :is and :not take the largest argument',
      eq([S('#a .b'), S('div.a:hover'), S(':where(.a .b) p'), S(':is(#x, .y) p'), S(':not(.a)'), S('a[href]::before'), S('*')], [[1, 1, 0], [0, 2, 1], [0, 0, 1], [1, 0, 1], [0, 1, 0], [0, 1, 2], [0, 0, 0]]),
      [S('#a .b'), S('div.a:hover'), S(':where(.a .b) p'), S(':is(#x, .y) p'), S(':not(.a)'), S('a[href]::before'), S('*')]);
    const trace = async (css, html, prop, inline = '') => scene(`<style>${css}</style><div id="t" class="t a" style="${inline}">x</div>${html}`, async (root) => cascadeTrace(root, root.getElementById('t'), prop));
    let t = await trace('.t.a{color:blue}.t{color:green}', '', 'color');
    check('2 a more specific selector beats a later one, and the trace names the winner', t.winner.selector === '.t.a' && t.agrees === true && t.candidates.length === 2, t.candidates.map((c) => c.selector));
    t = await trace('.t{color:green}.a{color:blue}', '', 'color');
    check('3 equal specificity: the later rule wins', t.winner.selector === '.a' && t.agrees === true, t.winner.selector);
    t = await trace('#t{color:green}', '', 'color', 'color:red');
    check('4 an inline declaration beats an id selector, and an !important rule beats the inline one', t.winner.from === 'inline' && t.agrees === true && (await trace('.t{color:green!important}', '', 'color', 'color:red')).winner.selector === '.t', t.winner.from);
    t = await trace('@layer a,b;@layer b{.t{color:blue}}@layer a{#t{color:green}}', '', 'color');
    check('5 normal declarations: a later layer beats an earlier one whatever the specificity', t.winner.layerName === 'b' && t.agrees === true, t.winner.layerName);
    t = await trace('@layer a{.t{color:green}}.t{color:blue}', '', 'color');
    check('6 normal declarations: an unlayered rule beats every layer', t.winner.layerName === null && t.agrees === true, t.winner.layerName);
    t = await trace('@layer a,b;@layer b{.t{color:blue!important}}@layer a{.t{color:green!important}}', '', 'color');
    check('7 important declarations reverse the layer order: the earlier layer wins', t.winner.layerName === 'a' && t.agrees === true, t.winner.layerName);
    t = await trace('@layer a{.t{color:green!important}}.t{color:blue!important}', '', 'color');
    check('8 important declarations: a layered rule beats an unlayered one', t.winner.layerName === 'a' && t.agrees === true, t.winner.layerName);
    t = await trace('@layer a{.t{color:green!important}}', '', 'color', 'color:red!important');
    check('9 an inline !important declaration beats a layered important one', t.winner.from === 'inline' && t.agrees === true, t.winner.from);
    t = await trace('.t{color:green}@media (min-width:99999px){.t{color:blue}}@supports (nope: 1){.t{color:red}}', '', 'color');
    check('10 rules inside a non-matching @media or @supports are not candidates', t.candidates.length === 1 && t.winner.selector === '.t' && t.agrees === true, t.candidates.length);
    t = await trace('.t{margin:0}.t.a{margin-left:5px}', '', 'margin-left');
    check('11 a longhand queried through a shorthand: both declarations are candidates and the later more specific one wins', t.candidates.length === 2 && t.winner.value === '5px' && t.agrees === true, t.candidates.map((c) => c.value));
    await scene('<div id="t">x</div>', async (root) => {
      const sh = new CSSStyleSheet(); sh.replaceSync('#t{color:rgb(1,2,3)}'); root.adoptedStyleSheets = [sh];
      const r = cascadeTrace(root, root.getElementById('t'), 'color');
      check('12 a declaration from an adopted (constructed) stylesheet is invisible to the trace: no winner, but the computed value is set (the limit of in-page tracing)', r.winner === null && r.agrees === null && r.computed === 'rgb(1, 2, 3)', r.computed);
    });
    // ---- overflow ----
    await scene('<style>#box{width:300px;border:1px solid}</style><div id="box"><div id="wide" style="width:400px;height:10px"></div><div style="overflow:hidden"><div id="clipped" style="width:500px;height:10px"></div></div><p id="nowrap" style="white-space:nowrap">a very long line of text that will not wrap at all in a narrow box</p><div id="ok" style="width:100px;height:10px"></div></div>', async (root) => {
      const rep = overflowCulprits(root, root.getElementById('box'));
      check('13 the overflow finder lists boxes that cross the container edge, skips ones clipped by an ancestor and ones that fit, and gives hints', eq(rep.map((r) => r.el), ['nowrap', 'wide']) && rep[0].hints.some((h) => /white-space/.test(h)) && !rep[0].hints.some((h) => /fixed width/.test(h)) && rep[1].hints.some((h) => /fixed width/.test(h)), rep);
      check('14 the finder sorts by how far the box overflows', rep[0].by > rep[1].by, rep.map((r) => r.by));
    });
    // ---- stacking ----
    await scene('<div id="a" style="transform:translateZ(0)"><div id="b" style="position:relative;z-index:9999"><span id="c" style="z-index:5">x</span></div></div><div id="d" style="display:flex"><span id="e" style="z-index:2">y</span></div><div id="f" style="opacity:.5"><i id="g">z</i></div>', async (root) => {
      const r = stackingReport(root.getElementById('c'));
      check('15 z-index on a static box is reported as ignored, and the nearest stacking context above is named', r.zIgnored === true && r.boundary.el === 'b' && /z-index 9999/.test(r.boundary.why), r);
      check('16 a flex item honours z-index without position, and opacity or transform ancestors create contexts', stackingReport(root.getElementById('e')).zIgnored === false && stackingReport(root.getElementById('e')).ownContext === 'flex or grid item with z-index 2' && stackingReport(root.getElementById('g')).boundary.why === 'opacity 0.5' && stackingReport(root.getElementById('b')).contexts.map((c) => c.el).includes('a'), stackingReport(root.getElementById('b')).contexts);
    });
    await scene('<div style="position:relative;z-index:1;width:100px;height:100px"><div id="inner" style="position:absolute;inset:0;z-index:9999;background:red"></div></div><div id="over" style="position:absolute;left:0;top:0;width:100px;height:100px;z-index:2;background:blue"></div>', async (root) => {
      const top = root.elementsFromPoint(20, 20).map((e) => e.id).filter(Boolean);
      check('17 a z-index of 9999 inside a context with z-index 1 still loses to a sibling context at 2 (elementsFromPoint lists the hit order)', top[0] === 'over' && top.includes('inner') && top.indexOf('inner') > 0, top);
    });
    // ---- minimal reproduction ----
    const need = (a) => a.includes(3) && a.includes(11);
    const d1 = ddmin(Array.from({ length: 16 }, (_, i) => i), need);
    check('18 ddmin reduces 16 items to the two that are both needed, in fewer than 100 test calls', eq(d1.result, [3, 11]) && d1.calls < 100, d1);
    check('19 ddmin returns null when the full input does not reproduce', ddmin([1, 2, 3], () => false).result === null);
    const d2 = ddmin(Array.from({ length: 9 }, (_, i) => i), (a) => a.some((x) => x === 2 || x === 7));
    check('20 the result is 1-minimal: removing any element stops reproducing, down to a single element', d2.result.length === 1 && [2, 7].includes(d2.result[0]) && eq(ddmin([2, 5], (a) => a.includes(2)).result, [2]), d2.result);
    const rules = ['.row{display:flex}', '.row{width:200px}', '.item{padding:4px}', '.long{white-space:nowrap}', 'h2{color:red}', '.row{gap:4px}', '.long{background:#eee}', '.item{border:1px solid}'];
    const html = '<div class="row" id="row"><div class="item">a</div><div class="item long">word word word word word word word word word word word</div><div class="item">c</div></div>';
    const repro = (subset) => scene(html, async (root) => { const st = document.createElement('style'); st.textContent = subset.join('\n'); root.append(st); const r = root.getElementById('row'); return r.scrollWidth > r.clientWidth + 1; }, '', 600);
    const results = new Map(); const sets = [];
    // ddmin test must be synchronous, so precompute by running every subset the algorithm asks for in a first pass
    const cache = new Map(); const pending = []; const sync = (subset) => { const k = subset.join('|'); if (cache.has(k)) return cache.get(k); pending.push(subset); return false; };
    let out, rounds = 0; do { pending.length = 0; out = ddmin(rules, sync); rounds++; for (const p of [...pending]) cache.set(p.join('|'), await repro(p)); } while (pending.length && rounds < 60);
    check('21 on a real overflow bug, ddmin keeps the rules that cause it and drops the rest', out.result && out.result.includes('.long{white-space:nowrap}') && out.result.length <= 3 && out.result.length >= 2 && !out.result.includes('h2{color:red}'), out.result);
    // ---- flex and grid ----
    await scene('<div id="f" style="display:flex;width:300px"><div id="a" style="flex:0 0 200px">short</div><div id="b" style="flex:1 1 0">Unbreakable_word_that_is_long</div></div><div id="f2" style="display:flex;width:300px"><div id="a2" style="flex:0 0 200px">short</div><div id="b2" style="flex:1 1 0;min-width:0">Unbreakable_word_that_is_long</div><div id="f3" style="display:flex;width:300px"><div id="z" style="flex:none;min-width:0">word</div></div></div>', async (root) => {
      const r = flexReport(root.getElementById('f')); const r2 = flexReport(root.getElementById('f2'));
      check('22 the flex report flags an item stuck at its min-content width (min-width:auto), and not one with min-width:0', r.items[1].stuck === true && r.items[0].stuck === false && r2.items[1].stuck === false && r.axis === 'row' && flexReport(root.getElementById('f3')).items[0].stuck === false, [r.items, r2.items.map((i) => i.stuck)]);
      check('23 the report shows the total against the container', r.total > r.container && r.overflow === true && r2.overflow === false, [r.total, r.container, r2.total]);
    });
    await scene('<div id="g" style="display:grid;grid-template-columns:100px 1fr 2fr;gap:10px;width:600px"><i>a</i><i>b</i><i>c</i></div><div id="g2" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:10px;width:450px"><i>a</i></div>', async (root) => {
      check('24 trackList reads resolved grid tracks, including fr and auto-fill', eq(trackList(root.getElementById('g')), [100, 160, 320]) && eq(trackList(root.getElementById('g2')), [105, 105, 105, 105]), [trackList(root.getElementById('g')), trackList(root.getElementById('g2'))]);
    });
  } catch (e) { check('crash ' + e.name + ': ' + e.message, false); }
  document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`; })();
</script>
```

### 7.2 Outside the page: the protocol's view (`p1.py`)

```python
import json,time,io,base64
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
HTML="""<style>
@layer base,theme;
@layer base{ .t{color:green} }
@layer theme{ .t{color:purple} }
p{color:gray;margin:0}
.t{width:100px;font-family:"NoSuchFont",L52Local,sans-serif}
#x{color:red}
.t.a{color:blue}
.t{background:yellow!important}
.t:hover{outline:3px solid red}
@media (min-width:99999px){.t{color:orange}}
</style><div id=x class="t a" style="color:teal">Hello</div>
<div id=g style="display:grid;grid-template-columns:100px 1fr 2fr;gap:10px;width:600px"><i>a</i><i>b</i><i>c</i></div>"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=b.new_page(viewport={'width':800,'height':300}); pg.set_content(HTML)
    c=pg.context.new_cdp_session(pg); c.send('DOM.enable'); c.send('CSS.enable')
    doc=c.send('DOM.getDocument',{'depth':-1}); nid=c.send('DOM.querySelector',{'nodeId':doc['root']['nodeId'],'selector':'#x'})['nodeId']
    m=c.send('CSS.getMatchedStylesForNode',{'nodeId':nid})
    print('inline:',[ (q['name'],q['value']) for q in m['inlineStyle']['cssProperties']])
    print('matched rules in returned order:')
    for r in m['matchedCSSRules']:
        rule=r['rule']; sel=rule['selectorList']['text']; props=[(q['name'],q['value']+(' !important' if q.get('important') else '')) for q in rule['style']['cssProperties'] if q['name'] in('color','background-color','width','background')]
        print('  ',rule['origin'],sel,'layers=',[l['text'] for l in rule.get('layers',[])],'media=',[x['text'] for x in rule.get('media',[])],props)
    print('keys of a rule:',sorted(m['matchedCSSRules'][-1]['rule'].keys()))
    print('layers for node:',json.dumps(c.send('CSS.getLayersForNode',{'nodeId':nid}))[:300])
    comp={q['name']:q['value'] for q in c.send('CSS.getComputedStyleForNode',{'nodeId':nid})['computedStyle']}; print('computed color/bg/width:',comp['color'],comp['background-color'],comp['width'])
    print('platform fonts:',c.send('CSS.getPlatformFontsForNode',{'nodeId':nid})['fonts'])
    c.send('CSS.forcePseudoState',{'nodeId':nid,'forcedPseudoClasses':['hover']}); print('outline with forced :hover:',pg.evaluate("getComputedStyle(document.getElementById('x')).outlineStyle"))
    c.send('CSS.forcePseudoState',{'nodeId':nid,'forcedPseudoClasses':[]}); print('outline after clearing:',pg.evaluate("getComputedStyle(document.getElementById('x')).outlineStyle"))
    print('page-side color of #x:',pg.evaluate("getComputedStyle(document.getElementById('x')).color"))
    # grid overlay via screenshot diff
    gid=c.send('DOM.querySelector',{'nodeId':doc['root']['nodeId'],'selector':'#g'})['nodeId']
    def shot():
        r=c.send('Page.captureScreenshot',{'format':'png'}); return Image.open(io.BytesIO(base64.b64decode(r['data']))).convert('RGB')
    a=shot(); c.send('Overlay.enable'); 
    c.send('Overlay.setShowGridOverlays',{'gridNodeHighlightConfigs':[{'nodeId':gid,'gridHighlightConfig':{'showGridExtensionLines':True,'showPositiveLineNumbers':True,'showTrackSizes':True,'gridBorderColor':{'r':255,'g':0,'b':0,'a':1}}}]}); time.sleep(.3); a2=shot()
    d=ImageChops.difference(a,a2).getbbox(); print('grid overlay changed region (bbox):',d, ' track sizes from computed:',pg.evaluate("getComputedStyle(document.getElementById('g')).gridTemplateColumns"))
    b.close()
```

Output (trimmed to the facts used above):

```
inline: [('color', 'teal'), ('color', 'teal')]
user-agent div ...
user-agent address, blockquote, ... div ...
regular .t layers=['base']  [('color','green'), ('color','green')]
regular .t layers=['theme'] [('color','purple'), ('color','purple')]
regular .t                  [('width','100px'), ...]
regular .t                  [('background','yellow!important !important'), ('background-color','yellow !important !important')]
regular .t.a                [('color','blue'), ...]
regular #x                  [('color','red'), ...]
layers: base 0, theme 1, implicit outer layer 2
computed color/bg/width: rgb(0, 128, 128) rgb(255, 255, 0) 100px
platform fonts: [{'familyName': 'Liberation Sans', 'isCustomFont': False, 'glyphCount': 5}]
outline with forced :hover: solid   after clearing: none
grid overlay changed region (bbox): (8, 26, 616, 60); computed tracks: 100px 160px 320px
```

---

## 8. Real-world applications

1. A design-system upgrade changes a button colour: `cascadeTrace` finds the layer and specificity that lost.
2. A modal hides behind a header: `stackingReport` shows the header's `transform` created a context.
3. A mobile page scrolls sideways: `overflowCulprits` finds the `nowrap` badge or the `100vw` banner.
4. A flex table column refuses to shrink: `flexReport` shows the stuck item; fix with `min-width: 0`.
5. A bug report to a library maintainer: the reduced case from `ddmin`.

---

## 9. Alternatives and trade-offs

| Approach | Strength | Blind spot |
|---|---|---|
| DevTools panes | sees UA, adopted, animation; live edits | one element at a time, manual |
| Protocol (CSS domain) | scriptable, complete rule list | what, not why; format quirks |
| In-page helpers | run anywhere in the page, testable | cannot see UA or adopted sheets |
| Manual deletion | no tooling | slow, biased by guesses |
| `ddmin` | mechanical, finds minimal | needs a deterministic test |
| Logging in the code | none | CSS has no execution trace |

---

## 10. Common mistakes and misconceptions

1. Raising specificity or adding `!important` before reading the trace (it can make the layer problem worse).
2. Assuming `!important` always wins the same way inside layers (it reverses).
3. Debugging a stacking bug by raising `z-index`.
4. Searching for overflow in the element with the scrollbar rather than the widest descendant.
5. Forgetting `min-width: 0` on a flex item holding long content.
6. Trusting a trace that found no winner (adopted sheets, UA, animations).
7. Testing in a state you did not freeze (hover, theme, data).
8. Reducing by guesswork and stopping early (not one-minimal).
9. Reading the protocol's list as one entry per declaration (duplicates).

---

## 11. Debugging techniques

- `getComputedStyle` first: it is the ground truth for "what".
- Matched rules and layers (protocol or panes) for "which".
- `elementsFromPoint` for "what is on top".
- Force `:hover` or `:focus` instead of trying to hold the mouse still.
- Toggle declarations in the Styles pane to test a hypothesis without editing code.
- Disable rules by halves (manual bisection) before writing a reducer.
- Save the reduced case next to the component.

---

## 12. Best practices

1. Write the disagreement before you touch anything.
2. Prefer a measurement to a guess at every step.
3. Change one thing at a time; revert what did not help.
4. Reduce to one-minimal, then fix, then keep the reduced case as a test.
5. Record the cause, not only the fix.
6. Know the blind spot of the tool in your hand.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in Chrome 153.

**E1.** Which wins: `@layer a{.t{color:green!important}}` or an unlayered `.t{color:blue!important}`?
<details markdown="1"><summary>Answer</summary>The layered one (check 8).</details>

**E2.** Two layers `a, b`, both important on the same element: which wins?
<details markdown="1"><summary>Answer</summary>The earlier layer, `a` (check 7).</details>

**E3.** A rule is inside `@media (min-width: 99999px)`. Is it in the matched list or the trace?
<details markdown="1"><summary>Answer</summary>No (check 10; the protocol list also omitted it).</details>

**E4.** A `z-index: 9999` child in a context at 1 against a sibling context at 2: who is on top?
<details markdown="1"><summary>Answer</summary>The sibling context (check 17).</details>

**E5.** Which has `min-width: auto` in Chrome's computed style: a block `div` or a flex item?
<details markdown="1"><summary>Answer</summary>The flex item; the block reports `0px`.</details>

**E6.** `ddmin` on 16 items needing items 3 and 11: result and calls?
<details markdown="1"><summary>Answer</summary>`[3, 11]` in 49 calls (check 18).</details>

**E7.** Resolved tracks of `100px 1fr 2fr` with gap 10 px in 600 px?
<details markdown="1"><summary>Answer</summary>100, 160, 320 (check 24).</details>

**E8.** How do you ask Chrome which font actually rendered some text?
<details markdown="1"><summary>Answer</summary>`CSS.getPlatformFontsForNode` ; in `p1.py` it returned `Liberation Sans`.</details>

**E9 (project; you run it).** Take a real "my style does not apply" bug from your codebase. Write the one-sentence disagreement, run `cascadeTrace`, state the cause, reduce it, and keep the reduced case. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. What are the seven steps of the loop?
2. What is the order of precedence for normal and for important declarations with layers?
3. What does the protocol's matched-rule list contain, and what does it leave out?
4. Which kinds of stylesheet can the in-page tracer not see?
5. What makes a reproduction minimal?
6. Why does `z-index: 9999` lose, and how do you prove it?
7. What does "stuck" mean in the flex report?
8. What is unexplained in this lesson?

---

## 15. Interview preparation

1. *How do you debug a style that does not apply?* Ask for the computed value and the winning rule; layers, importance, specificity, order.
2. *How does `!important` interact with `@layer`?* It reverses the layer order and a layered important beats an unlayered one.
3. *A `z-index` has no effect. What do you check?* Position or flex/grid item, then the stacking context chain.
4. *How do you find what causes horizontal scroll?* The widest descendant by box and by content, minus clipped ones.
5. *What is a minimal reproduction and how do you get one?* One-minimal; manual or delta debugging.
6. *What can DevTools see that an in-page script cannot?* User-agent rules, adopted sheets, animations, forced states.

---

## 16. Key takeaways

- A CSS bug is a mismatch between your model and the computed one; find the first disagreement.
- Ask the browser (computed, matched, geometry, fonts) before guessing.
- With layers, important declarations reverse the order, and an unlayered important is the weakest.
- A `z-index` is only compared inside one stacking context.
- A flex item with `min-width: auto` cannot shrink below its content: look for "stuck".
- Reduce until every remaining piece matters; keep the reduced case.
- Know each tool's blind spot; in-page tracing cannot see adopted or user-agent styles.
- Unexplained: duplicate protocol entries and the value text of important declarations.

---

## 17. References

- Chrome DevTools: [Find invalid, overridden, inactive, and other CSS](https://developer.chrome.com/docs/devtools/css/issues), [CSS features reference](https://developer.chrome.com/docs/devtools/css/reference), [CSS Grid tooling](https://developer.chrome.com/blog/css-grid-tooling/).
- Protocol: [CSS domain definition (`CSS.pdl`)](https://chromium.googlesource.com/devtools/devtools-frontend/+/HEAD/node_modules/devtools-protocol/pdl/domains/CSS.pdl).
- Test-case reduction: [WebKit: Test case reduction](https://webkit.org/?p=4157), [Servo book: Minimal reproducible test cases](https://book.servo.org/contributing/guides/minimal-reproducible-test-cases.html), [Mozilla QA: Minimal test cases](https://wiki.mozilla.org/QA/Minimal_Test_Cases), [Bisect a CSS problem](https://flaviocopes.com/courses/css/bisect-a-css-problem/).
- In this course: [Lesson 02](02_cascade_and_inheritance.md), [Lesson 03](03_specificity_and_importance.md), [Lesson 13](13_overflow_replaced_containing_blocks.md), [Lesson 20](20_stacking_contexts.md), [Lesson 22](22_flexbox_model.md), [Lesson 47](47_parsing_dom_cssom_style.md), [Lesson 49](49_rendering_in_devtools.md), [Lesson 51](51_rendering_performance.md).

*Say `next` for Review R07 — Internals, Performance, Debugging.*
