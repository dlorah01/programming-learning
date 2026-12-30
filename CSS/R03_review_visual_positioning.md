---
layout: default
title: "Review R03 — Visual Styling and Positioning (Lessons 14–21)"
---
# Review R03 — Visual Styling and Positioning (Lessons 14–21)

> Modules 5–7 — Typography, colors/backgrounds/effects, positioning and stacking · Review session
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Covers: [14](14_fonts_and_webfonts.md) · [15](15_text_layout.md) · [16](16_responsive_typography.md) · [17](17_backgrounds_borders_shadows.md) · [18](18_effects_filters_masks.md) · [19](19_positioning.md) · [20](20_stacking_contexts.md) · [21](21_overlays_and_top_layer.md) · Previous review: [R02](R02_review_values_boxmodel.md) · Next: Lesson 22 *(say `next`)*

**How to use this review (it only works if you do it *without* the lessons open):**

1. Set a timer. Parts A–B are closed-book: write answers on paper or in a scratch file. **Do not scroll to the answers.**
2. Parts C–G need a browser + DevTools. Predict first, then run.
3. Only then open the answers. For every miss, write *why you were wrong* (error-based learning) and keep that list; it is the raw material for the "Lessons learned from exercises" section of your notes.
4. Total time: about 3.5–4 hours. **Split it across three sittings** (A+B, then C+D, then E+F+G). The second and third sittings double as delayed retrieval tests of the earlier ones.

Nothing in this document is marked as "done" until you tell me you completed it.

**How this review was checked.** Every answer to Part B was produced by running the snippet in Chrome for Testing 153.0.8010.12 (Linux, DPR 1, Playwright), on 2026-11-25. The Part C page was run in two versions: the broken page fails all 10 checks, the fixed page passes all 10 (and fixing only defect 5 in the broken page leaves defect 6 failing for its own reason). The Part G starter fails all 10 checks and my reference solution passes all 10. Numbers that depend on your fonts or screen are not used as answers.

---

## 0. What this review is testing

| Skill | Lessons | Parts |
|---|---|---|
| Font families, faces, `@font-face`, `font-display`, variable fonts | 14 | A, D, F |
| Line boxes, `line-height`, wrapping, truncation, `text-wrap` | 15 | A, B, C, D, G |
| Fluid and zoom-safe type, `clamp()`, `cqi`, readability | 16 | A, B, C, G |
| Backgrounds, borders, radius, shadows, outlines | 17 | A, B, C, D, G |
| `opacity`, filters, blending, masks, `clip-path`, stacking triggers | 18 | A, B, C, D |
| `static`/`relative`/`absolute`/`fixed`/`sticky`, containing blocks, logical insets, anchors | 19 | A, B, C, D, E, G |
| Painting order, `z-index`, stacking contexts, diagnosis | 20 | A, B, C, E, F, G |
| `<dialog>`, popover, top layer, `::backdrop`, animation | 21 | A, B, C, G |
| **Spiral back to Lessons 02–13** (cascade, specificity, box model, flow, overflow) | 02–13 | A (last block), D, F |

---

## Part A — Closed-book retrieval (≈ 45 min)

Answer each in your own words in one to three sentences (code where asked). Do not look anything up.

### A1 — Typography (Lessons 14–16)

1. Explain "family is a request, face is a file, glyph is a result". When does fallback happen, and when does a web font download?
2. What does `font-display` decide, and does it prevent layout shift? What does?
3. Why declare each real weight/style (or a variable range) in `@font-face`?
4. Which property do you use for weight on a variable font, and when do you use `font-variation-settings`? What is the hazard of a late `font:` shorthand?
5. How are a line box's height and the glyph spacing decided (strut, inline boxes, half-leading)? How do unitless, `%` and `em` line-heights inherit? What does the `font` shorthand do to `line-height`?
6. `white-space` is a shorthand for which two properties? What does `white-space: nowrap` set?
7. `overflow-wrap: anywhere` vs `break-word`: what differs for min-content, and why does it matter in flex/grid?
8. `word-break: break-all` vs `overflow-wrap`, and what `hyphens: auto` needs.
9. `text-wrap: balance`: what is limited, and why can the order of `white-space` and `text-wrap` matter?
10. Write the single-line ellipsis recipe and name the multi-line clamp recipe.
11. Which units respect the user's default font size, which respond to space, and what happens to `vw` text under browser zoom?
12. Derive a fluid `clamp()` going from 16px at 320px viewport to 20px at 1280px. What size does it give at 800px?
13. `cqi` resolves against what? Is `65ch` always about 65 characters?

### A2 — Backgrounds and effects (Lessons 17–18)

{:start="14"}
14. List the layer rule for `background` (which layer is on top, where the colour goes) and the default origin, clip and size. What does the shorthand do to unlisted longhands?
15. What happens to `border-width` when `border-style: none`? Values of `thin`/`medium`/`thick`?
16. Why does `border-radius: 9999px` give a pill and `50%` an ellipse on a non-square box?
17. Name three facts that show shadows and outlines are "ink". Which of `box-shadow` / `filter: drop-shadow()` creates a containing block for `fixed` descendants?
18. A clipped element has `box-shadow`. What do you see, and what is the fix?
19. `opacity: .5` on a parent vs alpha on each child: what differs? How do `opacity: 0`, `visibility: hidden` and `display: none` differ for pointer events and layout?
20. Do filter functions commute? What does `backdrop-filter` need to be visible? Why can `mix-blend-mode` "do nothing", and what does `isolation: isolate` change?
21. A mask vs `clip-path`: which changes hit-testing in Chrome 153?
22. Name eight properties/values that create a stacking context and four that do not.

### A3 — Positioning and stacking (Lessons 19–21)

{:start="23"}
23. For each of the five `position` values: in flow? offsets measured from? what moves it when scrolling? is space reserved?
24. What is the containing block of an absolute box? Of a fixed box? Name seven properties on an ancestor that capture a fixed child and three that do not.
25. How is an absolute box with `left`, `right` and `width` all set resolved in `ltr` and `rtl`? How do you center a box of known size with insets, and what does `margin: auto` need?
26. Give five reasons a sticky header does not stick and the fix for each.
27. How do `inset-inline-start` and `inset-block-start` map in `rtl` and in `writing-mode: vertical-rl`?
28. List the layers of painting inside a stacking context (back to front). Which elements honour `z-index`?
29. A child with `z-index: 9999` sits in a context with `z-index: 1`; a sibling context has `z-index: 2`. Who wins? List three fixes.
30. `z-index: auto` vs `0` on a positioned box?
31. Which of `show()`, `showModal()` and a popover are in the top layer? Which make the page inert? Which closes on click-outside by default?
32. List the three ingredients of an exit animation for a dialog, and say what `closedby="any"` adds.

### A4 — Spiral back (Lessons 02–13)

{:start="33"}
33. State the cascade's sort criteria in order.
34. What is the specificity of `:where(.a, #b)` and of `:is(.a, #b)`?
35. For a property like `color`, which value is inherited: declared, specified or computed?
36. `.x { width: 500px; max-width: 300px; min-width: 400px }`: used width?
37. When do vertical margins collapse? List four things that prevent it.
38. Name six things that establish a block formatting context.
39. Percentage `padding` and `margin` resolve against what?
40. Computed `overflow-x`/`overflow-y` for (a) `hidden` + `visible`, (b) `clip` + `auto`.

---

## Part B — Predict the result (closed-book, ≈ 45 min)

Write your prediction before reading the answers. All examples are one-line snippets you can run in a blank page; assume a 1000×700 viewport, `box-sizing: border-box`, `margin: 0` on `body`, root font size 16px and DPR 1 unless stated.

**B1.** `p { font: 20px/1.5 sans-serif; }`. What is the height of a one-line `<p>` containing (a) only plain text, (b) plain text plus `<span style="font-size: 40px">big</span>` (the span inherits `line-height`)?

**B2.** (a) `.p { line-height: 2 } .c { font: 20px sans-serif }`: computed `line-height` of `.c`? (b) `.d { font-size: 20px; line-height: 2 }` and `.e { font-size: 20px; line-height: 200% }`, each with a child `font-size: 30px`: computed `line-height` of each child?

**B3.** `.f { display: flex; width: 50px } .f > span { overflow-wrap: X }` containing the 34-letter word "Supercalifragilisticexpialidocious". For `X` = `normal`, `break-word`, `anywhere`: is the item's used width 50px or wider?

**B4.** `font-size: clamp(1rem, .5rem + 2vw, 3rem)`, root 16px. Computed size at viewport widths 320, 800 and 1600.

**B5.** (a) `border: 5px none red` → computed `border-top-width`? (b) `border: 2.7px solid` at DPR 1? (c) `thin`, `medium`, `thick`?

**B6.** `.e { width: 100px; height: 100px; border-radius: 80px }`. Does a click at (2,2) hit the element? At (50,2)?

**B7.** `.s { width: 100px; height: 100px; overflow: auto }` contains `<div style="width: 20px; height: 20px; box-shadow: 50px 0 0 red">` and `<div style="position: relative; left: 200px; width: 20px; height: 20px">`. `scrollWidth`? And without the second div?

**B8.** A 100×100 element with each of: `opacity: 0`; `visibility: hidden`; `mask-image: linear-gradient(to right, transparent 40%, #000 40%)`; `clip-path: inset(0 50% 0 0)`. For probe points at x = 10, 50, 90 (y = 50), which probes hit the element?

**B9.**
```html
<div id="a" style="position: relative; margin: 100px 0 0 100px; width: 300px; height: 200px">
  <div id="b" style="transform: translate(0); margin: 30px; width: 200px; height: 100px">
    <div id="c" style="position: fixed; top: 0; left: 0"></div>
    <div id="d" style="position: absolute; top: 0; left: 0"></div>
  </div>
</div>
```
Where are `c` and `d` relative to `b`'s top-left corner?

**B10.** A 200px-tall scroller (`overflow: auto`) contains a 300px section whose first child is `position: sticky; top: 10px; height: 30px`, followed by 400px of other content. The header's y inside the scroller at `scrollTop` 0, 100, 280 and 330?

**B11.** Inside `#w { position: absolute; isolation: isolate }`, all four 100×100 positioned boxes overlap exactly:
```html
<div id="A" style="position: absolute; z-index: 1">  <div id="A1" style="position: absolute; z-index: 99"></div> </div>
<div id="B" style="position: absolute; z-index: 2"></div>
<div id="C" style="position: absolute">              <div id="C1" style="position: absolute; z-index: 5"></div> </div>
```
(a) Top-to-bottom order of `A, A1, B, C, C1`. (b) What if `C` gets `z-index: 0`?

**B12.** A `<dialog>` 400×300 sits inside `.trap { position: absolute; left: 300px; top: 300px; width: 200px; height: 100px; overflow: hidden; transform: translateX(0) }`. For `d.show()` and then `d.showModal()`: does `d.matches(':modal')` hold? Is the far bottom-right corner of the dialog hit-testable? What does `d.closedBy` report after `showModal()` with no `closedby` attribute? Can `.focus()` on a button outside the dialog take focus while it is modal?

---

## Part C — Debug a broken page (≈ 45 min, in the browser)

A dashboard page was assembled by several people and has **ten defects**, one per numbered CSS rule (each one is a lesson from this review). Save it as `broken.html`, open it in Chrome, paste the test script in the console and fix the page until every check passes. **Keep each fix minimal and explain it in a sentence.**

**Rules of the exercise**

- Do not edit the test script, and do not use `!important` or `z-index` values above 100.
- Keep the 1000×700 viewport for the checks; defect 6 can only be diagnosed after defect 5 is fixed (the shell's `filter` changes where the modal is).
- The dialog must remain native (`<dialog>`).

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R03 — Dashboard (broken)</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 system-ui, sans-serif; }

  /* 1. page wrapper that "prevents horizontal scroll" */
  .page { overflow-x: hidden; }
  #topbar { position: sticky; top: 0; background: #223; color: #fff; padding: 8px 16px; z-index: 10; }

  /* 3. hero title */
  #hero { font-size: 5vw; margin: 16px; }

  /* 2. card with a dropdown, 7. badge */
  #card { position: relative; width: 320px; margin: 24px 16px; border-radius: 12px; overflow: hidden; background: #eef; padding: 12px; }
  #menu { position: absolute; left: 20px; top: 40px; width: 220px; height: 70px; background: #fff; border: 1px solid #888; }
  #badge { position: absolute; top: -8px; right: -8px; background: #36e; color: #fff; padding: 2px 8px; border-radius: 99px; }

  /* 4. truncated name in a flex row */
  .row { display: flex; gap: 8px; width: 280px; margin: 16px; background: #fee; }
  #name { overflow: hidden; text-overflow: ellipsis; }
  .row button { flex: none; }

  /* 5. fixed toolbar inside a shell that casts a shadow */
  .shell { filter: drop-shadow(0 4px 8px #0004); background: #fff; min-height: 900px; margin: 16px; padding: 8px; }
  #toolbar { position: fixed; bottom: 0; left: 0; right: 0; height: 40px; background: #333; color: #fff; }

  /* 6. modal inside a "fading" panel */
  #panel { position: relative; z-index: 1; opacity: .99; width: 300px; height: 120px; background: #dfd; margin: 16px; }
  #modal { position: fixed; z-index: 9999; left: 50%; top: 50%; width: 220px; height: 100px; background: #fff; border: 2px solid #333; }
  #footer { position: relative; z-index: 2; margin: -100px 16px 16px 300px; width: 400px; height: 200px; background: #fdd; }

  /* 8. shaped card with shadow on the clipped element */
  #shape { width: 140px; height: 100px; margin: 16px; background: #fa0; clip-path: polygon(50% 0, 100% 100%, 0 100%); box-shadow: 0 8px 12px #0007; }

  /* 9. tooltip */
  .anchor { position: relative; width: 200px; height: 60px; margin: 16px; background: #ddd; }
  #tip { z-index: 5; width: 120px; height: 40px; margin-top: -30px; background: #222; color: #fff; }
  .later { position: relative; margin-top: -20px; width: 120px; height: 40px; background: #09c; }
</style>

<div class="page">
  <header id="topbar">Dashboard</header>
  <h1 id="hero">Quarterly overview</h1>

  <section id="card">
    <span id="badge">3</span>
    <button id="openMenu">Actions</button>
    <div id="menu">menu</div>
    <button id="openConfirm">Delete…</button>
    <dialog id="confirm">Delete this item? <form method="dialog"><button>Cancel</button></form></dialog>
  </section>

  <div class="row"><span id="name">A very long customer name that does not fit in the row</span><button>Edit</button></div>

  <div class="shell">
    <div id="panel">panel <div id="modal">modal (z-index 9999)</div></div>
    <div id="footer">footer (z-index 2)</div>
    <div id="shape"></div>
    <div class="anchor">anchor<div id="tip">tip</div><div class="later">later</div></div>
    <div id="toolbar">toolbar</div>
  </div>
  <div style="height: 1200px"></div>
</div>

<script>
  // used by defect 10
  document.getElementById('openConfirm').addEventListener('click', () => document.getElementById('confirm').show());
</script>
</html>
```

**Test script (paste in the console, then fix and reload until everything says PASS):**

```js
(() => {
  const $ = id => document.getElementById(id);
  const results = [];
  const check = (n, name, fn) => { let ok = false, note = ''; try { const r = fn(); ok = r === true; if (r !== true) note = String(r); } catch (e) { note = 'error: ' + e.message; } results.push({ n, name, ok, note }); };

  check(1, 'sticky top bar sticks while the window scrolls', () => {
    scrollTo(0, 400); const y = Math.round($('topbar').getBoundingClientRect().top); scrollTo(0, 0); return y === 0 || 'bar top = ' + y;
  });
  check(2, 'menu is not clipped by the card', () => {
    $('card').scrollIntoView({ block: 'center' }); const m = $('menu').getBoundingClientRect(); const card = $('card').getBoundingClientRect();
    const x = m.right - 5, y = m.bottom - 5; // far corner of the menu, outside the card's box
    if (y < card.bottom && x < card.right) return 'menu does not extend outside the card in this viewport';
    return document.elementFromPoint(x, y) === $('menu') || 'far corner hits ' + (document.elementFromPoint(x, y)?.id || '?');
  });
  check(3, 'hero title grows when the user raises the default font size', () => {
    const root = document.documentElement; const a = parseFloat(getComputedStyle($('hero')).fontSize);
    root.style.fontSize = '32px'; const b = parseFloat(getComputedStyle($('hero')).fontSize); root.style.fontSize = '';
    return b > a * 1.25 || `16px root: ${a}px, 32px root: ${b}px`;
  });
  check(4, 'long name is truncated on one line with an ellipsis and the Edit button stays in the row', () => {
    const n = $('name'), row = n.parentElement, cs = getComputedStyle(n);
    if (cs.whiteSpace !== 'nowrap' && cs.whiteSpace !== 'pre') return 'white-space is ' + cs.whiteSpace;
    if (cs.textOverflow !== 'ellipsis' || cs.overflowX === 'visible') return 'needs overflow + text-overflow';
    return row.scrollWidth <= row.clientWidth + 1 || 'row overflows (' + row.scrollWidth + ' > ' + row.clientWidth + ')';
  });
  check(5, 'toolbar is pinned to the viewport bottom', () => {
    const b = Math.round($('toolbar').getBoundingClientRect().bottom); return b === innerHeight || `toolbar bottom ${b}, viewport ${innerHeight}`;
  });
  check(6, 'modal is on top of the footer', () => {
    $('footer').scrollIntoView({ block: 'center' }); const r = $('modal').getBoundingClientRect(); const f = $('footer').getBoundingClientRect();
    const x = Math.max(r.left, f.left) + 5, y = Math.max(r.top, f.top) + 5;
    if (x > Math.min(r.right, f.right) || y > Math.min(r.bottom, f.bottom)) return 'modal and footer do not overlap in this viewport';
    const e = document.elementFromPoint(x, y); return $('modal').contains(e) || 'top element is ' + (e?.id || e?.tagName);
  });
  check(7, 'badge follows inline-end (left edge in an RTL card)', () => {
    const card = $('card'); card.dir = 'rtl'; const b = $('badge').getBoundingClientRect(), c = card.getBoundingClientRect(); const ok = b.left < c.left + c.width / 2; card.dir = ''; return ok || 'badge is on the right in RTL';
  });
  check(8, 'shape casts a shadow through a wrapper (no shadow on the clipped element)', () => {
    const s = $('shape'), cs = getComputedStyle(s), p = getComputedStyle(s.parentElement);
    if (cs.clipPath === 'none') return 'no clip-path'; if (cs.boxShadow !== 'none' || cs.filter !== 'none') return 'shadow/filter on the clipped element is clipped away';
    return p.filter.includes('drop-shadow') || 'wrapper has no drop-shadow filter';
  });
  check(9, 'tooltip paints above the later sibling', () => {
    $('tip').scrollIntoView({ block: 'center' }); const t = $('tip').getBoundingClientRect(), l = document.querySelector('.later').getBoundingClientRect();
    const x = Math.max(t.left, l.left) + 5, y = Math.max(t.top, l.top) + 2; const e = document.elementFromPoint(x, y); return e === $('tip') || 'top element is ' + (e?.className || e?.id || e?.tagName);
  });
  check(10, 'confirm dialog opens as a modal', () => {
    const d = $('confirm'); if (d.open) d.close(); $('openConfirm').click(); const ok = d.matches(':modal'); d.close(); return ok || 'dialog opened non-modally';
  });
  console.table(results.map(r => ({ '#': r.n, test: r.name, result: r.ok ? 'PASS' : 'FAIL', note: r.note })));
  return results;
})();
```

**Tasks**

1. Run the script before fixing anything and write down which checks fail and why you think so.
2. Fix them one at a time, re-running after each change.
3. For each defect write: cause (one sentence), fix (one line), lesson number.

---

## Part D — Code review (≈ 20 min)

Review this stylesheet from a pull request. Find **at least 12 problems** (bugs, fragile patterns, accessibility or maintainability risks) and say what you would change. Some lines are fine; do not invent problems.

```css
@font-face { font-family: "Brand"; src: url(/fonts/brand.woff2); }
body { font-family: Brand; font: 16px sans-serif; }
.hero h1 { font-size: 4vw; line-height: 24px; height: 48px; overflow: hidden; }
.hero { background: #000, url(hero.jpg) center / cover; }
.avatar { clip-path: circle(50%); box-shadow: 0 2px 6px #0004; }
a:focus, button:focus { outline: none; }
.card { overflow-x: hidden; transform: translateZ(0); }
.card .menu { position: absolute; left: 0; top: 100%; z-index: 99999 !important; }
.nav { position: sticky; }
.tooltip { z-index: 10; }
.panel-fade { opacity: .99; }
.icon-btn { opacity: 0; }
.sidebar { position: absolute; left: 0; top: 0; }
.modal { position: fixed; inset: 0; z-index: 9999; background: rgb(0 0 0 / .5); }
```

---

## Part E — Explain it (Feynman, ≈ 25 min)

Explain each in plain language, as if to a colleague who has only used React and Tailwind. Use a diagram or an analogy, then give one concrete bug it explains.

1. A box's containing block and why `fixed` sometimes "isn't fixed".
2. What a stacking context is, and why raising `z-index` can fail.
3. Why `position: sticky` can stop working far away from the element itself.
4. What the top layer is, and how it differs from a high `z-index`.

---

## Part F — Interview rapid fire (≈ 20 min, out loud)

Answer each in under 30 seconds.

1. `absolute` vs `fixed` vs `sticky`.
2. Why does my fixed toolbar scroll with its parent after adding a shadow?
3. Why doesn't `z-index: 9999` work?
4. What creates a stacking context?
5. `opacity: 0` vs `visibility: hidden` vs `display: none`.
6. How do you make a sticky header that really sticks inside a page with `overflow-x: hidden`?
7. `box-shadow` vs `filter: drop-shadow()` on a clipped shape.
8. How do you make font loading not shift the layout?
9. How do you truncate text to one line? To three lines?
10. How do you make type respect the user's default size but still scale with the viewport?
11. `dialog.show()` vs `showModal()`.
12. When would you use a popover instead of a dialog?
13. Why do we use logical properties in positioned UI?
14. Explain `isolation: isolate` in one sentence and give a use.

---

## Part G — Cumulative build with self-checking tests (≈ 60 min)

Build a **product card** page. Start from the skeleton below, write the CSS (and the one line of JavaScript), and use the test script to check yourself. Target: all 10 checks pass in Chrome. Then answer the written questions.

**Skeleton (`card.html`) — add your CSS and JS where marked:**

```html
<!doctype html>
<html lang="en" dir="ltr">
<meta charset="utf-8">
<title>R03 — Product card</title>
<style>
  /* TODO: your CSS */
</style>

<header class="site-header">Shop</header>

<main class="layout">
  <article class="card">
    <div class="card__img"><span class="badge">New</span></div>
    <h2 class="card__title">An extraordinarily long product name that keeps going and going so that it needs more than two lines to display in a narrow card</h2>
    <div class="card__actions">
      <button class="card__more" popovertarget="more-menu">More</button>
      <button class="card__delete" id="del">Delete</button>
    </div>
    <ul id="more-menu" popover>
      <li>Duplicate</li>
      <li>Archive</li>
      <li>Share</li>
    </ul>
    <dialog id="confirm">
      <form method="dialog">
        <p>Delete this product?</p>
        <button value="cancel">Cancel</button>
        <button value="ok">Delete</button>
      </form>
    </dialog>
  </article>
  <p style="height: 1600px">Filler content so the page can scroll.</p>
</main>

<script>
  // TODO: make #del open #confirm as a modal
</script>
</html>
```

**Requirements** (each maps to a check):

1. The header is sticky at the top while the page scrolls.
2. The "New" badge sits at the **inline-end / block-start** corner of the image, using logical offsets, and flips when `dir="rtl"`.
3. The title shows at most **two lines** (use the clamp recipe).
4. The title size is **fluid and rem-based** (between 1rem and 1.25rem at the default root size) and grows with a larger root font size.
5. The card clips its image with `overflow: hidden` and a radius of at least 12px; the card has **no `filter`**.
6. "More" opens a **popover** menu that visibly extends outside the card without being clipped.
7. The menu is positioned with **anchor positioning**: directly below the button, centred on it (use a menu narrow enough to fit; a wider menu would be shifted to stay in the viewport).
8. "Delete" opens the dialog with `showModal()`; it stays centred in the viewport even when the card has a transform.
9. The dialog's `::backdrop` is dimmed (alpha ≥ .3).
10. A `--z-sticky` token (value 10) drives the header's `z-index`, and the badge's `z-index: 50` must not be able to cover the header: scope it, don't lower it.

**Test script (paste in the console):**

```js
(() => {
  const $ = s => document.querySelector(s);
  const results = [];
  const check = (n, name, fn) => { let ok = false, note = ''; try { const r = fn(); ok = r === true; if (!ok) note = String(r); } catch (e) { note = 'error: ' + e.message; } results.push({ n, name, ok, note }); };
  const reset = () => { try { $('#more-menu').hidePopover(); } catch {} const d = $('#confirm'); if (d.open) d.close(); $('.card').style.transform = ''; scrollTo(0, 0); document.documentElement.dir = 'ltr'; };
  reset();

  check(1, 'header sticks to the top while scrolling', () => {
    scrollTo(0, 500); const y = Math.round($('.site-header').getBoundingClientRect().top); scrollTo(0, 0); return y === 0 || 'header top = ' + y;
  });
  check(2, 'badge sits at the inline-end/block-start corner of the image (flips in RTL)', () => {
    const near = (a, b) => Math.abs(a - b) <= 16; const img = $('.card__img').getBoundingClientRect();
    let b = $('.badge').getBoundingClientRect(); if (!(near(b.right, img.right) && near(b.top, img.top))) return 'LTR: badge not at top-right';
    document.documentElement.dir = 'rtl'; const i2 = $('.card__img').getBoundingClientRect(); b = $('.badge').getBoundingClientRect();
    const ok = near(b.left, i2.left) && near(b.top, i2.top); document.documentElement.dir = 'ltr'; return ok || 'RTL: badge not at top-left';
  });
  check(3, 'title is clamped to two lines', () => {
    const t = $('.card__title'), cs = getComputedStyle(t), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
    return (t.scrollHeight > t.clientHeight + 1 && t.clientHeight <= lh * 2 + 2) || `clientHeight ${t.clientHeight}, scrollHeight ${t.scrollHeight}, line ${lh}`;
  });
  check(4, 'title size follows the user\'s default font size (rem-based clamp)', () => {
    const root = document.documentElement, a = parseFloat(getComputedStyle($('.card__title')).fontSize);
    root.style.fontSize = '32px'; const b = parseFloat(getComputedStyle($('.card__title')).fontSize); root.style.fontSize = '';
    return (a >= 16 && a <= 20 && b >= a * 1.5) || `16px root: ${a}px (expected 16–20), 32px root: ${b}px`;
  });
  check(5, 'card clips its image with rounded corners (overflow hidden, radius >= 12px) and has no filter', () => {
    const cs = getComputedStyle($('.card'));
    return (cs.overflow === 'hidden' && parseFloat(cs.borderTopLeftRadius) >= 12 && cs.filter === 'none') || `overflow ${cs.overflow}, radius ${cs.borderTopLeftRadius}, filter ${cs.filter}`;
  });
  check(6, 'More menu is a popover that opens outside the card without being clipped', () => {
    const m = $('#more-menu'), card = $('.card'); if (getComputedStyle(card).overflow !== 'hidden') return 'card must have overflow: hidden (see test 5)'; $('.card__more').click(); if (!m.matches(':popover-open')) return 'popover did not open';
    const r = m.getBoundingClientRect(), c = card.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.bottom - 5);
    const ok = r.bottom > c.bottom && (e === m || m.contains(e)); m.hidePopover(); return ok || `menu bottom ${Math.round(r.bottom)} vs card bottom ${Math.round(c.bottom)}, hit ${e && (e.id || e.className || e.tagName)}`;
  });
  check(7, 'menu is anchored centred under the More button', () => {
    const m = $('#more-menu'), b = $('.card__more'); $('.card__more').click(); const r = m.getBoundingClientRect(), br = b.getBoundingClientRect(); m.hidePopover();
    const dx = Math.abs((r.left + r.width / 2) - (br.left + br.width / 2)), dy = Math.abs(r.top - br.bottom);
    return (dx <= 2 && dy <= 2) || `dx ${dx.toFixed(1)}, dy ${dy.toFixed(1)}`;
  });
  check(8, 'Delete opens a modal dialog that stays centred even when the card has a transform', () => {
    $('.card').style.transform = 'translateY(-2px)'; const d = $('#confirm'); $('#del').click(); if (!d.matches(':modal')) { $('.card').style.transform = ''; return 'not opened with showModal()'; }
    const r = d.getBoundingClientRect(); const dx = Math.abs(r.left + r.width / 2 - innerWidth / 2), dy = Math.abs(r.top + r.height / 2 - innerHeight / 2); d.close(); $('.card').style.transform = '';
    return (dx <= 2 && dy <= 2) || `off-centre by ${dx.toFixed(1)}, ${dy.toFixed(1)}`;
  });
  check(9, 'dialog backdrop is dimmed (alpha >= .3)', () => {
    const d = $('#confirm'); $('#del').click(); const c = getComputedStyle(d, '::backdrop').backgroundColor; d.close();
    const m = c.match(/[\d.]+/g).map(Number); const a = m.length > 3 ? m[3] : 1; return a >= 0.3 || 'backdrop colour ' + c;
  });
  check(10, 'z-index system: header uses --z-sticky and the badge (z-index 50) cannot cover it', () => {
    const tok = getComputedStyle(document.documentElement).getPropertyValue('--z-sticky').trim(); const h = $('.site-header');
    if (!tok || getComputedStyle(h).zIndex !== tok) return `--z-sticky="${tok}", header z-index ${getComputedStyle(h).zIndex}`;
    const b0 = $('.badge').getBoundingClientRect(); scrollBy(0, b0.top - 8); const b = $('.badge').getBoundingClientRect();
    const x = b.left + b.width / 2, y = b.top + b.height / 2; const e = document.elementFromPoint(x, y); scrollTo(0, 0);
    return (e === h || h.contains(e)) || 'element over the header is ' + (e && (e.className || e.tagName));
  });
  reset();
  console.table(results.map(r => ({ '#': r.n, test: r.name, result: r.ok ? 'PASS' : 'FAIL', note: r.note })));
  return results;
})();
```

**After it passes, answer in writing:**

1. Which one-line change would make check 10 fail again, and why?
2. Give `.card` a `filter: drop-shadow(...)` instead of its `box-shadow`. Predict which checks fail and why, then test.
3. Which of your rules would you have to change for a browser without `closedby`, without anchor positioning, and without popover? Write the fallback strategy in three sentences.
4. Name two measurements in this review that came from Chrome only and would need a second engine before you rely on them.

---

## Answers (open only after you have attempted every part)

<details markdown="1">
<summary><strong>Part A answers</strong></summary>

**A1 — Typography**

1. The **family** is what you request (`font-family` list); the **face** is the actual font file chosen by matching weight/style/stretch among the declared faces; the **glyph** is the result for each character. Fallback happens **per character** (a missing glyph falls to the next family), and a web font downloads **lazily**, only when text on the page needs it. (L14)
2. `font-display` decides what users see while the font loads (block/swap/fallback/optional behaviour). It does **not** by itself prevent layout shift. A **metric-matched fallback** (`size-adjust` and the metric override descriptors, `font-size-adjust`) and **preload** do. (L14)
3. If a requested weight/style isn't declared, the browser can **synthesize** bold or italic. Declaring real faces, or a variable font's ranges, lets the matcher pick true faces. (L14)
4. Use `font-weight` / `font-stretch` / `font-optical-sizing` for registered axes; `font-variation-settings` only for custom axes, and re-declare the whole list (or use custom properties). A late `font:` shorthand **resets** variation settings, feature settings, optical sizing, kerning and more. (L14)
5. A line box is made of the **strut** plus each inline box, each sized by `line-height` around the font's content area (**half-leading** added above and below). Unitless values inherit as the **number** (each element recomputes); `%`/`em` inherit as the **computed length**. The `font` shorthand **resets** `line-height` to `normal`. (L15)
6. `white-space` = `white-space-collapse` + `text-wrap-mode`. `nowrap` = collapse spaces + no wrapping. (L15)
7. `anywhere` lets the soft break points count in **min-content**, so a flex/grid item can shrink to fit; `break-word` does not, so the item's automatic minimum stays the word's width and it can overflow. (L15)
8. `break-all` allows breaks between any letters **always** (even when the word would fit); `overflow-wrap` is a **last resort** only when nothing else fits. `hyphens: auto` needs a correct `lang` and an available dictionary. (L15)
9. `balance` is **limited to a small number of lines** (6 in Chrome 153, measured) and doesn't shrink the box. The `text-wrap` shorthand sets both the mode and the style, so a later `text-wrap` can undo an earlier `white-space: nowrap` (order matters). (L15)
10. `overflow: hidden; white-space: nowrap; text-overflow: ellipsis`. Multi-line: the `-webkit-line-clamp` recipe (`display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden`). (L15)
11. `rem` respects the user's default; `px` and `vw` ignore it; `vw`/`cqi` respond to space. `vw` text stays at the same visual size under browser zoom (zoom changes the viewport width in CSS px by the same factor: measured ×1.00). (L16)
12. slope = (20−16)/(1280−320) = 1/240 px per px = **0.4167vw**; intercept = 16 − 320/240 = **14.667px** (≈ 0.9167rem). `clamp(1rem, .9167rem + .4167vw, 1.25rem)`. At 800px: 16 + (800−320)/240 = **18px**. (L16)
13. `cqi` resolves against the nearest **container ancestor**, never the element itself. `1ch` is the width of the "0" glyph, so `65ch` is not 65 characters of ordinary text (about 76 per line in the measured font); calibrate. (L16)

**A2 — Backgrounds and effects**

{:start="14"}
14. The **first** layer is on top; the colour can only be in the **last** layer (otherwise the declaration is invalid). Origin `padding-box`, clip `border-box`, size `auto`. The `background` shorthand **resets** all unlisted longhands. (L17)
15. `border-style: none` forces the used width to **0**. `thin`/`medium`/`thick` = 1/3/5px; fractional widths snap at DPR 1 (measured 2.7 → 2). (L17)
16. If the sum of radii on a side exceeds the box side, all radii are scaled down by the same factor, so `9999px` scales to half the shorter side (a pill). `50%` is 50% of width horizontally and 50% of height vertically: an ellipse on a non-square box. (L17)
17. Shadows/outlines don't change layout, don't add scrollable overflow, and are clipped by ancestors' overflow/clip; `outline` is kept in forced colors, shadows aren't. **`filter`** (including `drop-shadow`) creates a containing block for `fixed` descendants; `box-shadow` does not (measured). (L17)
18. The shadow is **clipped away** with the element. Put `filter: drop-shadow()` on a **wrapper** around the clipped element. (L17)
19. Parent `opacity` fades the **group** (the overlap shows only the front child faded); alpha on each child lets the back child show through. Pointer events: `opacity: 0` still receives them; `visibility: hidden` doesn't; `display: none` has no box (and removes layout space). (L18)
20. Filters apply **left to right** (`grayscale sepia` ≠ `sepia grayscale`, measured). `backdrop-filter` needs a **translucent** element (and a non-isolating ancestor). `mix-blend-mode` blends only with its stacking context; an `isolation: isolate` (or opacity<1 etc.) ancestor changes what it sees, so it can "do nothing". (L18)
21. `clip-path` hit-tests the **shape**; a **mask** did not change hit-testing in Chrome 153 (masked-out areas still receive events). (L18)
22. **Create:** `opacity < 1`, `filter ≠ none`, `transform ≠ none`, `mask`, `clip-path`, `mix-blend-mode ≠ normal`, `isolation: isolate`, `backdrop-filter`, `perspective`, `contain: layout/paint`, `fixed`/`sticky`, positioned + `z-index`, flex/grid item + `z-index`. **Don't:** `opacity: 1`, `filter: none`, `overflow: hidden`, `position: relative` alone, `float`, `container-type`. (L18, L20)

**A3 — Positioning and stacking**

{:start="23"}
23. `static`: in flow, offsets ignored, space reserved. `relative`: in flow, offsets from its own normal position, original space kept, moves with its flow position. `absolute`: out of flow, from the containing block's padding box, scrolls with the scroller that contains its CB, no space. `fixed`: out of flow, from the viewport (or a capturing ancestor), doesn't scroll, no space. `sticky`: in flow, clamped by the scrollport (minus insets) and its parent, space kept. (L19)
24. Absolute: the padding box of the nearest ancestor that is **positioned or** has a CB-forming property, else the initial containing block. Fixed: the viewport unless captured. **Capture:** `transform` (and `translate`/`rotate`/`scale`), `filter`, `backdrop-filter`, `perspective`, `contain: layout/paint`, `will-change` of those, `content-visibility: auto`. **Don't:** `opacity`, `isolation`, `mask`, `clip-path`, `overflow`, `container-type`, `will-change: opacity`. (L19, measured)
25. `left` wins in `ltr`, `right` wins in `rtl` (the start side wins). Center a known-size box with `inset: 0; width; height; margin: auto`; `margin: auto` needs explicit sizes, otherwise the box stretches. (L19)
26. (1) no inset → set `top`/`left`…; (2) an ancestor with `overflow: hidden/auto` (not `visible`/`clip`) between it and the scroller → remove it or use `overflow: clip`; (3) `overflow-x: hidden` on a page wrapper computes `overflow-y: auto` → use `overflow-x: clip`; (4) parent too short → give it room; (5) flex/grid item stretched to the row → `align-self: start`. (L19)
27. `rtl`: `inset-inline-start` is the **right** side (block-start stays top). `vertical-rl`: `inset-block-start` is the **right** side and `inset-inline-start` is the **top**. (L19, measured)
28. Back to front: context root background/borders → negative z-index → in-flow non-positioned blocks → floats → inline content → positioned `auto`/`0` in DOM order → positive z-index. `z-index` applies to **positioned boxes and flex/grid items (even static)**. (L20)
29. The sibling context (`z-index: 2`) wins: the 9999 is only compared inside its own context. Fixes: raise the *context's* z-index; make that ancestor `z-index: auto` (and remove other creators such as `opacity < 1`); move the modal out (portal/top layer). (L20)
30. `auto` doesn't create a context (descendants compete in the parent context); `0` creates one (descendants are sealed; the box sorts among positioned siblings by DOM order). (L20)
31. Top layer: `showModal()` and popovers; **not** `show()`. Inert page: `showModal()` only. Click-outside by default: popover `auto` (not `manual`); a modal dialog closes on Esc by default and on click-outside only with `closedby="any"`. (L21)
32. `@starting-style` (entry), `display` transition with `allow-discrete`, `overlay` transition with `allow-discrete`. `closedby="any"` adds light dismiss (click outside) on top of Esc; not supported in Safari in the data I found. (L21)

**A4 — Spiral back**

{:start="33"}
33. Origin and importance → context (shadow trees) → element-attached styles → cascade layers → specificity → scoping proximity → order of appearance. (Lessons 02–13)
34. `:where()` contributes **0**; `:is()` takes the specificity of its **most specific argument** (here an id: (1,0,0)). (Lessons 02–13)
35. The **computed** value is inherited. (Lessons 02–13)
36. **400px**: min-width beats max-width. (Lessons 02–13)
37. Adjacent siblings, a parent and its first/last child (no padding/border/clearance/BFC between), and empty blocks collapse. Prevented by padding/border, a BFC (`overflow` other than visible/clip, `flow-root`, float, absolute), flex/grid items, inline-block, clearance. (Lessons 02–13)
38. The root element, floats, absolute/fixed boxes, inline-blocks, `overflow` other than `visible`/`clip`, `display: flow-root`, flex/grid items (independent formatting contexts), `contain: layout/paint`. (Lessons 02–13)
39. The containing block's **inline size** (width in horizontal writing modes). (Lessons 02–13)
40. (a) `overflow-x: hidden`, `overflow-y: **auto**` (visible becomes auto); (b) `overflow-x: **hidden**`, `overflow-y: auto` (clip becomes hidden; Chrome 159 now keeps `clip`, Firefox 162 does not, L13). (Lessons 02–13)

</details>

<details markdown="1">
<summary><strong>Part B answers (all run in Chrome 153)</strong></summary>

**B1.** (a) **30px** (20px × 1.5). (b) **60px**: the span inherits the *number* 1.5 and its line-height is 1.5 × 40 = 60; with the same font the strut fits inside it. (L15)

**B2.** (a) **`normal`**: the `font` shorthand resets `line-height`. (b) unitless `2` → child **60px** (2 × 30); `200%` → child **40px** (it inherits the computed length 40px from the parent's 20px). (L15)

**B3.** `normal` and `break-word`: **wider than 50px** (the exact width depends on your font); `anywhere`: **50px**. `anywhere` makes the break opportunities count in min-content so the item can shrink. (L15)

**B4.** **16px** at 320 (`8px + 6.4px = 14.4px` → floor 16), **24px** at 800 (`8 + 16`), **40px** at 1600 (`8 + 32`, under the 48px cap). (L16)

**B5.** (a) **0px**. (b) **2px** (snaps at DPR 1). (c) **1px / 3px / 5px**. (L17)

**B6.** (2,2): **no**; (50,2): **yes**. The overlapping 80px radii are scaled so the box behaves like `50px` (a circle). (L17)

**B7.** `scrollWidth` **220** (the `relative` offset 200 + width 20 extends scrollable overflow); without the second div **100** (the shadow is ink and adds nothing). (L17, L19)

**B8.** `opacity: 0` → hits at x = 10, 50, 90 (all three); `visibility: hidden` → none; the mask → all three (a mask doesn't change hit-testing in Chrome 153); `clip-path: inset(0 50% 0 0)` → only x = 10 (the visible left half; x = 50 is the cut edge). (L18)

**B9.** Both `c` (fixed) and `d` (absolute) sit exactly at **b's top-left (0,0)**: `b` has a transform, so it is the containing block for both (and `a`'s `position: relative` isn't reached by either). (L19)

**B10.** **10, 10, −10, −60.** At 0 the header's natural position (0) is above the 10px line so it is pushed to 10; at 100 it is stuck at 10; at 280 the section's bottom (20px from the top) pushes it up (20 − 30 = −10); at 330 the section has left (300 − 330 = −30; −30 − 30 = −60). (L19)

**B11.** (a) Top to bottom: **C1 > B > A1 > A > C**. `C` has `z-index: auto`, so it is not a context: `C1` (5) competes directly in `#w`'s context and beats `B` (2) and `A` (1), while `C` itself paints in the positioned-auto layer, below every positive z-index. `A` (1) is a context, so `A1` (99) stays sealed inside it: just above `A`, but below `B`. (b) With `C { z-index: 0 }` it becomes a context and traps `C1`: **B > A1 > A > C1 > C**. (L20)

**B12.** `show()`: `:modal` **false**, far corner **not** hit-testable (clipped by the trap). `showModal()`: `:modal` **true**, far corner **hit-testable** (top layer; centred in the viewport); `closedBy` is **`closerequest`**; `.focus()` on an outside button **does not** take focus (inert). (L21)

</details>

<details markdown="1">
<summary><strong>Part C answers</strong></summary>

Before fixing, the script reports **FAIL on all ten**. The causes and one-line fixes (lesson in brackets):

| # | Cause | Fix |
|---|---|---|
| 1 | `.page { overflow-x: hidden }` computes `overflow-y: auto`, so the sticky bar's scroll container is `.page` (which doesn't scroll) (L19) | `overflow-x: clip` |
| 2 | `#card` is positioned **and** `overflow: hidden`, so it is the containing block that clips the absolutely positioned menu (L19) | remove `overflow: hidden` from the card (or clip only an inner image wrapper; or make the menu a popover) |
| 3 | `5vw` ignores the user's default font size and zoom (L16) | `clamp(1.5rem, 1rem + 3vw, 3rem)` (any rem-based clamp that grows with the root size) |
| 4 | `text-overflow` needs `white-space: nowrap`; a flex item also needs `min-width: 0` so it can shrink (L15, L13) | `#name { min-width: 0; white-space: nowrap; }` |
| 5 | `filter: drop-shadow` on `.shell` makes it the containing block for the `fixed` toolbar (L17, L19) | `box-shadow` on `.shell` (or move the toolbar out) |
| 6 | `#panel { z-index: 1; opacity: .99 }` is a stacking context that traps the 9999 modal under the footer (z-index 2) (L20) | remove `opacity` and `z-index` from `#panel` (or portal the modal / use the top layer). *Needs defect 5 fixed first.* |
| 7 | physical `right` ignores `dir="rtl"` (L19) | `inset-block-start: -8px; inset-inline-end: -8px` |
| 8 | `box-shadow` on the element that has `clip-path` is clipped away (L17/L18) | wrapper with `filter: drop-shadow()`, `clip-path` on the inner element |
| 9 | `z-index` on a static element does nothing (L20) | `#tip { position: relative; }` |
| 10 | `dialog.show()` is non-modal and not in the top layer (L21) | `showModal()` |

**Reference changes (the fixed version passes all 10 checks):**

```css
.page   { overflow-x: clip; }
#hero   { font-size: clamp(1.5rem, 1rem + 3vw, 3rem); }
#card   { /* remove overflow: hidden */ }
#badge  { inset-block-start: -8px; inset-inline-end: -8px; }
#name   { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.shell  { box-shadow: 0 4px 8px #0004; }          /* was: filter: drop-shadow(...) */
#panel  { position: relative; }                    /* removed z-index and opacity */
#shape-wrap { filter: drop-shadow(0 8px 12px #0007); }   /* new wrapper around #shape; no shadow on #shape */
#tip    { position: relative; z-index: 5; }
```
```js
document.getElementById('confirm').showModal();   /* was .show() */
```

If you fixed 5 first and then 6, your checks should have moved from "modal and footer do not overlap in this viewport" to "top element is footer" to PASS. That is the *ordering lesson*: diagnose containing blocks before stacking.

</details>

<details markdown="1">
<summary><strong>Part D answers (at least these 12)</strong></summary>

1. `@font-face` has no `font-display`, no `font-weight`/`font-style` descriptors and a single `src` format (L14): add `font-display`, real weight/style ranges, and a metric-matched fallback.
2. `body { font-family: Brand; font: 16px sans-serif }`: the `font` shorthand **overrides** the family and resets many things (L14); also no generic fallback for `Brand`.
3. `4vw` ignores the user's default size and zoom (L16): use a rem-based `clamp()`.
4. Fixed `line-height: 24px` with a fluid font size (L15): use a unitless number.
5. Fixed `height: 48px; overflow: hidden` on text (L15): content is clipped under zoom/translations; use `min-height`/clamp.
6. `background: #000, url(hero.jpg) center / cover`: the colour is in the **first** layer, which makes the whole declaration invalid (L17); the colour may only be in the last layer.
7. `clip-path: circle(50%)` plus `box-shadow` on the same element (L17/L18): the shadow is clipped; also `border-radius: 50%` is simpler for an avatar.
8. `a:focus, button:focus { outline: none }` removes the focus indicator (L17); use `:focus-visible` with a visible outline and keep `outline` for forced colors.
9. `.card { overflow-x: hidden }` makes `overflow-y: auto` (L13, L19) and breaks sticky descendants; `transform: translateZ(0)` creates a stacking context and a containing block for fixed/absolute descendants (L18–L20): remove both or scope them.
10. `z-index: 99999 !important` on `.menu`: a z-index war that won't help if an ancestor context traps it (L20); also the menu is inside a card with overflow (L19).
11. `.nav { position: sticky }` has no inset, so it never sticks (L19).
12. `.tooltip { z-index: 10 }` on a static element does nothing (L20).
13. `.panel-fade { opacity: .99 }` as a "hack" creates a stacking context (L18/L20); and `opacity: 0` on `.icon-btn` leaves it focusable and clickable (L18): use `visibility`/`inert`/`display`.
14. `.sidebar { position: absolute; left: 0; top: 0 }` uses physical offsets: use `inset-inline-start`/`inset-block-start` for mirrored UI (L19).
15. `.modal { position: fixed; z-index: 9999 }`: use `<dialog>` + `showModal()` (top layer) and `::backdrop` instead of a fake overlay (L21).

*Not a problem:* `inset: 0` in `.modal` is fine for a full-viewport overlay.

</details>

<details markdown="1">
<summary><strong>Part E answers: check your explanations</strong></summary>

- **Containing block:** each positioned box is placed relative to a rectangle; for `absolute` it is the padding box of the nearest ancestor that is positioned *or* has `transform`/`filter`/`contain`…; `fixed` normally uses the viewport but a `transform` or `filter` ancestor captures it (measured table in L19). Bug: toolbar moves with the page after an animation wrapper gets a `transform`.
- **Stacking context:** a sealed painting bundle ordered as a unit among its siblings; `z-index` only sorts siblings of the same context; the 9999 modal inside `z-index: 1` loses to a `z-index: 2` sibling (L20).
- **Sticky far away:** it sticks to the nearest scrolling ancestor; any ancestor with `overflow` other than `visible`/`clip` becomes that ancestor, even if it doesn't actually scroll (L19). Bug: `overflow-x: hidden` on a page wrapper.
- **Top layer:** a list of elements above the whole context tree, ordered by entry; escapes ancestors' overflow/transform/clip/stacking; `z-index` doesn't sort it (L21).

</details>

<details markdown="1">
<summary><strong>Part F answers: rapid-fire pointers</strong></summary>

1–2 L19; 3–4 L20; 5 L18; 6 L19 (`overflow-x: clip`); 7 L17; 8 L14; 9 L15; 10 L16; 11–12 L21; 13 L19; 14 L18/L20. If you hesitated on more than four, repeat Part A for that lesson tomorrow.

</details>

<details markdown="1">
<summary><strong>Part G answers</strong></summary>

**Reference solution** (it passes all ten checks in Chrome 153; yours can differ as long as it passes):

```html
<!doctype html>
<html lang="en" dir="ltr">
<meta charset="utf-8">
<title>R03 — Product card</title>
<style>
  :root { --z-sticky: 10; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 system-ui, sans-serif; }

  .site-header { position: sticky; top: 0; z-index: var(--z-sticky); background: #223; color: #fff; padding: 8px 16px; }
  .layout { padding: 16px; }

  .card { position: relative; isolation: isolate; width: 320px; border-radius: 16px; overflow: hidden;
          background: #fff; box-shadow: 0 2px 8px #0003; transition: transform .2s; }
  .card__img { aspect-ratio: 16 / 9; background: linear-gradient(135deg, #6a8, #36e); }
  .badge { position: absolute; inset-block-start: 8px; inset-inline-end: 8px; z-index: 50;
           background: #fa0; padding: 2px 10px; border-radius: 99px; }

  .card__title { margin: 12px; font-size: clamp(1rem, .875rem + .5vw, 1.25rem);
                 display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .card__actions { display: flex; gap: 8px; padding: 0 12px 12px; }
  .card__more { anchor-name: --more; }

  #more-menu { margin: 0; inset: auto; position-anchor: --more; position-area: bottom;
               width: 96px; height: 120px; padding: 8px 12px; border: 1px solid #888; list-style: none; background: #fff; }

  #confirm { border: 0; border-radius: 12px; padding: 16px; }
  #confirm::backdrop { background: rgb(0 0 0 / .5); }
</style>

<header class="site-header">Shop</header>

<main class="layout">
  <article class="card">
    <div class="card__img"><span class="badge">New</span></div>
    <h2 class="card__title">An extraordinarily long product name that keeps going and going so that it needs more than two lines to display in a narrow card</h2>
    <div class="card__actions">
      <button class="card__more" popovertarget="more-menu">More</button>
      <button class="card__delete" id="del">Delete</button>
    </div>
    <ul id="more-menu" popover>
      <li>Duplicate</li>
      <li>Archive</li>
      <li>Share</li>
    </ul>
    <dialog id="confirm">
      <form method="dialog">
        <p>Delete this product?</p>
        <button value="cancel">Cancel</button>
        <button value="ok">Delete</button>
      </form>
    </dialog>
  </article>
  <p style="height: 1600px">Filler content so the page can scroll.</p>
</main>

<script>
  document.getElementById('del').addEventListener('click', () => document.getElementById('confirm').showModal());
</script>
</html>
```

**Written questions**

1. Remove `isolation: isolate` from `.card` (measured: check 10 fails with "element over the header is badge"). The badge's `z-index: 50` then competes in the root context against the header's 10 instead of staying sealed inside the card.
2. With `filter: drop-shadow(...)` on `.card` instead of `box-shadow`: only **check 5** fails (it requires no filter). Checks 6 and 8 still pass: the popover and the modal dialog are in the **top layer**, so the card's `filter` containing block doesn't capture them (measured). A `position: fixed` descendant would have been captured (L19).
3. Without `closedby`: add the coordinate-based click-outside handler on the dialog. Without anchor positioning: place the popover with a small JS positioning routine (or CSS offsets from a positioned wrapper) and keep `position-area` as an enhancement. Without popover: render the menu in a portal with a z-index token and focus/Esc handling, or feature-detect `'popover' in HTMLElement.prototype`.
4. Examples: `-webkit-line-clamp` count and `text-wrap: balance` line limit (6), hit-testing of masks, sticky pinning to the scroller's content edge with padding, popover/dialog focus behaviour, the 28.8px shift of a wide menu to stay inside the viewport. Re-measure in Firefox and Safari before relying on them.

*Measured side note:* a popover wider than its anchor can be shifted to stay inside the viewport (a 160px menu near the left edge ended up left-aligned at 0, not centred), which is why the reference uses a 96px menu.

</details>

---

## Score yourself and plan the next steps

Count correct answers (give half credit for partly right). Be strict: a recognition ("oh yes, I knew that") is not a correct answer.

| Part | Max | Your score |
|---|---|---|
| A (40 items) | 40 | |
| B (12 items) | 12 | |
| C (10 defects) | 10 | |
| D (≥ 12 problems found) | 12 | |
| G (10 checks + 4 written) | 14 | |

- **≥ 85%:** move on; the spaced queue in the notes will re-ask the weak items.
- **65–85%:** redo the missed items after 48 hours (without notes), then continue.
- **< 65%:** re-read the lessons for the themes you missed, then redo Parts A and B before moving on.

**Misses by theme → re-read:** fonts/web fonts → [Lesson 14](14_fonts_and_webfonts.md) · line boxes/wrapping/truncation → [Lesson 15](15_text_layout.md) · fluid type/zoom → [Lesson 16](16_responsive_typography.md) · backgrounds/borders/shadows → [Lesson 17](17_backgrounds_borders_shadows.md) · effects/filters/masks/clipping → [Lesson 18](18_effects_filters_masks.md) · positioning/containing blocks/sticky → [Lesson 19](19_positioning.md) · stacking/z-index → [Lesson 20](20_stacking_contexts.md) · dialog/popover/top layer → [Lesson 21](21_overlays_and_top_layer.md) · cascade/box model/flow/overflow → Lessons 02–13 ([R01](R01_review_foundations.md), [R02](R02_review_values_boxmodel.md)).

**Key takeaways of Modules 5–7**

- Type is a stack: family/face/glyph, line boxes, wrapping, fluid sizes anchored in `rem`.
- Visual styling is layers and ink: backgrounds layer first-on-top, shadows/outlines don't affect layout, effects are group operations.
- Positioning answers three questions: in flow? relative to what? what moves it?
- Stacking contexts seal painting; `z-index` is only a local sort key; the top layer is outside the system.
- Diagnose in order: containing block → overflow → stacking → top layer.

---

## References

- Lessons [14](14_fonts_and_webfonts.md) · [15](15_text_layout.md) · [16](16_responsive_typography.md) · [17](17_backgrounds_borders_shadows.md) · [18](18_effects_filters_masks.md) · [19](19_positioning.md) · [20](20_stacking_contexts.md) · [21](21_overlays_and_top_layer.md) and their reference lists.
- MDN: `position`, the stacking context, `<dialog>`, Popover API, `@starting-style`: see the reference lists of Lessons 19–21.
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 22 — the first Flexbox lesson (see the roadmap).*
