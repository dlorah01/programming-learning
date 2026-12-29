---
layout: default
title: "Capstone P4 — Data-heavy Admin Interface"
---
# Capstone P4 — Data-heavy Admin Interface

> Module 26 — Capstone projects · Project 4 of 6
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Capstone P3](P3_ecommerce.md) · Next: Capstone P5 — Accessible form system *(say `next`)*

**Prerequisites:** Modules 15 and 19 (required):  [Lesson 41](41_sizing_algorithms.md) and [Lesson 42](42_aspect_ratio_scroll_snap.md) (sizing, scroll padding), [Lesson 50](50_loading_performance.md) and [Lesson 51](51_rendering_performance.md) (containment and `content-visibility`). Useful: [Lesson 59](59_tables_and_forms.md) (tables), [Lesson 63](63_interview_2.md) (sticky, scroll padding, focus), [Capstone P1](P1_saas_dashboard.md) and [Capstone P3](P3_ecommerce.md) (the same harness style).

> **How this project was checked.** Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless, 15px scrollbars), 2026-11-27. The starter page (markup, a seed script that builds 200 table rows and 300 feed items, a harness, no CSS) passes **0 / 12** of its own checks. The reference in section 9 passes **12 / 12**. I broke the reference **74 ways**: **74** fail at least one check and **0** fail none (section 9.1 explains each survivor). **Not measured:** other engines, real devices and touch, very large tables (thousands of rows), virtualization, screen readers, real performance. No web sources were used.
>
> **What went wrong, kept in view.** (1) My first colour parser read the alpha of `rgb(233, 236, 241)` as 233, because a regular expression matched the last number; five checks failed on the reference until I parsed `rgba(` and `/ a` forms explicitly. (2) My header hit test included header cells that had scrolled out of the box sideways, where the pointer lands on the activity panel; it now tests only cells inside the box. (3) The reference's compact header was 33px, not the 32 I demanded: the 32px sort button plus a 1px border sets a floor, so the check accepts 32 to 38. (4) Nine of my mutations changed nothing observable; each is explained in section 9.1 and was replaced where a real defect could be written.

---

## 1. The brief

You are building a customer admin screen: a toolbar, a table of 200 rows by nine columns that is wider than its box, and an activity feed of 300 items beside it. The markup and the seed script are given. **You write only CSS.** A harness (do not edit it) renders your page at 1280, 900 and 600px wide in hidden frames, measures twelve properties and prints `N / 12 checks pass` in the console and in the tab title.

The point of the project is a screen where **the page never scrolls and two boxes do**, where sticky headers and sticky columns stay opaque and correct in every row state, and where the browser is told which work it may skip.

**Time:** about 4 hours for a first pass, plus review.

## 2. What you practise

- A one-screen grid shell with `minmax(0, 1fr)` rows, and scroll containers that fill the rest.
- A fixed table layout, one-line cells with an ellipsis, numeric columns.
- Sticky header, sticky columns and their stacking order (`z-index` of corners).
- Opaque backgrounds for sticky cells in zebra and selected rows.
- Density as one custom property.
- `content-visibility: auto` with an honest placeholder size, `overscroll-behavior`, scroll padding for focus.
- Sort arrows from `aria-sort`, targets, focus rings, reduced motion and forced colours.

## 3. Rules

1. Edit the `<style id="admin-css">` only. Do not edit the markup, the seed or the harness.
2. One `@layer` order statement of at least five layers, every rule layered, no `!important`, no id selectors, 25 to 150 rules.
3. No JavaScript of your own and no external files.
4. Make the checks pass **for the right reason**, then do the manual checks of section 7.

## 4. Requirements and the check that measures each

| # | Requirement | Check | Measured how |
|---|---|---|---|
| R1 | The page never scrolls; the table scrolls inside its own box in both directions at 1280, 900 and 600; the toolbar is 40 to 64px and fits; the 320px activity panel exists from 1024px and is hidden below | 1 | `scrollHeight`, `overflow`, rectangles |
| R2 | Header cells stay at the top edge of the scroll box after scrolling 600px, opaque, above the body (hit test); the header is 40px | 2 | rectangles, `elementFromPoint` |
| R3 | After scrolling 200px sideways the checkbox column (0px) and name column (40px) stay put, opaque, above the cells that scroll under them; the two corner header cells stay above both | 3 | rectangles, `elementFromPoint` |
| R4 | A fixed table layout; every body cell is one line with an ellipsis; a 300-character name and a 500-character email change no row height or column width; numbers right-aligned with tabular numerals | 4 | computed style, rectangles |
| R5 | The feed uses `content-visibility: auto` with a placeholder equal to the real item height (within 1px); its height does not drift after scrolling through all items; both scrollers set `overscroll-behavior: contain` | 5 | computed style, `scrollHeight` |
| R6 | `data-density="compact"` on `<html>` makes body rows 32px and the header 32 to 38px; removing it restores 40 | 6 | rectangles |
| R7 | The selected row has an opaque background in every cell (including sticky), different from both zebra rows, 4.5:1 text and a non-colour marker (inset shadow or a left border of 3px or more) | 7 | computed style, contrast |
| R8 | In an odd and an even row the sticky cells have exactly the colour of their neighbours, the rows differ, text is 4.5:1; the header is a different, opaque colour with 4.5:1 text | 8 | computed style, contrast |
| R9 | The link, sort button, checkbox and toolbar button have a 2px or thicker visible outline; the skip link is off screen until focused; focusing a link half hidden under the header scrolls it clear (scroll padding) | 9 | `focus()`, rectangles |
| R10 | Only the `aria-sort` column shows an arrow, a different one for descending; sort and toolbar buttons are 32px high or more; checkboxes 24 by 24 or more | 10 | pseudo-element `content`, rectangles |
| R11 | Layer statement of five or more, 25 to 150 rules, none unlayered, none `!important`, no ids | 11 | walks `cssRules` |
| R12 | No transition animates `all`, width, height, top, left, margin or padding; rules for `prefers-reduced-motion: reduce` and `forced-colors: active` hold a declaration | 12 | computed style, static scan |

The 32px and 24px targets follow the sizes this course used before (WCAG 2.5.8 asks 24 at level AA); the 40/32px densities, the 320px panel and the 40px header are values of this brief, not rules.

## 5. Measured reference numbers (Chrome 153, reference solution)

| Measure | Result |
|---|---|
| Table width (sum of the `<col>` widths) | 1170px |
| Scroll box at 1280 / 900 / 600 (client width × height) | 907 × 703 / 859 × 703 / 559 × 703 |
| Table scroll height (200 rows of 40px plus a 40px header) | 8040px |
| Row height comfortable / compact | 40 / 32px |
| Header height comfortable / compact | 40 / 34px |
| Feed item height, feed scroll height | 56px, 16800px (300 × 56) |
| Link top relative to the header bottom after `focus()`, with `scroll-padding-top` / without | −0.3 / **−9.3** px (the second is partly hidden under the header) |

- **A floor under compact.** With `--head-h: 28px` the compact header measured 33px, not 28: the 32px sort button and the 1px border set the minimum height of the header row.
- **Fixed layout with column widths.** Setting the table `width` to 800px or to 100% still gave a 1170px table: with fixed layout and pixel widths on `<col>` the sum of the columns wins in this fixture (Chrome 153). The `<col>` widths are what the checks really measure.

## 6. The starter file

Save as `admin.html`, open it in Chrome and open the console. It scores 0 / 12.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>P4 — Data-heavy admin interface</title>
<style id="admin-css">
/* TODO: your CSS, and only CSS (the markup and the seed script are given). Requirements:
   - one @layer order statement of at least five layers, every rule inside a layer, no !important, no id selectors, 25 to 150 rules;
   - a one-screen shell (height 100dvh, the page never scrolls): a toolbar of 40 to 64px, then a content row; the table scrolls inside its own box in both
     directions; a 320px activity panel from 1024px that is hidden below;
   - a fixed table layout (1000 to 1300px wide, columns set on the <col> classes); every cell one line with an ellipsis; numbers right-aligned with tabular numerals;
   - a sticky header row (opaque, 40px) and two sticky columns (checkbox at 0, name at 40px), with the corner cells above both, all opaque;
   - zebra rows, a selected row with its own opaque colour and a non-colour marker; the sticky cells always have exactly their row's colour;
   - data-density="compact" on <html> makes rows 32px and the header 32 to 38px (use custom properties);
   - the feed uses content-visibility: auto with a placeholder height equal to the real item height; overscroll-behavior: contain on both scrollers;
   - sort arrows only where aria-sort is set; targets (32px buttons, 24px checkboxes); focus outlines of 2px+; scroll-padding so a focused row is not hidden under the header;
   - a skip link; no transition on layout properties; media rules for prefers-reduced-motion: reduce and forced-colors: active. */
</style>
<a class="skip" href="#table-wrap">Skip to table</a>
<div class="app">
  <header class="toolbar">
    <h1>Customers</h1>
    <input type="search" aria-label="Search customers" placeholder="Search…">
    <button type="button" class="btn">Filters</button>
    <button type="button" class="btn">Export</button>
  </header>
  <main class="content">
    <div class="table-wrap" id="table-wrap" tabindex="0" role="region" aria-label="Customers table">
      <table>
        <colgroup>
          <col class="col-check"><col class="col-name"><col class="col-email"><col class="col-role"><col class="col-status"><col class="col-plan"><col class="col-seats"><col class="col-mrr"><col class="col-updated">
        </colgroup>
        <thead>
          <tr>
            <th class="c-check" scope="col"><input type="checkbox" aria-label="Select all rows"></th>
            <th class="c-name" scope="col" aria-sort="ascending"><button type="button" class="sort">Name</button></th>
            <th scope="col"><button type="button" class="sort">Email</button></th>
            <th scope="col"><button type="button" class="sort">Role</button></th>
            <th scope="col"><button type="button" class="sort">Status</button></th>
            <th scope="col"><button type="button" class="sort">Plan</button></th>
            <th class="num" scope="col"><button type="button" class="sort">Seats</button></th>
            <th class="num" scope="col"><button type="button" class="sort">MRR</button></th>
            <th scope="col"><button type="button" class="sort">Updated</button></th>
          </tr>
        </thead>
        <tbody id="rows"></tbody>
      </table>
    </div>
    <aside class="feed-panel" aria-label="Activity">
      <h2>Activity</h2>
      <ul class="feed" id="feed"></ul>
    </aside>
  </main>
</div>
<script id="seed">
  /* given: builds 200 table rows and 300 feed items (deterministic). Do not edit. */
  let s = 7; const rnd = (n) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
  const first = ['Ana', 'Ben', 'Carla', 'Dev', 'Elena', 'Farid', 'Gita', 'Hugo', 'Iris', 'Jon'], last = ['Rivera', 'Okafor', 'Lindqvist', 'Tanaka', 'Moreau', 'Haddad', 'Novak', 'Silva'];
  const roles = ['Owner', 'Admin', 'Member', 'Viewer'], status = ['Active', 'Pending', 'Suspended'], plans = ['Free', 'Team', 'Business', 'Enterprise'];
  const rows = [];
  for (let i = 1; i <= 200; i++) {
    let name = first[rnd(10)] + ' ' + last[rnd(8)], email = name.toLowerCase().replace(' ', '.') + i + '@example.com';
    if (i === 5) name = 'Bartholomew Montgomery-Featherstonehaugh of Montgomery Industries International Holdings Limited';
    if (i === 3) email = 'x'.repeat(120) + '@example.com';
    const st = status[rnd(3)];
    rows.push(`<tr${i === 4 ? ' aria-selected="true"' : ''}><td class="c-check"><input type="checkbox" aria-label="Select ${i}"${i === 4 ? ' checked' : ''}></td><td class="c-name"><a href="#u${i}">${name}</a></td><td>${email}</td><td>${roles[rnd(4)]}</td><td><span class="status status-${st.toLowerCase()}">${st}</span></td><td>${plans[rnd(4)]}</td><td class="num">${1 + rnd(250)}</td><td class="num">$${(rnd(900000) / 100 + 10).toFixed(2)}</td><td>${2025 + rnd(2)}-${String(1 + rnd(12)).padStart(2, '0')}-${String(1 + rnd(28)).padStart(2, '0')}</td></tr>`);
  }
  document.getElementById('rows').innerHTML = rows.join('');
  const f = []; for (let i = 1; i <= 300; i++) f.push(`<li class="feed-item"><strong>User ${i}</strong><span>${['Upgraded plan', 'Invited a teammate', 'Changed role', 'Exported data'][rnd(4)]} · ${1 + rnd(59)} min ago</span></li>`);
  document.getElementById('feed').innerHTML = f.join('');
</script>
<script id="harness">
  /* given: self-checking harness. It clones this page (after the seed has run) into iframes of three widths and runs twelve checks. Do not edit. */
  const W = [1280, 900, 600], H = 800;
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; let a = 1; const m4 = /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/.exec(c), ms = /\/\s*([\d.]+)(%?)\s*\)$/.exec(c); if (m4) a = parseFloat(m4[1]); else if (ms) a = parseFloat(ms[1]) / (ms[2] ? 100 : 1); else if (c === 'transparent') a = 0; return [d[0], d[1], d[2], a]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const F = {};
  const q = (w, s) => F[w].d.querySelector(s), qa = (w, s) => [...F[w].d.querySelectorAll(s)];
  const S = (w, el, pe) => F[w].win.getComputedStyle(el, pe);
  const cs = (w, s, p, pe) => S(w, q(w, s), pe)[p];
  const rc = (w, s) => q(w, s).getBoundingClientRect();
  const alpha = (c) => rgb(c)[3];
  const allRules = (w) => { const out = []; const walk = (rs, layered, media) => { for (const r of rs) { out.push({ r, layered, media }); if (r.cssRules) walk(r.cssRules, layered || r instanceof F[w].win.CSSLayerBlockRule, media || (r instanceof F[w].win.CSSMediaRule ? r.conditionText : '')); } }; for (const s of F[w].d.styleSheets) walk(s.cssRules, false, ''); return out; };
  const styleRules = (w) => allRules(w).filter((x) => x.r.selectorText !== undefined);
  const wrapOf = (w) => q(w, '.table-wrap');
  const body = (w) => qa(w, 'tbody tr');
  const bg = (w, el) => S(w, el).backgroundColor;
  const checks = [
    ['1 shell: the page itself never scrolls (it is one screen high), the table scrolls inside its own box in both directions at every width, the toolbar fits, and the 320px activity panel exists from 1024px and is hidden below', async () => {
      return W.every((w) => {
        const de = F[w].d.documentElement, wr = wrapOf(w), r = wr.getBoundingClientRect(), tb = rc(w, '.toolbar'), tbe = q(w, '.toolbar'), fp = S(w, q(w, '.feed-panel'));
        const ok = de.scrollHeight <= H + 1 && de.scrollWidth <= w && ['auto', 'scroll'].includes(S(w, wr).overflowY) && ['auto', 'scroll'].includes(S(w, wr).overflowX)
          && wr.scrollHeight > wr.clientHeight + 100 && wr.scrollWidth > wr.clientWidth + 20 && r.bottom <= H + 1 && r.left >= 0 && r.right <= w + 0.5 && tb.height >= 40 && tb.height <= 64 && tbe.scrollWidth <= tbe.clientWidth + 1 && r.height > 400;
        const feed = w >= 1024 ? fp.display !== 'none' && Math.abs(rc(w, '.feed-panel').width - 320) < 1.5 && r.right <= rc(w, '.feed-panel').left + 0.5 : fp.display === 'none';
        return ok && feed;
      });
    }],
    ['2 sticky header: while the table scrolls 600px every header cell stays at the top edge of the scroll box with an opaque background, and sits above the body cells (hit test)', async () => {
      return W.every((w) => {
        const wr = wrapOf(w); wr.scrollTop = 600; wr.scrollLeft = 0;
        const wt = wr.getBoundingClientRect().top + wr.clientTop;
        const wrr = wr.getBoundingClientRect(), ths = qa(w, 'thead th').filter((th) => { const r = th.getBoundingClientRect(); return r.left >= wrr.left && r.right <= wrr.right - 15; }); const hit = ths.length >= 3 && ths.every((th) => { const r = th.getBoundingClientRect(); const e = F[w].d.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2); return e && e.closest('th') === th && Math.abs(r.top - wt) < 1.5 && alpha(bg(w, th)) === 1 && S(w, th).position === 'sticky'; });
        const hh = ths[0].getBoundingClientRect().height; wr.scrollTop = 0;
        return hit && Math.abs(hh - 40) < 0.6;
      });
    }],
    ['3 sticky columns: after scrolling 200px sideways the checkbox column and the name column stay put (0 and 40px from the left edge) with opaque backgrounds, above the cells that scroll under them, and the two corner header cells stay above both', async () => {
      return W.every((w) => {
        const wr = wrapOf(w); wr.scrollLeft = 200; wr.scrollTop = 600; const wl = wr.getBoundingClientRect().left + wr.clientLeft;
        const rows = body(w).filter((tr) => { const r = tr.getBoundingClientRect(); return r.top > wr.getBoundingClientRect().top + 60 && r.bottom < wr.getBoundingClientRect().bottom; }).slice(0, 4);
        const bodyOk = rows.length >= 3 && rows.every((tr) => { const c = tr.querySelector('td.c-check'), n = tr.querySelector('td.c-name'), rc1 = c.getBoundingClientRect(), rn = n.getBoundingClientRect();
          const h1 = F[w].d.elementFromPoint(rc1.left + 12, rc1.top + 4), h2 = F[w].d.elementFromPoint(rn.left + 30, rn.top + rn.height / 2);
          return Math.abs(rc1.left - wl) < 1.5 && Math.abs(rn.left - wl - 40) < 1.5 && alpha(bg(w, c)) === 1 && alpha(bg(w, n)) === 1 && h2 && h2.closest('td') === n && h1 && h1.closest('td') === c; });
        const corners = ['th.c-check', 'th.c-name'].every((s) => { const t = q(w, s), r = t.getBoundingClientRect(), e = F[w].d.elementFromPoint(r.left + 6, r.top + 6); return e && e.closest('th') === t && alpha(bg(w, t)) === 1; });
        wr.scrollLeft = 0; wr.scrollTop = 0;
        return bodyOk && corners;
      });
    }],
    ['4 cells: a fixed table layout where every body cell is one line with an ellipsis (a 300-character name and a 500-character email change no row height and no column width); numeric columns are right-aligned with tabular numerals', async () => {
      const w = 1280, wr = wrapOf(w), t = q(w, 'table');
      const a = q(w, 'tbody tr:nth-child(1) .c-name a'), e = q(w, 'tbody tr:nth-child(2) td:nth-child(3)'), oa = a.textContent, oe = e.textContent;
      a.textContent = 'W'.repeat(300); e.textContent = 'e'.repeat(500); await settle(40);
      const hs = body(w).slice(0, 40).map((r) => r.getBoundingClientRect().height), tw = t.getBoundingClientRect().width;
      const cells = body(w).slice(0, 20).flatMap((tr) => [...tr.children]).every((td) => { const s = S(w, td); return s.whiteSpace === 'nowrap' && s.textOverflow === 'ellipsis' && s.overflowX === 'hidden'; });
      const colw = qa(w, 'thead th').map((th) => Math.round(th.getBoundingClientRect().width));
      a.textContent = oa; e.textContent = oe; await settle(20);
      const nums = qa(w, 'td.num').slice(0, 20).every((td) => S(w, td).textAlign === 'right' && /tabular-nums/.test(S(w, td).fontVariantNumeric));
      return S(w, t).tableLayout === 'fixed' && cells && hs.every((h) => Math.abs(h - 40) < 0.6) && nums && tw >= 1000 && tw <= 1300 && colw.reduce((x, y) => x + y, 0) <= tw + 1 && colw[1] >= 150 && colw[2] >= 150;
    }],
    ['5 containment: the activity feed uses content-visibility: auto with a placeholder height that matches the real item height (within 1px), the feed height does not drift after scrolling through all items, and both scrollers set overscroll-behavior: contain', async () => {
      const w = 1280, fe = q(w, '.feed'), it = q(w, '.feed-item'), s = S(w, it);
      const px = parseFloat((s.containIntrinsicBlockSize.match(/(\d+(\.\d+)?)px/) || [0, 0])[1]), real = it.getBoundingClientRect().height;
      const before = fe.scrollHeight; for (let y = 0; y <= fe.scrollHeight; y += 700) { fe.scrollTop = y; await settle(15); } await settle(60); const after = fe.scrollHeight; fe.scrollTop = 0; await settle(30);
      return s.contentVisibility === 'auto' && px > 20 && Math.abs(px - real) <= 1 && real >= 40 && Math.abs(after - before) <= 4 && ['auto', 'scroll'].includes(S(w, fe).overflowY) && S(w, fe).overscrollBehaviorY === 'contain' && S(w, wrapOf(w)).overscrollBehaviorY === 'contain';
    }],
    ['6 density: setting data-density="compact" on <html> makes every body row 32px and the header 32 to 38px (from 40) without touching the markup; removing it restores 40', async () => {
      const w = 1280, de = F[w].d.documentElement, hs = () => body(w).slice(0, 30).map((r) => r.getBoundingClientRect().height), hh = () => q(w, 'thead th').getBoundingClientRect().height;
      const a = hs().every((h) => Math.abs(h - 40) < 0.6) && Math.abs(hh() - 40) < 0.6;
      de.dataset.density = 'compact'; await settle(250); const b = hs().every((h) => Math.abs(h - 32) < 0.6) && hh() >= 32 && hh() <= 38;
      delete de.dataset.density; await settle(250); const c = hs().every((h) => Math.abs(h - 40) < 0.6);
      return a && b && c;
    }],
    ['7 selection: the aria-selected row has its own opaque background in every cell (including the two sticky cells), different from both zebra rows, with 4.5:1 text and a non-colour marker (an inset shadow or a left border of 3px or more on its first cell)', async () => {
      const w = 1280, tr = q(w, 'tbody tr[aria-selected="true"]'), cells = [...tr.children], other = [body(w)[0], body(w)[1]].map((r) => rgb(bg(w, r.children[2])));
      const same = cells.every((c) => bg(w, c) === bg(w, cells[2]) && alpha(bg(w, c)) === 1);
      const sel = rgb(bg(w, cells[2])), a = q(w, 'tbody tr[aria-selected="true"] .c-name a');
      const first = S(w, cells[0]), marker = first.boxShadow !== 'none' || parseFloat(first.borderLeftWidth) >= 3;
      return same && other.every((o) => ratio(sel, o) > 1.06 && (sel[0] !== o[0] || sel[1] !== o[1] || sel[2] !== o[2])) && ratio(rgb(S(w, a).color), sel) >= 4.5 && marker;
    }],
    ['8 rows and header: in an odd row and an even row the sticky cells have exactly the colour of the cells beside them (opaque), the two rows differ, body text has 4.5:1, and the header is a different, opaque colour with 4.5:1 text', async () => {
      const w = 1280, rows = [body(w)[0], body(w)[1]], cols = rows.map((r) => [1, 2, 6].map((i) => bg(w, r.children[i])));
      const same = cols.every((c) => c[0] === c[1] && c[1] === c[2] && alpha(c[0]) === 1) && bg(w, rows[0].children[0]) === cols[0][0] && bg(w, rows[1].children[0]) === cols[1][0];
      const differ = cols[0][0] !== cols[1][0];
      const txt = rows.every((r) => ratio(rgb(S(w, r.children[3]).color), rgb(bg(w, r.children[3]))) >= 4.5 && ratio(rgb(S(w, r.children[1].querySelector('a')).color), rgb(bg(w, r.children[1]))) >= 4.5);
      const th = q(w, 'thead th:nth-child(3)'), hb = bg(w, th), head = alpha(hb) === 1 && hb !== cols[0][0] && hb !== cols[1][0] && ratio(rgb(S(w, th.querySelector('.sort')).color), rgb(hb)) >= 4.5;
      return same && differ && txt && head;
    }],
    ['9 focus: the link, sort button, checkbox, toolbar button have a visible outline of 2px or more; the skip link is off screen until focused; and focusing a link that is half hidden under the sticky header scrolls it clear of the header (scroll-padding)', async () => {
      const w = 1280, wr = wrapOf(w);
      const ow = (el) => { const s = S(w, el); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && alpha(s.outlineColor) > 0; };
      const els = [q(w, 'tbody .c-name a'), q(w, '.sort'), q(w, 'td.c-check input'), q(w, '.btn')];
      const rings = els.every((e) => { e.focus({ focusVisible: true }); const r = ow(e); e.blur(); return r; });
      const sk = q(w, '.skip'), r0 = sk.getBoundingClientRect(), hidden = r0.bottom <= 0 || r0.right <= 0; sk.focus(); const r1 = sk.getBoundingClientRect(), shown = r1.top >= 0 && r1.bottom <= H && r1.width >= 24; sk.blur();
      wr.scrollTop = 1020; await settle(40);
      const hb = q(w, 'thead th').getBoundingClientRect().bottom, row = body(w).find((tr) => { const t = tr.getBoundingClientRect().top; return t > wr.getBoundingClientRect().top + 5 && t < hb - 5; });
      const link = row.querySelector('.c-name a'); link.focus(); await settle(60); const clear = link.getBoundingClientRect().top >= hb - 1;
      wr.scrollTop = 0; await settle(20);
      return rings && hidden && shown && clear;
    }],
    ['10 sort and targets: only the aria-sort column shows an arrow (a different one for descending), sort and toolbar buttons are at least 32px high, and row checkboxes are at least 24 by 24px', async () => {
      const w = 1280, ths = qa(w, 'thead th'), content = (th) => { const a = S(w, th, '::after').content, b = S(w, th.querySelector('.sort') || th, '::after').content; const f = (x) => (x && x !== 'none' && x !== 'normal' && x !== '""' ? x : ''); return f(a) + f(b); };
      const asc = content(q(w, 'th[aria-sort="ascending"]')), others = ths.filter((t) => !t.hasAttribute('aria-sort')).every((t) => content(t) === '');
      const t3 = ths[2]; t3.setAttribute('aria-sort', 'descending'); const th1 = q(w, 'th[aria-sort="ascending"]'); th1.removeAttribute('aria-sort'); await settle(30);
      const desc = content(t3); const gone = content(th1) === ''; t3.removeAttribute('aria-sort'); th1.setAttribute('aria-sort', 'ascending');
      const sorts = qa(w, '.sort').every((b) => b.getBoundingClientRect().height >= 32), btns = qa(w, '.btn').every((b) => b.getBoundingClientRect().height >= 32);
      const boxes = qa(w, 'td.c-check input').slice(0, 10).every((i) => { const r = i.getBoundingClientRect(); return r.width >= 24 && r.height >= 24; });
      return asc !== '' && others && desc !== '' && desc !== asc && gone && sorts && btns && boxes;
    }],
    ['11 governance: a layer order statement of at least five layers, 25 to 150 rules, none unlayered, none with !important, no id selectors', async () => {
      const rs = styleRules(1280), st = allRules(1280).filter((x) => x.r instanceof F[1280].win.CSSLayerStatementRule);
      return st.some((x) => x.r.nameList.length >= 5) && rs.length >= 25 && rs.length <= 150 && rs.every((x) => x.layered) && rs.every((x) => !/!important/.test(x.r.cssText)) && rs.every((x) => !/#/.test(x.r.selectorText));
    }],
    ['12 motion: no transition on rows, buttons or feed items animates all, width, height, top, left, margin or padding; and rules for prefers-reduced-motion: reduce and forced-colors: active each hold a declaration', async () => {
      const w = 1280, rs = styleRules(w); const has = (re) => rs.some((x) => re.test(x.media) && x.r.style.length > 0);
      const bad = ['tbody tr', '.sort', '.btn', '.feed-item', 'tbody td', 'th'].some((sel) => { const s = S(w, q(w, sel)); return parseFloat(s.transitionDuration) > 0 && /\b(all|width|height|top|left|margin|padding)/.test(s.transitionProperty); });
      return !bad && has(/prefers-reduced-motion:\s*reduce/) && has(/forced-colors:\s*active/);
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
</html>
```

## 7. How to work, and the manual checks the harness cannot do

Suggested order (judgment): layer statement and reset → tokens (colours, `--row-h`, `--head-h`) → shell grid → table layout and widths → cells and ellipsis → sticky header → sticky columns and corners → zebra and selected rows → density → feed containment → focus, targets, sort arrows → motion and forced colours.

After the harness reports 12 / 12, do these by hand:

1. **Scroll both ways with the mouse wheel and a trackpad** and watch the sticky cells: any see-through flicker, any seam between the sticky column and its neighbours?
2. **Tab through the table:** does a focused link ever sit under the header? Does focus in the last columns scroll the table sideways and hide the focused cell under the sticky columns? (The harness only tests vertical scroll padding; try `scroll-padding-left`.)
3. **Hover and keyboard row states:** add a `:hover` row colour; check that it also reaches the sticky cells.
4. **Increase the row count** by pasting 5,000 rows in DevTools: when does scrolling start to stutter? Measure it; the harness cannot.
5. **Emulate forced colours:** is the selected row still marked? Are the sticky borders visible?
6. **Read your CSS as a reviewer** ([Lesson 63](63_interview_2.md)): any `transition: all`, a `height` that is a fixed 40px, a colour literal repeated per row state, a z-index above 10?

## 8. Hints (open one at a time)

<details markdown="1"><summary>Hint 1 — the shell</summary>

`.app { display: grid; grid-template-rows: 56px minmax(0, 1fr); height: 100dvh }`. The content row is a grid whose items need `min-height: 0` (or an `overflow` other than `visible`) to be allowed to shrink below their content. Put `overflow: auto` on the table wrapper, not on the page.
</details>

<details markdown="1"><summary>Hint 2 — sticky and borders</summary>

`position: sticky` on cells does not work with `border-collapse: collapse` borders in the way you expect; use `border-collapse: separate; border-spacing: 0` and borders on the cells.
</details>

<details markdown="1"><summary>Hint 3 — stacking</summary>

Three levels: body sticky cells (1), header cells (2), corner header cells (3). A sticky cell with a transparent background shows the cells that scroll under it.
</details>

<details markdown="1"><summary>Hint 4 — row states</summary>

Put the row colour on the cells (`td`), not the row, so sticky cells (which need their own opaque colour) always get the same value. A translucent selected colour on a sticky cell shows the scrolling cells through it.
</details>

<details markdown="1"><summary>Hint 5 — containment</summary>

`content-visibility: auto` skips rendering of off-screen items; the placeholder from `contain-intrinsic-size` is used for their height. If it is not the real height, the scroll height changes while you scroll (the check measures exactly that).
</details>

## 9. Reference solution (open after you have tried)

<details markdown="1"><summary markdown="span">CSS that passes 12 / 12 (replace the contents of `<style id="admin-css">` in the starter)</summary>

```css
@layer reset, tokens, base, layout, components, utilities;

@layer reset {
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; }
  h1, h2 { margin: 0; }
  ul { list-style: none; margin: 0; padding: 0; }
  button, input { font: inherit; }
}

@layer tokens {
  :root {
    --bg: #f4f5f7; --panel: #ffffff; --head: #e9ecf1; --zebra: #f7f8fa; --sel: #dbe8fb;
    --ink: #1c2330; --muted: #556070; --line: #d3d8e0; --accent: #1f5fbf; --on-accent: #ffffff;
    --row-h: 40px; --head-h: 40px; --tb-h: 56px;
  }
  [data-density="compact"] { --row-h: 32px; --head-h: 34px; }
}

@layer base {
  body { background: var(--bg); color: var(--ink); font: 14px/1.4 system-ui, sans-serif; }
  a { color: inherit; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  h1 { font-size: 1.1rem; }
}

@layer layout {
  .app { display: grid; grid-template-rows: var(--tb-h) minmax(0, 1fr); height: 100dvh; }
  .toolbar { display: flex; align-items: center; gap: 8px; padding-inline: 12px; background: var(--panel); border-bottom: 1px solid var(--line); }
  .toolbar h1 { margin-right: auto; }
  .toolbar input { flex: 0 1 240px; min-width: 0; height: 32px; padding-inline: 8px; border: 1px solid var(--line); border-radius: 6px; }
  .content { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 12px; min-height: 0; }
  .table-wrap { min-height: 0; overflow: auto; overscroll-behavior: contain; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; scroll-padding-top: var(--head-h); scroll-padding-left: 240px; }
  .feed-panel { display: none; }
  @media (min-width: 1024px) {
    .content { grid-template-columns: minmax(0, 1fr) 320px; }
    .feed-panel { display: flex; flex-direction: column; min-height: 0; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; }
  }
}

@layer components {
  .btn, .sort { min-height: 32px; cursor: pointer; }
  .btn { padding-inline: 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--ink); }
  table { table-layout: fixed; width: 1170px; border-collapse: separate; border-spacing: 0; }
  .col-check { width: 40px; } .col-name { width: 220px; } .col-email { width: 240px; } .col-role { width: 110px; } .col-status { width: 110px; }
  .col-plan { width: 110px; } .col-seats { width: 90px; } .col-mrr { width: 110px; } .col-updated { width: 140px; }
  th, td { height: var(--row-h); padding: 0 12px; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-bottom: 1px solid var(--line); }
  td { background: var(--panel); }
  tbody tr:nth-child(even) td { background: var(--zebra); }
  tbody tr[aria-selected="true"] td { background: var(--sel); }
  tbody tr[aria-selected="true"] td:first-child { box-shadow: inset 3px 0 0 var(--accent); }
  th { position: sticky; top: 0; z-index: 2; height: var(--head-h); background: var(--head); font-weight: 600; }
  .c-check { position: sticky; left: 0; z-index: 1; padding: 0; text-align: center; }
  .c-name { position: sticky; left: 40px; z-index: 1; }
  th.c-check, th.c-name { z-index: 3; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  td.c-check input { width: 24px; height: 24px; margin: 0; vertical-align: middle; }
  th.c-check input { width: 24px; height: 24px; margin: 0; vertical-align: middle; }
  .sort { border: 0; background: none; color: inherit; font-weight: inherit; padding: 0; display: inline-flex; align-items: center; gap: 4px; }
  th[aria-sort="ascending"] .sort::after { content: "▲"; font-size: 0.7em; }
  th[aria-sort="descending"] .sort::after { content: "▼"; font-size: 0.7em; }
  .status { padding: 1px 8px; border-radius: 999px; font-size: 0.85em; border: 1px solid currentColor; }
  .status-active { color: #0f6b3a; } .status-pending { color: #8a5a00; } .status-suspended { color: #a1261d; }
  .feed-panel h2 { font-size: 0.95rem; padding: 12px; border-bottom: 1px solid var(--line); }
  .feed { overflow: auto; overscroll-behavior: contain; min-height: 0; }
  .feed-item { display: flex; flex-direction: column; justify-content: center; height: 56px; padding-inline: 12px; border-bottom: 1px solid var(--line); content-visibility: auto; contain-intrinsic-size: auto 56px; }
  .feed-item span { color: var(--muted); font-size: 0.85em; }
  tbody tr { transition: background-color 120ms; }
}

@layer utilities {
  .skip { position: absolute; left: 8px; top: -100px; z-index: 20; padding: 8px 12px; background: var(--panel); color: var(--ink); border-radius: 6px; }
  .skip:focus { top: 8px; }
  @media (prefers-reduced-motion: reduce) { tbody tr { transition: none; } }
  @media (forced-colors: active) {
    th, td { border-bottom: 1px solid CanvasText; }
    tbody tr[aria-selected="true"] td:first-child { box-shadow: none; border-left: 3px solid Highlight; }
  }
}
```

Design notes: all row colours are set on `td` so the sticky cells share them; the corners are the only cells at `z-index: 3`; `--row-h` and `--head-h` are the only things the compact density changes; the sort arrow is generated content on the button; the feed item has a fixed 56px height so the placeholder can be exact; hover is not included (the harness cannot hover; section 7, step 3).
</details>

### 9.1 How the harness was tested

| Test | Result |
|---|---|
| Starter (no CSS) | 0 / 12 |
| Reference | 12 / 12 |
| 74 breakages of the reference | **74 caught**, 0 survivors |

Every mutation changes one thing in the reference and runs through the same harness; the final run had **no survivors**. Groups: layer contract (4), shell, panel and toolbar (8), table layout and cells (9), sticky header and columns (11), zebra, selected and colours (14), density (5), feed containment (7), scroll padding, focus and skip link (7), sort arrows and targets (5), motion (4). The failing check numbers match the intent (for example a translucent selected colour fails 7, a corner `z-index` too low fails 3, a wrong placeholder fails 5).

**Nine mutations were equivalent in Chrome 153 and were removed** (they are explanations, not defects): (a) the content row `1fr` instead of `minmax(0, 1fr)`, and (b) the content column `1fr` instead of `minmax(0, 1fr)`: both passed because the scroll box has `overflow: auto`, which gives it a minimum size of zero; (c) removing `min-height: 0` from the scroll box, for the same reason; (d) `flex-wrap: nowrap` on the toolbar, which is the default; (e) a table `width` of 800px and (f) 100%: the table stayed 1170px because the `<col>` widths decide it; (g) `z-index: 0` on non-corner header cells: a positioned sticky header paints above the unpositioned body cells anyway, and only the corners overlap sticky body cells; (h) `--head-h: 28px`: the header stayed at 33px because of the 32px sort button; (i) removing the width of two columns, because the fixed layout shares the leftover space. **Not measured:** wrong implementations that are correct in Chrome and wrong elsewhere, and real scroll performance.

## 10. What the checks do not cover

- Real hover, touch and pointer states; there is no row hover rule in the brief.
- Tables with thousands of rows, virtualization and real scroll performance; `content-visibility` is tested on the feed only, with a static placeholder match.
- Horizontal scroll padding for focus (sticky columns can hide a focused cell on the right).
- Other engines, assistive technology, and real forced-colours themes.
- Column resizing, sorting behaviour and selection logic (they need script).
- Visual quality.

## 11. Self-assessment rubric (judgment; you score yourself)

| Area | 0 | 1 | 2 |
|---|---|---|---|
| Harness | under 8 / 12 | 8–11 / 12 | 12 / 12 |
| Manual checks of section 7 | none done | some done | all six done and written down |
| Sticky behaviour | seams or see-through | correct at rest | correct while scrolling, in every row state |
| Stacking | a z-index above 10 | works | three small levels, explained |
| Containment | not used | used | used and measured with a real trace |
| Accessibility | passes the harness only | keyboard pass | keyboard, forced colours and zoom checked |
| Explanation | cannot say why | says what | says why, the cost and what would change the design |

Scoring: under 7 points, repeat the weak areas; 7–10, polish; 11–14, move on to P5. This project is **not marked complete** until you confirm.

## 12. Extensions (optional)

1. Add a row hover and a keyboard-focus row colour that also reach the sticky cells.
2. Add `scroll-padding-left` and prove with a test that a focused far-right link is not hidden under the sticky columns.
3. Add a sticky footer row with totals.
4. Paste 5,000 rows and record scroll frame times with and without `content-visibility: auto` on the rows (a number you measured).
5. Add a container query so the toolbar collapses its buttons into a menu below 500px.

## 13. Explaining it in an interview

Prepare a two-minute answer: the constraint ("a table far wider and taller than its box, with fixed first columns"), the mechanism (a one-screen grid, a scroll container, sticky cells with three small z-index levels, row colours set on cells), the cost (opaque colours repeated per state, a placeholder size that must be kept true), the check ("a translucent selected colour fails the sticky-cell check") and what you did not test (real scroll performance, other engines, hover and touch).

## 14. Reflection questions

1. Why are row colours set on `td` and not `tr`?
2. What breaks if a sticky cell has `background: inherit` and the row colour is translucent?
3. Why does a wrong placeholder height change the scroll height while you scroll?
4. Which check could you have satisfied with a wrong implementation?
5. What would you change for 50,000 rows?

## 15. Key takeaways

- A one-screen layout needs `minmax(0, 1fr)` (or `min-height: 0`) so the scroller can shrink; the scroller is the box, not the page.
- Sticky cells need opaque backgrounds and a clear stacking order; separate borders make sticky tables predictable.
- Set row-state colours on cells, so sticky cells match their row.
- A fixed layout with pixel widths on `<col>` decides the table width in this fixture; ellipsis needs a fixed layout, `nowrap` and `overflow: hidden`.
- `content-visibility: auto` is only safe with a placeholder that equals the real height.
- `scroll-padding` keeps focused items out from under sticky headers; test it by focusing.
- Density is one custom property; mind the minimum heights of the controls inside.
- A passing harness is evidence, not proof; measure real scrolling with real data.

## 16. References

- In this course: [Lesson 41](41_sizing_algorithms.md), [Lesson 42](42_aspect_ratio_scroll_snap.md), [Lesson 50](50_loading_performance.md), [Lesson 51](51_rendering_performance.md), [Lesson 59](59_tables_and_forms.md), [Lesson 63](63_interview_2.md), [Capstone P1](P1_saas_dashboard.md), [Capstone P2](P2_component_library.md), [Capstone P3](P3_ecommerce.md), [Review R08](R08_review_patterns.md).
- MDN (starting points, not opened this session): [`position: sticky`](https://developer.mozilla.org/en-US/docs/Web/CSS/position), [`table-layout`](https://developer.mozilla.org/en-US/docs/Web/CSS/table-layout), [`content-visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility), [`scroll-padding`](https://developer.mozilla.org/en-US/docs/Web/CSS/scroll-padding), [`overscroll-behavior`](https://developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior), [`text-overflow`](https://developer.mozilla.org/en-US/docs/Web/CSS/text-overflow).

---

*Say `next` for Capstone P5 — Accessible form system (see the roadmap).*
