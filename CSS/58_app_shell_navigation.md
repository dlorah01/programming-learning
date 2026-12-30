---
layout: default
title: "Lesson 58 — App Shells, Navigation, Headers, Sidebars"
---
# Lesson 58 — App Shells, Navigation, Headers, Sidebars

> Module 24 — Advanced patterns and real-world interface engineering · Lesson 1 of 4 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 57](57_utility_first_and_decisions.md) · Next: Lesson 59 — Data Tables and Forms *(say `next`)*

**Prerequisites:** [Lesson 28](28_flex_vs_grid_layouts.md) and [Lesson 31](31_container_queries.md) (required). Relevant: [Lesson 19](19_positioning.md) (sticky and fixed), [Lesson 21](21_overlays_and_top_layer.md) (popover), [Lesson 25](25_grid_fundamentals.md) and [Lesson 26](26_grid_sizing_autoplacement.md) (grid tracks), [Lesson 42](42_aspect_ratio_scroll_snap.md) (scroll padding), [Lesson 44](44_emerging_platform.md) (anchor positioning).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless, **classic scrollbars of 15px, not overlay scrollbars**), 2026-11-27. **In the page:** the playground in section 7 passes 17/17. It was mutation-tested with 35 deliberate breakages and all 35 fail at least one check (the first round had three survivors, repaired). **Outside the page** (Playwright, once each): wheel scrolling with and without `overscroll-behavior`, and the accessibility tree of landmark elements. **Not measured:** Safari and Firefox, touch devices, mobile browser toolbars (so the real difference between `vh`, `dvh`, `svh` and `lvh`), overlay scrollbars, right-to-left layouts, screen readers (only the accessibility tree Playwright exposes), real applications and performance. Anchor positioning and popovers are measured in this Chrome only; I did not check their support elsewhere.
>
> **What went wrong, kept in view.** (1) My first sticky-sidebar probe gave the sidebar an explicit `height: 100px`, so it could not stretch and the stretch-versus-start difference vanished; I re-ran it with `min-height` and measured the real stretch. (2) The first mutation round left three survivors. The sticky-header check passed with `scrollTop = 0` because a header at the top of a scroller is at 0 whether or not it is sticky, so the check now requires that main really scrolled (300) and that the first row moved to y = -260. The dashboard check passed without the `min(100%, …)` guard because my 300 px case is wide enough for a 220 px track; the narrow 240 px case now exposes it. The scrollbar-gutter check passed after adding 1 to every measurement because only differences were compared; it now compares against 800 minus the measured scrollbar width. (3) `100vh`, `100dvh`, `100svh` and `100lvh` all measured 600 in this desktop window, so the check proves support and equality here, nothing about phones.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L57)* What turns a string in your markup into a rule in a utility stylesheet?
2. *(L28)* When do you choose Grid over Flexbox for a layout?
3. *(L31)* What does a container query measure, and what must the container declare?
4. *(L19)* What are the three conditions a sticky element needs to stick?
5. *(L42)* What does `scroll-padding-top` change, and when does it matter?
6. *(L55)* Who wins between a layered rule and an unlayered rule?

(Answers: 1. a complete, valid utility string found in the scanned source · 2. when the layout is two-dimensional or tracks must align across rows and columns; flex for one-dimensional content-driven flow · 3. the size of the nearest ancestor container, which must have `container-type` (or a named container) set · 4. an inset such as `top`, a scrolling ancestor to stick within, and room inside its parent to move · 5. the offset used when scrolling an element into view; it matters when a sticky or fixed bar covers the target · 6. the unlayered rule)

---

## 1. Learning objectives

By the end you can:

- Build an application shell (header, sidebar, main) with CSS Grid in which **only the main area scrolls**, and explain why a plain `1fr` row does not do that.
- Make a sticky header or sidebar that really sticks, and diagnose the three usual reasons it does not (stretch, `overflow` on an ancestor, no room).
- Choose between `fixed` and `sticky` for a header and handle fragment links under it.
- Build navigation that adapts to its container rather than to the viewport, and a menu anchored to its button.
- Build a dashboard grid that never overflows, reserve scrollbar space, collapse a sidebar with a transition, and say what is and is not known about viewport units on phones.

---

## 2. Context and motivation

An application shell is the part of the interface that does not change from page to page: a header, a navigation area, and a main region that scrolls. In an Angular or React application it is usually a layout component that every route renders into, so mistakes in it are inherited by every screen. The classic symptoms are the page scrolling when only the content should, a sidebar that scrolls away, a header that hides the target of an anchor link, and a navigation bar that collapses according to the *screen* when it actually sits in a narrow *slot*.

Each of those has a mechanical cause that you already have the vocabulary for (grid track sizing, containing blocks and scroll containers, container queries). This lesson measures them in Chrome so that each rule is one you can test.

---

## 3. Conceptual explanation (mental model)

A shell answers four questions, and each has one lever:

| Question | Lever |
|---|---|
| Who scrolls? | exactly one scroll container (usually `main`), created by `overflow: auto` inside a track that is allowed to be smaller than its content |
| What stays in view? | `position: sticky` (in flow, needs room to move) or `position: fixed` (out of flow, needs compensation) |
| What adapts to what? | container queries for components in slots, media queries for the page frame |
| What sits above the page? | popovers and dialogs in the top layer (Lesson 21), positioned relative to an anchor |

```
 ┌──────────────── header (48px, grid row 1) ───────────────┐
 ├── aside (240px) ──┬──────────── main (1fr, min 0) ───────┤
 │  sticky / own     │  overflow:auto  ← the only scroller   │
 │  scroll if tall   │  sticky sub-header pins inside here   │
 └───────────────────┴───────────────────────────────────────┘
        height: 100dvh on the grid container
```

---

## 4. Technical explanation

### 4.1 The grid shell and the one scroller (measured)

The shell: `.app { display: grid; height: 100dvh; grid-template: "h h" 48px "s m" 1fr / 200px 1fr }` with 40 paragraphs of 40px in `main`, in a 800 × 600 iframe.

| Variant | Row 2 / main height | Page scroll height | Who scrolls |
|---|---:|---:|---|
| plain `1fr` | 1600 | 1648 | the **page** (check 1) |
| `main { overflow: auto }` | 552 | 600 | `main` (check 2) |
| `minmax(0, 1fr)` only | 552 | 1648 | the **page**: content spills out of main (check 3) |
| `minmax(0, 1fr)` + `overflow: auto` | 552 | 600 | `main` (check 4) |

Reading it: `1fr` is `minmax(auto, 1fr)`, so the track cannot be smaller than the content's minimum size and the whole shell grows to 1600 px (the sidebar grew with it). Two separate things are needed: the track must be **allowed to be smaller than its content** (either `minmax(0, 1fr)` or `overflow` other than `visible` on the item, which makes its automatic minimum 0) and the item must **scroll its own overflow** (`overflow: auto`). `overflow: auto` alone does both jobs, which is why it is the common one-line fix; `minmax(0, …)` alone only fixes the track.

### 4.2 Sticky: three ways it fails (measured)

- **Stretch.** A sticky grid item with the default `align-self: stretch` is as tall as its row (1600 px), so there is nowhere to move: after scrolling 500 px it was at y = -500 (check 5). With `align-self: start` it is 100 px tall and stayed at y = 0 (check 6). A sticky sidebar in a grid almost always needs `align-self: start`.
- **The wrong scroller.** A `position: sticky; top: 0` header **inside** `main` pins to the top of `main`, not of the page: after `main` scrolled 300 px it was at y = 0 while the first row had moved to y = -260 (check 7).
- **`overflow` on an ancestor.** The same header under a wrapper with `overflow-x: hidden` stopped sticking (y = -300 after scrolling 300); without overflow (0) and with `overflow-x: clip` (0) it worked (check 8). `hidden` makes the wrapper a scroll container, so the header sticks to *that*, which never scrolls; `clip` clips without creating one. This is the most common cause of "sticky does not work" in real applications because a layout wrapper often has `overflow-x: hidden` to hide a horizontal overflow bug.

### 4.3 Fixed or sticky, and fragment links (measured)

- A **fixed** header leaves the flow: `main` started at y = 0, underneath the 48 px bar. A **sticky** header keeps its space: `main` started at y = 48 (check 9). Fixed needs compensation (padding, a spacer) and sticky does not, but sticky needs room and a suitable ancestor (4.2).
- With a 56 px sticky header, jumping to `#t` put the target at y = -0.1, **under** the header; adding `html { scroll-padding-top: 56px }` put it at 55.9, just below it (check 10). One declaration on `html`, matching the header height, is the fix; a custom property for the header height shared by both is better (the 56 px in two places will drift).

### 4.4 Responsive navigation: container, not viewport (measured)

- A `container-type: inline-size` wrapper and `@container (width < 400px)` swapped the links for a menu button: at 300 px the nav was `display: none` and the button `block`, at 500 px the reverse (check 11).
- In the same 800 px viewport, a 300 px-wide slot: the **container query** collapsed the nav, the **media query** `(width < 400px)` did not, because the viewport is wide (check 12). A navigation component that lives in a sidebar, a drawer or a split view should use the container; the page-level frame (when the sidebar becomes a drawer) is the proper use of a media query.
- A menu opened from the button can be a **popover** anchored to it: with `anchor-name` on the button and `position-anchor`, `top: anchor(bottom)`, `left: anchor(left)` on the popover, `showPopover()` opened it at the same x as the button and at y equal to the button's bottom, and `hidePopover()` closed it (check 13). The popover is in the top layer (Lesson 21), so no ancestor `overflow` or stacking context clips or covers it. Support beyond this Chrome was not checked.

### 4.5 Dashboards, scrollbars and the collapsing sidebar (measured)

- **Dashboard grid.** `grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr))` with a 16 px gap and padding gave **1, 2 and 4 columns** at 300, 700 and 1000 px with no media query, and at 240 px the single track shrank to 208 px with no sideways scroll; without the `min(100%, …)` guard the 220 px minimum would overflow (check 14).
- **Scrollbar gutter.** In this Chrome (15 px classic scrollbars) a scrolling region's content was 800 px wide with no scrollbar and 785 with one: a 15 px shift when content grows past the height. `scrollbar-gutter: stable` made the short and long cases equal (785) (check 15). With overlay scrollbars (the macOS default with a trackpad) nothing takes space, so check 15 fails there: set "Show scroll bars" to "Always" to reproduce it.
- **Collapsing sidebar.** `grid-template-columns` is animatable: 120 ms into a 500 ms transition the sidebar was between 64 and 240 px wide and at the end exactly 64 px (check 16). The sidebar contents still need their own handling (labels hidden, `overflow: hidden`, accessible names), which was not tested.
- **Viewport units.** `dvh`, `svh` and `lvh` were all supported and all equal 600 px in this window (check 17). The reason they exist is the browser toolbar on phones, which I could not test; the reported rule of thumb is that `svh` assumes toolbars shown, `lvh` hidden and `dvh` tracks the current state (Reported, from the specification's design; not verified here).

### 4.6 Outside the page: wheel chaining and landmarks

- **Scroll chaining.** A fixed 300 px sidebar scroller (`overflow: auto`, 500 px of content) next to a long page: six wheel events of 300 px over the sidebar. Without `overscroll-behavior` the sidebar reached its end (200) and the **page scrolled** 1500 px with the rest; with `overscroll-behavior: contain` the sidebar reached its end and the page stayed at 0. Measured once, with a mouse wheel in Playwright; touch behaviour is not covered.
- **Landmarks.** The accessibility tree exposed `header` as `banner`, `nav` as `navigation` (with its `aria-label`), `aside` as `complementary`, `main` as `main` and `footer` as `contentinfo` when they were direct children of the body; a `nav` nested in two `div`s was still `navigation`. I did not test header and footer nested inside `article` or `section`, where the roles differ by specification, and I did not run a screen reader.

### 4.7 What this lesson cannot tell you

- Safari, Firefox, touch and overlay scrollbars; right-to-left.
- Real mobile viewport behaviour (toolbars, keyboard).
- Focus management, keyboard behaviour of the menu, and screen readers.
- Performance of large shells and of animating `grid-template-columns` on a heavy page.
- Frameworks: how a router outlet or a layout component changes where these elements sit.

### 4.8 Source classification

| Claim | Class | Basis |
|---|---|---|
| `1fr` row grows to content; `overflow` and `minmax(0, …)` roles | Standard (grid track sizing) executed in Chrome 153 | Checks 1 to 4 |
| Sticky grid item needs `align-self: start`; pins within its scroller | Standard (sticky positioning), measured | Checks 5 to 7 |
| `overflow-x: hidden` breaks sticky; `clip` does not | Standard (scroll containers), measured | Check 8 |
| Fixed leaves the flow, sticky keeps space | Standard, measured | Check 9 |
| `scroll-padding-top` clears the sticky header on fragment jumps | Standard, measured | Check 10 |
| Container query vs media query for a nav in a slot | Standard, measured | Checks 11 and 12 |
| Anchored popover opens under the button | Implementation behaviour (Chrome 153), measured | Check 13 |
| Auto-fit dashboard columns, `min()` guard | Standard, measured | Check 14 |
| `scrollbar-gutter: stable` removes a 15px shift | Standard, measured with classic scrollbars | Check 15 |
| `grid-template-columns` transition | Standard, measured | Check 16 |
| `dvh`/`svh`/`lvh` equal on desktop | Implementation behaviour, measured; mobile meaning Reported | Check 17 |
| `overscroll-behavior: contain` stops chaining | Standard, measured outside the page | Section 4.6 |
| Landmark roles in the accessibility tree | Implementation behaviour (Playwright snapshot), measured | Section 4.6 |
| Nested `header`/`footer`, screen readers, other engines, mobile | Not measured | Section 4.7 |

---

## 5. Syntax and examples

```css
/* shell: one scroller */
.app { display: grid; height: 100dvh;
  grid-template: "header header" 48px "side main" minmax(0, 1fr) / 240px 1fr; }
.app > header { grid-area: header; }
.app > aside  { grid-area: side; overflow: auto; overscroll-behavior: contain; }
.app > main   { grid-area: main; overflow: auto; scrollbar-gutter: stable; }

/* sticky sidebar in a page-level grid */
.layout { display: grid; grid-template-columns: 240px 1fr; }
.layout > aside { position: sticky; top: var(--header-h); align-self: start; }

/* header height shared by sticky and scroll-padding */
:root { --header-h: 56px; scroll-padding-top: var(--header-h); }
header.bar { position: sticky; top: 0; height: var(--header-h); }
```

```css
/* navigation that adapts to its slot */
.nav-slot { container-type: inline-size; }
.nav-slot nav { display: flex; gap: 8px; }
.nav-slot .menu-button { display: none; }
@container (width < 400px) { .nav-slot nav { display: none; } .nav-slot .menu-button { display: block; } }

/* dashboard */
.cards { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); }
```

```html
<button popovertarget="menu" style="anchor-name: --menu-btn">Menu</button>
<div id="menu" popover style="position-anchor: --menu-btn; top: anchor(bottom); left: anchor(left); margin: 0">…</div>
```

---

## 6. Step-by-step behaviour: "the whole page scrolls instead of the content"

1. The shell has `height: 100dvh`, so the grid container is exactly the viewport tall.
2. The row for `main` is `1fr`, i.e. `minmax(auto, 1fr)`; the automatic minimum is the content's min-content height, 1600 px.
3. The track grows to 1600; the grid container's content now overflows its 600 px height, and the document scrolls.
4. Setting `overflow: auto` on `main` makes its automatic minimum size 0; the track is 552 px; `main` clips and scrolls its own content.
5. The sidebar, stretched over the same row, is now 552 px as well; if its content is taller it needs `overflow: auto` too.
6. Sticky elements inside `main` now stick to **its** top, not the page's (4.2).

---

## 7. Visual demonstration: the playground and the outside-the-page probe

### 7.1 Playground

Save as `play.html` and open it in Chrome (a desktop window with classic scrollbars gives the same numbers). It builds each layout in an iframe of known size, scrolls it, and reads rectangles and computed styles.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L58 App shells playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: app-shell layouts executed in Chrome inside iframes of known size: a grid shell and what makes the main area scroll by itself, sticky headers and sidebars (and what silently breaks them), fixed versus sticky, fragment jumps under a sticky header, container-query versus media-query navigation, an anchored popover menu, auto-fit dashboards, <code>scrollbar-gutter</code>, an animated sidebar collapse and viewport units. Wheel chaining and landmark roles were measured outside the page.</p>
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
    const d = f.contentDocument, w2 = f.contentWindow;
    const rnd = (n) => Math.round(n * 10) / 10;
    return { d, w: w2, $: (s) => d.querySelector(s), r: (s) => { const b = d.querySelector(s).getBoundingClientRect(); return { x: rnd(b.x), y: rnd(b.y), w: rnd(b.width), h: rnd(b.height) }; }, cs: (s, p) => w2.getComputedStyle(d.querySelector(s))[p], done: () => f.remove() };
  };
  const filler = (n) => Array.from({ length: n }, (_, i) => `<p style="margin:0;height:40px">row ${i}</p>`).join('');
  const shellCss = '.app{display:grid;height:100dvh;grid-template:"h h" 48px "s m" 1fr / 200px 1fr}header{grid-area:h;background:#ddd}aside{grid-area:s;background:#eee}main{grid-area:m}';
  const shell = async (extra) => { const f = await fr(`<div class=app><header>H</header><aside>S</aside><main>${filler(40)}</main></div>`, shellCss + extra); const o = { doc: f.d.documentElement.scrollHeight, main: f.r('main'), side: f.r('aside'), mainScrolls: f.$('main').scrollHeight > f.$('main').clientHeight + 1 }; f.done(); return o; };

  // ================= checks =================
  (async () => {
    // ---- the grid shell and who scrolls ----
    const s1 = await shell(''), s2 = await shell(' main{overflow:auto}'), s3 = await shell(' .app{grid-template-rows:48px minmax(0,1fr)}'), s4 = await shell(' .app{grid-template-rows:48px minmax(0,1fr)} main{overflow:auto}');
    check('a 1fr row is minmax(auto, 1fr): tall content stretches the row to 1600px, the sidebar stretches with it, and the whole page scrolls', s1.main.h === 1600 && s1.side.h === 1600 && s1.doc > 1600, [s1.main.h, s1.doc]);
    check('main { overflow: auto } makes the row fit the viewport: main is 552px tall (600 minus the 48px header), the page does not scroll and main does', s2.main.h === 552 && s2.doc === 600 && s2.mainScrolls, [s2.main.h, s2.doc]);
    check('minmax(0, 1fr) alone fixes the row height (552px) but not the overflow: the content still spills and the page still scrolls', s3.main.h === 552 && s3.doc > 1600, [s3.main.h, s3.doc]);
    check('minmax(0, 1fr) together with overflow: auto gives the same result as overflow: auto alone', s4.main.h === s2.main.h && s4.doc === s2.doc && s4.mainScrolls, [s4.main.h, s4.doc]);
    // ---- sticky ----
    {
      const css = '.wrap{display:grid;grid-template-columns:200px 1fr}aside{position:sticky;top:0;background:#eee;min-height:100px}';
      const out = {};
      for (const [name, extra] of [['stretch', ''], ['start', 'align-self:start;']]) {
        const f = await fr(`<div class=wrap><aside style="${extra}">S</aside><main>${filler(40)}</main></div>`, css);
        const before = f.r('aside'); f.w.scrollTo(0, 500); await sleep(50); out[name] = { before, after: f.r('aside') }; f.done();
      }
      check('a sticky grid item with the default stretch is as tall as its row, so it has no room to stick: it scrolled away (y = -500 after scrolling 500)', out.stretch.before.h === 1600 && out.stretch.after.y === -500, out.stretch);
      check('with align-self: start the same sticky sidebar is 100px tall and stays pinned at y = 0 after scrolling 500', out.start.before.h === 100 && out.start.after.y === 0, out.start);
    }
    {
      const f = await fr(`<div class=a><aside>S</aside><main><header>H</header>${filler(40)}</main></div>`, '.a{display:grid;grid-template-columns:200px 1fr;height:100dvh}main{overflow:auto;min-height:0}header{position:sticky;top:0;height:40px;background:#ddd}aside{background:#eee}');
      f.$('main').scrollTop = 300; await sleep(50); const hdr = f.r('header'), main = f.r('main'), row = f.r('main p'), st = f.$('main').scrollTop, doc = f.d.documentElement.scrollHeight; f.done();
      check('a sticky header inside the scrolling main pins to the top of main (y = 0) after main scrolled 300, while the page itself does not scroll', st === 300 && row.y === -260 && hdr.y === main.y && hdr.y === 0 && doc === 600, [hdr, row, st, doc]);
    }
    {
      const res = {};
      for (const [name, wrap] of [['none', ''], ['hidden', 'overflow-x:hidden;'], ['clip', 'overflow-x:clip;']]) {
        const f = await fr(`<div class=w><header>H</header>${filler(40)}</div>`, `.w{${wrap}}header{position:sticky;top:0;height:40px;background:#ddd}`);
        f.w.scrollTo(0, 300); await sleep(50); res[name] = f.r('header').y; f.done();
      }
      check('sticky stops working under an ancestor with overflow-x: hidden (y = -300), but works with no overflow (0) and with overflow-x: clip (0)', res.none === 0 && res.hidden === -300 && res.clip === 0, res);
    }
    {
      const fx = await fr(`<header>H</header><main>${filler(3)}</main>`, 'header{position:fixed;top:0;left:0;right:0;height:48px;background:#ddd}');
      const st = await fr(`<header>H</header><main>${filler(3)}</main>`, 'header{position:sticky;top:0;height:48px;background:#ddd}');
      const a = fx.r('main').y, b = st.r('main').y; fx.done(); st.done();
      check('a fixed header leaves the flow, so main starts at y = 0 underneath it; a sticky header keeps its 48px, so main starts at y = 48', a === 0 && b === 48, [a, b]);
    }
    {
      const res = {};
      for (const sp of ['0', '56px']) {
        const f = await fr(`<header>H</header>${filler(40)}<h2 id=t>T</h2>${filler(20)}`, `header{position:sticky;top:0;height:56px;background:#ddd}html{scroll-padding-top:${sp}}`);
        f.w.location.hash = '#t'; await sleep(100); res[sp] = f.r('#t').y; f.done();
      }
      check('a fragment jump puts the target at y = 0, under a 56px sticky header, unless html has scroll-padding-top: 56px, which puts it at about 56', Math.abs(res['0']) < 1 && Math.abs(res['56px'] - 56) < 1, res);
    }
    // ---- responsive navigation ----
    {
      const res = {};
      for (const w of [300, 500]) { const f = await fr('<div class=c><nav><a>A</a><a>B</a><a>C</a></nav><button id=m>Menu</button></div>', `.c{container-type:inline-size;width:${w}px}nav{display:flex;gap:8px}#m{display:none}@container (width < 400px){nav{display:none}#m{display:block}}`); res[w] = [f.cs('nav', 'display'), f.cs('#m', 'display')]; f.done(); }
      check('a container query on the nav wrapper swaps links for a menu button below 400px of container width (300: none and block; 500: flex and none)', eq(res[300], ['none', 'block']) && eq(res[500], ['flex', 'none']), res);
    }
    {
      const html = '<div class=side style="width:300px"><div class=c><nav><a>A</a></nav><button id=m>Menu</button></div></div><div class=side2 style="width:300px"><div class=c2><nav id=n2><a>A</a></nav><button id=m2>Menu</button></div></div>';
      const css = '.c{container-type:inline-size}.c2{}nav{display:flex}button{display:none}@container (width < 400px){.c nav{display:none}.c button{display:block}}@media (width < 400px){.c2 nav{display:none}.c2 button{display:block}}';
      const f = await fr(html, css, 800, 300); const cq = [f.cs('.c nav', 'display'), f.cs('#m', 'display')], mq = [f.cs('#n2', 'display'), f.cs('#m2', 'display')]; f.done();
      check('the same 300px-wide slot in an 800px viewport: the container query collapses the nav, the media query does not (the viewport is wide)', eq(cq, ['none', 'block']) && eq(mq, ['flex', 'none']), [cq, mq]);
    }
    {
      const f = await fr('<button id=b popovertarget=p style="margin:20px 0 0 100px;anchor-name:--a">Menu</button><div id=p popover style="position:fixed;position-anchor:--a;top:anchor(bottom);left:anchor(left);margin:0">Items</div>');
      f.$('#p').showPopover(); await sleep(50); const b = f.r('#b'), p = f.r('#p'), open = f.$('#p').matches(':popover-open'); f.$('#p').hidePopover(); const closed = !f.$('#p').matches(':popover-open'); f.done();
      check('a popover menu anchored with anchor-name and anchor() opens directly under its button (same x, y = button bottom), and hidePopover closes it', open && closed && p.x === b.x && Math.abs(p.y - (b.y + b.h)) < 0.5, [b, p]);
    }
    // ---- dashboard ----
    {
      const res = {};
      for (const w of [300, 700, 1000]) { const f = await fr(`<div class=g>${'<div class=c>c</div>'.repeat(6)}</div>`, '.g{display:grid;gap:16px;padding:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}.c{height:40px;background:#eee}', w); res[w] = f.cs('.g', 'gridTemplateColumns').split(' ').length; f.done(); }
      const f2 = await fr(`<div class=g>${'<div class=c>c</div>'.repeat(6)}</div>`, '.g{display:grid;gap:16px;padding:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}.c{height:40px;background:#eee}', 240);
      const narrow = f2.cs('.g', 'gridTemplateColumns'), over = f2.d.documentElement.scrollWidth > f2.d.documentElement.clientWidth; f2.done();
      check('repeat(auto-fit, minmax(min(100%, 220px), 1fr)) gives 1, 2 and 4 columns at 300, 700 and 1000px with no media query, and at 240px the single track shrinks to 208px (the 220px minimum would overflow) and the page does not scroll sideways', eq(res, { 300: 1, 700: 2, 1000: 4 }) && narrow === '208px' && !over, [res, narrow, over]);
    }
    // ---- scrollbar gutter ----
    {
      const res = {};
      for (const [k, g, n] of [['auto short', 'auto', 0], ['stable short', 'stable', 0], ['auto long', 'auto', 20], ['stable long', 'stable', 20]]) { const f = await fr(`<main style="height:200px;overflow:auto;scrollbar-gutter:${g}"><div id=in>x</div>${filler(n)}</main>`); res[k] = f.r('#in').w; if (k === 'auto long') res.sbw = f.$('main').offsetWidth - f.$('main').clientWidth; f.done(); }
      check('scrollbar-gutter: stable keeps the content width the same whether or not a scrollbar is needed (short and long equal), while auto shifts by the scrollbar width (800 against 785 in this classic-scrollbar Chrome)', res['stable short'] === res['stable long'] && res['auto short'] === 800 && res['stable short'] === 800 - res.sbw && res.sbw > 0, res);
    }
    // ---- collapsing sidebar ----
    {
      const f = await fr('<div class=a><aside>S</aside><main>M</main></div>', '.a{display:grid;grid-template-columns:240px 1fr;transition:grid-template-columns .5s}.a.c{grid-template-columns:64px 1fr}');
      f.$('.a').classList.add('c'); await sleep(120); const mid = f.r('aside').w; await sleep(800); const end = f.r('aside').w; f.done();
      check('grid-template-columns animates: 120ms into a 500ms transition the sidebar is between 64 and 240px wide, and at the end it is exactly 64px', mid > 64 && mid < 240 && end === 64, [mid, end]);
    }
    // ---- viewport units ----
    {
      const f = await fr('<div id=a style="height:100vh"></div><div id=b style="height:100dvh"></div><div id=c style="height:100svh"></div><div id=d style="height:100lvh"></div>');
      const hs = ['#a', '#b', '#c', '#d'].map((s) => f.r(s).h); f.done();
      check('dvh, svh and lvh are supported and all equal 600px here; in a desktop window nothing distinguishes them, so this says nothing about mobile toolbars', CSS.supports('height', '100dvh') && CSS.supports('height', '100svh') && CSS.supports('height', '100lvh') && eq(hs, [600, 600, 600, 600]), hs);
    }
    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })();
</script>
```

### 7.2 Outside the page

A Playwright script created a page with a fixed 300 px-high `overflow: auto` sidebar next to 60 blocks of 50 px, moved the mouse over the sidebar and sent six `mouse.wheel(0, 300)` events, reading `scrollTop` and `scrollY` after each run, once with and once without `overscroll-behavior: contain`; a second script printed `locator('body').aria_snapshot()` for a page with `header`, `nav`, `aside`, `main` and `footer`.

---

## 8. Real-world applications

- **Admin and SaaS dashboards:** grid shell with a single scroller, sticky sub-headers inside `main`, `auto-fit` card grids.
- **Documentation sites:** sticky table of contents with `align-self: start`, `scroll-padding-top` for anchor links.
- **Email or chat clients:** several independent scrollers (list, detail), each with `overscroll-behavior: contain`.
- **Component libraries:** navigation components that collapse by container width so they work in drawers and split panes.
- **Angular and React layouts:** the shell is a layout component with a router outlet inside `main`; the CSS above does not change, but be careful with wrapper elements inserted by the framework between `.app` and `main` (a wrapper with `overflow` breaks sticky; a wrapper without `display: contents` or its own grid breaks the grid areas).

---

## 9. Alternatives and trade-offs

| Choice | Gain | Cost |
|---|---|---|
| Body scrolls, header sticky | works with browser features (scroll restoration, find, page-wide anchors) | the sidebar needs `align-self: start` and a height |
| Inner scroller (`main`) | independent regions, stable chrome | nested scrolling, scroll restoration and focus quirks, `scroll-padding` per scroller |
| `position: fixed` header | simple, always on top | out of flow; compensation needed |
| Container query nav | adapts to its slot | needs a container wrapper (layout containment) |
| Media query nav | one rule for the frame | wrong when the component is in a narrow slot |
| `scrollbar-gutter: stable` | no shift | reserves space even when not needed (on classic scrollbars) |

Engineering judgment for which row suits your product; the numbers above are what each choice does.

---

## 10. Common mistakes and misconceptions

1. **Expecting `1fr` to mean "the rest of the viewport".** It is `minmax(auto, 1fr)` (4.1).
2. **Fixing the track but not the overflow.** `minmax(0, 1fr)` without `overflow` lets content spill out (check 3).
3. **A sticky sidebar that is a stretched grid item.** It has no room (check 5).
4. **`overflow-x: hidden` on a wrapper.** Silently breaks sticky; use `clip` (check 8).
5. **A fixed header with no compensation.** The first content sits under it (check 9).
6. **Anchor links under a sticky header.** Add `scroll-padding-top` (check 10).
7. **Media query for a component in a slot.** The viewport is not the slot (check 12).
8. **Assuming `dvh` is different on your desktop.** It is not; the difference is on phones, not measured here (check 17).
9. **A layout shift when the scrollbar appears.** Reserve it (check 15).

---

## 11. Debugging techniques

- **Which element scrolls?** Walk up from the element and print `scrollHeight > clientHeight` and `overflow` for each ancestor; the first with a non-`visible` overflow is the sticky element's scroller.
- **Why is the track so big?** Inspect the grid track sizes in DevTools; look for `auto` minimums and add `minmax(0, 1fr)` or `overflow`.
- **Sticky not working?** Check: has an inset; ancestors' `overflow`; the item's own height versus its parent's; `align-self` in grids.
- **Anchor link hidden?** Jump to it and read its `getBoundingClientRect().top` against the header height.
- **Container query not firing?** Check that the ancestor has `container-type` and is not `display: inline` or contents.

---

## 12. Best practices

- One scroll container per direction; make it explicit.
- Share the header height as a custom property used by `top`, `scroll-padding-top` and spacing.
- Prefer `overflow: clip` to `hidden` where you only need clipping.
- Use container queries for components, media queries for the shell.
- Give every scroller its own `overscroll-behavior` and, if layouts shift, `scrollbar-gutter`.
- Use landmark elements (`header`, `nav`, `aside`, `main`, `footer`) with labels where there are several.
- Test the shell with long content, short content, a narrow slot and a hash link.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in the playground.

**E1.** `grid-template-rows: 48px 1fr` with `height: 100dvh` and 1600 px of content in `main`. Page scroll height?
<details markdown="1"><summary>Answer</summary>1648: the page scrolls (check 1).</details>

**E2.** You add `minmax(0, 1fr)`. Does `main` scroll?
<details markdown="1"><summary>Answer</summary>No: the row is 552 but the content spills over and the page still scrolls; add `overflow: auto` (checks 3 and 4).</details>

**E3.** A sticky sidebar in a two-column grid does not stick. First thing to try?
<details markdown="1"><summary>Answer</summary>`align-self: start` (checks 5 and 6).</details>

**E4.** The header sticks on one page and not on another; the other has a wrapper with `overflow-x: hidden`. Fix with the least change?
<details markdown="1"><summary>Answer</summary>Change it to `overflow-x: clip` (check 8).</details>

**E5.** Header `position: fixed; height: 48px`. Where does `main` start? And if sticky?
<details markdown="1"><summary>Answer</summary>y = 0 (hidden under it); y = 48 (check 9).</details>

**E6.** Clicking `#section` leaves the heading hidden under a 56px sticky header. Fix?
<details markdown="1"><summary>Answer</summary>`html { scroll-padding-top: 56px }` (check 10).</details>

**E7.** A nav in a 300px sidebar of an 800px viewport should collapse. Media query or container query?
<details markdown="1"><summary>Answer</summary>Container query (check 12).</details>

**E8.** Six cards, `repeat(auto-fit, minmax(min(100%, 220px), 1fr))`. How many columns at 700 px, with 16px padding and gap?
<details markdown="1"><summary>Answer</summary>Two (check 14).</details>

**E9 (project; you run it).** In a real layout component of yours, list every ancestor of your sticky header with a non-`visible` `overflow`, every fixed header and every anchor link target; fix one of each, and verify in the browser with the rectangle measurements above. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. Why does a `1fr` row not stop the page from scrolling?
2. What two things does `main { overflow: auto }` do in a grid shell?
3. Why does a sticky grid item need `align-self: start`?
4. What does a sticky header inside `main` stick to?
5. Why does `overflow-x: hidden` break sticky and `clip` not?
6. What changes between fixed and sticky for the content below?
7. What does `scroll-padding-top` do for fragment links?
8. When does a container query beat a media query for navigation?
9. What does `scrollbar-gutter: stable` prevent?
10. What is not known about `dvh` from this lesson?

---

## 15. Interview preparation

1. "How do you build an app shell where only the content scrolls?" — Grid with `minmax(0, 1fr)` and `overflow: auto` on main, one scroller.
2. "Why does my sticky sidebar not stick?" — Stretch, ancestor overflow, or no room.
3. "Fixed or sticky header?" — Flow and compensation; sticky needs a good ancestor.
4. "How do you handle anchor links under a sticky header?" — `scroll-padding-top`.
5. "Container queries or media queries for nav?" — Container for components in slots, media for the frame.
6. "How do you prevent layout shift when a scrollbar appears?" — `scrollbar-gutter: stable`.
7. Practical: given a broken shell, say who scrolls, find the stretched or clipped ancestor and fix it.

---

## 16. Key takeaways

- A `1fr` row can grow to its content; give main `overflow: auto` (and `minmax(0, 1fr)`) so the track is bounded and the content scrolls.
- Sticky needs an inset, a scroller and room: grid items need `align-self: start`, and `overflow: hidden` ancestors break it (use `clip`).
- Fixed leaves the flow; sticky keeps its space; `scroll-padding-top` clears fragment jumps.
- Components in slots respond to containers; frames respond to the viewport.
- Anchored popovers open under their button in the top layer (Chrome 153).
- `auto-fit` with `min(100%, …)` never overflows; `scrollbar-gutter: stable` removes the shift.
- `overscroll-behavior: contain` stops scroll chaining from inner scrollers.
- Not measured: mobile viewport units, other engines, screen readers.

---

## 17. References

- MDN (starting points, not opened this session; every claim above rests on measurements): [`position: sticky`](https://developer.mozilla.org/en-US/docs/Web/CSS/position), [`scroll-padding`](https://developer.mozilla.org/en-US/docs/Web/CSS/scroll-padding), [`scrollbar-gutter`](https://developer.mozilla.org/en-US/docs/Web/CSS/scrollbar-gutter), [`overscroll-behavior`](https://developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior), [Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API), [Anchor positioning](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning), [CSS container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries), [Viewport units](https://developer.mozilla.org/en-US/docs/Web/CSS/length#viewport-percentage_lengths).
- In this course: [Lesson 19](19_positioning.md), [Lesson 21](21_overlays_and_top_layer.md), [Lesson 25](25_grid_fundamentals.md), [Lesson 26](26_grid_sizing_autoplacement.md), [Lesson 28](28_flex_vs_grid_layouts.md), [Lesson 31](31_container_queries.md), [Lesson 42](42_aspect_ratio_scroll_snap.md), [Lesson 44](44_emerging_platform.md).

*Say `next` for Lesson 59 — Data Tables and Forms (see the roadmap).*
