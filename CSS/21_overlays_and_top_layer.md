---
layout: default
title: "Lesson 21 — Overlays and the Top Layer"
---
# Lesson 21 — Overlays and the Top Layer

> Module 7 — Positioning and stacking · Lesson 3 of 3 in this module (then Review R03)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 20 — Stacking Contexts and `z-index`](20_stacking_contexts.md) · Next: Review R03 — Visual Styling and Positioning *(say `next`)*

**Prerequisites:** [Lesson 20](20_stacking_contexts.md) (contexts trap `z-index`; a `z-index: 2147483647` box lost to a modal dialog), [Lesson 19](19_positioning.md) (`fixed`, containing blocks, anchor positioning basics), [Lesson 18](18_effects_filters_masks.md) (`backdrop-filter`, effects that create contexts), [Lesson 13](13_overflow_replaced_containing_blocks.md) (clipping by `overflow`). This lesson closes Module 7.

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, DPR 1), 2026-11-25, using `getBoundingClientRect()`, `elementFromPoint()`, `getComputedStyle()` (including `::backdrop`), `matches(':modal')`, focus checks and timed transition samples. The transition samples were taken with Playwright driving Chrome, because the headless dump mode I used before does not advance animations. "Measured" means I ran it in that one engine. Support claims come from MDN, web.dev, caniuse, the web-features explorer and Chrome's guidance pages found while preparing this lesson; re-check before shipping.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L20)* A modal with `z-index: 9999` sits inside a card with `z-index: 1`; a later card has `z-index: 2`. Which is on top, and why?
2. *(L20)* Does `opacity: .99` on an ancestor change that outcome?
3. *(L19)* What does a `transform` on an ancestor do to a `position: fixed` child?
4. *(L13)* An ancestor has `overflow: hidden` and is the containing block of an absolute dropdown. What happens to the part of the dropdown outside the ancestor?
5. *(L18)* Does `backdrop-filter` need a translucent element? What else could make it show nothing?
6. *(L20)* Name two fixes for the modal bug that do **not** involve raising numbers.

(Answers: 1. The later card (`z-index: 2`): the modal's 9999 only competes inside card 1, which is one `z-index: 1` item (measured L20) · 2. Yes, it can make things worse: an `opacity < 1` ancestor creates a context and traps descendants (measured: card1 `auto` + `.99` brought card2 back on top) · 3. It becomes the containing block, so the child is positioned against the ancestor, not the viewport (L13/L19, measured) · 4. It is clipped (measured L19: hit-test false) · 5. Yes, a translucent background; also an isolating ancestor, an unsupported browser or an opaque layer in front (L18) · 6. Portal the modal to `body`, remove the accidental context, or use the top layer (this lesson).)

---

## 1. Learning objectives

After this lesson you can:

1. Explain what the **top layer** is, how it differs from `z-index`, and which elements can be in it.
2. Use `<dialog>` correctly: `show()` vs `showModal()` vs `open`, `::backdrop`, `:modal`, `form method="dialog"`, `closedby`, initial focus and `inert` behaviour.
3. Use the **Popover API** (`popover`, `popovertarget`, `showPopover()`, `:popover-open`) and choose `auto` vs `manual`.
4. Predict what the top layer escapes (clipping, containing blocks, stacking contexts) and what it does **not** (inheritance, `display: none` flow, scroll lock).
5. Style `::backdrop`, and animate entry and exit with `@starting-style`, `transition-behavior: allow-discrete` and `overlay`.
6. Position tooltips and menus with **anchor positioning** inside popovers.
7. Choose between native overlays, portals + `z-index` tokens, and legacy absolute positioning.
8. Apply this in Tailwind, React, Next.js and Angular.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| The top layer, `<dialog>`, `::backdrop`, `:modal` | **Standard** (HTML, Fullscreen and CSS Position specs). MDN lists `<dialog>` as Baseline widely available since March 2022 |
| Popover API (`popover`, `popovertarget`, `:popover-open`) | **Standard (HTML)**. web.dev reports it as Baseline newly available since **27 January 2025** (earlier "2024" claims were corrected when a Safari bug was found). Re-check whether its label has since changed |
| `dialog closedby` and `HTMLDialogElement.closedBy` | **Standard (HTML), limited availability**: Chrome/Edge 134, Firefox 141, **no Safari support** in the caniuse and web-features data I found; Baseline blocked by Safari |
| `@starting-style`, `transition-behavior: allow-discrete` | **Standard**; web.dev reports Baseline newly available since Firefox 129 (Chrome 117, Safari 17.4). Chrome's guidance warns that Firefox parses `allow-discrete` but may not transition `display` (Firefox bug 1882408): verify in your target browsers |
| `overlay` property (for exit animations of top-layer elements) | **Standard**; web.dev noted in 2024 it was not Baseline. I did not re-check its current status |
| Anchor positioning inside popovers | **Standard (Working Draft)**; Baseline newly available since January 2026 (L19) |
| "Always scroll-lock with `overflow: hidden`" and similar recipes | **Convention**; not measured here |
| Tailwind/React/Angular details | **Framework behaviour**; verify in your version |

---

## 2. Context and motivation

For twenty years, overlays were built from `position: fixed`, a big `z-index`, a "portal" to `body`, a focus-trap library, an `aria-hidden` sweep, a scroll-lock hack and a click-outside listener. Every one of those pieces exists because `z-index` and containing blocks can't be trusted across a whole app (Lessons 19–20).

The **top layer** is the platform's answer: a list of elements the browser renders above everything else in the document, **outside** the normal stacking-context tree. `<dialog>` (modal), the `popover` attribute and fullscreen elements use it. That removes whole classes of bugs, but it brings its own rules: what is inert, what closes what, how to animate it.

---

## 3. Conceptual explanation (mental model)

**1. Two separate worlds.** The document is painted by the stacking-context tree (L20). Above it sits a **top layer**: an ordered list of elements, last added = on top. Entering the top layer removes an element from the normal ordering (`z-index` stops mattering); leaving puts it back.

**2. Top layer ≠ new position in the tree.** The element stays at its place in the DOM and in the *inheritance* tree (styles still inherit from its DOM parent). Only its **painting and hit-testing** move, and its **containing block** becomes the viewport (it behaves as `position: fixed` relative to the initial containing block, regardless of transforms or overflow on its ancestors).

**3. Modal vs non-modal.** *Modal* (`dialog.showModal()`): the rest of the document becomes **inert** (not focusable or clickable), a `::backdrop` is painted, Esc closes. *Non-modal* (popover, `dialog.show()` is **not** top layer at all): the page stays interactive.

**4. Three different "show" paths.**

| Path | Top layer? | Inert page? | `::backdrop`? | Light dismiss |
|---|---|---|---|---|
| `dialog.showModal()` | yes | **yes** | yes | Esc by default; click-outside only with `closedby="any"` |
| `dialog.show()` / `open` attribute | **no** (measured) | no | no | none by default |
| `popover` + `showPopover()` | yes | no | yes (pseudo exists) | `auto`: click outside, Esc; `manual`: none |

**5. Native overlays outsource hard parts:** focus placement, inertness, Esc, stacking, and (for popovers) opening/closing mutual exclusion. You still own content, labels and animation.

---

## 4. Technical explanation

### 4.1 What the top layer escapes (measured)

A `<dialog>` 400×300 placed inside a trap: `.trap { position: absolute; left: 300px; top: 300px; width: 200px; height: 100px; overflow: hidden; transform: translateX(0); opacity: .5; clip-path: inset(0) }`.

| How it is shown | Rect (x, y, w, h) | Hit at far corner? |
|---|---|---|
| `dialog.show()` (non-modal, not top layer) | 300, 300, 400, 300 (placed against the trap) | **false** (clipped by the trap) |
| `dialog.showModal()` | 300, 200, 400, 300 (centred in the 1000×700 viewport) | **true** |
| popover with `left: 20px; top: 20px` (reset UA inset) | 20, 20, 80, 40 (viewport coordinates, outside the trap) | **true** |

So top-layer elements escape **`overflow`, `transform` containing blocks, `clip-path`, `opacity` and stacking contexts** of ancestors. A non-modal `show()` dialog does not.

Other measured facts:

- A modal `<dialog>` with `z-index: -5` was above a `z-index: 2147483647` box.
- **Order inside the top layer = order of entering.** A modal dialog with `z-index: 1` opened *after* one with `z-index: 100` was on top, so `z-index` does not sort top-layer elements.
- A closed dialog is `display: none`; `show()` gives `position: absolute`, `showModal()` gives **`position: fixed`** with `inset: 0` and `margin: auto` (centred, measured rect centred in the viewport).

### 4.2 `<dialog>`

```html
<dialog id="d" aria-labelledby="t" closedby="any">
  <form method="dialog">
    <h2 id="t">Delete item?</h2>
    <button value="cancel">Cancel</button>
    <button value="ok">Delete</button>
  </form>
</dialog>
<button onclick="d.showModal()">Delete…</button>
```

- `showModal()` → `:modal` matches (measured true), `open` attribute set, backdrop painted, rest inert. `close(returnValue)` or a `method="dialog"` form button closes it.
- **Focus and inertness (measured):** after `showModal()` the first focusable inside the dialog took focus; calling `.focus()` on a button *outside* left focus inside the dialog. With `show()` (non-modal) the outside button could take focus.
- **`closedby`** (limited availability, §1): `closedBy` reads `none` for an unset closed dialog, **`closerequest`** after `showModal()` with no attribute, and `any` when `closedby="any"` is set (measured). `any` adds light dismiss (click outside) to Esc. Without it, build the fallback yourself (`click` on the dialog element and compare coordinates to its rect) and test in Safari.
- **Default UA look:** a border, padding and `margin: auto`; reset what you don't want. `max-width`/`max-height` limits are part of the UA style; check them if your dialog won't grow.
- **Scroll lock is not built in** (the page behind can still scroll in some browsers). A common recipe is `body:has(dialog:modal) { overflow: hidden }` (`:has`/`:modal` are covered in L6/L7); I did not measure scroll behaviour here.

### 4.3 `::backdrop`

- Exists for modal dialogs and for popovers/fullscreen elements; default `background: rgba(0, 0, 0, 0.1)` and `position: fixed` (measured).
- It is **not** a child of the dialog: it is painted just below the element in the top layer, above the page. It is the place for dimming and blur: `dialog::backdrop { background: rgb(0 0 0 / .5); backdrop-filter: blur(2px) }` (L18: `backdrop-filter` needs the translucent background).
- **Custom properties inherit from the originating element** (measured): `--bd` set on the dialog was visible to `dialog::backdrop { background: var(--bd) }`, computed `rgb(255, 0, 0)`. So theme tokens set on the dialog (or its ancestors) reach the backdrop.
- Clicking the backdrop is a click **on the dialog element** (the pseudo-element belongs to it); that's why click-outside fallbacks compare coordinates.

### 4.4 The Popover API

```html
<button popovertarget="menu">Menu</button>
<div id="menu" popover>…</div>
```

- `popover` (empty) = `auto`; `popover="manual"`; there is also a `hint` state (not measured here). `popovertarget` wires a button; `popovertargetaction="show|hide|toggle"`; JS: `showPopover()`, `hidePopover()`, `togglePopover()`; events `beforetoggle`, `toggle` (with `newState`).
- **States measured:** a closed popover is `display: none`; open it matches `:popover-open`; the attribute reflects (`popover` empty → `auto`, `manual` → `manual`). UA defaults when open: `position: fixed`, `inset: 0`, `margin: auto` (computed pixel margins that centre it) and `overflow: auto`.
- **Mutual exclusion (`auto`):** opening popover B (a sibling) closed popover A (events `A:closed`, `B:open`). A `manual` popover stayed open when others opened or closed. `auto` adds **light dismiss** (click outside, Esc) and returns focus to the invoker (per MDN/web.dev); I didn't simulate pointer events.
- **Always non-modal:** the page stays interactive (and focusable, as with `show()`). For a modal use `<dialog>` (`<dialog popover>` is valid when you want popover controls).
- MDN lists the Popover API as Baseline newly available since January 2025.

**Positioning a popover with anchors (measured).** Reset the UA centring, then anchor:

```css
.tip { margin: 0; inset: auto; position-anchor: --btn; position-area: bottom; }
```

For an anchor at (400,100) 100×40 and an 80×30 popover, the rect was **410, 140, 80, 30** (centred below the anchor). The UA's `inset: 0; margin: auto` otherwise fights anchor positioning (OddBird recommends removing the UA margin; I reset both).

### 4.5 Animating top-layer elements

Entry and exit need three pieces because the element toggles between `display: none` and `block` and enters/leaves the top layer:

```css
dialog {
  opacity: 0;
  transition: opacity .3s, display .3s allow-discrete, overlay .3s allow-discrete;
}
dialog[open] { opacity: 1; }
@starting-style { dialog[open] { opacity: 0; } }
dialog::backdrop { background: rgb(0 0 0 / 0); transition: background .3s, display .3s allow-discrete, overlay .3s allow-discrete; }
dialog[open]::backdrop { background: rgb(0 0 0 / .5); }
@starting-style { dialog[open]::backdrop { background: rgb(0 0 0 / 0); } }
```

Measured in Chrome 153 (Playwright):

| Moment | `display` | `overlay` | `opacity` |
|---|---|---|---|
| right after `showModal()` | block | | **0** (the `@starting-style` value) |
| ~700ms later | block | | **1** |
| right after `close()` | **block** (`open` false, `:modal` false) | **auto** | 1 |
| ~120ms into exit | block | auto | 0.26 |
| ~700ms later | **none** | **none** | 0 |
| (without `allow-discrete`) right after `close()` | **none** | | the exit transition never plays |

`display` and `overlay` are **discrete**: `allow-discrete` keeps them at their old value for the transition's duration, so the element stays rendered and in the top layer while fading. Without `overlay`, the element would drop out of the top layer immediately and fall back under the page (not measured separately; per MDN). Put `transition-behavior: allow-discrete` **after** a `transition` shorthand, or use the `allow-discrete` value inside the shorthand. Respect `prefers-reduced-motion` (L6/L7 media features).

### 4.6 Strategy: which overlay mechanism?

| Need | Use | Why |
|---|---|---|
| Blocking decision / form | `<dialog>` + `showModal()` | Inert page, focus, Esc, top layer |
| Non-blocking panel, menu, toast | `popover` (`auto` or `manual`) | Top layer, light dismiss (auto), no scroll/focus trap |
| Tooltip | popover (`manual` or `hint`) + anchor positioning + `role="tooltip"` / `aria-describedby` | No clipping or z-index issues; hover/focus triggering still needs JS or newer APIs I did not test |
| Dropdown inside clipping container | popover + anchor positioning | Escapes `overflow` (measured) |
| Sticky header, in-flow banner | normal positioning (`sticky`/`fixed`) | Not an overlay; no top layer needed |
| Unsupported browser | portal + z-index token + focus-trap | The old way; keep as a fallback |

### 4.7 Frameworks

- **Tailwind:** a `backdrop:` variant for `::backdrop` exists in recent versions (e.g. `backdrop:bg-black/50`; verify yours). `open:` and `starting:` variants may be available depending on version.
- **React / Next.js:** render a real `<dialog ref>` and call `showModal()` in an effect; don't control `open` as a prop (it makes the dialog non-modal). Portals remain useful for browsers/features you must fall back for. Check how your React version passes the `popover`/`popovertarget` attributes.
- **Angular:** the CDK overlay renders into a container at the end of `body` (z-index based); native `<dialog>`/popover are an alternative; mixing both means two stacking systems (the top layer wins).
- **Server rendering / hydration:** the top layer is a client-side state; a server-rendered `open` dialog is non-modal. Open modals only after hydration.

---

## 5. Syntax and examples

```html
<!-- Modal confirm -->
<dialog id="confirm" aria-labelledby="ct" closedby="any">
  <form method="dialog">
    <h2 id="ct">Discard changes?</h2>
    <button value="keep">Keep editing</button>
    <button value="discard">Discard</button>
  </form>
</dialog>

<!-- Menu popover with anchor positioning -->
<button class="menu-btn" popovertarget="menu">Actions</button>
<ul id="menu" popover>
  <li><button>Edit</button></li>
  <li><button>Delete</button></li>
</ul>
```

```css
.menu-btn { anchor-name: --menu; }
#menu { margin: 0; inset: auto; position-anchor: --menu; position-area: bottom span-right; position-try-fallbacks: flip-block; }

dialog::backdrop { background: rgb(0 0 0 / .5); }
body:has(dialog:modal) { overflow: hidden; }   /* common scroll-lock recipe (not measured) */
```

```js
const d = document.querySelector('#confirm');
d.showModal();
d.addEventListener('close', () => console.log(d.returnValue));   // 'keep' | 'discard'

// Fallback light dismiss where closedby is unsupported
if (!('closedBy' in HTMLDialogElement.prototype)) {
  d.addEventListener('click', e => {
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  });
}
```

---

## 6. Step-by-step behavior

**Case: `d.showModal()` on a dialog nested inside `.card { overflow: hidden; transform: translateZ(0) }`.**

1. The dialog gets the `open` attribute; its `display` changes from `none` to `block`.
2. The browser adds it to the **top layer** and gives it a `::backdrop`. Its used `position` is `fixed` and its containing block is the viewport, so the card's transform and overflow don't apply (measured: centred in the viewport, hit-testable at the far corner).
3. Everything outside the dialog becomes inert (focus calls outside leave focus inside; measured). Initial focus goes to the first focusable inside (measured).
4. Esc fires `cancel` then closes (default `closedby=closerequest`); with `closedby="any"` a click on the backdrop does the same.
5. On close the element leaves the top layer, `display` returns to `none` (after the exit transition if `allow-discrete` is set), and focus returns to the previously focused element (per spec/MDN, not measured here).

**Case: opening popover B while auto popover A is open.** A (a sibling, not an ancestor of B) is hidden first (`toggle` event `closed`), then B opens (`open`), both measured.

---

## 7. Visual demonstration

Save as a file and open it in a current Chrome, Edge, Firefox or Safari (`closedby` needs Chrome/Edge/Firefox).

```html
<!doctype html><meta charset="utf-8">
<style>
  body { font: 14px system-ui; margin: 1rem; display: grid; grid-template-columns: repeat(3, 280px); gap: 1.5rem; }
  .trap { position: relative; width: 200px; height: 90px; overflow: hidden; transform: translateX(0); outline: 1px dashed #999; padding: 6px; }
  .btn-anchor { anchor-name: --a; }
  #tip { margin: 0; inset: auto; position-anchor: --a; position-area: bottom; padding: 4px 8px; background: #222; color: #fff; border: 0; }
  dialog { border: 0; border-radius: 8px; padding: 1rem; width: 260px;
           opacity: 0; transform: translateY(12px);
           transition: opacity .25s, transform .25s, display .25s allow-discrete, overlay .25s allow-discrete; }
  dialog[open] { opacity: 1; transform: none; }
  @starting-style { dialog[open] { opacity: 0; transform: translateY(12px); } }
  dialog::backdrop { background: rgb(0 0 0 / 0); transition: background .25s, display .25s allow-discrete, overlay .25s allow-discrete; }
  dialog[open]::backdrop { background: rgb(0 0 0 / .45); }
  @starting-style { dialog[open]::backdrop { background: rgb(0 0 0 / 0); } }
  @media (prefers-reduced-motion: reduce) { dialog, dialog::backdrop { transition: none; } }
</style>

<section>
  <div class="trap" id="trap">Clipped container (overflow: hidden + transform)
    <button onclick="m1.show()">dialog.show()</button>
    <button onclick="m2.showModal()">dialog.showModal()</button>
    <dialog id="m1" style="opacity:1;transform:none;width:260px">non-modal: clipped by the container <button onclick="m1.close()">close</button></dialog>
    <dialog id="m2" closedby="any">modal: escapes it. Click outside or press Esc. <button onclick="m2.close()">close</button></dialog>
  </div>
</section>

<section>
  <button class="btn-anchor" popovertarget="tip">hover-less tooltip (popover)</button>
  <div id="tip" popover>anchored below</div>
</section>

<section>
  <button onclick="m3.showModal()">animated dialog</button>
  <dialog id="m3">Fades and slides in and out.<br><button onclick="m3.close()">close</button></dialog>
</section>
```

Expected: `show()` renders inside the clipped container (cut off); `showModal()` centres in the viewport with a dimmed backdrop, ignoring the container's clip and transform; the popover appears centred under its button; the third dialog fades and slides on both open and close.

---

## 8. Real-world applications

- **Confirmations, forms in modals, image lightboxes:** `<dialog>` + `showModal()`.
- **Menus, action sheets, date pickers, filter panels:** popover + anchor positioning.
- **Toasts and banners:** `popover="manual"` so they don't dismiss each other or on outside clicks.
- **Tooltips and hovercards:** manual popovers positioned by anchor (hover triggering is still your script).
- **Fullscreen media:** fullscreen elements also use the top layer.
- **Design systems:** wrap native dialog/popover in components with tokens for backdrop and motion; keep a fallback for older browsers.

---

## 9. Alternatives and trade-offs

| Option | Pros | Cons |
|---|---|---|
| `<dialog>` + `showModal()` | Inert page, focus, Esc, top layer, `::backdrop` | Light dismiss limited (`closedby` not in Safari); scroll lock manual; animation setup |
| `popover` | Light dismiss, exclusivity, no JS for open/close | Non-modal only; UA centring must be reset; Baseline only since 2025 |
| Portal + `z-index` + focus-trap lib | Works in old browsers | More code, more bugs (L20), manual inertness |
| `position: fixed` in place | Simple | Trapped by contexts/containing blocks (L19–L20) |
| `<dialog>` with `show()` | Semantic element | Not top layer, not modal (measured clipped) |
| Anchor positioning | CSS-only placement and flips | Support floor (Chrome/Edge 125, Safari 26, Firefox 147) |

---

## 10. Common mistakes and misconceptions

1. **Using `open` / `show()` for a modal** (not top layer, not inert; measured).
2. **Raising `z-index` to beat a dialog.** The top layer ignores it (measured).
3. **Expecting `closedby` everywhere.** Safari lacks it in the data I found.
4. **Forgetting `::backdrop` is not a child** (selectors, inherited custom properties only from the dialog, clicks go to the dialog).
5. **Animating exit without `allow-discrete`/`overlay`.** The element disappears instantly (measured `display: none` right after `close()` without it).
6. **Forgetting UA `margin: auto` / `inset: 0` on popovers** when anchoring.
7. **Treating popover as modal.** It keeps the page interactive.
8. **Putting a modal dialog inside an element that is `inert`/`display: none`** (it can't show).
9. **Opening modals during server render or before hydration.**
10. **Assuming Esc and focus restoration need no testing.** Test with keyboard and screen reader (not covered by my measurements).

---

## 11. Debugging techniques

- **Is it in the top layer?** `el.matches(':modal')` (modal dialogs), `el.matches(':popover-open')`, and DevTools' "top layer" marker in the Elements panel (verify in your DevTools version). If not, your `z-index` rules still apply.
- **Dialog won't show:** an ancestor with `display: none`/`hidden`; `open` set without `showModal()` (non-modal); the element isn't connected.
- **Popover appears centred instead of anchored:** reset `margin`/`inset` and check `position-anchor`/`position-area`; check `CSS.supports('position-area', 'bottom')`.
- **Clicks outside don't close:** check `closedBy`, or add the coordinate fallback; verify no ancestor handles the click.
- **Exit animation missing:** confirm `display` and `overlay` are in the transition list with `allow-discrete`, and `@starting-style` is after the open-state rule.
- **Focus issues:** check `document.activeElement` after open and close; ensure the dialog has a labelled title and a visible close control.

---

## 12. Best practices

1. Use `<dialog>` + `showModal()` for blocking tasks and `popover` for non-blocking UI.
2. Label dialogs (`aria-labelledby`), provide a visible close action, and don't rely on light dismiss alone.
3. Reset UA styles deliberately (margin, inset, border, padding) and keep a `::backdrop` token.
4. Animate with `@starting-style` + `allow-discrete` + `overlay`, honour `prefers-reduced-motion`, and verify Firefox/Safari behaviour.
5. Add a coordinate-based light dismiss fallback where `closedby` is missing.
6. Keep a small, documented z-index system for everything *not* in the top layer.
7. Feature-detect (`HTMLElement.prototype.hasOwnProperty('popover')`, `CSS.supports`) and provide a portal fallback if your support floor requires it.
8. Lock scroll deliberately and test on touch devices (not measured here).

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Which layer?** For `dialog.show()`, `dialog.showModal()`, a `popover` element, and a `position: fixed; z-index: 2147483647` div: is each in the top layer? Which is inert-making? Which one wins at the same point if opened in that order?

**E2 — The clipped dropdown.** A dropdown inside `.card { overflow: hidden }` is cut off. Rewrite it with the Popover API and anchor positioning. List the UA styles you must reset and say why.

**E3 — Modal vs popover.** For each: delete confirmation, "Share" menu, cookie settings panel, toast, image lightbox. Pick `showModal()`, popover `auto`, or popover `manual`, and justify in one line.

**E4 — Light dismiss.** What does `closedby="any"` add to a modal dialog, and what is the default for a `showModal()` dialog without the attribute? Write a fallback for browsers without `closedBy`.

**E5 — The animation recipe.** Write the minimum CSS for a fade-in/out on a `dialog` and its backdrop. Name the three ingredients that make the exit animation possible, and what the measured behaviour is without `allow-discrete`.

**E6 — Backdrop theming.** You set `--overlay: oklch(0 0 0 / .6)` on `.theme-dark`, which contains the dialog's DOM parent. Does `dialog::backdrop { background: var(--overlay) }` see it? Why?

**E7 — Two layers.** A modal dialog opens a popover from a button inside the dialog, and the popover must be usable. What do you need to know about stacking order and inertness? (Describe what you'd test.)

**E8 — Replace a legacy modal.** A React modal uses a portal, a `z-index: 9999` wrapper, `aria-hidden` on `#root`, a focus-trap library and a scroll-lock hook. Which parts can the native `<dialog>` replace? Which remain?

**E9 — Debug.** A `<dialog open>` rendered by the server appears but the page behind is still clickable and Esc does nothing. Why, and how do you fix it?

**E10 — Choose and map.** Choose the mechanism for: a tooltip on an icon, a nav dropdown, a command palette, a sticky header, a toast. Map two to Tailwind classes and name one browser-support concern each.

<details markdown="1">
<summary><strong>Self-check answers</strong></summary>

- **E1:** `show()`: **no** (measured: clipped, `position: absolute`); `showModal()`: **yes**, and it makes the rest inert; `popover` open: **yes**, non-modal; the fixed `z-index` div: **no** (and loses to the modal, measured). Among top-layer elements the **last entered wins** regardless of `z-index` (measured).
- **E2:** `<button class="b" popovertarget="m">…</button><div id="m" popover>…</div>` with `.b { anchor-name: --m } #m { margin: 0; inset: auto; position-anchor: --m; position-area: bottom span-right; position-try-fallbacks: flip-block }`. Reset `margin` and `inset` because the UA gives popovers `position: fixed; inset: 0; margin: auto` (measured) which centres them in the viewport instead of at the anchor; the card's `overflow: hidden` no longer clips it (measured).
- **E3:** Delete confirmation: `showModal()` (needs an explicit decision, inert page). Share menu: popover `auto` (light dismiss). Cookie settings panel: `showModal()` if consent must be decided first, otherwise popover `manual` (stays until the user chooses). Toast: popover `manual` (must not close on outside click, shouldn't dismiss other popovers). Image lightbox: `showModal()` (focus and Esc, page inert).
- **E4:** `any` adds light dismiss (click outside) on top of Esc/close request. Without the attribute a `showModal()` dialog behaves as `closerequest` (measured `closedBy` = `closerequest`), a closed/unset dialog reports `none`. Fallback: on `click` of the dialog compare `clientX/Y` to `getBoundingClientRect()` and `close()` when outside (code in §5); `closedby` lacks Safari support in the data I found.
- **E5:** `dialog { opacity: 0; transition: opacity .3s, display .3s allow-discrete, overlay .3s allow-discrete } dialog[open] { opacity: 1 } @starting-style { dialog[open] { opacity: 0 } }`, plus the same pattern on `::backdrop`. Ingredients: `@starting-style` (entry), `display` transition with `allow-discrete` (stay rendered), `overlay` with `allow-discrete` (stay in the top layer). Without `allow-discrete` the measured `display` was `none` immediately after `close()`: no exit animation.
- **E6:** Yes. `::backdrop` inherits custom properties from its **originating element** (the dialog), which inherits from its DOM ancestors, so `.theme-dark`'s `--overlay` reaches it (measured with a variable set on the dialog itself; inheritance from ancestors follows the normal cascade for the dialog).
- **E7:** Measured in Chrome 153: a popover that is a **child of the modal dialog** and opened after it was on top and its button could take focus; a popover that is **not** inside the dialog, opened while the modal was open, was inert (its `focus()` didn't move focus and the point hit something else). So place the popover inside the dialog's subtree (or open it from there). Still test: Esc order (popover first, then dialog), focus return, and screen-reader behaviour, which I did not measure.
- **E8:** Native `<dialog>` replaces the portal and z-index (top layer), the `aria-hidden` sweep and focus trap (inert page, initial focus, Esc), and the backdrop element (`::backdrop`). Remaining: scroll lock (`body:has(dialog:modal)` recipe), animation setup, labelling/ARIA, return-focus verification, a fallback for unsupported browsers, and (maybe) click-outside where `closedby` is missing.
- **E9:** The server-rendered `open` attribute opens it as a **non-modal** dialog (no top layer, no inertness, no `::backdrop`; measured `show()`: `position: absolute`, `:modal` false). Fix: remove `open` from the markup and call `showModal()` after hydration.
- **E10:** Tooltip: manual popover + anchor positioning + `role="tooltip"`; Tailwind has no built-in anchor utilities (use arbitrary properties); concern: anchor positioning floor (Chrome/Edge 125, Safari 26, Firefox 147). Nav dropdown: popover `auto`; concern: Baseline only since January 2025. Command palette: `showModal()`; concern: `closedby` not in Safari. Sticky header: `position: sticky; top: 0` (`sticky top-0`), not an overlay. Toast: `popover="manual"` (+ `backdrop:` irrelevant); concern: stacking multiple toasts (each is a top-layer element; manual ordering).
</details>

---

## 14. Active recall (without looking)

1. What is the top layer, and how is it different from a very high `z-index`?
2. Which of `show()`, `showModal()`, popover are in the top layer? Which make the page inert?
3. Name three things the top layer escapes (measured) and one thing it doesn't change (inheritance).
4. What does `closedby` do, what are its values, and which browser lacks it?
5. How do `popover="auto"` and `"manual"` differ?
6. What UA styles do popovers/dialogs have that you must reset for anchoring?
7. What is `::backdrop`, what inherits into it, and what do clicks on it target?
8. List the three ingredients for animating a dialog exit.
9. How do you show a dialog correctly after SSR hydration?
10. When would you still use a portal + `z-index` + focus trap?
11. Which element wins when two top-layer elements overlap?
12. Why does the Popover API not replace `<dialog>`?

---

## 15. Interview preparation

**Q1. Why does my `z-index: 99999` modal appear behind another element? What's the modern fix?** Stacking contexts trap it (L20); use `<dialog>` + `showModal()` or the Popover API, which render in the top layer outside the context tree.

**Q2. `dialog.show()` vs `showModal()`?** `showModal()` puts it in the top layer, makes the page inert, adds `::backdrop`, handles Esc; `show()` is a plain non-modal element (measured clipped by `overflow`).

**Q3. When to use popover vs dialog?** Non-blocking (menus, toasts, tooltips) → popover; blocking (confirmations, forms) → modal dialog.

**Q4. How do you animate a dialog's exit?** `@starting-style` for entry; `transition` on `display` and `overlay` with `allow-discrete`; set the closed state styles on the base selector.

**Q5. How do you close a modal on outside click?** `closedby="any"` where supported (not Safari in current data) or a coordinate check on the dialog's `click`.

**Q6. Are native overlays accessible by default?** They provide focus placement, inertness, Esc and semantic bindings, but you still must label them, manage return focus checks and content semantics.

**Q7. How do you position a tooltip or menu without a JS library?** Anchor positioning (`anchor-name`, `position-anchor`, `position-area`, `position-try-fallbacks`) on a popover.

**Q8. What does the top layer not solve?** Scroll locking, content semantics, hover triggers, and older browser support.

---

## 16. Key takeaways

- The top layer paints above the entire stacking-context tree; `z-index` doesn't apply, and ancestors' `overflow`, transforms, `clip-path`, `opacity` do not clip or capture top-layer elements (measured).
- `showModal()` = top layer + inert page + `::backdrop` + Esc; `show()` and `open` = ordinary non-modal element (measured clipped).
- Popovers are non-modal top-layer elements; `auto` has light dismiss and exclusivity, `manual` doesn't (measured).
- `closedby="any"` adds click-outside to dialogs; limited availability (no Safari in the data I found).
- `::backdrop` inherits custom properties from the dialog (measured), and clicks on it go to the dialog.
- Exit animations need `display` and `overlay` transitions with `allow-discrete` (measured: otherwise `display: none` immediately).
- Reset UA `inset`/`margin` when anchoring popovers; anchor positioning handles placement and flips.
- Keep a z-index system for the normal tree and a fallback plan for older browsers.

---

## 17. References

- MDN: `<dialog>` (Baseline widely available since March 2022): <https://developer.mozilla.org/docs/Web/HTML/Element/dialog>
- MDN: Popover API (Baseline newly available since January 2025): <https://developer.mozilla.org/docs/Web/API/Popover_API>
- web.dev: The Popover API is now Baseline Newly available (corrected date, 27 January 2025): <https://web.dev/blog/popover-baseline>
- web.dev: Popover API: <https://web.dev/blog/popover-api>
- MDN: `HTMLDialogElement.closedBy`: <https://developer.mozilla.org/docs/Web/API/HTMLDialogElement/closedBy>
- Web platform features explorer: `<dialog closedby>`: <https://web-platform-dx.github.io/web-features-explorer/features/dialog-closedby>
- caniuse: `dialog closedby`: <https://caniuse.com/wf-dialog-closedby>
- Chrome for Developers: Light-dismiss a dialog: <https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/light-dismiss-a-dialog>
- Chrome for Developers: Animate elements to and from the top layer: <https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/animate-to-from-top-layer>
- web.dev: Now in Baseline: animating entry effects (`@starting-style`, `allow-discrete`): <https://web.dev/blog/baseline-entry-animations>
- MDN: `overlay`: <https://developer.mozilla.org/docs/Web/CSS/overlay>
- MDN: `@starting-style`: <https://developer.mozilla.org/docs/Web/CSS/Reference/At-rules/@starting-style>
- MDN: `transition-behavior`: <https://developer.mozilla.org/docs/Web/CSS/transition-behavior>
- OddBird: Anchor positioning updates (popover margin tip): <https://www.oddbird.net/2025/10/13/anchor-position-area-update/>
- CSS Anchor Positioning Module Level 1: <https://www.w3.org/TR/css-anchor-position/>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Review R03 — Visual Styling and Positioning.*
