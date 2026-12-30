---
layout: default
title: "Lesson 47 — From Bytes to Pixels: Parsing, DOM, CSSOM, Style Calc"
---
# Lesson 47 — From Bytes to Pixels: Parsing, DOM, CSSOM, Style Calc

> Module 18 — Browser rendering and CSS internals · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 46](46_a11y_structure_audits.md) · Next: Lesson 48 — Layout, Paint, Compositing *(say `next`)*

**Prerequisites:** [Lesson 04](04_value_processing.md) (declared to computed values; required). Builds on [Lesson 12](12_flow_and_formatting_contexts.md) (`display: none` has no box), [Lesson 34](34_custom_properties.md) (custom properties) and [Lesson 07](07_modern_selectors_and_strategy.md) (`:has()`).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-26, using Playwright. Two kinds of evidence are kept apart. **In the page:** the playground in section 7 is one page with a self-checking script; it passes 28/28 and was mutation-tested with 30 deliberate breakages, each of which fails at least one check. It can check *values and behaviour* (what the parser built, what the CSSOM stores, what `getComputedStyle` returns). **Outside the page:** timings, load order and encodings need a server and a clock, so they come from three scripts (section 7) run by me; they are measurements on one machine and are not repeatable to the digit. **Things that went wrong:** the first playground run was 25/28. Check 16 compared a list that included the scene's own `<style>`; check 20 expected 180px where the border-box width is 200px; check 22 removed its element before the transition events fired. All three were mistakes in my checks, not in the browser. Two mutations were equivalent at first (`color:var(--nope)` also inherited red from the parent, and the audit's custom-property skip could not fail on `--x:1`); I changed the test so both fail. Finally, **the `UpdateLayoutTree` trace event's `elementCount` turned out not to be a reliable measure of work** (an inherited colour change on the root reports 1 element; `:has()` on an ancestor reports 1) and I stopped using it as evidence; section 4.7 says what I used instead.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L02/L03)* In what order does the cascade compare origin, importance, specificity and source order?
2. *(L02)* Which properties inherit by default, and which of `color` and `margin` is one?
3. *(L12)* Does an element with `display: none` have a box?
4. *(L34)* What does `var(--x)` do when `--x` is not defined and there is no fallback?
5. *(L07)* What does `:has()` select by?
6. *(L46)* Does an element hidden with `display: none` appear in the accessibility tree?

(Answers: 1. importance and origin first, then specificity, then source order · 2. `color` inherits, `margin` does not · 3. no · 4. the declaration is invalid at computed-value time and behaves as `unset` · 5. by what it contains or what follows it (a relative selector) · 6. no.)

---

## 1. Learning objectives

After this lesson you can:

1. Draw the path from bytes to computed style: decode, tokenise, parse, build the DOM and the CSSOM, match, cascade, inherit, compute.
2. Say which of the HTML parser's repairs happen in markup but not through the DOM API (`<p>` closing, implied `<tbody>`, foster parenting), and prove it.
3. Explain what the CSSOM stores (normalised values, rule objects) and how it diverges from the stylesheet text.
4. Predict which stylesheet parse errors drop a declaration, a rule, or nothing (`:is()`).
5. Tell computed values from resolved values and say when `getComputedStyle` forces work.
6. Say what blocks the parser, scripts, first paint and the load event, for each way of attaching CSS.
7. Say how a stylesheet's encoding is chosen, and why a UTF-8 file can show `Ã©`.
8. Reason about **style invalidation**: which changes touch one element and which touch tens of thousands, using measured timings, and run a loss audit with `cssLossReport()`.

---

## 2. Context and motivation

You have written CSS for 46 lessons as if it were a set of rules the browser reads once. It is a pipeline that runs again and again, and four everyday questions are pipeline questions:

- "Why does my page flash unstyled, or wait blank?" (what blocks what)
- "Why do I see `Ã©` in my content?" (decoding)
- "Why is toggling one class on `<html>` slow, and the same class on a leaf instant?" (invalidation)
- "Why was my rule silently ignored?" (error recovery in the parser)

This lesson covers the front half of the pipeline, up to computed style. Layout, paint and compositing are Lesson 48; performance rules of thumb are Lesson 49.

---

## 3. Conceptual explanation (mental model)

**Two languages, two trees, one join.** HTML text is parsed into a **DOM** tree; CSS text is parsed into **CSSOM** rule lists. Neither knows about the other. *Style calculation* is the join: for each element, find the rules that match, run the cascade, resolve inheritance, and produce a **computed style**. Everything after (layout, paint) reads computed styles and never reads the CSS text again.

**Parsers repair; APIs do not.** Both parsers are built to turn *any* byte sequence into a tree. The HTML parser re-arranges tags to satisfy content rules; the CSS parser drops the bad piece and carries on. The DOM and CSSOM APIs (`appendChild`, `insertRule`) do none of that: they either do what you ask or throw.

**Recalculation is lazy and scoped.** Writing a class or a style does not recompute anything. It marks something dirty; the browser recomputes when it needs an answer (a frame, or a script reading layout or computed style). How much is recomputed depends on **what the changed attribute could affect** according to the selectors in the loaded stylesheets, not on how much changed visually. That is the whole invalidation story, and the measurements in 4.7 show it in milliseconds.

---

## 4. Technical explanation

### 4.1 The pipeline

```
bytes ─decode→ characters ─tokenise→ tokens ─parse→ DOM (HTML) / CSSOM rules (CSS)
                                                         │
          DOM + CSSOM ─match→ ─cascade→ ─inherit→ ─compute→ computed style per element
                                                         │
                                          (Lesson 48: layout → paint → composite)
```

RenderingNG's architecture post names the same stage order after the parse: its list has *Animate*, then *Style* ("apply CSS to the DOM, and create computed styles"), then *Layout*, *Pre-paint*, *Paint*, *Commit*, *Layerize*, *Raster*. The BlinkNG post says the cascade is conceptually strictly before generating the layout tree and that the two used to be interleaved until a project split them (both Reported, section 4.9).

### 4.2 HTML parsing: repairs exist in markup, not in the DOM API (checks 1–7)

| Markup | What the parser builds | Check |
|---|---|---|
| `<p>a<div>b</div>` | `<p>a</p><div>b</div>` (siblings): the `<div>` start tag closes the open `<p>` | 1 |
| `<table><tr><td>x` | a `<tbody>` is inserted between `<table>` and `<tr>` | 2 |
| `<table>text<tr>…` | the text is moved in front of the table (foster parenting) | 3 |
| `</p>` | an empty `<p></p>` | 4 |
| `<DIV CLASS=X id=a id=b>` | names lowercased, values kept, the first duplicate attribute wins | 5 |
| `<foo>` and `<foo-bar>` | `HTMLUnknownElement` and `HTMLElement`, same from script and parser | 6 |
| `p.append(div)` through the DOM | stays `<p><div></div></p>`: **no repair** | 7 |

The consequence: `innerHTML` is a *re-parse*, so `el.innerHTML = el.outerHTML`-style round trips can change a tree that script built by hand. And a CSS selector like `p > div` can match in a hand-built tree and never match in a parsed one.

### 4.3 CSS parsing and the CSSOM (checks 8–14)

- **Error recovery** (check 8): a bad declaration is dropped (`color red`, `width:10xp`); the rest of the rule survives. A bad selector (`c:nope`) drops the whole rule. Later rules still parse.
- **Forgiving lists** (check 9): `:is(:nope, .x)` and `:where(…)` keep the rule and ignore the invalid argument; a plain list `.a, :nope` drops the whole rule.
- **The CSSOM stores values, not your text** (checks 10, 11): `#FFF` is stored as `rgb(255, 255, 255)`, four equal margins as `1px`, keywords lowercased, `calc(1px + 2px)` as `calc(3px)`. Four longhand writes read back as the shorthand.
- **`insertRule` throws** (check 12): `SyntaxError` for invalid text, `IndexSizeError` for a bad index, `HierarchyRequestError` for `@import` after a style rule.
- **Nesting** (check 13) is a child rule inside the parent rule.
- **Text and CSSOM diverge** (check 14): `insertRule` changes the rules but not the `<style>` element's `textContent`; assigning `textContent` builds a new sheet and detaches the old one. A tool that reads `textContent` sees a different stylesheet from the one in use.

### 4.4 Rules to computed style (checks 15–23)

- **Order is DOM order of sheets and rule order inside them** (checks 15, 16): the same rule loses before and wins after another of equal specificity; moving a `<style>` flips the winner.
- **`sheet.disabled`** removes a sheet from the cascade and back (check 17).
- **Inheritance** (check 18): `color` and an unregistered custom property reach the child; `margin` does not; a *registered* custom property with `inherits: false` does not.
- **Invalid at computed-value time** (check 19): `color: var(--nope)` becomes `unset`, so it inherits; `width: var(--nope)` becomes the initial value `auto`.
- **Computed versus resolved** (check 20): `getComputedStyle` returns *resolved* values: for an element with a box, `width: auto` becomes pixels (200px here, because of `border-box`), a padding percentage becomes pixels, auto margins on a block are `0px`. Under `display: none` there is no box, so `width` stays `auto` while `color` still resolves (checks 20, 23).
- **The object is live** (check 21).
- **Batching** (check 22): two colour writes with no read in between start one transition; a computed-style read between them forces style and starts two. This is the visible face of lazy recalculation: **reads can force work**.

### 4.5 What blocks what (outside the page, local server, CSS delayed 800 ms)

| Case | DCL | Load | First paint | Script |
|---|---|---|---|---|
| script after slow `<link>` | 847 | 847 | 868 | ran at 846; `getComputedStyle` saw red |
| no script, slow `<link>` | 34 | 830 | 840 | n/a |
| script before the `<link>` | 38 | 837 | 860 | ran at 33 |
| `async` script after slow `<link>` | 30 | 830 | 840 | ran at 34, not blocked |
| `defer` script after slow `<link>` | 835 | 840 | 844 | ran at 834 |
| `media=print` `<link>` | 27 | 830 | 40 | colour stays black |
| `media=(min-width:100000px)` `<link>` | 25 | 829 | 36 | colour stays black |
| `<link>` late in the body after a 3000px spacer | 827 | 828 | 44 | colour red |

Milliseconds from navigation start. What this shows: a **classic script** waits for earlier pending stylesheets so that it sees styled layout (the script read red). **Rendering** (first paint) waits for a matching stylesheet in the head but not for a non-matching `media`. **`DOMContentLoaded`** was delayed by the classic script and by `defer`, not by the plain link. The **load event** waited for even the non-matching `media` links (about 830). **Not explained:** for the link late in the body, DOMContentLoaded waited (827) but first paint did not (44); the Chromium intent to ship parser-blocking body stylesheets (Reported) is consistent with the parser pausing, but I did not measure why paint went ahead.

### 4.6 Encoding: how the stylesheet text is chosen (outside the page)

CSS Syntax Level 3 (Reported): a byte-order mark wins; otherwise the *fallback* encoding comes from the HTTP `charset` label, else an `@charset` rule, else the referring document's encoding, else UTF-8. Measured with `p::before { content: "é" }` saved as UTF-8 (`c3 a9`):

| Document | CSS bytes / headers | Resulting `content` |
|---|---|---|
| UTF-8 | no charset | é |
| windows-1252 | same bytes, no charset | `Ã©` |
| windows-1252 | `@charset "utf-8";` first | é |
| windows-1252 | HTTP `charset=utf-8` | é |
| windows-1252 | UTF-8 BOM | é |
| UTF-8 | `@charset "windows-1252";` | `Ã©` |
| UTF-8 | HTTP `charset=windows-1252` + `@charset "utf-8"` | `Ã©` (HTTP wins) |
| UTF-8 | HTTP `charset=utf-8` + `@charset "windows-1252"` | é (HTTP wins) |
| windows-1252 | `@charset "utf-8";` after a leading space | `Ã©` (not honoured) |

This matches the order in the specification, including that the `@charset` must be the very first bytes. The practical rule: serve CSS as UTF-8 and declare it in the HTTP header; the BOM and `@charset` are fallbacks.

### 4.7 Style invalidation, measured (outside the page)

**Method.** The DOM has 10,000 `.b` divs (each with a span), 10,000 `p` and 10,000 `display:none` `i` elements, about 30,000 visible elements. Each scenario runs 21 times, the first run is discarded, the median is reported. The timer wraps the change *and* `document.body.offsetHeight` (a full style and layout flush) inside the page with `performance.now()`. `getComputedStyle(document.body).color` does **not** flush a dirty subtree (about 0.1 ms), so it is not a valid stopper. Chrome's trace `elementCount` was tried and rejected (see the header).

| Change | Median (ms) |
|---|---|
| toggle `.on` on one `.b` (leaf) | 0.10 |
| class on root, rule `.a .b` (10,000 match) | 30.1 |
| class on root, rule `.a .nomatch` | 1.55 |
| class on root, rule `.a *` | 33.75 |
| inherited `color` set inline on the root | 18.5 |
| custom property on root, used nowhere | 20.7 |
| custom property on root, used by every `.b` | 37.4 |
| custom property on root, used by one element | 16.25 |
| `html` font-size, `.b` padding in rem (includes layout) | 119 |
| `#r:has(.c)`, toggle `.c` on a leaf | 21.55 |
| `.b:has(.c)`, toggle `.c` on a leaf | 0.20 |
| sibling rule `.on + .b` | 0.50 |
| `[data-x]` toggle | 0.10 |
| `[class*=zz]` toggle | 0.20 |
| class on the parent of 10,000 `display:none` | 0.00 |
| `#r.k .b` | 22.45 |
| `insertRule`/`deleteRule`, nothing matches (sheet has `*`) | 3.8 |
| `insertRule`/`deleteRule`, nothing matches (no `*`) | 5.1 |
| new `<style>` matching nothing | 5.7 |

What to take from it (measured on one machine, to the order of magnitude, not the digit):

1. **Cost follows the selector, not the change.** The same class on the root costs 1.55 ms when no selector can use it as an ancestor of anything, and about 30 ms when `.a .b` makes 10,000 elements candidates. `.a *` costs about the same as `.a .b`.
2. **Inherited properties and custom properties on a high ancestor are not free**: about 17–20 ms even when nothing reads the variable (the subtree still has to be revisited), and more (37 ms) when 10,000 elements use it. A change to a leaf is about 0.1 ms.
3. **`:has()` on a broad ancestor** was 21.55 ms for a leaf toggle; scoped to `.b:has(.c)` it was 0.2 ms. The cost followed the subject's breadth.
4. **Rem-based sizes make a root font-size change a layout event** (119 ms here, including layout).
5. **`display:none` subtrees were free** (0.00 ms for 10,000 hidden elements under a changed parent).
6. Adding or removing a rule or a sheet had a small, constant cost here (3.8–5.7 ms). A Chromium commit message (Reported) says class selectors store no invalidation sets, so adding or removing a sheet self-invalidates every element that has a class attribute, mitigated by a Bloom filter; I did not reproduce that mechanism, and my trace counts for `insertRule` conflicted with my timings (1,505 elements with a `*` rule, 0 without). **Unresolved.**

Reported design (Chromium style-invalidation documents, section 4.9): features found in selectors are collected into *invalidation sets*: when a class, id or attribute changes, only the sets for that name are scheduled, so a rule `.a .b` marks descendants with class `b`, and `.a .nomatch` marks none. That is consistent with items 1 and 3 above; **when I wrote this lesson it was an explanation I had not observed directly.** *Update from [Lesson 49](49_rendering_in_devtools.md) (2026-11-26):* a trace with invalidation tracking and selector stats enabled does show it in Chrome 153 (section 4.3 there): a class change schedules an invalidation for that class name, only the elements its rules can reach are recalculated (reason "Related style rule"), and a rule that matches nothing recalculates 0 elements. The `insertRule` timing in item 6 is still unexplained.

### 4.8 The audit: `cssLossReport(css)` (checks 24–28)

The report lists, for flat rules and rules inside `@media`, `@supports`, `@layer`, `@container` and `@scope`, every *rule* the parser dropped and every *declaration* it dropped, by re-parsing with `CSSStyleSheet.replaceSync` and comparing. Keyed by name, it finds `colour: red` and `width: 10xp` (check 25), an invalid selector and an invalid plain list but not `:is(:nope)` (check 26), declarations inside `@media` (check 27), and it does not misreport nested blocks (check 28). **What it cannot see:** at-rules other than the listed groupings (`@font-face`, `@keyframes`, `@property`), declarations inside nested rules, and a value that parses but is wrong.

### 4.9 Support (Reported, retrieved 2026-11-26)

| Statement | Source |
|---|---|
| Encoding determination order (BOM, HTTP, `@charset`, environment, UTF-8) | CSS Syntax Module Level 3 and www-style archive messages |
| `@charset` is parsed from an exact byte pattern; otherwise a normal at-rule | MDN `@charset` |
| Scripts block on pending parser-inserted stylesheets; blocking rendering is quality of implementation | HTML spec discussion on the WHATWG list (2012) |
| Chromium blocks the parser on matching stylesheets, including in the body; `media=print` does not block | Chromium intent to ship (blink-dev) |
| `blocking="render"` makes a link or script render-blocking | WHATWG HTML issue 7131 |
| Style invalidation sets; sibling invalidation sets | Chromium code reviews and design notes |
| Pipeline stage names and order | Chrome for Developers: RenderingNG architecture, BlinkNG |
| Firefox and Safari behaviour | **Not researched, not measured** |

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| HTML tree repairs, DOM API does not repair | Standard behaviour | measured in the page (1–7) |
| CSS error recovery, forgiving `:is()`, normalised CSSOM values, `insertRule` errors | Standard behaviour | measured (8–14) |
| Cascade order, `disabled`, inheritance, `unset` on invalid, resolved values | Standard behaviour | measured (15–23) |
| Batched writes, forced style on read | Implementation behaviour (transition start observed) | measured (22) |
| Blocking table | Implementation behaviour, Chrome 153 | **outside the page**, one run each |
| Encoding matrix | Standard behaviour, Chrome-measured | **outside the page** |
| Invalidation timings | Implementation behaviour | **outside the page**, medians of 20 runs, one machine |
| Invalidation-set mechanism | **Reported**, then observed in Lesson 49 (trace) | Chromium design notes; Lesson 49 `t3.py` |
| `insertRule` invalidation scope | **Unresolved** | trace counts and timings disagree |
| Late-body link: DCL waits, paint does not | **Measured, unexplained** | |
| Preload scanner, selector matching right-to-left, parallel style, Firefox, Safari | **Not measured** | |

---

## 5. Syntax and examples

```html
<!-- Declare and serve UTF-8; keep @charset first if used -->
<meta charset="utf-8">
<link rel="stylesheet" href="/app.css">             <!-- render-blocking, script-blocking -->
<link rel="stylesheet" href="/print.css" media="print"> <!-- does not block first paint -->
<script src="/app.js" defer></script>               <!-- runs after parsing; waits for sheets (measured) -->
```

```js
// Read the CSSOM; do not trust textContent
const sheet = document.querySelector('style').sheet;
sheet.insertRule('.t { color: blue }', sheet.cssRules.length);   // can throw SyntaxError
// Find what the parser dropped
cssLossReport(cssText).droppedDeclarations;
// Reads that force style: getComputedStyle(el).prop, el.offsetHeight, el.getBoundingClientRect()
```

```css
/* Scoped invalidation: prefer the narrow subject */
.card:has(.badge) { }   /* cheap: checks cards          */
:root:has(.badge) { }   /* measured: ~100x slower on a leaf toggle here */
```

---

## 6. Step-by-step behavior: `el.classList.add('on')` on a leaf, then a read

1. The class attribute changes; the element is marked *style-dirty*. No style is recomputed yet.
2. Script continues. Nothing visible changed.
3. Script reads `el.offsetHeight`. Style must be current, so the browser recomputes the style of the elements the invalidation marked (here: the leaf; 0.10 ms).
4. Layout runs for what changed (Lesson 48).
5. At the next frame, paint and compositing run if anything visual changed.

The same steps with the class on `<html>` and a rule `.a .b` mark 10,000 elements at step 1, so step 3 takes about 30 ms. A write-read-write-read loop pays that each time; batching writes and then reading once pays it once (check 22 shows the effect on transitions).

---

## 7. Visual demonstration: the playground and the outside-the-page probes

Save as `playground.html` and open it. Section 7.1 is the self-checking page (28 checks). Check 22 depends on frames being produced, so it needs a visible tab.

### 7.1 Playground

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L47 bytes to computed style playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  *, *::before, *::after { box-sizing: border-box; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: HTML and CSS text go in; the DOM, the CSSOM and computed style come out. Scenes live in shadow roots.</p>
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
  const frames = (n = 2) => new Promise((res) => { const go = (k) => (k ? requestAnimationFrame(() => go(k - 1)) : res()); go(n); });
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:600px;font:16px Arial'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); if (out && out.then) return out.finally(() => host.remove()); host.remove(); return out;
  };
  const parseFrag = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };
  const names = (el) => [...el.childNodes].map((n) => (n.nodeType === 3 ? `#${n.data}` : n.tagName));
  const parseCss = (css) => { const s = new CSSStyleSheet(); s.replaceSync(css); return s; };
  const errName = (fn) => { try { fn(); return 'no error'; } catch (e) { return e.name; } };

  // ---- audit: what did the CSS parser drop? (flat rules and one level of grouping at-rules) ----
  const splitTop = (text, sep) => {
    const out = []; let depth = 0, q = null, cur = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { cur += c; if (c === '\\') cur += text[++i] ?? ''; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if ('([{'.includes(c)) depth++; if (')]}'.includes(c)) depth--;
      if (c === sep && depth === 0) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur); return out;
  };
  const blocks = (text) => {
    text = text.replace(/\/\*[\s\S]*?\*\//g, ''); const out = []; let i = 0;
    while (i < text.length) {
      let j = i, depth = 0, q = null, open = -1;
      for (; j < text.length; j++) {
        const c = text[j];
        if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
        if (c === '"' || c === "'") q = c; else if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
        else if (c === ';' && depth === 0) break; else if (c === '{' && depth === 0) { open = j; break; }
      }
      if (open < 0) { i = j + 1; continue; }
      let d = 1, k = open + 1, q2 = null;
      for (; k < text.length && d; k++) {
        const c = text[k];
        if (q2) { if (c === '\\') k++; else if (c === q2) q2 = null; continue; }
        if (c === '"' || c === "'") q2 = c; else if (c === '{') d++; else if (c === '}') d--;
      }
      out.push({ prelude: text.slice(i, open).trim(), body: text.slice(open + 1, k - 1) }); i = k;
    }
    return out;
  };
  const cssLossReport = (css) => {
    const rep = { rules: 0, droppedRules: [], droppedDeclarations: [] };
    const visit = (list) => {
      for (const { prelude, body } of list) {
        if (/^@(media|supports|layer|container|scope)\b/i.test(prelude)) { visit(blocks(body)); continue; }
        if (prelude.startsWith('@')) continue; // @font-face, @keyframes, @property: not checked
        rep.rules++;
        const r = parseCss(`${prelude}{${body}}`).cssRules[0];
        if (!r) { rep.droppedRules.push(prelude); continue; }
        const nested = body.includes('{');
        for (const d of splitTop(body.replace(/\{[^{}]*\}/g, ''), ';')) {
          const m = d.match(/^\s*([-\w]+)\s*:\s*([\s\S]*?)\s*$/);
          if (!m) { if (d.trim() && !nested) rep.droppedDeclarations.push({ rule: prelude, declaration: d.trim() }); continue; }
          const [, prop, val] = m;
          if (prop.startsWith('--')) continue;
          if (r.style.getPropertyValue(prop) === '') rep.droppedDeclarations.push({ rule: prelude, declaration: `${prop}: ${val}` });
        }
      }
    };
    visit(blocks(css)); return rep;
  };
  window.cssLossReport = cssLossReport;

  (async () => { try {
    // ---- 1 HTML text -> DOM: the parser repairs; the DOM API does not ----
    check('1 a <div> start tag closes an open <p>: "<p>a<div>b</div>" gives P and DIV as siblings, and innerHTML shows "<p>a</p><div>b</div>"',
      eq(names(parseFrag('<p>a<div>b</div>')), ['P', 'DIV']) && parseFrag('<p>a<div>b</div>').innerHTML === '<p>a</p><div>b</div>', names(parseFrag('<p>a<div>b</div>')));
    const tb = parseFrag('<table><tr><td>x</td></tr></table>').firstElementChild;
    check('2 a <tr> with no <tbody> gets one inserted: the table\'s first child is TBODY', tb.firstElementChild.tagName === 'TBODY' && tb.firstElementChild.firstElementChild.tagName === 'TR', tb.innerHTML);
    check('3 text inside a <table> is moved in front of it (foster parenting): childNodes #text then TABLE', eq(names(parseFrag('<table>text<tr><td>x</td></tr></table>')), ['#text', 'TABLE']), names(parseFrag('<table>text<tr><td>x</td></tr></table>')));
    check('4 a stray "</p>" creates an empty paragraph', parseFrag('</p>').innerHTML === '<p></p>');
    const at = parseFrag('<DIV CLASS=X id=a id=b ID=c>t</DIV>').firstElementChild;
    check('5 tag and attribute names are lowercased, attribute values are not, and the first duplicate attribute wins', at.localName === 'div' && at.className === 'X' && at.id === 'a' && at.attributes.length === 2, [at.localName, at.className, at.id, at.attributes.length]);
    const un = [document.createElement('foo'), document.createElement('foo-bar'), parseFrag('<foo></foo><foo-bar></foo-bar>').children[0], parseFrag('<foo></foo><foo-bar></foo-bar>').children[1]].map((e) => e.constructor.name);
    check('6 a name with a hyphen is an HTMLElement; one without is HTMLUnknownElement, whether created by script or by the parser', eq(un, ['HTMLUnknownElement', 'HTMLElement', 'HTMLUnknownElement', 'HTMLElement']), un);
    const p = document.createElement('p'), dv = document.createElement('div'); p.append(dv);
    check('7 the DOM API does not repair: appending a <div> into a <p> keeps it inside the <p>', p.firstElementChild === dv && p.outerHTML === '<p><div></div></p>', p.outerHTML);

    // ---- 2 CSS text -> CSSOM ----
    const s1 = parseCss('a{color:red} b{color red} c:nope{color:blue} d{width:10xp;color:green}');
    const sel = [...s1.cssRules].map((r) => r.selectorText), nProps = [...s1.cssRules].map((r) => r.style.length);
    check('8 error recovery: a bad declaration is dropped, a bad selector drops the whole rule, and later rules still parse', eq(sel, ['a', 'b', 'd']) && eq(nProps, [1, 0, 1]) && s1.cssRules[2].style.color === 'green', [sel, nProps]);
    const s2 = parseCss(':is(:nope, .x){color:red} .a, :nope{color:red} :where(.y, :nope){color:red}');
    check('9 :is() and :where() forgive an invalid argument and keep the rule; an invalid selector in a plain list drops the whole rule', s2.cssRules.length === 2 && [...s2.cssRules].every((r) => /^:(is|where)/.test(r.selectorText)), [...s2.cssRules].map((r) => r.selectorText));
    const s3 = parseCss('a{color:#FFF;margin:1px 1px 1px 1px;width:calc(1px + 2px);background:RED}');
    check('10 the CSSOM stores normalised values, not your text: #FFF becomes rgb(255, 255, 255), four equal margins become one, calc folds, keywords are lowercased',
      s3.cssRules[0].style.cssText === 'color: rgb(255, 255, 255); margin: 1px; width: calc(3px); background: red;', s3.cssRules[0].style.cssText);
    const st = document.createElement('div').style; st.marginTop = '1px'; st.marginRight = '2px'; st.marginBottom = '1px'; st.marginLeft = '2px';
    check('11 setting four longhands reads back as the shorthand: margin is "1px 2px"', st.margin === '1px 2px' && st.cssText === 'margin: 1px 2px;', st.cssText);
    const sheetEl = scene('', '<style id=s>.t{color:red}</style><p id=p class=t>x</p>', (r, g) => g('s').sheet);
    const ex = [errName(() => sheetEl.insertRule('???', 0)), errName(() => sheetEl.insertRule('.t{color:red}', 99)), errName(() => sheetEl.insertRule('@import url(x.css);', 1))];
    check('12 insertRule throws SyntaxError for invalid text, IndexSizeError for a bad index and HierarchyRequestError for @import after a style rule', eq(ex, ['SyntaxError', 'IndexSizeError', 'HierarchyRequestError']), ex);
    const nest = parseCss('.a{color:red;.b{color:blue}}').cssRules[0];
    check('13 native nesting is a child rule: the .a rule has style.color red and one nested rule whose selector is ".b" (serialised with an explicit "&" or not: read selectorText)', nest.style.color === 'red' && nest.cssRules.length === 1 && /^(& )?\.b$/.test(nest.cssRules[0].selectorText), nest.cssRules[0].selectorText);
    const r14 = scene('', '<style id=s>.t{color:red}</style><p id=p class=t>x</p>', (r, g) => {
      const el = g('s'), old = el.sheet, before = el.textContent; old.insertRule('.t{color:blue}', 1); const grew = old.cssRules.length, textSame = el.textContent === before;
      el.textContent = '.t{color:green}'; return { grew, textSame, replaced: el.sheet !== old, oldOwner: old.ownerNode, color: getComputedStyle(g('p')).color, newRules: el.sheet.cssRules.length }; });
    check('14 the CSSOM and the text diverge: insertRule grows the rules but not textContent; assigning textContent builds a new sheet object and detaches the old one', r14.grew === 2 && r14.textSame && r14.replaced && r14.oldOwner === null && r14.newRules === 1 && r14.color === 'rgb(0, 128, 0)', r14);

    // ---- 3 rules -> computed style ----
    const order = scene('', '<style id=s>.t{color:red}</style><p id=p class=t>x</p>', (r, g) => {
      const sh = g('s').sheet, a = (sh.insertRule('.t{color:blue}', 0), getComputedStyle(g('p')).color); sh.deleteRule(0); sh.insertRule('.t{color:blue}', 1); return [a, getComputedStyle(g('p')).color]; });
    check('15 rule order in the CSSOM decides ties: a same-specificity rule inserted before the red one loses, the same rule inserted after it wins', eq(order, ['rgb(255, 0, 0)', 'rgb(0, 0, 255)']), order);
    const mv = scene('', '<style id=a>.t{color:red}</style><style id=b>.t{color:blue}</style><p id=p class=t>x</p>', (r, g) => { const x = getComputedStyle(g('p')).color; r.append(g('a')); return [x, getComputedStyle(g('p')).color, [...r.styleSheets].slice(1).map((s) => s.cssRules[0].style.color)]; });
    check('16 stylesheet order is DOM order: moving the red <style> after the blue one flips the winner and reorders the shadow root styleSheets list', mv[0] === 'rgb(0, 0, 255)' && mv[1] === 'rgb(255, 0, 0)' && eq(mv[2], ['blue', 'red']), mv);
    const dis = scene('', '<style id=s>.t{color:red}</style><p id=p class=t>x</p>', (r, g) => { const a = getComputedStyle(g('p')).color; g('s').sheet.disabled = true; const b = getComputedStyle(g('p')).color; g('s').sheet.disabled = false; return [a, b, getComputedStyle(g('p')).color]; });
    check('17 sheet.disabled removes the sheet\'s rules from the cascade and back again, without touching the rules', eq(dis, ['rgb(255, 0, 0)', 'rgb(0, 0, 0)', 'rgb(255, 0, 0)']), dis);
    try { CSS.registerProperty({ name: '--l47-no', syntax: '*', inherits: false }); } catch (e) { /* already registered */ }
    const inh = scene('#a{color:red;margin-left:7px;--l47-yes:1;--l47-no:1}', '<div id=a><span id=b>x</span></div>', (r, g) => { const c = getComputedStyle(g('b')); return [c.color, c.marginLeft, c.getPropertyValue('--l47-yes'), c.getPropertyValue('--l47-no')]; });
    check('18 inheritance: color and an unregistered custom property reach the child; margin does not; a registered custom property with inherits:false does not', eq(inh, ['rgb(255, 0, 0)', '0px', '1', '']), inh);
    const iv = scene('#a{color:red}#b{color:var(--nope);width:var(--nope)}#c{width:auto}', '<div id=a><span id=b style="display:block">x</span><span id=c style="display:block">x</span></div>', (r, g) => ({ color: getComputedStyle(g('b')).color, w: getComputedStyle(g('b')).width, wAuto: getComputedStyle(g('c')).width }));
    check('19 invalid at computed-value time behaves as unset: color:var(--nope) inherits red, width:var(--nope) becomes the initial value (auto, so it fills the parent)', iv.color === 'rgb(255, 0, 0)' && iv.w === iv.wAuto && iv.w !== 'auto', iv);
    const rs = scene('', '<div id=a style="width:200px"><p id=p style="margin-left:auto;margin-right:auto;width:auto;padding-left:10%">x</p></div><div id=n style="display:none"><p id=q style="width:auto;color:red">x</p></div>', (r, g) => {
      const p = getComputedStyle(g('p')), q = getComputedStyle(g('q')); return { w: p.width, ml: p.marginLeft, pl: p.paddingLeft, nw: q.width, nc: q.color }; });
    check('20 getComputedStyle returns resolved values: auto width becomes pixels (200px: border-box, so padding is inside), auto margins on a block resolve to 0px, and a padding percentage becomes pixels when the element has a box; under display:none width stays "auto" while colour still resolves',
      rs.w === '200px' && rs.ml === '0px' && rs.pl === '20px' && rs.nw === 'auto' && rs.nc === 'rgb(255, 0, 0)', rs);
    const live = scene('.k{color:red}', '<p id=p>x</p>', (r, g) => { const el = g('p'), c = getComputedStyle(el), a = c.color; el.className = 'k'; return [a, c.color]; });
    check('21 getComputedStyle returns a live object: the same object reads the new colour right after a class change', eq(live, ['rgb(0, 0, 0)', 'rgb(255, 0, 0)']), live);

    // ---- 4 style recalculation is batched: count transitions started ----
    const trCount = (flushBetween) => scene('#p{transition:color 10s}', '<p id=p>x</p>', (r, g) => {
      const el = g('p'); getComputedStyle(el).color; let n = 0; const to = []; el.addEventListener('transitionrun', (e) => { n++; to.push(e.propertyName); });
      el.style.color = 'red'; if (flushBetween) getComputedStyle(el).color; el.style.color = 'blue';
      return new Promise((res) => frames(3).then(() => res({ n, to }))); });
    const batched = await trCount(false), flushed = await trCount(true);
    check('22 writes are batched until something reads style: two colour writes with no read start one transition; a computed-style read between them starts two', batched.n === 1 && flushed.n === 2, { batched, flushed });
    const off = scene('', '<div id=a style="display:none"><p id=p class=x>x</p></div>', (r, g) => ({ cs: getComputedStyle(g('p')).display, cc: getComputedStyle(g('a')).display }));
    check('23 an element inside display:none still has computed style (its own display is block, its parent\'s is none) even though it has no box', off.cs === 'block' && off.cc === 'none', off);

    // ---- 5 the audit: what the parser dropped ----
    const clean = cssLossReport('.a{color:red;margin:1px 2px}@media (min-width:1px){.b{padding:0;--x:}}.c{color:red !important}');
    check('24 audit: clean CSS (with a media block, an empty custom property and !important) reports three rules and nothing dropped', clean.rules === 3 && clean.droppedRules.length === 0 && clean.droppedDeclarations.length === 0, clean);
    const typos = cssLossReport('.a{colour:red;width:10xp;color:blue}');
    check('25 audit: a misspelt property and an invalid value are reported by name, the valid declaration is not', eq(typos.droppedDeclarations.map((d) => d.declaration), ['colour: red', 'width: 10xp']) && typos.rules === 1, typos);
    const sel2 = cssLossReport('a:nope{color:red} b{color:red} .a, :nope{color:red} :is(:nope, .x){color:red}');
    check('26 audit: an invalid selector and a plain list with one invalid member are dropped rules; :is() with an invalid member is not', eq(sel2.droppedRules, ['a:nope', '.a, :nope']) && sel2.rules === 4, sel2);
    const inner = cssLossReport('@media (min-width:1px){.c{colr:red}} @supports (display:grid){.d{color red;margin:0}}');
    check('27 audit: declarations inside @media and @supports are checked, a declaration with no colon is reported, and the rule that holds it is named', eq(inner.droppedDeclarations, [{ rule: '.c', declaration: 'colr: red' }, { rule: '.d', declaration: 'color red' }]), inner);
    const nested = cssLossReport('.a{color:red;.b{color:blue}&:hover{colour:red}}');
    check('28 audit: with native nesting it checks the outer declarations and does not misreport the nested blocks as dropped declarations (nested rules themselves are not checked)', nested.rules === 1 && nested.droppedRules.length === 0 && nested.droppedDeclarations.length === 0, nested);
    } catch (e) { check('the playground threw: ' + e.message, false); }
    const n = results.filter(Boolean).length;
    document.getElementById('sum').textContent = `${n} / ${results.length}`;
  })();
</script>
```

### 7.2 Outside the page: a small local server

```python
import http.server, socketserver, threading, time, urllib.parse
PAGES={}
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        u=urllib.parse.urlparse(self.path); q=urllib.parse.parse_qs(u.query)
        delay=float(q.get('d',['0'])[0]); time.sleep(delay)
        if u.path.endswith('.css'):
            ct=q.get('ct',['text/css'])[0]; body=q.get('body',['.t{color:red}'])[0]
            raw=body.encode('utf-8') if 'raw' not in q else bytes.fromhex(q['raw'][0])
            self.send_response(200); self.send_header('Content-Type',ct); self.send_header('Content-Length',str(len(raw))); self.end_headers(); self.wfile.write(raw)
        elif u.path.endswith('.js'):
            body=q.get('body',['window.__js=performance.now()'])[0].encode(); self.send_response(200); self.send_header('Content-Type','text/javascript'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
        elif u.path.startswith('/page/'):
            v=PAGES[u.path[6:]]; html,ct=(v if isinstance(v,tuple) else (v,'text/html; charset=utf-8')); body=html.encode('latin-1','replace') if 'windows-1252' in ct else html.encode(); self.send_response(200); self.send_header('Content-Type',ct); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
        else:
            self.send_response(404); self.end_headers()
class S(socketserver.ThreadingMixIn,http.server.HTTPServer): daemon_threads=True
def start(port=8765):
    s=S(('127.0.0.1',port),H); threading.Thread(target=s.serve_forever,daemon=True).start(); return s
```

### 7.3 Outside the page: invalidation timings (`t5.py`)

```python
import json, statistics, sys
from playwright.sync_api import sync_playwright
N=10000
def doc(css, star=True):
    items=''.join(f'<div class="b" id="n{i}"><span class="s">x</span></div>' for i in range(N))
    others=''.join(f'<p class="o">{i}</p>' for i in range(N))
    hid='<div id=hid style="display:none">'+''.join('<i class=h>h</i>' for i in range(N))+'</div>'
    return f'<!doctype html><style>{"*{margin:0}" if star else ""}{css}</style><body><div id=r class="a">{items}</div><div id=other>{others}</div>{hid}'
# name, css, op js (toggled each rep; must alternate)
S=[
 ('leaf class toggle (".b.on")','.b.on{color:red}',"document.getElementById('n7').classList.toggle('on')"),
 ('root class, ".a .b" (10k match)','.a .b{color:red}',"document.getElementById('r').classList.toggle('a')"),
 ('root class, ".a .nomatch"','.a .nomatch{color:red}',"document.getElementById('r').classList.toggle('a')"),
 ('root class, ".a *"','.a *{color:red}',"document.getElementById('r').classList.toggle('a')"),
 ('inline color on root (inherited)','',"(x=>{x.style.color=x.style.color?'':'red'})(document.getElementById('r'))"),
 ('custom prop on root, unused','',"(x=>{x.style.setProperty('--x',x.style.getPropertyValue('--x')?'':'1')})(document.getElementById('r'))"),
 ('custom prop on root, used by every .b','.b{color:var(--x,black)}',"(x=>{x.style.setProperty('--x',x.style.getPropertyValue('--x')?'':'red')})(document.getElementById('r'))"),
 ('custom prop on root, used by one element','#n3{color:var(--x,black)}',"(x=>{x.style.setProperty('--x',x.style.getPropertyValue('--x')?'':'red')})(document.getElementById('r'))"),
 ('html font-size, .b uses rem','.b{padding:1rem}',"(x=>{x.style.fontSize=x.style.fontSize?'':'20px'})(document.documentElement)"),
 (':has: "#r:has(.c)", toggle .c on a leaf','#r:has(.c){color:red}',"document.querySelector('#n4000 .s').classList.toggle('c')"),
 (':has: ".b:has(.c)", toggle .c on a leaf','.b:has(.c){color:red}',"document.querySelector('#n4000 .s').classList.toggle('c')"),
 ('sibling ".on + .b", toggle .on on one','.on + .b{color:red}',"document.getElementById('n5').classList.toggle('on')"),
 ('attribute "[data-x]", toggle on one leaf','[data-x]{color:red}',"document.getElementById('n11').toggleAttribute('data-x')"),
 ('"[class*=zz]", toggle class on one leaf','[class*=zz]{color:red}',"document.getElementById('n12').classList.toggle('zz')"),
 ('class on parent of 10k display:none','.x .h{color:red}',"document.getElementById('hid').classList.toggle('x')"),
 ('class on parent of 10k visible .b ("#r.k .b")','#r.k .b{color:red}',"document.getElementById('r').classList.toggle('k')"),
 ('CSSOM insertRule, nothing matches (sheet has *)','',"(()=>{const s=document.styleSheets[0];if(s.cssRules.length>1)s.deleteRule(1);else s.insertRule('.zzz{color:red}',1)})()"),
 ('CSSOM insertRule, nothing matches (no * in sheet)','.q{padding:0}',"(()=>{const s=document.styleSheets[0];if(s.cssRules.length>1)s.deleteRule(1);else s.insertRule('.zzz{color:red}',1)})()"),
 ('new <style> element matching nothing','',"(()=>{const e=document.getElementById('dyn');if(e)e.remove();else document.head.append(Object.assign(document.createElement('style'),{id:'dyn',textContent:'.zzz{color:red}'}))})()"),
]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(); c=pg.context.new_cdp_session(pg); c.send('Performance.enable')
    def m():
        return {x['name']:x['value'] for x in c.send('Performance.getMetrics')['metrics']}
    for name,css,js in S:
        star = 'no * ' not in name
        pg.set_content(doc(css,star)); pg.evaluate("getComputedStyle(document.body).color"); pg.wait_for_timeout(300)
        d=[];cn=[]
        for i in range(21):
            pg.wait_for_timeout(30)
            t=pg.evaluate("(()=>{const t0=performance.now();"+js+";document.body.offsetHeight;return performance.now()-t0})()")
            d.append(t)
        d=d[1:]
        print(f'{name:50} median {statistics.median(d):7.2f} ms  min {min(d):6.2f}  max {max(d):6.2f}',flush=True)
    b.close()
```

### 7.4 Outside the page: what blocks what (`t6.py`)

```python
import sys; sys.path.insert(0,"/tmp/l47")
import json, srv
from playwright.sync_api import sync_playwright
srv.start()
B='http://127.0.0.1:8765'
PAGES={
 'script after slow <link>': f'<!doctype html><link rel=stylesheet href="{B}/a.css?d=0.8"><p class=t id=p>x</p><script>window.__s=performance.now();window.__c=getComputedStyle(document.getElementById("p")).color</script><p>after</p>',
 'no script, slow <link>': f'<!doctype html><link rel=stylesheet href="{B}/a.css?d=0.8"><p class=t id=p>x</p><p>after</p>',
 'script before the <link>': f'<!doctype html><script>window.__s=performance.now();</script><link rel=stylesheet href="{B}/a.css?d=0.8"><p class=t id=p>x</p>',
 'async script after slow <link>': f'<!doctype html><link rel=stylesheet href="{B}/a.css?d=0.8"><p class=t id=p>x</p><script async src="{B}/s.js"></script>',
 'defer script after slow <link>': f'<!doctype html><link rel=stylesheet href="{B}/a.css?d=0.8"><p class=t id=p>x</p><script defer src="{B}/s.js"></script>',
 'media=print <link>': f'<!doctype html><link rel=stylesheet media=print href="{B}/a.css?d=0.8"><p class=t id=p>x</p><script>window.__s=performance.now()</script>',
 'media=(min-width:100000px) <link>': f'<!doctype html><link rel=stylesheet media="(min-width:100000px)" href="{B}/a.css?d=0.8"><p class=t id=p>x</p><script>window.__s=performance.now()</script>',
 '<link> late in body': f'<!doctype html><p id=top>top</p><p style="height:3000px"></p><link rel=stylesheet href="{B}/a.css?d=0.8"><p class=t id=p>x</p>',
}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for n,h in PAGES.items():
        pg=b.new_page()
        k=str(abs(hash(n))); srv.PAGES[k]=h
        pg.add_init_script("window.__ev={};document.addEventListener('DOMContentLoaded',()=>__ev.dcl=performance.now());window.addEventListener('load',()=>__ev.load=performance.now());")
        pg.goto(B+'/page/'+k); pg.wait_for_load_state('load'); pg.wait_for_timeout(200)
        r=pg.evaluate("""()=>({dcl:Math.round(__ev.dcl),load:Math.round(__ev.load),fp:Math.round((performance.getEntriesByType('paint').find(e=>e.name==='first-paint')||{}).startTime||-1),script:window.__s&&Math.round(window.__s),js:window.__js&&Math.round(window.__js),c:window.__c,color:getComputedStyle(document.getElementById('p')).color})""")
        print(f'{n:36}',r); pg.close()
    b.close()
```

### 7.5 Outside the page: stylesheet encoding (`t7.py`)

```python
import sys; sys.path.insert(0,'/tmp/l47')
import srv
from playwright.sync_api import sync_playwright
srv.start(); B='http://127.0.0.1:8765'
E='c3a9'   # UTF-8 bytes of e-acute
def css(prefix_hex='',charset=None):
    body='p::before{content:"'  # ascii
    raw=bytes.fromhex(prefix_hex)+body.encode()+bytes.fromhex(E)+'"}'.encode()
    return raw.hex()
CASES=[
 ('UTF-8 page, UTF-8 bytes, no charset','text/html; charset=utf-8','', 'text/css',''),
 ('windows-1252 page, same CSS bytes','text/html; charset=windows-1252','', 'text/css',''),
 ('windows-1252 page, CSS starts with @charset "utf-8";','text/html; charset=windows-1252','@charset "utf-8";','text/css',''),
 ('windows-1252 page, CSS HTTP header charset=utf-8','text/html; charset=windows-1252','', 'text/css; charset=utf-8',''),
 ('windows-1252 page, UTF-8 BOM bytes','text/html; charset=windows-1252','', 'text/css','efbbbf'),
 ('UTF-8 page, @charset "windows-1252"; (UTF-8 bytes)','text/html; charset=utf-8','@charset "windows-1252";','text/css',''),
 ('UTF-8 page, HTTP charset=windows-1252 + @charset "utf-8";','text/html; charset=utf-8','@charset "utf-8";','text/css; charset=windows-1252',''),
 ('UTF-8 page, HTTP charset=utf-8 + @charset "windows-1252";','text/html; charset=utf-8','@charset "windows-1252";','text/css; charset=utf-8',''),
 ('windows-1252 page, @charset "utf-8"; not first (space before)','text/html; charset=windows-1252',' @charset "utf-8";','text/css',''),
]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for i,(n,pct,pre,cct,bom) in enumerate(CASES):
        raw=bytes.fromhex(bom)+pre.encode()+b'p::before{content:"'+bytes.fromhex(E)+b'"}'
        k=f'c{i}'; srv.PAGES[k]=(f'<!doctype html><link rel=stylesheet href="{B}/e.css?raw={raw.hex()}&ct={cct.replace(" ","%20").replace(";","%3B")}"><p>x</p>',pct)
        pg=b.new_page(); pg.goto(B+'/page/'+k); pg.wait_for_load_state('load')
        r=pg.evaluate("""()=>{const s=[...document.styleSheets[0].cssRules].find(r=>r.style&&r.style.content);const c=s.style.content;return [c, [...c].map(x=>x.charCodeAt(0).toString(16)).join(' '), document.characterSet]}""")
        print(f'{n:62} doc={r[2]:13} content={r[0]} codepoints={r[1]}'); pg.close()
    b.close()
```

---

## 8. Real-world applications

- **Framework rendering.** Angular, React and Next.js produce DOM through APIs (no repair) or `innerHTML`/SSR HTML (repaired, which is why a hydration mismatch can come from a `<div>` inside a `<p>` or a missing `<tbody>`).
- **Critical CSS and loading.** What blocks first paint (4.5) is the basis of inlining critical CSS and using `media` for non-critical sheets.
- **Design tokens.** A theme class or custom property on `<html>` is the broad-ancestor case in 4.7.
- **CSS-in-JS.** `insertRule` and constructed stylesheets keep the CSSOM and the text apart (check 14).
- **Internationalisation.** A UTF-8 stylesheet served without a charset on a legacy-encoded page (4.6) is a real source of `Ã©`.
- **Linting.** `cssLossReport` is the in-browser version of "this property does not exist".

---

## 9. Alternatives and trade-offs

| Need | Option | Trade-off |
|---|---|---|
| Switch a theme | class on `<html>` | simple; broad invalidation (about 18–37 ms here with many users) |
| | class on a theme wrapper | narrower; needs the wrapper |
| | `@media (prefers-color-scheme)` only | no script; no manual toggle |
| Non-critical CSS | `media` swap or a late `<link>` | first paint is not delayed; may flash |
| Dynamic rules | `insertRule` | no re-parse; text and CSSOM diverge |
| | constructed sheets with `adoptedStyleSheets` | shareable; measured only for matching counts, not cost |
| Parent state | `:has()` | expressive; keep the subject narrow |

---

## 10. Common mistakes and misconceptions

1. **"The DOM API fixes my markup."** It does not (check 7).
2. **"A bad declaration breaks the rule."** Only that declaration is dropped; a bad *selector* drops the rule (check 8).
3. **"`:is(:invalid-thing)` drops the rule like a list."** It does not (check 9).
4. **"`textContent` of a `<style>` is the stylesheet."** After `insertRule` it is not (check 14).
5. **"`getComputedStyle` returns what I wrote."** It returns resolved values (check 20).
6. **"A class change costs the same everywhere."** It follows the selectors (4.7).
7. **"Only the element I changed is recalculated."** Inherited properties and custom properties reach descendants.
8. **"`media=print` links are free."** They did not block first paint but the load event still waited (4.5).
9. **"My UTF-8 CSS is fine."** On a document decoded as windows-1252 with no charset information, it is not (4.6).

---

## 11. Debugging techniques

- **Is it dropped?** Run `cssLossReport(text)`, or look for the struck-through or missing declaration in DevTools.
- **What did the CSSOM store?** Read `rule.cssText` and `rule.style`, not the source.
- **Why is the page blank?** Check which stylesheets are render-blocking (4.5); the Network panel's waterfall and the Performance panel's first paint.
- **Why `Ã©`?** Compare the HTTP `Content-Type` header, the BOM and `@charset` against 4.6.
- **Why is a class toggle slow?** Time the change plus `offsetHeight` in the page (4.7's method), then narrow the selectors that mention that class. DevTools Performance shows "Recalculate Style" events with element counts; this lesson found that count unreliable as a measure of work, so use time.

---

## 12. Best practices

- Serve CSS and HTML as UTF-8 with an HTTP charset; put `<meta charset>` first.
- Keep critical CSS render-blocking and everything else non-matching or late (judgment).
- Put state classes on the narrowest ancestor that covers what changes (judgment, supported by 4.7).
- Avoid `*` and very broad `:has()` subjects in rules that depend on frequently toggled state (measured).
- Batch DOM writes, then read once (check 22).
- Do not use the CSS text as a source of truth after script has edited the CSSOM.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in Chrome 153 (E5, E6 and E7 from the outside probes).

**E1.** `<p>a<div>b</div>`: how many children does the container have after `innerHTML`?
<details markdown="1"><summary>Answer</summary>Two, `P` and `DIV` (check 1).</details>

**E2.** `parent.append(div)` where `parent` is a `<p>`: where does the div end up?
<details markdown="1"><summary>Answer</summary>Inside the `<p>`; the DOM API does not repair (check 7).</details>

**E3.** `a{color:red} b{color red} c:nope{color:blue} d{width:10xp;color:green}`: which rules exist and how many declarations does each keep?
<details markdown="1"><summary>Answer</summary>`a`, `b`, `d`; 1, 0, 1 (check 8).</details>

**E4.** After `sheet.insertRule(...)`, does the `<style>` element's `textContent` change?
<details markdown="1"><summary>Answer</summary>No (check 14).</details>

**E5.** UTF-8 CSS containing `é`, document windows-1252, no header: what does the pseudo-element show?
<details markdown="1"><summary>Answer</summary>`Ã©`; with an HTTP `charset=utf-8`, a BOM or a first-bytes `@charset "utf-8";` it shows `é` (section 4.6).</details>

**E6.** A classic script after a slow stylesheet link: when does it run, and what does `getComputedStyle` read?
<details markdown="1"><summary>Answer</summary>After the stylesheet arrives (about 846 ms against 800 ms of delay); it reads the stylesheet's colour (4.5).</details>

**E7.** Put a class on `<html>`: which costs more, a rule `.a .b` matching 10,000 elements or `.a .nomatch`?
<details markdown="1"><summary>Answer</summary>`.a .b` (about 30 ms against about 1.5 ms; 4.7).</details>

**E8.** Does `getComputedStyle(el).width` for `width:auto` under `display:none` return pixels?
<details markdown="1"><summary>Answer</summary>No, `auto` (check 20).</details>

**E9 (audit).** What does `cssLossReport('.a{colour:red;width:10xp;color:blue}')` report?
<details markdown="1"><summary>Answer</summary>One rule, two dropped declarations (`colour: red`, `width: 10xp`; check 25).</details>

**E10 (design).** Your site switches themes with a class on `<html>` and the page has 20,000 elements using theme variables. Where would you move the class, what would you measure first, and what would you not claim?
<details markdown="1"><summary>Suggested answer (judgment)</summary>Measure the change plus a flush in your own page first. Narrow to the smallest wrapper that contains everything that themes if the numbers are bad. Do not claim a figure from this lesson for your machine or for another browser.</details>

*Not confirmed:* none of these are marked completed in the roadmap until you say so.

---

## 14. Active recall (without looking)

1. List the pipeline stages from bytes to computed style.
2. Which repairs does the HTML parser make that `appendChild` does not?
3. What does a bad declaration drop? A bad selector? A bad `:is()` argument?
4. Why can the stylesheet text differ from the CSSOM?
5. Computed versus resolved: what changes under `display: none`?
6. What does a classic script wait for? What does first paint wait for? The load event?
7. In what order does the browser choose a stylesheet's encoding?
8. Why does the same class cost different amounts on a leaf and the root?

---

## 15. Interview preparation

1. *What happens between receiving HTML and showing pixels?* Decode, parse to a DOM, parse CSS to a CSSOM, match and cascade into computed styles, then layout, paint and compositing.
2. *Why can a script stall on a stylesheet?* It may read layout, so a classic script waits for earlier pending stylesheets (measured).
3. *What is render-blocking?* A stylesheet matching the current media in the head blocks first paint (measured); `media` that does not match does not.
4. *Why would adding a class be slow?* Selectors that use the class as an ancestor make many descendants candidates; the cost follows the selectors (measured).
5. *What does the HTML parser do to `<table><tr>`?* Inserts a `<tbody>`.
6. *Why `Ã©`?* The stylesheet was decoded with the wrong encoding.
7. *Where do the numbers in this lesson not apply?* Other machines, other browsers, other DOM sizes (judgment).

---

## 16. Key takeaways

- HTML and CSS are parsed separately; style calculation joins them into computed styles.
- Parsers repair, APIs do not; CSS drops the smallest bad piece.
- The CSSOM stores normalised values and can diverge from the text.
- `getComputedStyle` gives resolved values, forces style, and is live.
- Classic scripts wait for pending sheets; first paint waits for matching sheets; load waits for all.
- A stylesheet's encoding comes from the BOM, HTTP, `@charset`, the document, then UTF-8.
- Invalidation cost follows what the selectors can reach, not what visibly changed (measured; mechanism Reported).

---

## 17. References

- Standards: [CSS Syntax Module Level 3](https://www.w3.org/TR/css-syntax-3/), [HTML: parsing](https://html.spec.whatwg.org/multipage/parsing.html), [CSSOM](https://drafts.csswg.org/cssom/), [WHATWG HTML issue 7131: render-blocking](https://github.com/whatwg/html/issues/7131).
- Chrome: [RenderingNG architecture](https://developer.chrome.com/docs/chromium/renderingng-architecture), [BlinkNG](https://developer.chrome.com/docs/chromium/blinkng), [Intent to ship: pause the HTML parser while loading stylesheets in head](https://groups.google.com/a/chromium.org/g/blink-dev/c/TPkgQj2gmiI/m/SdQse_ZBAwAJ), [stylesheet loading behaviour notes](https://github.com/chrishtr/rendering/blob/master/stylesheet-loading-behavior.md).
- Invalidation: [Chromium code review: sibling invalidation sets](https://codereview.chromium.org/1317533002), [Chromium commit: no invalidation sets for classes](https://chromium.googlesource.com/chromium/src/+/34cdc74c114cd7473b38d4ce666eeee6637f6067).
- MDN: [`@charset`](https://developer.mozilla.org/en-US/docs/Web/CSS/%40charset).
- In this course: [Lesson 04](04_value_processing.md), [Lesson 07](07_modern_selectors_and_strategy.md), [Lesson 12](12_flow_and_formatting_contexts.md), [Lesson 34](34_custom_properties.md), [Lesson 46](46_a11y_structure_audits.md).

*Say `next` for Lesson 48 — Layout, Paint, Compositing.*
