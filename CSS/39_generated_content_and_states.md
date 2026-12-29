---
layout: default
title: "Lesson 39 — Generated Content and Interaction States"
---
# Lesson 39 — Generated Content and Interaction States

> Module 14 — Interaction · Lesson 1 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 38](38_scroll_and_view_transitions.md) · Next: Lesson 40 — Styling Form Controls *(say `next`)*

**Prerequisites:** [Lesson 06](06_pseudo_classes_and_elements.md) (pseudo-classes and pseudo-elements), [Lesson 02](02_cascade_and_inheritance.md) (pseudo-elements inherit from their originating element), [Lesson 21](21_overlays_and_top_layer.md) (popover, top layer), [Lesson 29](29_media_queries.md) (`hover`, `pointer`).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getComputedStyle()`, `elementFromPoint()`, the Chrome accessibility tree (CDP `Accessibility.getFullAXTree`) and screenshot pixel counts (Pillow). Two kinds of measurement appear in this lesson and I keep them apart. The playground in section 7 is one page with a **self-checking console script**: it passes 13/13 and covers what a script can observe (boxes, computed values, counters, hit testing, scripted focus, popover behaviour, feature detection, and a stylesheet audit); sixteen deliberate edits (a changed `content`, a removed alt text, a changed text node, a forced `display`, a swapped counter function, a removed `pointer-events: auto`, a removed `focus()`, a changed selector, a removed `blur()`, a removed pseudo-element `pointer-events`, a changed popover kind, a changed feature test, a removed `:focus-visible` twin, a removed alt text in the page's own CSS, a removed focus replacement, and extra `pointer-events: none` rules on buttons) each make a check fail. What a page cannot observe about itself needs trusted user input or pixels, so I measured it **outside the page** with real mouse and keyboard events or screenshots; those results are labelled "(real input)" or "(pixels)" and are not self-checked. One of my audit mutations was not a real catch (a hover rule whose `:focus-visible` twin existed in another rule), so I changed it and re-ran. Only Chrome was measured; other browsers come from the sources cited. I did not test with screen readers, only with the Chrome accessibility tree.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L06)* What is the difference between `:hover` and `::before` in what they select, and which one needs `content`?
2. *(L02)* From which element does a `::before` inherit `color`?
3. *(L03)* What is the specificity of `a:hover::after`?
4. *(L21)* What does `popover="auto"` do to other open popovers, and what does it do on `Esc`?
5. *(L29)* What does `@media (hover: hover)` ask?
6. *(L38)* Does `pointer-events: none` remove an element from hit testing?

(Answers: 1. `:hover` selects an element in a state; `::before` creates a box that does not exist in the DOM, and it needs `content` · 2. from its originating element, not from its previous sibling · 3. `(0,1,2)` (one pseudo-class, one type, one pseudo-element) · 4. it closes other auto popovers and closes on `Esc` (light dismiss) · 5. whether the primary input can hover · 6. in L38 the overlay pointed through to the element below; this lesson measures it again with a click and with the keyboard.)

---

## 1. Learning objectives

After this lesson you can:

1. Say when `::before` and `::after` generate a box, what is in the box, and what is not in the DOM, the selection or `innerText`.
2. Use `attr()`, strings and counters in `content`, and read the nested `counters()` form.
3. Give generated content alternative text, and predict how it appears in the accessible name.
4. Style `::marker` and `::selection`, and name what they cannot do.
5. Choose between `:focus`, `:focus-visible` and `:focus-within`, and predict which matches for mouse, keyboard and script focus.
6. Explain what `pointer-events: none` does and does not do.
7. Build a CSS tooltip that works for hover and keyboard, and compare it with `popover="hint"` and interest invokers.
8. Audit a page with `statesReport()`.

---

## 2. Context and motivation

Interaction styling is where visual CSS meets accessibility. A hover colour that has no keyboard twin, a focus ring removed with `outline: none`, an icon drawn with `content` that a screen reader reads as a symbol or not at all, and an invisible overlay that eats clicks are the bugs this lesson is about.

For Angular, React and Next.js, design-system components (buttons, badges, tooltips, list bullets) use these features constantly. The facts to hold are small: generated content is real in layout and in the accessible name, but not in the DOM; `:focus-visible` is the modern default for focus styling; `pointer-events: none` changes mouse hit testing only; and a tooltip made of `::after` must be reachable and announced by more than hover.

---

## 3. Conceptual explanation (mental model)

**Mental model: pseudo-elements are boxes the browser makes for you; pseudo-classes are states the browser tracks for you. Neither is in the DOM, and both feed the cascade, hit testing and the accessibility tree.**

1. **`::before` and `::after` are children in the box tree, not the DOM.** They exist when `content` is something other than `none` or `normal`. They are inline by default, inherit from their originating element, and take part in layout, painting, hit testing and the accessible name.
2. **`::marker` and `::selection` are restricted pseudo-elements.** The browser allows a short list of properties, because they must not change the layout of the thing they decorate.
3. **Focus has a visibility heuristic.** `:focus` says "has focus"; `:focus-visible` adds "and the browser thinks a ring is useful", which in practice means keyboard users and text fields. The rule is a user-agent heuristic, so I report what Chrome did.
4. **Hit testing is a separate question from focus and from the accessibility tree.** `pointer-events: none` removes an element from mouse and touch targeting. It stays focusable, keyboard-operable and exposed.
5. **A tooltip is a promise about three audiences:** pointer users (hover), keyboard users (focus) and assistive technology (an accessible description).

---

## 4. Technical explanation

### 4.1 When `::before` and `::after` exist

A `::before` has a box only if `content` is set to something other than `none` or `normal`. In a 300px container with `display: block` on the pseudo-element, `content: ""` gave a computed width of 300px; no `content`, `content: none` and `content: normal` all gave `auto`, which is the sign of no box (check 1). The computed value of a missing `content` on a `::before` was `none`.

- **It is not in the DOM.** With `content: "GEN "`, the element had 0 children and one text node, `textContent` and `innerText` were `real`, and select-all selected `real` (check 3).
- **Default `display` is `inline`** (check 4).
- **Not every element gets one.** In my test an `<img>` and an `<input>` gave `auto` (no box) while a `<div>` gave 300px (check 4). I tested only these; the rule in the specifications is about replaced elements, which I did not test further.
- **Inheritance** is from the originating element (L02, not re-measured).

### 4.2 What `content` can hold

- **Strings and `attr()`.** `content: attr(data-x)` with `data-x="hello"` computed to `"hello"` (check 2). A tooltip from `attr(data-tip)` therefore adds text that is not in the DOM but is in the layout.
- **Counters.** `counter-reset: n` on a list and `counter-increment: n` on each item, with `content: counters(n, ".")`: the first, ninth, tenth and twelfth items printed 1, 1, 2 and 2 characters (so "10" and "12" in the tenth and twelfth); a nested list inside item 2 printed `2.1` and `2.2`. I read the printed characters through the width of an inline-block pseudo-element in a monospace font (check 5). `getComputedStyle().content` does not resolve a counter: it stayed `counter(n)` (check 2).
- **Images and alternative text.** The `content: image / "text"` form gives alternative text. Computed values keep the slash form: `"★" / "New:"` (check 2).

### 4.3 Generated content and accessibility (Chrome accessibility tree)

Measured with CDP `Accessibility.getFullAXTree` on a `<button>` (real tree, no screen reader tested):

| CSS | Accessible name of the button |
|---|---|
| `::before { content: "★ " }` on text "Save" | `★ Save` |
| `::before { content: "★ " / "" }` | `Save` (decorative: empty alt) |
| `::before { content: "★" / "New:" }` | `New: Save` |
| icon-only button, `::before { content: "✖" / "Close" }` | `Close` |
| icon-only button, `::before { content: "✖" }` | `✖` |
| `::after { content: attr(data-tip) }` on a button with text `?` (always present) | `?Help text` |

So generated text is part of the name unless you give it empty alt text, and a tooltip pseudo-element that is always in the tree changes the name even when it is visually hidden with `opacity: 0` (not a hidden tree test: I only measured an always-present pseudo-element). Guidance from Chrome: use the alt argument only when the text is not already in the DOM, and add a single-value `content` before the alt declaration for browsers that do not support the slash form (4.9).

### 4.4 `::marker`

`::marker` styles the marker box of a list item; it works on any element with `display: list-item`. With `li::marker { color: red; font-size: 60px; background: blue; padding: 20px; margin: 30px }`, red marker pixels appeared and **no blue pixels** appeared: the colour and font-size applied and the background did not (pixels). `content: "→ "` with a colour and a large size produced green marker pixels (pixels). On a `div` with `display: list-item`, the computed marker colour was red (computed only). The property list for `::marker` is deliberately short; I verified colour, font-size and `content` as working, `background` as ignored, and did not test the others.

### 4.5 `::selection`

With `p::selection { background: magenta; color: lime }` a select-all produced magenta background pixels and lime text pixels (pixels). With `font-size: 60px` and `padding: 20px` in `::selection`, the element's width was 79.52px before and after selecting: the pseudo-element cannot change layout. Support was not researched (4.9).

### 4.6 Focus: `:focus`, `:focus-visible`, `:focus-within`

Measured with real mouse and keyboard events in Chrome 153 (real input):

| Action | `:focus` | `:focus-visible` |
|---|---|---|
| click a `<button>` | yes | **no** (outline-style `none`) |
| Tab to a `<button>` | yes | **yes** (outline-style `auto`, 1px) |
| click a text `<input>` | yes | yes |
| click a `<div tabindex="0">` | yes | no |
| click a link | yes | no |
| Tab, then Shift+Tab back to a button | yes | yes |
| script `focus()` right after a mouse click | yes | yes (implementation behaviour; the heuristic is up to the browser) |
| script `focus()` right after a Tab | yes | yes |

- **Wrapper states.** After clicking a button inside `#w`, `#w:focus-within` matched and `#w:has(:focus-visible)` did not; after Tab, both matched. From script, `focus-within` and `:has(:focus)` follow focus into a descendant and never make the wrapper `:focus` itself (check 9).
- **The default ring** was `outline-style: auto`, 1px. With `button { outline: none }` the focused button's outline-style was `none`: no indicator at all (real input).
- **The recommended pattern** is `:focus-visible { outline: … }` as the one place for the ring, rather than removing `:focus` outlines. The selectors are valid in Chrome and `:focus-visible-within` is not (check 8). MDN gives an `@supports not selector(:focus-visible)` fallback for old browsers.

### 4.7 `pointer-events`

- **Hit testing skips `none`** (check 6): over an overlay with `pointer-events: none`, `elementFromPoint` returned the element below; a child with `pointer-events: auto` was hit; a child that inherited `none` was not. `pointer-events` is inherited.
- **With the mouse** (real input), clicking the overlay clicked the element below, and a click on an `auto` child went to that child.
- **It does not disable the element.** A `pointer-events: none` button still took `focus()` and `click()` from script and was not `disabled` (check 7); by keyboard (Tab then Enter) it focused and fired `click` (real input). `:hover` did not match it (real input).
- So `pointer-events: none` is not a way to disable a control: it is a way to let the pointer pass through. Use `disabled` or `inert` for disabling (not measured here).

### 4.8 Tooltips

A CSS-only tooltip:

```css
.tip { position: relative; }
.tip::after { content: attr(data-tip); position: absolute; top: 100%; left: 0; opacity: 0; pointer-events: none; }
.tip:hover::after, .tip:focus-visible::after { opacity: 1; }
```

- **States (real input):** opacity 0 at rest, 1 on hover, 1 on keyboard focus.
- **Hit testing (check 10):** a pseudo-element counts as part of its originating element, so a tooltip below its button returned the button for a point over the tooltip; with `pointer-events: none` on the pseudo-element it returned the element behind. Without it the tooltip keeps the hover alive while the pointer is over it; with it, I would expect the tooltip to vanish as soon as the pointer leaves the button (reasoned, not measured; a design choice).
- **Accessible name:** a pseudo-element that is always present joins the name (4.3); one that only exists on `:hover` does not exist for keyboard users unless you wrote `:focus-visible` too. A tooltip should be associated with the control (`aria-describedby`, or the native `title`, which I did not measure) rather than being its name.
- **`popover="hint"`:** with an open `popover="auto"` A, opening a hint left A open; opening another auto popover then closed A and the hint (check 11).
- **Interest invokers (`interestfor`):** Chrome 153 has `interestForElement`, `:interest-source`, `:interest-target` and `interest-delay` (check 12). With `<button interestfor="tip">` and a `popover="hint"` target (real input, polled every 50 ms, one run), hovering opened the popover after about half a second, moving away closed it after about a quarter of a second, keyboard focus opened it after about half a second, and `interest-delay: 0s 0s` made it open within the first poll. The computed delay was `normal`. Other engines: not measured; a TAG note says WebKit supported `popover=hint` but not the interest target (4.9).

### 4.9 Support status (reported, retrieved 2026-11-25)

| Feature | Status |
|---|---|
| `content` | Baseline Widely available; across browsers since July 2015 (MDN) |
| Alt text for generated content (`content: x / "alt"`) | explorer: Baseline Newly available since 2024-07-09, Widely expected 2027-01-09; Safari 17.4, Firefox 128 (caniuse). Chrome guidance: put a single-value fallback first |
| `:focus-visible` | explorer: Widely available since 2024-09-14; MDN: across browsers since March 2022 |
| `::marker` | explorer: **Limited availability**: Chrome 86, Edge 86, Firefox 80, Safari listed as not supported (a WebKit bug). A 2020 blink-dev post says Firefox and Safari had already shipped `::marker` and that it accepts only a small set of properties. I did not resolve the difference (the explorer entry bundles sub-features) |
| `::selection`, counters, `pointer-events`, `:focus-within` | not researched |
| `popover="hint"`, `interestfor`, `interest-delay` | MDN documents interest invokers with no Baseline label in the page I read; I did not retrieve a status; Chrome 153 supports them |
| `::scroll-marker` and `::scroll-marker-group` | explorer: limited availability (not covered here) |

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Existence and computed value of pseudo-element boxes; not in DOM or selection; counters; hit testing; scripted focus; `:focus-within`; popover hint | Standard | measured in the page |
| `img` and `input` get no `::before` box | Standard (replaced elements) | measured for two elements only |
| Accessible names with generated content | Implementation (Chrome accessibility tree) | measured; no screen reader tested |
| `::marker` and `::selection` property limits | Standard | measured by pixels for the properties listed |
| Which interaction makes `:focus-visible` match | **Implementation behaviour (a heuristic)** | real input, Chrome 153 |
| Script `focus()` after mouse | **Implementation behaviour** | observed once |
| Interest-invoker delays | **Implementation behaviour, not relied on** | polled once |
| Native `title` tooltip behaviour; screen-reader output | **Not measured** | |
| Support dates | Reported | explorer, MDN, caniuse, blink-dev |
| Tooltip design, ring styling, which icons need alt text | **Engineering judgment** | |

---

## 5. Syntax and examples

```css
/* 1. Decorative icon with an empty alt, labelled text keeps its name */
.btn-save::before { content: "★ "; content: "★ " / ""; }

/* 2. Icon-only button: the alt text is the name */
.btn-close::before { content: "✖"; content: "✖" / "Close"; }

/* 3. Required marker from CSS, labelled */
label.required::after { content: " *"; content: " *" / " (required)"; }

/* 4. Counters */
ol { counter-reset: n; list-style: none; }
li { counter-increment: n; }
li::before { content: counters(n, ".") " "; }

/* 5. List markers and selection */
li::marker { color: var(--accent); font-size: 1.1em; }
::selection { background: Highlight; color: HighlightText; }

/* 6. One focus ring, for the visible-focus cases */
:where(a, button, input, select, textarea, [tabindex]):focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
.field:focus-within { border-color: var(--focus); }

/* 7. A decorative overlay that lets clicks through */
.glow { position: absolute; inset: 0; pointer-events: none; }

/* 8. A tooltip for hover and keyboard (add aria-describedby in the HTML) */
.tip { position: relative; }
.tip::after { content: attr(data-tip); position: absolute; top: 100%; left: 0; opacity: 0; pointer-events: none; }
.tip:hover::after, .tip:focus-visible::after { opacity: 1; }
```

In examples 1 to 3 the line without alt text comes first so an engine that does not understand the slash form keeps the first declaration (Chrome guidance, 4.3).

---

## 6. Step-by-step behavior: Tab to `<button class="tip" data-tip="Help text">?</button>`

1. Tab moves focus to the button. `:focus` and, because the input was keyboard, `:focus-visible` match (4.6).
2. The UA ring (`outline: auto 1px`) shows unless your `:focus-visible` rule replaces it.
3. `.tip:focus-visible::after` now matches: the pseudo-element's `opacity` becomes 1 (the transition, if any, follows L36).
4. The `::after` box was in layout all along (it has `content`), so nothing is created at this moment; only its opacity changes.
5. For an always-present `::after` Chrome's tree gave the name `?Help text` (4.3); I did not test the `opacity: 0` variant, so check the name in your own tooltip.
6. Moving the pointer onto the tooltip does nothing: `pointer-events: none` on the pseudo-element lets the hit test see the element behind it (check 10).
7. Tab again: `:focus-visible` stops matching, opacity returns to 0.

---

## 7. Visual demonstration: the playground and the audit

Save as `states-playground.html` and open it. It prints PASS/FAIL per check and `13 / 13` at the end. The two buttons at the top use the page's own styles: Tab to them and click them to compare `:focus-visible` with the mouse (the page cannot script real input, so section 4.6 was measured outside it). Run `statesReport()` in the console: it lists outlines removed without a `:focus-visible` replacement, `:hover` selectors with no `:focus-visible` or `:focus` twin, icon `content` with no alt text, and `pointer-events: none` on buttons, links and form controls. In my run it counted 13 rules and found no warnings. The audit is a selector-level heuristic: a twin declared in a different rule counts as a twin.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L39 generated content and interaction states playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  /* The page's own interaction styles, so statesReport() has something real to report. */
  .btn { font: inherit; padding: 4px 12px; border: 1px solid #357; border-radius: 6px; background: #fff; }
  .btn:hover, .btn:focus-visible { background: #eef; }
  .btn:focus-visible { outline: 3px solid #357; outline-offset: 2px; }
  .icon::before { content: "★" / "Starred"; margin-inline-end: .25em; }
  .tip { position: relative; }
  .tip::after { content: attr(data-tip); position: absolute; top: 100%; left: 0; padding: 2px 6px; background: #222; color: #fff;
    border-radius: 4px; white-space: nowrap; opacity: 0; pointer-events: none; }
  .tip:hover::after, .tip:focus-visible::after { opacity: 1; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p><button class="btn icon">Try Tab, then click</button> <button class="btn tip" data-tip="Help text">?</button></p>
<div id="lab" style="position: fixed; left: 0; top: 0; width: 0; height: 0; opacity: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+[a-z]? /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const cs = (e, p) => getComputedStyle(e, p);
  // One scenario = one shadow root at the viewport origin, removed afterwards (so hit tests never see two at once).
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };

  (async () => {
    // 1. A pseudo-element box exists only with a content value other than none/normal
    const c1 = scene('.w{width:300px}.a::before{content:"";display:block}.b::before{display:block}.c::before{content:none;display:block}.d::before{content:normal;display:block}',
      ['a', 'b', 'c', 'd'].map(k => `<div class="w"><p class=${k} id=${k}>x</p></div>`).join(''),
      (r, $) => ['a', 'b', 'c', 'd'].map(k => cs($(k), '::before').width));
    check('1 a ::before gets a box only when content is set to something other than none or normal: content:"" gives a 300px-wide block; no content, none and normal give auto', eq(c1, ['300px', 'auto', 'auto', 'auto']), c1);

    // 2. Computed content: strings, attr() resolved, counter() kept, alt text kept
    const c2 = scene('.a::before{content:""}.b::before{display:block}.c::before{content:attr(data-x)}.d::before{content:counter(n)}.e::before{content:"★" / "New:"}',
      '<p class=a id=a>a</p><p class=b id=b>b</p><p class=c id=c data-x="hello">c</p><p class=d id=d>d</p><p class=e id=e>e</p>',
      (r, $) => ['a', 'b', 'c', 'd', 'e'].map(k => cs($(k), '::before').content));
    check('2 computed content: "" stays "", missing content computes to none, attr() is resolved to "hello", counter(n) stays unresolved, alt text is kept as "★" / "New:"',
      eq(c2, ['""', 'none', '"hello"', 'counter(n)', '"★" / "New:"']), JSON.stringify(c2));

    // 3. Generated content is not in the DOM and is not selected
    const p3 = document.createElement('p'); p3.id = 'p3'; p3.textContent = 'real'; const st3 = document.createElement('style'); st3.textContent = '#p3::before{content:"GEN "}'; document.head.append(st3); lab.append(p3);
    getSelection().selectAllChildren(p3);
    const c3 = [p3.children.length, p3.childNodes.length, p3.textContent, p3.innerText, getSelection().toString()]; getSelection().removeAllRanges(); p3.remove(); st3.remove();
    check('3 the generated "GEN " is not a node (children 0, one text node), not in textContent or innerText, and not in the selection ("real")', eq(c3, [0, 1, 'real', 'real', 'real']), JSON.stringify(c3));

    // 4. Display, and elements that cannot have pseudo-element boxes
    const c4 = scene('.w{width:300px}.t::before{content:"x"}img::before,input::before,.blk::after{content:"";display:block}', '<div class=w><p class=t id=t>a</p><img id=i style="width:30px;height:30px"><input id=n><div class=blk id=d></div></div>',
      (r, $) => [cs($('t'), '::before').display, cs($('i'), '::before').width, cs($('n'), '::before').width, cs($('d'), '::after').width]);
    check('4 a ::before is inline by default; an <img> and an <input> get no box (width auto) while a <div> does (300px)', eq(c4, ['inline', 'auto', 'auto', '300px']), c4);

    // 5. Counters, read through the width of an inline-block pseudo in a monospace font
    const c5 = scene('ol{counter-reset:n;list-style:none;padding:0}li{counter-increment:n}li::before{content:counters(n,".");display:inline-block;font:20px monospace}#ref{display:inline-block;font:20px monospace}',
      '<span id=ref>0</span><ol id=o>' + Array.from({ length: 12 }, (_, i) => `<li id=l${i + 1}>x${i === 1 ? '<ol><li id=n1>y</li><li id=n2>z</li></ol>' : ''}</li>`).join('') + '</ol>',
      (r, $) => { const cw = $('ref').getBoundingClientRect().width; const n = (id) => Math.round(parseFloat(cs($(id), '::before').width) / cw);
        return [n('l1'), n('l9'), n('l10'), n('l12'), n('n1'), n('n2')]; });
    check('5 counter-reset / counter-increment with counters(n, "."): items 1, 9, 10, 12 print 1, 1, 2 and 2 characters; the nested list under item 2 prints "2.1" and "2.2" (3 characters each)', eq(c5, [1, 1, 2, 2, 3, 3]), c5);

    // 6a. pointer-events: none is skipped by hit testing, and inherited
    const c6 = scene('#u{position:absolute;left:0;top:0;width:200px;height:100px}#o{position:absolute;left:0;top:0;width:200px;height:100px;pointer-events:none}#k1{position:absolute;left:0;top:0;width:50px;height:30px;pointer-events:auto}#k2{position:absolute;left:100px;top:0;width:50px;height:30px}',
      '<div id=u></div><div id=o><button id=k1></button><button id=k2></button></div>',
      (r) => [r.elementFromPoint(10, 10).id, r.elementFromPoint(110, 10).id, r.elementFromPoint(10, 60).id]);
    check('6 pointer-events: none on an overlay lets hit testing see the element below (u); a child with pointer-events: auto is hit (k1); a child that inherits none is not (u)', eq(c6, ['k1', 'u', 'u']), c6);

    // 6b. ... but it does not disable focus, scripted clicks or the element
    const b6 = document.createElement('button'); b6.style.pointerEvents = 'none'; b6.textContent = 'b'; lab.append(b6); const L = [];
    b6.addEventListener('click', () => L.push('click')); b6.addEventListener('focus', () => L.push('focus')); b6.focus(); b6.click();
    const c6b = [L, document.activeElement === b6, b6.disabled]; b6.remove();
    check('7 a pointer-events: none button still takes focus() and click() from script (and is not disabled); only pointer hit testing skips it', eq(c6b, [['focus', 'click'], true, false]), JSON.stringify(c6b));

    // 7. Focus selectors
    const c7 = [CSS.supports('selector(:focus-visible)'), CSS.supports('selector(:focus-within)'), CSS.supports('selector(:has(:focus-visible))'), CSS.supports('selector(:focus-visible-within)')];
    check('8 :focus-visible, :focus-within and :has(:focus-visible) are valid selectors; :focus-visible-within is not', eq(c7, [true, true, true, false]), c7);

    // 8. :focus-within and :has(:focus) follow focus into a descendant
    const w8 = document.createElement('div'); w8.innerHTML = '<button id="in8">in</button>'; lab.append(w8);
    const m8 = () => [w8.matches(':focus-within'), w8.matches(':has(:focus)'), w8.matches(':focus')];
    const c8 = [m8()]; w8.querySelector('button').focus(); c8.push(m8()); w8.querySelector('button').blur(); c8.push(m8()); w8.remove();
    check('9 a wrapper matches :focus-within and :has(:focus) while a descendant has focus, never :focus itself, and none after blur', eq(c8, [[false, false, false], [true, true, false], [false, false, false]]), JSON.stringify(c8));

    // 9. A tooltip pseudo-element is part of its element for hit testing unless pointer-events: none
    const tip = (pe) => scene(`#u{position:absolute;left:0;top:50px;width:300px;height:60px}#t{position:absolute;left:0;top:0;width:60px;height:40px}#t::after{content:"tip";position:absolute;left:0;top:40px;width:200px;height:40px;${pe}}`,
      '<div id=u></div><button id=t>?</button>', (r) => r.elementFromPoint(100, 70).id);
    const c9 = [tip(''), tip('pointer-events:none')];
    check('10 a tooltip ::after below its button: hit testing over it returns the button (t) unless the pseudo-element has pointer-events: none, then the element behind (u)', eq(c9, ['t', 'u']), c9);

    // 10. Popovers: hint does not close auto popovers, another auto does
    const mk = (id, kind) => { const d = document.createElement('div'); d.id = id; d.popover = kind; d.textContent = id; lab.append(d); return d; };
    const A = mk('pa', 'auto'), B = mk('pb', 'auto'), H = mk('ph', 'hint');
    const open = () => [A, B, H].map(x => x.matches(':popover-open'));
    A.showPopover(); const s1 = open(); H.showPopover(); const s2 = open(); B.showPopover(); const s3 = open();
    [A, B, H].forEach(x => { try { x.hidePopover(); } catch (e) { /* already closed */ } x.remove(); });
    check('11 popover="hint": opening a hint leaves an open auto popover open; then opening another auto popover closes the first (and the hint)', eq([s1, s2, s3], [[true, false, false], [true, false, true], [false, true, false]]), JSON.stringify([s1, s2, s3]));

    // 11. Interest invokers: feature detection (Chrome 153 only; support elsewhere not measured)
    const c11 = [Object.hasOwn(HTMLButtonElement.prototype, 'interestForElement'), CSS.supports('selector(:interest-source)'), CSS.supports('selector(:interest-target)'), CSS.supports('interest-delay: 1s'), CSS.supports('interest-delay: bogus'), 'popover' in HTMLElement.prototype];
    check('12 [Chrome 153] interestfor feature detection: interestForElement exists, :interest-source, :interest-target and interest-delay parse, a bogus delay does not', eq(c11, [true, true, true, true, false, true]), c11);

    // 12. statesReport(): audit stylesheets
    const statesReport = () => {
      const sels = new Set(); const rules = [];
      const walk = (list) => { for (const r of list) {
        if (r.cssRules && !(r instanceof CSSStyleRule)) walk(r.cssRules);
        else if (r instanceof CSSStyleRule) { rules.push(r); r.selectorText.split(',').forEach(s => sels.add(s.trim())); if (r.cssRules) walk(r.cssRules); } } };
      for (const s of document.styleSheets) { try { walk(s.cssRules); } catch (e) { /* cross-origin sheet */ } }
      const out = { rules: rules.length, outlineRemovedNoReplacement: [], hoverWithoutFocusVisible: [], iconContentWithoutAlt: [], pointerNoneOnInteractive: [] };
      const replaced = rules.some(r => /:focus-visible/.test(r.selectorText) && (r.style.outlineStyle !== '' || r.style.boxShadow !== ''));
      for (const r of rules) {
        const sel = r.selectorText;
        if (/:focus(?![-\w])/.test(sel) || /^(button|a|input|select|textarea)\b/.test(sel)) {
          if ((r.style.outlineStyle === 'none' || r.style.outlineWidth === '0px') && !replaced) out.outlineRemovedNoReplacement.push(sel); }
        for (const part of sel.split(',').map(x => x.trim())) if (/:hover/.test(part) && !sels.has(part.replace(':hover', ':focus-visible')) && !sels.has(part.replace(':hover', ':focus'))) out.hoverWithoutFocusVisible.push(part);
        if (/::(before|after|marker)/.test(sel)) { const c = r.style.content; if (c && c !== 'none' && c !== 'normal' && !/ \/ /.test(c) && /^(url\(|"[^\w\s"]{1,2}"$)/.test(c)) out.iconContentWithoutAlt.push(sel); }
        if (/(^|[\s>+~])(button|a|input|select|textarea)\b|\[role=button\]/.test(sel) && r.style.pointerEvents === 'none') out.pointerNoneOnInteractive.push(sel); }
      return out; };
    window.statesReport = statesReport;
    const rep = statesReport();
    check('13 statesReport(): reads this page\'s rules and finds no outline removed without a :focus-visible replacement, no :hover without a :focus-visible twin, no icon content without alt text, no pointer-events: none on a button or link',
      rep.rules >= 8 && rep.outlineRemovedNoReplacement.length === 0 && rep.hoverWithoutFocusVisible.length === 0 && rep.iconContentWithoutAlt.length === 0 && rep.pointerNoneOnInteractive.length === 0, rep);

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
    console.log(rep);
  })();
</script>
```

How to use it: remove the page's `:focus-visible` rule and replace it with `button:focus { outline: none }` to see check 13; delete the alt text in the page's `.icon::before` rule; run `statesReport()` in the console. Then Tab through the two buttons at the top and click them with the mouse to see the focus rows of section 4.6 yourself (real input cannot be scripted from the page).

---

## 8. Real-world applications

- **Icons and badges from CSS**, with alt text or empty alt.
- **Required markers, external-link arrows, quotes, breadcrumbs separators.**
- **Numbered headings and legal outlines** with counters.
- **List bullets and custom markers** with `::marker`.
- **Brand selection colours** with `::selection`.
- **Focus rings** in a design system: one `:focus-visible` rule, `:focus-within` for composite fields.
- **Click-through overlays and decorations** with `pointer-events: none`.
- **Tooltips and hover cards**: CSS-only for simple text, `popover="hint"` or interest invokers where supported.
- **Angular/React/Next.js**: component libraries often ship icons as `::before` content or as inline SVG; check the accessible name, and keep focus styles in a shared layer (L33).

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| `::before` / `::after` content | no extra markup | not in the DOM; accessible name effects; limited interactivity |
| Real element (`<span>`, `<svg>`) | in the DOM, selectable, labelled normally | extra markup |
| `:focus` | simple | shows the ring on mouse clicks on buttons |
| `:focus-visible` | ring where it helps | a heuristic; verify in your browsers |
| `:focus-within` | style a container | matches for mouse focus too |
| `pointer-events: none` | click-through | does not disable keyboard or script |
| `disabled` / `inert` | actually disables | different semantics (not measured here) |
| CSS tooltip | simple | hover and focus only if you write both; name side effects |
| `popover="hint"` / `interestfor` | UA behaviour, top layer | newer; support not retrieved |

---

## 10. Common mistakes and misconceptions

1. **Expecting `::before` without `content`** to do anything.
2. **Putting important text in `content`**: it is not in the DOM or selection, and its accessible name effects need care.
3. **An icon-only button with `content` and no alt text** (name is the symbol).
4. **Always-present tooltip text in `::after`** changing the control's name.
5. **`outline: none` without a replacement.**
6. **Hover styles with no `:focus-visible` twin.**
7. **Using `:focus` for rings** and showing them on mouse clicks.
8. **Believing `:focus-visible` is deterministic.** It is a heuristic.
9. **Treating `pointer-events: none` as "disabled".**
10. **Styling `::marker` with a background or padding** and expecting it to apply.
11. **Using `::selection` to change size or layout.**
12. **Expecting `getComputedStyle().content` to show a counter's value.**

---

## 11. Debugging techniques

1. `getComputedStyle(el, '::before').content`: `none`? Then there is no box.
2. `getComputedStyle(el, '::before').width` with `display: block`: a number means a box exists, `auto` does not.
3. DevTools Elements panel shows the pseudo-elements and the Accessibility pane shows the computed name.
4. `document.activeElement` and `el.matches(':focus-visible')` in the console, then try mouse and keyboard.
5. `document.elementFromPoint(x, y)` to see who receives a pointer event.
6. For a tooltip that never shows: check `pointer-events`, `overflow` clipping, `z-index`/stacking (L20) and whether the focus selector exists.
7. For a ring that is missing: search for `outline: none` and for `:focus` rules.
8. Emulate "focus" states in DevTools (force `:hover`, `:focus-visible`).
9. Run `statesReport()`.

---

## 12. Best practices

- Write the alt-text form for icons, with a single-value fallback first, and use an empty alt for decoration.
- Keep a single `:focus-visible` rule for rings and never remove outlines without replacing them.
- Give every `:hover` style a `:focus-visible` twin.
- Use `pointer-events: none` for click-through decoration only.
- Make tooltips available to keyboard and assistive technology, not only hover.
- Use counters for numbering instead of typed numbers.
- Check your support target for `::marker`, alt text and hint popovers.

---

## 13. Exercises

Predict first, then check. E1–E10 were measured in Chrome 153 (E2, E3, E6–E9 with the accessibility tree or real input outside the page).

**E1.** `p::before { display: block }` with no `content`, in a 300px container: computed width? With `content: ""`?
<details markdown="1"><summary>Answer</summary>`auto`; `300px`.</details>

**E2.** `button::before { content: "★ " }` on `<button>Save</button>`: accessible name? With `content: "★ " / ""`?
<details markdown="1"><summary>Answer</summary>`★ Save`; `Save`.</details>

**E3.** An icon-only `<button>` with `::before { content: "✖" }`: name? With `content: "✖" / "Close"`?
<details markdown="1"><summary>Answer</summary>`✖`; `Close`.</details>

**E4.** `li::marker { color: red; background: blue }`: which applies?
<details markdown="1"><summary>Answer</summary>Red applies; the background does not.</details>

**E5.** Nested `ol` with `counter-reset: n` on each `ol`, `counter-increment: n` on each `li`, `content: counters(n, ".")`: what does the first item of the nested list under item 2 print?
<details markdown="1"><summary>Answer</summary>`2.1`.</details>

**E6.** After a mouse click on a `<button>`, which of `:focus` and `:focus-visible` match? After Tab?
<details markdown="1"><summary>Answer</summary>Click: `:focus` only. Tab: both.</details>

**E7.** Click a text `<input>`: `:focus-visible`?
<details markdown="1"><summary>Answer</summary>Yes.</details>

**E8.** An overlay with `pointer-events: none` over a div; a child button has `pointer-events: auto`, a sibling button does not. What does `elementFromPoint` return over each?
<details markdown="1"><summary>Answer</summary>Over the overlay: the div below; over the `auto` button: the button; over the sibling button (which inherited `none`): the div below.</details>

**E9.** A `pointer-events: none` button: does `focus()` work? `click()`? Tab then Enter?
<details markdown="1"><summary>Answer</summary>Yes, yes, and yes (focus then click); `:hover` does not match.</details>

**E10.** An open `popover="auto"` A. You open a `popover="hint"`; then another auto popover B. State of A at each step?
<details markdown="1"><summary>Answer</summary>A stays open when the hint opens; A closes when B opens (and the hint closes too).</details>

---

## 14. Active recall (without looking)

1. When does a `::before` generate a box, and what is its default display?
2. What does generated content not appear in?
3. How do you give an icon alt text, and what does an empty alt do?
4. How do you read a counter's printed value, and why does `getComputedStyle().content` not show it?
5. What can `::marker` and `::selection` not do?
6. Which interactions match `:focus-visible`, and why do you not rely on it being exact?
7. What does `:focus-within` match?
8. What does `pointer-events: none` leave working?
9. Why does a pseudo-element tooltip need `pointer-events: none`, and what does it do to the accessible name?
10. What does `statesReport()` flag?

---

## 15. Interview preparation

1. **Why does my `::before` not show?** No `content` (or `none`/`normal`), or the element cannot have one (an `<img>`, `<input>`).
2. **Is generated content accessible?** It joins the accessible name in Chrome's tree; use alt text or empty alt deliberately.
3. **`:focus` or `:focus-visible`?** `:focus-visible` for the ring; `:focus` shows it on mouse clicks on buttons.
4. **Why did my focus ring disappear?** `outline: none` or a `:focus` rule with no replacement.
5. **Does `pointer-events: none` disable a button?** No: it still takes focus, keyboard activation and script clicks.
6. **How do you make a tooltip keyboard accessible?** Show it on `:focus-visible` as well as `:hover` and associate it with the control; or use `popover="hint"` where supported.
7. **What can I style on `::marker`?** Colour, size and `content` are measured; the background is ignored.
8. **How do you number headings without typing numbers?** `counter-reset`, `counter-increment`, `counters()`.

---

## 16. Key takeaways

- A `::before` or `::after` has a box only when `content` is not `none` or `normal`; it is inline by default and is not in the DOM, `innerText` or the selection.
- Generated text joins the accessible name; the slash form gives alt text and an empty alt makes it decorative; always-present tooltip text changes the name.
- `::marker` takes colour, size and content, not background; `::selection` cannot change layout.
- `:focus-visible` is a browser heuristic (mouse click on a button: no; keyboard and text fields: yes); `:focus-within` follows descendants.
- `pointer-events: none` is inherited and removes mouse hit testing only; the element stays focusable and operable.
- A tooltip pseudo-element needs `pointer-events: none`, both hover and focus selectors, and an accessible association.
- Check support for `::marker`, alt text and hint popovers before relying on them.

---

## 17. References

- MDN: [`content`](https://developer.mozilla.org/en-US/docs/Web/CSS/content), [`::marker`](https://developer.mozilla.org/docs/Web/CSS/::marker), [`:focus-visible`](https://developer.mozilla.org/docs/Web/CSS/Reference/Selectors/:focus-visible), [Using interest invokers](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API/Using_interest_invokers), [`pointer-events`](https://developer.mozilla.org/en-US/docs/Web/CSS/pointer-events).
- Specifications: [CSS Generated Content Level 3](https://www.w3.org/TR/css-content-3), [CSS Pseudo-Elements Level 4](https://www.w3.org/TR/css-pseudo-4/), [Selectors Level 4](https://www.w3.org/TR/selectors-4/#the-focus-visible-pseudo).
- Guides: [Chrome: accessible generated content](https://developer.chrome.com/docs/modern-web-guidance/guides/accessibility/accessible-generated-content), [Sara Soueidan: alternative text for CSS-generated content](https://sarasoueidan.com/blog/alt-text-for-css-generated-content).
- Support: [explorer: alt text for generated content](https://web-platform-dx.github.io/web-features-explorer/features/alt-text-generated-content), [explorer: `:focus-visible`](https://web-platform-dx.github.io/web-features-explorer/features/focus-visible), [explorer: `::marker`](https://web-platform-dx.github.io/web-features-explorer/features/marker), [caniuse: alt text](https://caniuse.com/wf-alt-text-generated-content).

*Say `next` for Lesson 40 — Styling Form Controls.*
