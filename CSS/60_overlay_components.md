---
layout: default
title: "Lesson 60 — Dialogs, Menus, Tabs, Accordions, Tooltips"
---
# Lesson 60 — Dialogs, Menus, Tabs, Accordions, Tooltips

> Module 24 — Advanced patterns and real-world interface engineering · Lesson 3 of 4 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 59](59_tables_and_forms.md) · Next: Lesson 61 — Theming Systems and Reusable UI Primitives *(say `next`)*

**Prerequisites:** [Lesson 21](21_overlays_and_top_layer.md) and [Lesson 44](44_emerging_platform.md) (required). Relevant: [Lesson 20](20_stacking_contexts.md) (stacking), [Lesson 36](36_transforms_transitions.md) and [Lesson 38](38_scroll_and_view_transitions.md) (transitions and `@starting-style`), [Lesson 58](58_app_shell_navigation.md) (shell, anchored popover, scroll lock), [Lesson 59](59_tables_and_forms.md) (`:user-invalid`, `:has()`), [Lesson 45](45_a11y_visual.md) (focus and accessibility).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. **In the page:** the playground in section 7 passes 14/14 and was mutation-tested with 28 deliberate breakages; all 28 fail at least one check (the first round had one survivor, repaired). **Outside the page** (Playwright with real mouse and keyboard input, once each): modal focus order and Escape, backdrop clicks, popover menu focus and light dismiss, radio arrow keys, `<summary>` keys and an interest-invoker tooltip with hover delay. **Reported** (from web pages, with the date of the page): support status of `interestfor` and of `details[name]` and `::details-content` in other browsers. **Not measured:** Safari and Firefox, touch, screen readers (the roles and announcements these patterns need), arrow-key menu navigation, focus management inside menus beyond Tab, `popover` on mobile, right-to-left, and performance. The playground's first check lists the features this browser must support; it reports which ones are missing in another browser.
>
> **What went wrong, kept in view.** (1) My first popover-flip probe gave `y = 0` for a menu with `position-try-fallbacks: flip-block`, not the 460 I expected. I tried four variants before the cause showed: the popover's **computed `top` was `0px`** even though I never set it, so the flipped `bottom: anchor(top)` was over-constrained and ignored. Adding `inset: auto` (or using a custom `@position-try` that sets `top: auto`) gave 460. I infer that the user-agent style for `[popover]` sets `inset: 0`; I read the computed value, not the stylesheet source. (2) The first mutation round left one survivor: a mutation that changed which outside button the focus test tried to focus still passed because focus stays on the dialog's own button either way. The test now uses one helper for both a control (focus works before the dialog opens) and the modal case. (3) The first time I read the focus order inside the modal the sequence `b, close, "", a, b` included an empty entry; that is focus leaving the page content (browser UI) and not a trap (4.3). (4) I did not test arrow-key navigation inside the menu, so the lesson says nothing about it.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L21)* What does `showModal()` do that `show()` does not?
2. *(L44)* What do `anchor-name`, `position-anchor` and `top: anchor(bottom)` do together?
3. *(L36, L38)* What three things does an exit animation of a `display: none` element need?
4. *(L59)* Why use `:has(:user-invalid)` instead of `:has(:invalid)` for messages?
5. *(L58)* What stops scroll chaining from an inner scroller to the page?
6. *(L20)* Why can an overlay inside a transformed ancestor be clipped or covered, and what avoids it?

(Answers: 1. the top layer, `::backdrop`, inertness of the rest of the page, focus handling and Escape · 2. the popover is positioned relative to the named anchor element · 3. `@starting-style` for entry, and transitions of `display` and `overlay` with `allow-discrete` · 4. `:invalid` matches at load, `:user-invalid` only after the user interacted · 5. `overscroll-behavior: contain` · 6. the overlay lives in the stacking context and containing block of that ancestor; the top layer escapes both)

---

## 1. Learning objectives

By the end you can:

- Build an exclusive accordion with `<details name>` and animate its height with `::details-content` and `interpolate-size`.
- Use a modal `<dialog>` and state exactly what the browser does for focus, inertness, backdrop clicks and Escape, and what it does not (scroll lock).
- Choose between `popover="auto"`, `manual` and `hint`, and predict which popovers close when another opens.
- Anchor a menu to its button and make it flip near the viewport edge, including the trap in the popover default style.
- Build tabs with CSS-only techniques and say what each gives up; build a tooltip with an interest invoker and say what is known about its support.

---

## 2. Context and motivation

These five components used to need JavaScript for behaviour that the platform now provides: `<dialog>` for modals, the Popover API for menus and light dismiss, `<details name>` for accordions, interest invokers for hover and focus tooltips, and anchor positioning for placement. CSS is what makes them look right and, increasingly, what carries their state (`:modal`, `:popover-open`, `[open]`, `:has(:checked)`).

Two cautions. This course measures in **one browser**; several of these features are new, and the support notes are Reported from pages dated as stated. And CSS cannot supply semantics: tab widgets need roles, labels and keyboard behaviour that native `<details>` and `<dialog>` give but a pile of radio buttons does not. Where I measured behaviour with real keys I say so; where I did not, I say that.

---

## 3. Conceptual explanation (mental model)

Each component is a **state machine owned by the browser** plus a **skin owned by CSS**:

| Component | Native primitive | State you style | Browser provides | You provide |
|---|---|---|---|---|
| Accordion | `<details name>` | `[open]`, `::details-content` | toggle, exclusivity, keyboard (Enter/Space) | animation, layout |
| Modal | `<dialog>` + `showModal()` | `:modal`, `::backdrop` | top layer, inert page, focus in and back, Escape | scroll lock, entry/exit animation |
| Menu / popover | `popover`, `popovertarget` | `:popover-open` | top layer, light dismiss, Escape, focus return | placement, flip, item navigation |
| Tooltip | `popover="hint"` + `interestfor` | `:popover-open`, `:interest-source` | hover and focus triggers with delay | styling, content |
| Tabs | none (radio inputs, `:target`, or ARIA widget) | `:checked`, `:target` | little | roles, keys, panel logic |

```
trigger (button) ──popovertarget / interestfor / showModal()──▶ top layer
      ▲                                                              │
      └────────── focus returns on close (dialog, popover) ◀────────┘
position: anchor-name on trigger, position-anchor + anchor() / position-area on the popup
```

---

## 4. Technical explanation

### 4.1 Accordions with `<details name>` (measured)

- **Exclusivity.** Two `<details name="g">`: opening the second closed the first (`[false, true]`); a third without a name left the others alone (`[true, true]`) (check 2). Reported: `details[name]` has been Baseline newly available since 2024-09-03 (web-features data).
- **Keys (outside the page).** Enter and Space on a focused `<summary>` both toggled the element (true after Enter, false after Space).
- **Animating the height.** With `details::details-content { height: 0; overflow: clip; transition: height .5s linear, content-visibility .5s linear allow-discrete }` and `details[open]::details-content { height: auto }`:
  - with `:root { interpolate-size: allow-keywords }` the details element went 20px (closed) → about 70px half-way → 120px; closing passed through about 73px and ended at 20px (check 3);
  - **without** `interpolate-size` the same rules did not animate (already 120px after 250ms, check 4), because `height: 0` to `auto` is not interpolable by default.
  `::details-content` is Reported as Baseline newly available since September 2025 (a page updated in May 2026); `interpolate-size` and `calc-size()` support is covered in Lesson 44.
- **Trade-off (Reported by Chrome's guidance).** Exclusive accordions can hurt users who want to compare sections or who magnify the screen, because content shifts out of view; use them deliberately.

### 4.2 Modal dialogs (measured)

`showModal()`:

- moved focus **into** the dialog (`activeElement` = the dialog's button) and **ignored** a `focus()` call on a button outside it, which worked before the dialog opened (check 5);
- sent a click at a point outside the dialog to the **dialog element** (the backdrop belongs to it);
- on `close()` returned focus to the element that had it before opening (the opener).

What it does **not** do: lock page scrolling. `body:has(dialog:modal) { overflow: hidden }` did (computed `hidden` while open, `visible` after, check 6); use `scrollbar-gutter: stable` (Lesson 58) so locking does not shift the layout on classic scrollbars. An `inert` subtree cannot take focus (the active element stayed empty) and is not hit-testable: a point over it hit `BODY` (check 7). `showModal()` makes the rest of the document inert for you; `inert` is the tool when building your own overlay.

### 4.3 Dialog keyboard and backdrop behaviour (outside the page)

With real input in Chrome 153:

- **Tab inside a modal** with three buttons moved `A → B → Close → (nothing) → A`: the empty step is focus leaving the page content for the browser UI, then returning. It is **not** a strict trap. Plan for it; do not assume Tab never leaves.
- **Escape** closed the modal and returned focus to the opener button.
- **Click on the backdrop:** with `closedby="any"` the dialog closed; with the default modal behaviour it stayed open. `closedby` support is Baseline newly available since December 2026 (Lesson 21); the attribute exists in Chrome 153 (check 1).

### 4.4 Popovers: which close, which stay (measured)

- `popover` (auto): opening a second popover closed the first (`[false, true]`).
- `popover="manual"`: both stayed open.
- A popover **nested** in an open one (child in the DOM) kept its parent open (check 8).
- Outside the page: opening a menu with its invoker button left focus **on the invoker**; Tab moved to the first item; Escape closed the menu and put focus back on the invoker; a click outside closed it (light dismiss).
- I did not test arrow-key navigation among items; the Popover API does not define it, so a menu needs script for roving focus (not measured).

### 4.5 Anchored menus and the inset trap (measured)

A button 560px down in a 600px viewport, menu `position: fixed; top: anchor(bottom); height: 100px`:

| Placement | Menu y | Result |
|---|---:|---|
| `top: anchor(bottom)`, no fallback | 581 | overflows the viewport (bottom edge at 681) (check 9) |
| the same plus `position-try-fallbacks: flip-block` | **0** | **not flipped**; computed `top` was `0px` (check 10) |
| `inset: auto` added to the previous | 460 | flipped above the button (bottom at 560) (check 11) |
| `position-area: bottom span-right`, no fallback | 500 | squeezed against the viewport edge |
| the same plus `flip-block` | 460 | above the button (check 12) |

The trap: a popover starts with `top: 0` (I infer the user-agent style sets `inset: 0`); flipping a declared `top` into `bottom` leaves the other inset in place, and the box is over-constrained. Always write `inset: auto` (or reset the insets) on an anchored popover, or use `position-area`, which does not have the problem in this measurement.

### 4.6 Tabs: CSS-only patterns and what they lack (measured)

- **Radio inputs + `:has(:checked)`:** one panel visible at a time; clicking the second radio switched panels (check 13). Outside the page, ArrowRight on the focused first radio **selected and focused the second** (native radio-group behaviour). So the arrow keys of a tab strip come free; what is missing is the `tablist`/`tab`/`tabpanel` semantics.
- **`:target`:** with a default first panel (`section:first-of-type:not(:has(~ :target))`) the first panel showed at load and the targeted one after the hash changed (check 14). Each tab changes the URL and the history; no keyboard arrows.
- Both are **CSS-only conveniences, not accessible tab widgets**: I did not run a screen reader. If you need the tab pattern's announcements, use the ARIA roles with script, or a different pattern (an accordion or a list of links).
- The new `::scroll-marker`, `::scroll-marker-group` and `::scroll-button()` pseudo-elements are supported in Chrome 153 (check 1 reads their `CSS.supports` result); I did not build with them and make no other claim.

### 4.7 Tooltips and interest invokers (outside the page, measured)

`<button interestfor="tip">` with `<div id="tip" popover="hint">`: the popover was **closed 100ms after hover**, **open at 1300ms**, closed again after the pointer left, and **open after keyboard focus on the button** (waited 1200ms). I did not measure the exact delay, the `interest-delay` properties, or touch behaviour. Reported: it shipped in Chromium 142 (October 2025, from the polyfill's README) and a compatibility table showed no support in Firefox or Safari at the time of reading; a polyfill exists. Treat it as progressive enhancement; a tooltip must not be the only way to read essential information.

### 4.8 What this lesson cannot tell you

- Other engines, touch devices, assistive technology.
- Keyboard patterns for menus (arrows, Home/End), typeahead, focus traps beyond Tab.
- Nested modals, stacked dialogs and popovers inside dialogs.
- Performance with many popovers and animation cost of `height` transitions.
- Right-to-left placement with logical `position-area`.

### 4.9 Source classification

| Claim | Class | Basis |
|---|---|---|
| Feature support flags in this browser | Implementation behaviour (Chrome 153), measured | Check 1 |
| `details[name]` exclusivity | Standard (HTML), measured | Check 2 |
| `::details-content` + `interpolate-size` animates; without it does not | Standard/implementation, measured | Checks 3, 4 |
| `details[name]` Baseline since 2024-09-03; `::details-content` since September 2025 | Reported | Web-features pages, dated in the text |
| Modal focus, inertness, return of focus | Standard (HTML), measured | Checks 5, 7 |
| Scroll lock needs CSS | Standard, measured | Check 6 |
| Popover auto/manual/nested rules | Standard (Popover API), measured | Check 8 |
| Inset trap with `flip-block`; `inset: auto` fix | Implementation behaviour (Chrome 153), measured; cause inferred | Checks 9 to 12 |
| Radio and `:target` tabs | Standard, measured; accessibility not tested | Checks 13, 14 |
| Keyboard, Escape, backdrop, light dismiss | Implementation behaviour (Chrome 153), measured with real input | Sections 4.3, 4.4, 4.6 |
| `interestfor` behaviour; shipped in Chromium 142; no Firefox/Safari support | Behaviour measured; support Reported | Section 4.7 |
| Exclusive accordions can hurt magnifier users | Reported (Chrome guidance) | Section 4.1 |
| Other engines, AT, menu arrows, touch | Not measured | Section 4.8 |

---

## 5. Syntax and examples

```html
<!-- exclusive accordion -->
<section class="accordion">
  <details name="faq" open><summary>One</summary>…</details>
  <details name="faq"><summary>Two</summary>…</details>
</section>
```

```css
:root { interpolate-size: allow-keywords; }
.accordion details::details-content {
  height: 0; overflow: clip;
  transition: height .25s ease, content-visibility .25s ease allow-discrete;
}
.accordion details[open]::details-content { height: auto; }
@media (prefers-reduced-motion: reduce) { .accordion details::details-content { transition: none; } }
```

```html
<!-- modal -->
<button id="open">Edit</button>
<dialog id="dlg" closedby="any"><form method="dialog">…<button>Close</button></form></dialog>
<script>open.onclick = () => dlg.showModal();</script>
```

```css
body:has(dialog:modal) { overflow: hidden; }
dialog::backdrop { background: color-mix(in oklab, black 50%, transparent); }
```

```html
<!-- anchored menu -->
<button popovertarget="menu" style="anchor-name: --menu-btn">Menu</button>
<div id="menu" popover>…</div>
```

```css
#menu { position: fixed; position-anchor: --menu-btn; inset: auto; top: anchor(bottom); left: anchor(left);
  margin: 0; position-try-fallbacks: flip-block; }
/* or: position-area: bottom span-right; position-try-fallbacks: flip-block; */
```

```html
<!-- CSS-only tabs: radio inputs -->
<div class="tabs">
  <input type="radio" name="t" id="t1" checked><label for="t1">One</label>
  <input type="radio" name="t" id="t2"><label for="t2">Two</label>
  <section id="p1">…</section><section id="p2">…</section>
</div>
<!-- tooltip -->
<button interestfor="tip">Hover or focus</button><div id="tip" popover="hint">Hint</div>
```

```css
.tabs section { display: none; }
.tabs:has(#t1:checked) #p1, .tabs:has(#t2:checked) #p2 { display: block; }
```

---

## 6. Step-by-step behaviour: "the anchored menu does not flip"

1. The menu is a popover: when shown, the user-agent style gives it `top: 0` (and the other insets) in addition to your `top: anchor(bottom)`.
2. Without room below the button, `flip-block` tries the flipped version: `top: anchor(bottom)` becomes `bottom: anchor(top)`.
3. `top: 0` is still present, so top, bottom and a fixed height over-constrain the box; the browser ignores `bottom` and keeps `top: 0`.
4. The menu stays at y = 0 (or wherever the remaining `top` puts it) and looks as if the fallback did nothing.
5. Set `inset: auto` before your anchored insets; now the flipped declaration is the only vertical inset and the menu sits above the button.
6. Alternatively use `position-area`, which positions inside a region of the anchor grid and flips as a whole.

---

## 7. Visual demonstration: the playground and the outside-the-page probe

### 7.1 Playground

Save as `play.html` and open it in Chrome. It builds each component in an iframe, drives it with script, and reads state, rectangles and computed styles. Check 1 prints the features your browser lacks, if any.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L60 Overlay and disclosure components playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: feature support flags of this browser, exclusive <code>&lt;details name&gt;</code> accordions and their height animation (<code>::details-content</code> with <code>interpolate-size</code>), modal dialog focus, scroll lock and <code>inert</code>, popover light-dismiss rules, anchored menus that flip near the viewport edge (and the inset trap of the popover user-agent style), and CSS-only tab patterns. Keyboard, Escape, backdrop clicks and hover delays were measured outside the page with real input.</p>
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



  // ================= helpers (course tooling) =================
  const fr = async (html, css = '', w = 800, h = 600) => {
    const f = document.createElement('iframe'); f.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;border:0`;
    f.srcdoc = `<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;font:16px/1.25 Arial}${css}</style>${html}`;
    document.body.append(f); await new Promise((r) => (f.onload = r)); await frames(2);
    const d = f.contentDocument, w2 = f.contentWindow; const rnd = (n) => Math.round(n * 10) / 10;
    return { d, w: w2, $: (s) => d.querySelector(s), r: (s) => { const b = d.querySelector(s).getBoundingClientRect(); return { x: rnd(b.x), y: rnd(b.y), w: rnd(b.width), h: rnd(b.height) }; }, cs: (s, p) => w2.getComputedStyle(d.querySelector(s))[p], done: () => f.remove() };
  };
  const S = (s) => CSS.supports('selector(' + s + ')');
  const shown = (f, s) => f.$(s).matches(':popover-open');

  // ================= checks =================
  (async () => {
    // ---- support in THIS browser (the lesson's numbers are for Chrome 153) ----
    const sup = { detailsContent: S('::details-content'), scrollMarker: S('::scroll-marker'), scrollButton: S('::scroll-button(*)'), interestSource: S(':interest-source'), modal: S(':modal'), userInvalid: S(':user-invalid'), interpolate: CSS.supports('interpolate-size', 'allow-keywords'), positionTry: CSS.supports('position-try-fallbacks', 'flip-block'), positionArea: CSS.supports('position-area', 'bottom'), closedby: 'closedBy' in HTMLDialogElement.prototype, interestfor: 'interestForElement' in HTMLButtonElement.prototype, commandfor: 'commandForElement' in HTMLButtonElement.prototype, detailsName: 'name' in HTMLDetailsElement.prototype, inert: 'inert' in HTMLElement.prototype };
    check('this browser supports every feature used below (Chrome 153 does; a failure here in another browser tells you which feature is missing there)', Object.values(sup).every(Boolean), Object.keys(sup).filter((k) => !sup[k]));
    // ---- details accordion ----
    {
      const f = await fr('<details id=a name=g open><summary>A</summary>pa</details><details id=b name=g><summary>B</summary>pb</details><details id=c><summary>C</summary>pc</details>');
      f.$('#b').open = true; await sleep(50); const named = [f.$('#a').open, f.$('#b').open];
      f.$('#c').open = true; await sleep(30); const unnamed = [f.$('#b').open, f.$('#c').open]; f.done();
      check('details with the same name are exclusive: opening B closes A ([false, true]); a details without a name does not close the others ([true, true])', eq(named, [false, true]) && eq(unnamed, [true, true]), [named, unnamed]);
    }
    {
      const css = 'details::details-content{height:0;overflow:clip;transition:height .5s linear,content-visibility .5s linear allow-discrete}details[open]::details-content{height:auto}';
      const run = async (extra) => { const f = await fr('<details id=d><summary>S</summary><div style="height:100px">content</div></details>', extra + css); const closed = f.r('details').h; f.$('#d').open = true; await sleep(250); const mid = f.r('details').h; await sleep(600); const end = f.r('details').h; f.$('#d').open = false; await sleep(250); const midClose = f.r('details').h; await sleep(600); const fin = f.r('details').h; f.done(); return { closed, mid, end, midClose, fin }; };
      const a = await run(':root{interpolate-size:allow-keywords}'), b = await run('');
      check('with interpolate-size: allow-keywords the details height animates to and from auto: closed 20, about 70 half-way open, 120 open, between 20 and 120 half-way closed, 20 again', a.closed === 20 && a.mid > 40 && a.mid < 100 && a.end === 120 && a.midClose > 30 && a.midClose < 110 && a.fin === 20, a);
      check('without interpolate-size the same rules do not animate height: it is already 120 after 250ms', b.mid === 120 && b.end === 120, b);
    }
    // ---- dialog ----
    {
      const f = await fr('<button id=inv>open</button><button id=other>other</button><dialog id=dlg><button id=in>in</button></dialog>', 'body:has(dialog:modal){overflow:hidden}');
      const tryOther = () => { f.$('#other').focus(); return f.d.activeElement.id; };
      const control = tryOther(); f.$('#inv').focus(); f.$('#dlg').showModal(); await sleep(50);
      const inside = f.d.activeElement.id; const stay = tryOther(); const ov = f.cs('body', 'overflow'); const hit = f.d.elementFromPoint(5, 5).tagName; f.$('#dlg').close(); await sleep(50);
      const back = f.d.activeElement.id, ov2 = f.cs('body', 'overflow'); f.done();
      check('showModal moves focus into the dialog, a focus() call on an outside button is ignored (focus stays on "in", while the same call worked before the dialog opened), a click at a point outside lands on the DIALOG (backdrop), and close() returns focus to the opener', control === 'other' && inside === 'in' && stay === 'in' && hit === 'DIALOG' && back === 'inv', [control, inside, stay, hit, back]);
      check('body:has(dialog:modal) { overflow: hidden } locks page scrolling while modal and releases it on close (hidden then visible)', ov === 'hidden' && ov2 === 'visible', [ov, ov2]);
    }
    {
      const f = await fr('<div id=d inert><button id=b>x</button></div><button id=o>o</button>');
      f.$('#b').focus(); const a = f.d.activeElement.id; const el = f.d.elementFromPoint(10, 10); f.done();
      check('an inert subtree cannot take focus (activeElement stays empty) and is not hit-testable (the point lands on BODY)', a === '' && el.tagName === 'BODY', [a, el.tagName]);
    }
    // ---- popovers ----
    {
      const f = await fr('<div id=a popover>a</div><div id=b popover>b</div><div id=m1 popover=manual>m1</div><div id=m2 popover=manual>m2</div><div id=p popover><div id=c popover>child</div></div>');
      f.$('#a').showPopover(); f.$('#b').showPopover(); const auto = [shown(f, '#a'), shown(f, '#b')];
      f.$('#m1').showPopover(); f.$('#m2').showPopover(); const man = [shown(f, '#m1'), shown(f, '#m2')];
      f.$('#p').showPopover(); f.$('#c').showPopover(); const nest = [shown(f, '#p'), shown(f, '#c')]; f.done();
      check('popover=auto: opening a second popover closes the first ([false, true]); popover=manual: both stay open; a popover nested in an open one keeps its parent open', eq(auto, [false, true]) && eq(man, [true, true]) && eq(nest, [true, true]), { auto, man, nest });
    }
    // ---- anchored menu near the edge ----
    {
      const menu = async (style) => { const f = await fr(`<button id=b style="position:absolute;top:560px;left:100px;anchor-name:--a">Menu</button><div id=p popover style="margin:0;position:fixed;position-anchor:--a;height:100px;${style}">M</div>`); f.$('#p').showPopover(); await sleep(100); const r = { y: f.r('#p').y, top: f.cs('#p', 'top') }; f.done(); return r; };
      const none = await menu('top:anchor(bottom);left:anchor(left)'), flip = await menu('top:anchor(bottom);left:anchor(left);position-try-fallbacks:flip-block'), flipAuto = await menu('inset:auto;top:anchor(bottom);left:anchor(left);position-try-fallbacks:flip-block');
      check('a menu placed under a button 560px down in a 600px viewport overflows without a fallback (y = 581, bottom edge at 681)', none.y === 581 && none.y + 100 > 600, none);
      check('trap: position-try-fallbacks: flip-block on a popover does NOT flip it (y = 0): its computed top is 0px, not auto', flip.y === 0 && flip.top === '0px', flip);
      check('with inset: auto added, flip-block moves the menu above the button (y = 460, its bottom at the button top 560)', flipAuto.y === 460, flipAuto);
      const area = async (fb) => { const f = await fr(`<button id=b style="position:absolute;top:560px;left:100px;anchor-name:--a">Menu</button><div id=p popover style="margin:0;position:fixed;position-anchor:--a;position-area:bottom span-right;height:100px;position-try-fallbacks:${fb}">M</div>`); f.$('#p').showPopover(); await sleep(100); const y = f.r('#p').y; f.done(); return y; };
      const a0 = await area('none'), a1 = await area('flip-block');
      check('with position-area: bottom span-right the popover is squeezed against the viewport edge (y = 500) and flip-block moves it above the button (y = 460)', a0 === 500 && a1 === 460, [a0, a1]);
    }
    // ---- CSS-only tabs ----
    {
      const f = await fr('<div class=t><input type=radio name=t id=r1 checked><label for=r1>One</label><input type=radio name=t id=r2><label for=r2>Two</label><section id=s1>S1</section><section id=s2>S2</section></div>', 'section{display:none}.t:has(#r1:checked) #s1,.t:has(#r2:checked) #s2{display:block}');
      const a = [f.cs('#s1', 'display'), f.cs('#s2', 'display')]; f.$('#r2').click(); await sleep(30); const b = [f.cs('#s1', 'display'), f.cs('#s2', 'display')]; f.done();
      check('radio-input tabs with :has(:checked) show one panel at a time and switch on click (block/none, then none/block)', eq(a, ['block', 'none']) && eq(b, ['none', 'block']), [a, b]);
      const g = await fr('<a href="#p2">two</a><section id=p1>1</section><section id=p2>2</section>', 'section{display:none}section:target{display:block}section:first-of-type:not(:has(~ :target)){display:block}');
      const c = [g.cs('#p1', 'display'), g.cs('#p2', 'display')]; g.w.location.hash = '#p2'; await sleep(60); const d = [g.cs('#p1', 'display'), g.cs('#p2', 'display')]; g.done();
      check(':target tabs with a default panel: first panel shown at load, the targeted one after the hash changes (and the default hides)', eq(c, ['block', 'none']) && eq(d, ['none', 'block']), [c, d]);
    }
    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })();
</script>
```

### 7.2 Outside the page

A Playwright script with real mouse and keyboard input loaded a page with two dialogs (one `closedby="any"`), an anchored popover menu, a radio group, a `<details>` and an interest-invoker tooltip, and recorded `document.activeElement`, `dialog.open`, `:popover-open` and `details.open` after each action (clicks, Tab, Escape, ArrowRight, Enter, Space, hover and wait).

---

## 8. Real-world applications

- **FAQ and settings pages:** exclusive or independent accordions with an animated `::details-content`.
- **Edit forms and confirmations:** modal `<dialog>` with `closedby`, a scroll lock rule and an entry animation (Lessons 21, 36 and 38).
- **Toolbars and row actions:** popover menus anchored to their button with flip fallbacks; remember to add roving focus.
- **Data tables (Lesson 59):** row-level popovers must live in the top layer to escape the scroll wrapper's `overflow`.
- **Help text:** hint popovers with interest invokers, with a plain-text fallback.
- **Framework components:** wrap the native elements; avoid reimplementing focus traps and light dismiss that the browser already does.

---

## 9. Alternatives and trade-offs

| Choice | Gain | Cost |
|---|---|---|
| Native `<dialog>` modal | focus, inertness, Escape, top layer | scroll lock and animation are yours |
| JavaScript-managed modal | full control | reimplement focus, inert and layers |
| Popover API menu | light dismiss, top layer, focus return | no arrow-key navigation; new anchor features |
| Positioned `div` menu | works everywhere | clipping and stacking problems (Lessons 20 and 21) |
| `<details name>` accordion | no script | exclusivity can hurt some users; animation needs newer CSS |
| ARIA tabs with script | proper semantics | code |
| Radio or `:target` CSS tabs | no script | semantics and history trade-offs |
| Interest invoker tooltip | no script | limited support; needs a polyfill elsewhere |

Engineering judgment for which row fits your support policy.

---

## 10. Common mistakes and misconceptions

1. **Assuming the page stops scrolling under a modal.** It does not; add the `:has(dialog:modal)` rule (check 6).
2. **Assuming Tab is trapped in a modal.** Focus can leave to the browser UI (4.3).
3. **`flip-block` on a popover without `inset: auto`.** Nothing flips (check 10).
4. **Expecting popovers to behave like modals.** Light dismiss and no inertness; `manual` never closes by itself (check 8).
5. **Animating `details` height without `interpolate-size`.** It snaps (check 4).
6. **Treating radio tabs as accessible tabs.** They lack the roles; I did not test announcements (4.6).
7. **Using exclusive accordions by default.** They can hide content users want to compare (Reported).
8. **A tooltip as the only source of information.** Support for interest invokers is limited (Reported).
9. **Using `closedby` as if universal.** Check your support policy (Lesson 21).

---

## 11. Debugging techniques

- **Which popovers are open?** `document.querySelectorAll(':popover-open')`; `:modal` for dialogs.
- **Why is my menu not anchored?** Check `anchor-name` on the trigger, `position-anchor`, and the computed `top`/`bottom` of the popover (the inset trap).
- **Where did focus go?** Log `document.activeElement` after each key; empty means focus is outside the page.
- **Why does the page still scroll under the dialog?** There is no scroll lock unless you wrote it.
- **Why does my accordion not animate?** Check `interpolate-size`, `::details-content` support and `allow-discrete` on `content-visibility`.
- **Why is the tab panel stuck?** Check the `:has()` selector and the radio `name`.
- **Is my browser lacking a feature?** Run the playground's check 1.

---

## 12. Best practices

- Prefer native elements and reset only what you must.
- Write `inset: auto` on anchored popovers; give them fallbacks.
- Lock page scroll with `:has(dialog:modal)` and reserve the scrollbar.
- Respect `prefers-reduced-motion` in accordion and dialog animation.
- Give every interactive overlay a visible, keyboard-reachable trigger; do not hide information in hover-only tooltips.
- Feature-detect with `@supports` or `CSS.supports` for new features (Lesson 53) and keep a fallback.
- If you need tab semantics, use the ARIA tabs pattern with script and test with assistive technology.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in the playground or outside the page.

**E1.** Three `<details name="x">` with the first open. You open the third. State of the first?
<details markdown="1"><summary>Answer</summary>Closed (check 2).</details>

**E2.** `details::details-content { height: 0; transition: height .3s } details[open]::details-content { height: auto }` and no `interpolate-size`. Does it animate?
<details markdown="1"><summary>Answer</summary>No (check 4).</details>

**E3.** After `showModal()`, a script calls `focus()` on a button outside the dialog. Where is focus?
<details markdown="1"><summary>Answer</summary>It stays inside the dialog (check 5).</details>

**E4.** The page behind a modal still scrolls with the wheel. Fix?
<details markdown="1"><summary>Answer</summary>`body:has(dialog:modal) { overflow: hidden }` (check 6).</details>

**E5.** Two `popover` (auto) elements: you open B while A is open. A?
<details markdown="1"><summary>Answer</summary>Closed; with `manual` it would stay open (check 8).</details>

**E6.** `position-try-fallbacks: flip-block` on a popover menu does nothing. First change to try?
<details markdown="1"><summary>Answer</summary>`inset: auto` (checks 10 and 11).</details>

**E7.** Radio tabs: you focus the first radio and press ArrowRight. What happens?
<details markdown="1"><summary>Answer</summary>The second radio is selected and focused (outside the page).</details>

**E8.** Modal `<dialog>` with default settings: click on the backdrop. Does it close?
<details markdown="1"><summary>Answer</summary>No; `closedby="any"` makes it close (section 4.3).</details>

**E9 (project; you run it).** In one of your components that uses a custom modal, menu, accordion or tooltip, replace it with the native element in a branch, run the keyboard checks above with Playwright, and list what the native version lacks (scroll lock, arrow navigation, animation). *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. How does `<details name>` make an accordion exclusive?
2. What two pieces animate `details` height?
3. What does `showModal()` do with focus, with the rest of the page, with scrolling?
4. How do you lock page scroll under a modal?
5. What is the difference between auto, manual and nested popovers when another opens?
6. Why does `flip-block` fail on a popover, and how do you fix it?
7. What does Tab do inside a modal?
8. What do radio tabs give for free and what do they lack?
9. How do you trigger a tooltip with no script, and what is its support status?
10. Which claims here are Reported rather than measured?

---

## 15. Interview preparation

1. "Native dialog or a library modal?" — Native gives focus, inertness, Escape and top layer; add scroll lock and animation.
2. "How do you animate an accordion to auto height?" — `::details-content`, `interpolate-size` or `calc-size`, and `allow-discrete` on `content-visibility`.
3. "How do you build a menu that flips?" — Anchor positioning, `position-try-fallbacks`, and reset the popover's insets.
4. "Popover vs dialog?" — Light dismiss and non-modal versus modal and inert.
5. "Can you build tabs with CSS only?" — Yes with radios or `:target`, with semantic and history trade-offs.
6. "Is a hover tooltip accessible?" — Not on its own; keyboard focus must show it and the information must be reachable otherwise.
7. Practical: given a broken overlay, say which primitive it should be, and what the browser would do for free.

---

## 16. Key takeaways

- The browser owns the state machine; CSS owns the skin.
- `<details name>` is an exclusive accordion; animate with `::details-content` and `interpolate-size`.
- `showModal()` handles focus, inertness and Escape; scroll lock and animation are yours.
- Auto popovers close each other, manual ones do not; nested ones keep their parents.
- A popover starts with `top: 0`; add `inset: auto` before relying on flip fallbacks.
- Radio and `:target` tabs are conveniences, not accessible tab widgets.
- Interest invokers give no-script tooltips in Chromium 142 and later; elsewhere they need a polyfill (Reported).
- Not measured: other engines, assistive technology, menu arrow keys, touch.

---

## 17. References

- Reported sources used in this lesson: [Interest invokers polyfill README (shipping in Chromium 142)](https://cdn.jsdelivr.net/npm/interestfor@1.0.8/README.md), [Interest invokers on caniuse](https://caniuse.com/wf-interest-invokers), [Exclusive accordion (Chrome for Developers)](https://developer.chrome.com/docs/css-ui/exclusive-accordion), [`details` name in web-features](https://web-platform-dx.github.io/web-features-explorer/features/details-name), [Animated CSS accordions (Builder.io, updated May 2026)](https://builder.io/blog/animated-css-accordions).
- MDN (starting points, not opened this session): [`<dialog>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog), [Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API), [`::details-content`](https://developer.mozilla.org/en-US/docs/Web/CSS/::details-content), [`interpolate-size`](https://developer.mozilla.org/en-US/docs/Web/CSS/interpolate-size), [Using interest invokers](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API/Using_interest_invokers).
- In this course: [Lesson 20](20_stacking_contexts.md), [Lesson 21](21_overlays_and_top_layer.md), [Lesson 36](36_transforms_transitions.md), [Lesson 38](38_scroll_and_view_transitions.md), [Lesson 44](44_emerging_platform.md), [Lesson 45](45_a11y_visual.md), [Lesson 58](58_app_shell_navigation.md), [Lesson 59](59_tables_and_forms.md).

*Say `next` for Lesson 61 — Theming Systems and Reusable UI Primitives (see the roadmap).*
