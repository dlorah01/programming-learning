---
layout: default
title: "Capstone P1 — Responsive SaaS Dashboard"
---
# Capstone P1 — Responsive SaaS Dashboard

> Module 26 — Capstone projects · Project 1 of 6
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 64](64_interview_senior_architecture.md) · Next: Capstone P2 — Component library with tokens and theming *(say `next`)*

**Prerequisites:** Modules 8–10 (required): [Lesson 22](22_flexbox_model.md), [Lesson 23](23_flexbox_sizing.md), [Lesson 24](24_flexbox_patterns.md), [Lesson 25](25_grid_fundamentals.md), [Lesson 26](26_grid_sizing_autoplacement.md), [Lesson 27](27_grid_areas_alignment_subgrid.md), [Lesson 28](28_flex_vs_grid_layouts.md), [Review R04](R04_review_layout.md), [Lesson 29](29_media_queries.md), [Lesson 30](30_fluid_layout_and_images.md), [Lesson 31](31_container_queries.md). Useful: [Lesson 33](33_layers_nesting_scope.md) (layers), [Lesson 45](45_a11y_visual.md) and [Lesson 46](46_a11y_structure_audits.md) (accessibility), [Lesson 51](51_rendering_performance.md) (`content-visibility`), [Lesson 58](58_app_shell_navigation.md) (app shells), [Lesson 59](59_tables_and_forms.md) (tables), [Lesson 61](61_theming_and_primitives.md) (theming), [Lesson 64](64_interview_senior_architecture.md) (architecture).

> **How this project was checked.** Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. The starter page (markup, two seed scripts and a harness, no CSS) passes **0 / 12** of its own checks. The reference solution in section 9 passes **12 / 12**. I broke the reference **48 ways**: 42 fail at least one check, and 6 fail none; each survivor is explained in section 9.1 (three are redundant defences that fail once removed together, three are edits the requirements do not constrain). **Not measured:** other engines, real devices and touch, screen readers, real operating-system high-contrast themes, real performance, and everything about visual quality; the harness measures behaviour, not taste. No web sources were used.
>
> **What went wrong, kept in view.** (1) My first reference scored 11 / 12: check 5 required the table to overflow its wrapper at every width, but at 1280px the eight columns fit; the harness now requires the scroll only at 600px and below. (2) I predicted three KPI columns at 1024px; the page gave two (section 5 has the measured numbers). (3) Two defences against grid blow-out (`minmax(0, 1fr)` on `main` and `min-width: 0` on the panels) each hide the other's removal, so single mutations survived until I removed both. (4) The harness clones the page into iframes, which also clones the seed script; the clone strips every script so the table and the feed are not generated twice.

---

## 1. The brief

You are the front-end engineer for "Acme", a B2B analytics product. Design leadership has approved the dashboard layout; engineering has supplied the markup and two seed scripts. **Your job is to write the CSS.** Everything about the layout must follow from the platform: a grid app shell, fluid KPI cards that adapt to their own width, a table that scrolls without moving the page, a theme switched by one attribute, and no `!important`, ids or unlayered rules.

You work in one file. The page ends with a self-checking harness (a script you must not edit): it clones your page into seven iframes (1280, 1024, 1023, 900, 600, 599 and 360 CSS pixels wide, 800 high), runs twelve checks and prints `N / 12 checks pass` in the console and in the tab title.

**Time:** about 3 to 4 hours for a first pass, plus review.

## 2. What you practise

- A two-axis app shell with named grid areas and three navigation modes (full, rail, bottom bar).
- Flex for the top bar, grid for everything else; the minimum-size traps of both (`minmax(0, 1fr)`, `min-width: 0`).
- Container queries for a component that moves between columns of different width.
- A scrolling region with a sticky header, inside a page that does not scroll.
- Cascade layers, tokens, a dark theme, and the accessibility basics (focus, target size, skip link, reduced motion, forced colours).

## 3. Rules

1. Edit the `<style>` only. Do not edit the markup, the `seed` script or the `harness` script.
2. One `@layer` order statement with at least five layers; every rule inside a layer; no `!important`; no id selectors; 20 to 150 rules.
3. No JavaScript of your own. No images or external files.
4. Make the checks pass **for the right reason**: a harness can be satisfied by a wrong implementation, so also do the manual checks of section 7.

## 4. Requirements and the check that measures each

| # | Requirement | Check | Measured how |
|---|---|---|---|
| R1 | Grid shell: 240px sidebar from 1024px, 64px rail from 600 to 1023px, bottom bar (full width, 40 to 80px high, `main` above it) below 600px; the top bar spans the width; the page does not scroll and `main` does | 1 | rectangles, `scrollHeight`, `overflow-y` at seven widths |
| R2 | Navigation labels visible in the full sidebar; visually hidden **but still rendered** in the rail and the bar | 2 | `checkVisibility()`, computed `display`, `visibility`, 1px box |
| R3 | KPI cards are containers; the sparkline shows if and only if the card **content** is at least 220px wide; both states occur across the viewports; one row of four at 1280px, four rows at 360px; a `@container` rule exists | 3 | computed `display` against measured width |
| R4 | Chart box keeps 16:9 at every width | 4 | width over height within 0.02, height at least 150px |
| R5 | Table scrolls inside its wrapper (from 600px down), the page never scrolls sideways, header row sticky and opaque | 5 | `scrollWidth`, `overflow`, header top after scrolling 100px, alpha of the background |
| R6 | Feed of at least 50 items uses `content-visibility: auto` with a placeholder size | 6 | computed styles |
| R7 | Every link, button and input shows an outline of at least 2px on focus and is at least 24×24 | 7 | `focus()`, computed outline, rectangle (1280 and 360) |
| R8 | Skip link off-screen until focused, then fully visible; its target exists | 8 | rectangles before and after `focus()` |
| R9 | `data-theme` on `<html>` switches light and dark; text pairs at least 4.5:1 in both; surfaces and page background really change | 9 | colour contrast from computed colours |
| R10 | Governance: layer statement (5+), 20–150 rules, none unlayered, none with `!important`, no ids | 10 | walks the parsed `cssRules` |
| R11 | `@media (prefers-reduced-motion: reduce)` and `@media (forced-colors: active)` each contain a declaration | 11 | static: it proves the rule exists, not that it works |
| R12 | A 160-character unbroken string in a KPI label or a table cell at 360px breaks nothing | 12 | `scrollWidth` of the card, the page and `main` |

## 5. Measured reference numbers (Chrome 153, a 1200×800 window, reference solution)

These are what the reference page does; yours may differ in details the checks do not constrain. Scrollbar width in this Chrome is 15px, which affects every number below.

| Viewport | Sidebar | KPI content width | KPI cards per row | Sparkline | Chart box height | Table overflows its wrapper |
|---|---|---|---|---|---|---|
| 1280 | 240px | 210px | 4 | hidden | 544px | no |
| 1024 | 240px | 209px | 2 | hidden | 400px | yes |
| 1023 | 64px | 190px | 4 | hidden | 498px | no |
| 900 | 64px | 226px | 2 | **shown** | 429px | yes |
| 600 | 64px | 211px | 2 | hidden | 260px | yes |
| 599 | bottom bar, 599×56 | 242px | 2 | **shown** | 296px | yes |
| 360 | bottom bar, 360×56 | 287px | 1 | **shown** | 161px | yes |

The point of the table: the sparkline does **not** follow the viewport. It is shown at 900, 599 and 360 and hidden at 1280, 1024, 1023 and 600; a media query cannot reproduce that pattern without knowing the column count. A container query can.

## 6. The starter file

Save as `dashboard.html`, open it in Chrome and open the console. It scores 0 / 12.

```html
<!doctype html>
<html lang="en" data-theme="light">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>P1 — Responsive SaaS dashboard</title>
<style>
/* TODO: your CSS, and only CSS (the markup and the two scripts are given). Requirements:
   - one @layer order statement of at least five layers, every rule inside a layer, no !important, no id selectors, 20 to 150 rules;
   - an app shell on a grid: a 240px sidebar from 1024px, a 64px rail from 600 to 1023px, a bottom bar below 600px; the page does not scroll, <main> does;
   - labels visually hidden (not display: none) in the rail and the bar;
   - KPI cards in an auto-fit grid; each card is a container and shows its sparkline only when its content is at least 220px wide;
   - a 16:9 chart box; a table that scrolls inside its wrapper with a sticky opaque header; a feed that uses content-visibility with a placeholder size;
   - visible focus outlines (2px or more), targets of at least 24 by 24px, a skip link that appears on focus;
   - light and dark themes switched by data-theme on <html>, all text pairs at 4.5:1 or more;
   - media rules for prefers-reduced-motion: reduce and forced-colors: active;
   - nothing breaks with a 160-character unbroken string in a label or a table cell at 360px. */
</style>
<a class="skip" href="#main">Skip to content</a>
<div class="app">
  <header class="topbar">
    <button class="icon-btn" aria-label="Toggle navigation">☰</button>
    <strong class="brand">Acme</strong>
    <input type="search" aria-label="Search" placeholder="Search…">
    <button class="icon-btn" aria-label="Account">●</button>
  </header>
  <nav class="sidenav" aria-label="Primary">
    <ul>
      <li><a href="#overview"><span class="ico" aria-hidden="true">▦</span><span class="label">Overview</span></a></li>
      <li><a href="#reports"><span class="ico" aria-hidden="true">▤</span><span class="label">Reports</span></a></li>
      <li><a href="#customers"><span class="ico" aria-hidden="true">☺</span><span class="label">Customers</span></a></li>
      <li><a href="#billing"><span class="ico" aria-hidden="true">$</span><span class="label">Billing</span></a></li>
      <li><a href="#settings"><span class="ico" aria-hidden="true">⚙</span><span class="label">Settings</span></a></li>
    </ul>
  </nav>
  <main id="main" tabindex="-1">
    <h1>Overview</h1>
    <section class="kpis" aria-label="Key metrics">
      <article class="kpi"><h2 class="kpi-label">Revenue</h2><p class="kpi-value">$48.2k</p><div class="spark" aria-hidden="true"></div></article>
      <article class="kpi"><h2 class="kpi-label">Active users</h2><p class="kpi-value">12,480</p><div class="spark" aria-hidden="true"></div></article>
      <article class="kpi"><h2 class="kpi-label">Churn</h2><p class="kpi-value">2.1%</p><div class="spark" aria-hidden="true"></div></article>
      <article class="kpi"><h2 class="kpi-label">Uptime</h2><p class="kpi-value">99.98%</p><div class="spark" aria-hidden="true"></div></article>
    </section>
    <section class="panel"><h2>Traffic</h2><div class="chart-box" role="img" aria-label="Traffic over the last 30 days"></div></section>
    <section class="panel"><h2>Orders</h2>
      <div class="table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Plan</th><th>Region</th><th>Seats</th><th>Amount</th><th>Status</th><th>Created</th></tr></thead><tbody id="orders"></tbody></table></div>
    </section>
    <section class="panel"><h2>Activity</h2><ul class="feed" id="feed"></ul></section>
  </main>
</div>
<script id="seed">
  /* given: fills the table and the feed; do not edit */
  document.getElementById('orders').innerHTML = Array.from({ length: 14 }, (_, i) => `<tr><td>#${1000 + i}</td><td>Customer ${i + 1} Industries</td><td>${['Starter', 'Team', 'Business'][i % 3]}</td><td>${['EU', 'US', 'APAC'][i % 3]}</td><td>${5 + i}</td><td>$${(i + 1) * 120}.00</td><td>${['Paid', 'Pending', 'Failed'][i % 3]}</td><td>2026-11-${String(i + 1).padStart(2, '0')}</td></tr>`).join('');
  document.getElementById('feed').innerHTML = Array.from({ length: 60 }, (_, i) => `<li>Event ${i + 1}: customer ${i + 1} changed plan or invited a teammate.</li>`).join('');
</script>
<script id="harness">
  /* given: self-checking harness. It clones this page into iframes of seven widths and runs twelve checks. Do not edit. */
  const W = [1280, 1024, 1023, 900, 600, 599, 360], H = 800;
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const F = {};
  const q = (w, s) => F[w].d.querySelector(s), qa = (w, s) => [...F[w].d.querySelectorAll(s)];
  const cs = (w, s, p) => F[w].win.getComputedStyle(q(w, s))[p];
  const rc = (w, s) => q(w, s).getBoundingClientRect();
  const sheetRules = (w) => { const out = []; const walk = (rs, layered, media) => { for (const r of rs) { if (r.selectorText !== undefined) out.push({ r, layered, media }); else if (r.cssRules) walk(r.cssRules, layered || r instanceof F[w].win.CSSLayerBlockRule, media || (r instanceof F[w].win.CSSMediaRule ? r.conditionText : '')); } }; for (const s of F[w].d.styleSheets) { try { walk(s.cssRules, false, ''); } catch (e) { /* cross-origin */ } } return out; };
  const allRules = (w) => { const out = []; const walk = (rs) => { for (const r of rs) { out.push(r); if (r.cssRules) walk(r.cssRules); } }; for (const s of F[w].d.styleSheets) walk(s.cssRules); return out; };
  const checks = [
    ['1 shell: a grid with a 240px sidebar from 1024px, a 64px rail from 600 to 1023, a bottom bar below 600; the page does not scroll, main does', async () => {
      return W.every((w) => {
        const app = q(w, '.app'), main = q(w, 'main'), nav = rc(w, '.sidenav'), top = rc(w, '.topbar'), de = F[w].d.documentElement;
        const fine = cs(w, '.app', 'display') === 'grid' && de.scrollHeight <= H + 1 && de.scrollWidth <= w && main.scrollHeight > main.clientHeight && ['auto', 'scroll'].includes(cs(w, 'main', 'overflowY'))
          && Math.abs(top.left) < 1 && Math.abs(top.width - w) < 1 && Math.abs(top.top) < 1;
        const side = w >= 1024 ? Math.abs(nav.width - 240) < 1 && Math.abs(nav.left) < 1
          : w >= 600 ? Math.abs(nav.width - 64) < 1 && Math.abs(nav.left) < 1
          : Math.abs(nav.width - w) < 1 && Math.abs(nav.bottom - H) < 1 && nav.height >= 40 && nav.height <= 80 && rc(w, 'main').bottom <= nav.top + 1;
        return fine && side && app;
      });
    }],
    ['2 navigation labels are visible in the full sidebar and visually hidden but still rendered (not display: none) in the rail and the bar', async () => {
      return W.every((w) => qa(w, '.label').length === 5 && qa(w, '.label').every((l) => {
        const r = l.getBoundingClientRect(), s = F[w].win.getComputedStyle(l);
        const rendered = l.checkVisibility() && s.display !== 'none' && s.visibility !== 'hidden' && l.textContent.trim() !== '';
        return w >= 1024 ? rendered && r.width > 20 : rendered && r.width <= 1.5 && r.height <= 1.5;
      }));
    }],
    ['3 KPI cards react to their own width: the sparkline shows if and only if the card content is at least 220px wide, in both states across the viewports, with a container query', async () => {
      const states = []; let ok = true;
      for (const w of W) for (const k of qa(w, '.kpi')) {
        const s = F[w].win.getComputedStyle(k), content = k.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
        const shown = F[w].win.getComputedStyle(k.querySelector('.spark')).display !== 'none'; states.push(shown);
        if (shown !== (content >= 220)) ok = false; if (s.containerType !== 'inline-size') ok = false;
      }
      const rows = (w) => new Set(qa(w, '.kpi').map((k) => Math.round(k.getBoundingClientRect().top))).size;
      return ok && states.includes(true) && states.includes(false) && allRules(1280).some((r) => r instanceof F[1280].win.CSSContainerRule) && rows(1280) === 1 && rows(360) === 4;
    }],
    ['4 the chart keeps a 16:9 box at every width', async () => W.every((w) => { const r = rc(w, '.chart-box'); return Math.abs(r.width / r.height - 16 / 9) < 0.02 && r.height >= 150; })],
    ['5 the table scrolls inside its wrapper, the page never scrolls sideways, and the header row is sticky with an opaque background', async () => {
      return W.every((w) => {
        const wrap = q(w, '.table-wrap'), de = F[w].d.documentElement;
        return de.scrollWidth <= w && ['auto', 'scroll'].includes(cs(w, '.table-wrap', 'overflowX')) && (w > 600 || wrap.scrollWidth > wrap.clientWidth) && wrap.getBoundingClientRect().right <= w + 1;
      }) && await (async () => {
        const w = 1280, wrap = q(w, '.table-wrap'), th = q(w, 'th'); wrap.scrollTop = 100; await settle(30);
        const ok = cs(w, '.table-wrap', 'overflowY') !== 'visible' && wrap.scrollHeight > wrap.clientHeight && Math.abs(th.getBoundingClientRect().top - wrap.getBoundingClientRect().top) < 1.5 && rgb(F[w].win.getComputedStyle(th).backgroundColor)[3] === 255; wrap.scrollTop = 0; return ok;
      })();
    }],
    ['6 the activity feed skips off-screen rendering with a placeholder size', async () => {
      const items = qa(1280, '.feed li'); const s = F[1280].win.getComputedStyle(items[0]);
      return items.length >= 50 && s.contentVisibility === 'auto' && /[1-9]/.test(s.containIntrinsicSize);
    }],
    ['7 every link, button and input shows a focus outline of at least 2px and is at least 24 by 24 CSS pixels', async () => {
      return [1280, 360].every((w) => qa(w, '.app a, .app button, .app input').every((e) => {
        e.focus(); const s = F[w].win.getComputedStyle(e), r = e.getBoundingClientRect();
        return F[w].d.activeElement === e && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && r.width >= 24 && r.height >= 24;
      }));
    }],
    ['8 the skip link is off-screen until focused, then visible inside the viewport, and its target exists', async () => {
      const w = 1280, sk = q(w, '.skip'); F[w].d.activeElement.blur?.(); const before = sk.getBoundingClientRect(); sk.focus(); await settle(30); const after = sk.getBoundingClientRect();
      return (before.bottom <= 0 || before.right <= 0 || before.width <= 1) && after.top >= 0 && after.left >= 0 && after.width >= 40 && after.height >= 24 && !!q(w, sk.getAttribute('href'));
    }],
    ['9 one attribute switches the theme; text pairs reach 4.5:1 in both themes and the surfaces really change', async () => {
      const w = 1280, de = F[w].d.documentElement; const pairs = () => [['h1', '.panel'], ['.kpi-label', '.kpi'], ['.sidenav a', '.sidenav'], ['.topbar input', '.topbar']].every(([f, b]) => ratio(rgb(cs(w, f, 'color')), rgb(cs(w, b, 'backgroundColor'))) >= 4.5);
      de.dataset.theme = 'light'; await settle(350); const l = [pairs(), lum(rgb(cs(w, '.panel', 'backgroundColor'))), lum(rgb(F[w].win.getComputedStyle(de).backgroundColor))];
      de.dataset.theme = 'dark'; await settle(350); const d = [pairs(), lum(rgb(cs(w, '.panel', 'backgroundColor'))), lum(rgb(F[w].win.getComputedStyle(de).backgroundColor))];
      de.dataset.theme = 'light'; await settle(50);
      return l[0] && d[0] && Math.abs(l[1] - d[1]) > 0.3 && Math.abs(l[2] - d[2]) > 0.3;
    }],
    ['10 governance: a layer order statement of at least five layers, 20 to 150 rules, none unlayered, none with !important, no id selectors', async () => {
      const rs = sheetRules(1280), st = allRules(1280).filter((r) => r instanceof F[1280].win.CSSLayerStatementRule);
      return st.some((r) => r.nameList.length >= 5) && rs.length >= 20 && rs.length <= 150 && rs.every((x) => x.layered) && rs.every((x) => !/!important/.test(x.r.cssText)) && rs.every((x) => !/#/.test(x.r.selectorText));
    }],
    ['11 reduced motion and forced colours each have a media rule with at least one declaration', async () => {
      const rs = sheetRules(1280); const has = (re) => rs.some((x) => re.test(x.media) && x.r.style.length > 0);
      return has(/prefers-reduced-motion:\s*reduce/) && has(/forced-colors:\s*active/);
    }],
    ['12 robustness at 360px: a very long KPI label and a very long table cell break nothing', async () => {
      const w = 360, k = q(w, '.kpi-label'), old = k.textContent; k.textContent = 'A'.repeat(90) + ' ' + 'B'.repeat(70); const td = q(w, 'td'), oldT = td.textContent; td.textContent = 'C'.repeat(160); await settle(50);
      const kpi = k.closest('.kpi'), ok = kpi.scrollWidth <= kpi.clientWidth + 1 && F[w].d.documentElement.scrollWidth <= w && q(w, 'main').scrollWidth <= q(w, 'main').clientWidth + 1;
      k.textContent = old; td.textContent = oldT; return ok;
    }],
  ];
  addEventListener('load', async () => {
    const clone = document.documentElement.cloneNode(true); clone.querySelectorAll('script').forEach((s) => s.remove());
    const html = '<!doctype html>' + clone.outerHTML;
    for (const w of W) {
      const f = document.createElement('iframe'); f.style.cssText = `position:absolute;left:-20000px;top:0;border:0;width:${w}px;height:${H}px`; f.srcdoc = html; document.body.append(f);
      await new Promise((r) => (f.onload = r)); F[w] = { f, d: f.contentDocument, win: f.contentWindow };
    }
    await settle(300);
    let ok = 0;
    for (const [n, fn] of checks) { let v = false; try { v = await fn(); } catch (e) { console.log(e.message); } ok += v ? 1 : 0; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass');
    document.title = ok + ' / ' + checks.length;
  });
</script>
```

## 7. How to work, and the manual checks the harness cannot do

Suggested order (judgment): tokens and layers → the shell at 1280 → the rail and the bar → the top bar → KPI grid and container query → chart and table → feed → focus, skip link, theme → reduced motion and forced colours → the 360px stress cases.

After the harness reports 12 / 12, do these by hand (the harness cannot):

1. **Keyboard only.** Press Tab from the top of the page: the skip link appears first; each stop has a visible ring that is not clipped by a neighbour; the order matches the visual order.
2. **Zoom to 200%** at 1280px wide. Nothing overlaps, nothing is cut off, and the layout becomes the rail or the bar.
3. **DevTools rendering panel:** emulate `prefers-reduced-motion: reduce`, `prefers-color-scheme: dark` (you are switching with an attribute, so use the attribute), and forced colours. Does every control keep a visible edge in forced colours?
4. **Resize slowly** from 1400 to 320px. Note any width where something jumps or overlaps and write it down.
5. **Read your CSS as a reviewer** (Lesson 63): any `transition: all`, `100vw`, `outline: none` or a magic number?

## 8. Hints (open one at a time)

<details markdown="1"><summary>Hint 1 — the shell</summary>

Put the shell on a grid with `grid-template-areas` and a variable for the sidebar width; change the variable (not the whole grid) at 1023px; replace the areas at 599px. Use `minmax(0, 1fr)` for the content track and `height: 100dvh` on the shell, and let `main` be the scroller.
</details>

<details markdown="1"><summary>Hint 2 — the rail</summary>

Hide labels with the visually-hidden pattern (a 1px box, `overflow: hidden`, `clip-path`), never with `display: none`: the link must keep its accessible name (Lesson 46).
</details>

<details markdown="1"><summary>Hint 3 — KPI cards</summary>

`container-type: inline-size` on the card itself; `@container (min-width: …)` styles the card's **descendants**, so the sparkline is the thing that changes. The width a container query reads is the card's content box.
</details>

<details markdown="1"><summary>Hint 4 — the table</summary>

The wrapper gets `overflow: auto` and a `max-height`; `th { position: sticky; top: 0 }` needs an opaque background or the rows show through. If the page scrolls sideways, find the grid item whose automatic minimum size is the table's width (Lesson 62, P9).
</details>

<details markdown="1"><summary>Hint 5 — layers and motion</summary>

Declare `@layer reset, tokens, base, layout, components, utilities;` first. Reduced motion without `!important` works if it lives in the last layer: a later layer beats an earlier one whatever the specificity (Lesson 64, S1).
</details>

## 9. Reference solution (open after you have tried)

<details markdown="1"><summary markdown="span">CSS that passes 12 / 12 (replace the contents of the `<style>` in the starter)</summary>

```css
@layer reset, tokens, base, layout, components, utilities;

@layer reset {
  *, ::before, ::after { box-sizing: border-box; }
  body, h1, h2, p, ul { margin: 0; }
  ul { padding: 0; list-style: none; }
  table { border-collapse: collapse; }
}

@layer tokens {
  :root, [data-theme] {
    color-scheme: light;
    --bg: #f3f4f7; --surface: #ffffff; --ink: #1a1d23; --muted: #4b5563; --line: #d0d5dd;
    --accent: #1d4ed8; --header-h: 56px; --nav-w: 240px; --gap: 16px;
  }
  [data-theme="dark"] {
    color-scheme: dark;
    --bg: #0f1115; --surface: #181b21; --ink: #e8eaee; --muted: #a3acb9; --line: #323843; --accent: #8ab4ff;
  }
}

@layer base {
  html { background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, sans-serif; }
  a { color: var(--accent); }
  h1 { font-size: 1.5rem; }
  h2 { font-size: 1rem; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
}

@layer layout {
  .app {
    display: grid; height: 100dvh;
    grid-template-columns: var(--nav-w) minmax(0, 1fr);
    grid-template-rows: var(--header-h) minmax(0, 1fr);
    grid-template-areas: "top top" "nav main";
  }
  .topbar { grid-area: top; }
  .sidenav { grid-area: nav; }
  main { grid-area: main; overflow: auto; padding: var(--gap); display: grid; gap: var(--gap); align-content: start; grid-template-columns: minmax(0, 1fr); }
  @media (max-width: 1023px) { .app { --nav-w: 64px; } }
  @media (max-width: 599px) {
    .app { grid-template-columns: minmax(0, 1fr); grid-template-rows: var(--header-h) minmax(0, 1fr) 56px; grid-template-areas: "top" "main" "nav"; }
  }
}

@layer components {
  .topbar { display: flex; align-items: center; gap: 12px; padding-inline: 12px; background: var(--surface); border-bottom: 1px solid var(--line); }
  .topbar input { flex: 1; min-width: 0; height: 36px; padding-inline: 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: inherit; }
  .icon-btn { width: 40px; height: 40px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: inherit; font: inherit; cursor: pointer; }
  .brand { white-space: nowrap; }

  .sidenav { background: var(--surface); border-right: 1px solid var(--line); overflow-y: auto; }
  .sidenav ul { display: flex; flex-direction: column; }
  .sidenav a { display: flex; align-items: center; gap: 12px; min-height: 44px; padding-inline: 20px; color: var(--ink); text-decoration: none; }
  .sidenav a:focus-visible { outline-offset: -3px; }
  .ico { width: 24px; text-align: center; }
  @media (max-width: 1023px) {
    .sidenav a { justify-content: center; padding-inline: 0; }
    .label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  }
  @media (max-width: 599px) {
    .sidenav { border-right: 0; border-top: 1px solid var(--line); }
    .sidenav ul { flex-direction: row; height: 100%; }
    .sidenav li { flex: 1; }
    .sidenav a { height: 100%; }
  }

  .panel, .kpi { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 12px; min-width: 0; }
  .panel h2 { margin-bottom: 8px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--gap); }
  .kpi { container-type: inline-size; }
  .kpi-label { color: var(--muted); overflow-wrap: anywhere; font-weight: 600; }
  .kpi-value { font-size: 1.75rem; font-weight: 700; }
  .spark { display: none; height: 32px; margin-top: 8px; background: linear-gradient(90deg, var(--line), var(--accent)); border-radius: 4px; }
  @container (min-width: 220px) { .spark { display: block; } }

  .chart-box { aspect-ratio: 16 / 9; background: repeating-linear-gradient(0deg, var(--bg) 0 1px, transparent 1px 32px); border: 1px solid var(--line); }

  .table-wrap { overflow: auto; max-height: 320px; }
  th, td { padding: 8px 12px; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--line); }
  th { position: sticky; top: 0; background: var(--surface); }

  .feed li { content-visibility: auto; contain-intrinsic-size: auto 48px; padding: 8px 0; border-bottom: 1px solid var(--line); }

  .skip { position: absolute; left: 8px; top: 8px; z-index: 10; padding: 8px 12px; background: var(--surface); color: var(--ink); border: 2px solid var(--accent); transform: translateY(-200%); }
  .skip:focus { transform: none; }
}

@layer utilities {
  @media (prefers-reduced-motion: reduce) { *, ::before, ::after { transition-duration: 0s; animation-duration: 0s; scroll-behavior: auto; } }
  @media (forced-colors: active) { .panel, .kpi, .icon-btn { border: 1px solid CanvasText; } }
}
```

Design notes: the shell is one grid whose sidebar width is a custom property; labels use the visually-hidden pattern; the KPI card is its own container; the table wrapper is the only scroller besides `main`; `th` is sticky inside the wrapper; reduced motion lives in the last layer so it needs no `!important`.
</details>

### 9.1 How the harness was tested

| Test | Result |
|---|---|
| Starter (no CSS) | 0 / 12 |
| Reference | 12 / 12 |
| 48 breakages of the reference (breakpoints, widths, the container threshold and type, grid areas, overflow, label hiding, aspect ratio, sticky and its background, `content-visibility`, outline, target size, skip link, token contrast, layering, `!important`, ids, media rules, blow-out defences, input shrink, cell wrapping) | **42 caught**, 6 survivors |

The six survivors, in two groups. **Redundant defences (3):** removing `minmax(0, 1fr)` from `main` alone, removing `min-width: 0` from the panels alone, and lowering the nav links' `min-height` from 44px to 20px alone each changed nothing the checks measure, because a second rule covers the same case (the other grid defence; the 24px line height). The combined edits, both grid defences removed together and the lower `min-height` with `line-height: 1`, were **caught** (9 / 12 with checks 3, 5 and 12 failing; 11 / 12 with check 7 failing). **Not constrained by the requirements (3):** removing `min-width: 0` from the search input, giving it a fixed `width: 300px` with no minimum, and setting `white-space: normal` on the table cells. The input still shrinks at 360px, so I do not claim it is safe below 360px (the harness does not test narrower viewports); the cells were never required to stay on one line. Counting precisely: 45 single edits (40 caught, 5 survived) and 3 combined edits (2 caught, 1 survived), so 48 run, 42 caught, 6 survived.

## 10. What the checks do not cover

- Visual quality, spacing rhythm, typography and colour taste.
- Other engines (the container query, `100dvh`, `content-visibility` and `clip-path` are used as Chrome 153 behaves; their support elsewhere is not re-checked in this project).
- Touch, hover states, real screen readers, real forced-colours themes and printing.
- Widths below 360px and above 1280px, and heights other than 800px.
- Real data volumes: the table has 14 rows and the feed 60 items.

## 11. Self-assessment rubric (judgment; you score yourself)

| Area | 0 | 1 | 2 |
|---|---|---|---|
| Harness | under 8 / 12 | 8–11 / 12 | 12 / 12 |
| Manual checks of section 7 | none done | some done | all five done and written down |
| Layer contract | rules scattered | layers used | layers used and each layer explained in a comment |
| Selectors | several chains of 3+ | mostly one class | one class per rule, `:where()` for defaults |
| Responsiveness | breakpoints guess widths | breakpoints from content | components adapt by container; breakpoints only for the shell |
| Accessibility | passes the harness only | manual keyboard pass | keyboard, zoom and forced colours checked |
| Explanation | cannot say why | says what | says why, the cost and what would change the design |

Scoring: under 7 points, repeat the weak areas (Lessons 62–64 and the matching module); 7–10, polish; 11–14, move on to P2. This project is **not marked complete** until you confirm.

## 12. Extensions (optional)

1. Add a collapsible sidebar in the full mode using `interpolate-size` or a grid-column transition; handle reduced motion.
2. Make the table header row and first column both sticky; test the corner cell.
3. Add a third theme with `color-mix()` derived surfaces and prove the contrast pairs again.
4. Add a `@scope (.panel) to (.table-wrap)` block and move the panel rules into it (Lesson 33).
5. Write your own audit (Lesson 64, S8) that fails if any rule is unlayered, and run it on your final CSS.

## 13. Explaining it in an interview

Prepare a two-minute answer: the constraint ("one markup, three navigation modes, components that move between columns"), the mechanism (grid areas with a width variable, container queries, layers), the cost (containment on the card, a layer discipline), the check ("the sparkline pattern across seven widths cannot be produced by media queries alone") and what you did not test (other engines, touch, assistive technology).

## 14. Reflection questions

1. Which requirement took longest, and what was the actual cause?
2. Where did you reach for a media query, and could a container query have replaced it?
3. Which check could you have satisfied with a wrong implementation, and how did you know yours was right?
4. What would break first if the table had 50 columns? The feed 5,000 items?
5. What would you add to the harness?

## 15. Key takeaways

- A shell is a grid with a width variable; the content track is `minmax(0, 1fr)`.
- Components adapt to their container, the shell adapts to the viewport.
- A scrolling region needs a definite height and a scroll container; sticky headers need an opaque background.
- Hide labels visually, not from the accessibility tree.
- One layer order statement removes the need for `!important`.
- Measure against the right width: a container query reads the content box.
- A passing harness is evidence, not proof; do the manual checks.

## 16. References

- In this course: [Lesson 22](22_flexbox_model.md), [Lesson 25](25_grid_fundamentals.md), [Lesson 27](27_grid_areas_alignment_subgrid.md), [Lesson 28](28_flex_vs_grid_layouts.md), [Lesson 29](29_media_queries.md), [Lesson 31](31_container_queries.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 46](46_a11y_structure_audits.md), [Lesson 51](51_rendering_performance.md), [Lesson 58](58_app_shell_navigation.md), [Lesson 59](59_tables_and_forms.md), [Lesson 61](61_theming_and_primitives.md), [Lesson 62](62_interview_1.md), [Lesson 63](63_interview_2.md), [Lesson 64](64_interview_senior_architecture.md).
- MDN (starting points, not opened this session): [CSS grid layout](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout), [container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries), [`@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [`content-visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility), [`position: sticky`](https://developer.mozilla.org/en-US/docs/Web/CSS/position).

---

*Say `next` for Capstone P2 — Component library with tokens and theming (see the roadmap).*
