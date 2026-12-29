---
layout: default
title: "Lesson 26 — Grid II: Track Sizing and Auto-Placement"
---
# Lesson 26 — Grid II: Track Sizing and Auto-Placement

> Module 9 — CSS Grid · Lesson 2 of 4 in this module (then Review R04)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 25 — Grid I: Tracks, Lines, Placement](25_grid_fundamentals.md) · Next: Lesson 27 — Grid III: Areas, Alignment, Nesting and Subgrid *(say `next`)*

**Prerequisites:** [Lesson 25](25_grid_fundamentals.md) (lines, explicit/implicit grid, `fr`, sparse vs dense), [Lesson 23](23_flexbox_sizing.md) (automatic minimum size), [Lesson 09](09_sizing_keywords_and_math.md) (`min-content`, `max-content`, `fit-content`).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, DPR 1), 2026-11-25, using `getBoundingClientRect()`, `scrollWidth` and `getComputedStyle()`. The playground in section 7 is one page with a **self-checking console script**: it passes 11/11, and I verified that changing `auto-fit` to `auto-fill`, removing `min(100%, …)`, replacing `minmax(0,1fr)` with `1fr`, removing `dense`, and removing the floats each make the matching check fail. Text-dependent widths come from my environment's fallback font, so I used floats and fixed-size boxes whenever I needed font-independent intrinsic sizes. Only Chrome was measured. Where I explain *why* a number came out (the spec's sizing algorithm), I say so; the algorithm itself I did not re-implement.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L25)* What does `grid-column: 1 / -1` span when the grid also has implicit columns?
2. *(L25)* Items ask for columns 3, 2, 1 in a 3-column grid. Row tops with the default flow? With `dense`?
3. *(L25)* What do percentage widths on a grid item resolve against?
4. *(L23)* Why does a long unbreakable word make a flex item refuse to shrink, and what is the fix?
5. *(L22)* In flex, what is the difference between `justify-content` and `align-items`? Which of the two moves *tracks* in grid?
6. *(L25)* Why do you need `position: relative` on a grid container to use grid lines on an absolutely positioned child?

(Answers: 1. only the explicit grid (200 of 300 in L25) · 2. 0, 20, 40 sparse; 0, 0, 0 dense · 3. the grid area · 4. automatic minimum size (`min-width: auto` = content size); `min-width: 0` or `overflow` other than visible · 5. `justify-content` distributes along the main axis, `align-items` aligns across; in grid, `justify-content`/`align-content` move the whole track set and `justify-items`/`align-items` align items inside areas · 6. otherwise the containing block is a farther ancestor, not the grid area.)

---

## 1. Learning objectives

After this lesson you can:

1. Name every track-sizing function and say what each contributes: lengths, `%`, `auto`, `min-content`, `max-content`, `fit-content()`, `minmax()`, `fr`.
2. Explain why `1fr` is really `minmax(auto, 1fr)` and fix the classic "grid blowout" with `minmax(0, 1fr)`.
3. Predict `auto` track behaviour: content-based minimum, equal sharing of leftover space, and when stretching stops.
4. Use `repeat()` with integers, `auto-fill` and `auto-fit`; predict the track count and what happens to empty tracks.
5. Write the responsive card grid `repeat(auto-fit, minmax(min(100%, 200px), 1fr))` and say why each part is there.
6. Size implicit tracks with `grid-auto-rows` / `grid-auto-columns` and flow with `grid-auto-flow: column`.
7. Distribute tracks with `justify-content` / `align-content` and predict positions for each value.
8. Predict sparse vs `dense` placement when items span multiple tracks.
9. Diagnose overflowing or collapsed tracks with a console helper (`trackAudit()`).

---

## 2. Context and motivation

Lesson 25 defined tracks. This lesson answers "how big is each track?" which is where most real grid bugs live: a `1fr 1fr` layout that bursts out of its container because of one long URL, a card grid that overflows on a narrow phone, a column that vanishes, a sidebar that will not shrink. All of these are consequences of the track sizing rules, not of placement.

For component libraries and Tailwind users: `grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]` and "auto-fit grid" components are exactly section 4.5 below; knowing the sizing rules tells you why they sometimes overflow at 320px and how to fix them.

Browser status: CSS Grid is Baseline Widely available since 2020-04-17 (web-features explorer, checked during L25). I did not look up the status of individual sizing functions today; every behaviour below is labelled with what I measured in Chrome 153.

---

## 3. Conceptual explanation (mental model)

**Mental model: every track has a floor and a ceiling, and the algorithm fills the container between them.**

Each track size is a pair: a **minimum** (the least it may be) and a **maximum** (the most it wants). The track sizing functions are just ways to write that pair:

| Written as | Min | Max |
|---|---|---|
| `100px` | 100px | 100px |
| `auto` | the content's minimum contribution | the content's maximum contribution; also stretches into leftover space |
| `min-content` | min-content | min-content |
| `max-content` | max-content | max-content |
| `minmax(a, b)` | a | b |
| `fit-content(L)` | auto minimum | `min(max-content, max(min-content, L))` (spec) |
| `1fr` | **auto** (content minimum) | a share of leftover space |
| `minmax(0, 1fr)` | 0 | a share of leftover space |

The algorithm in plain words (this is the spec's shape, which I verify by measurement below, not by re-implementing it):

1. Give every track its **floor**.
2. Grow `auto`/intrinsic tracks toward their **ceiling** as far as the container allows.
3. Give what is left to `fr` tracks, proportionally, **but never below a track's floor**.
4. If space is still left over, `auto` tracks stretch (unless `justify-content`/`align-content` is something other than `normal`/`stretch`).

If the floors alone are bigger than the container, the grid **overflows**. That is the blowout: the floor of `1fr` is the content's minimum size.

---

## 4. Technical explanation

### 4.1 The sizing functions, measured

All numbers are Chrome 153, from the playground or the measurement scripts.

- **`min-content` / `max-content` / `auto`.** Three items, each holding three floated 30px boxes (float-based so the numbers do not depend on fonts), width 400, columns `min-content max-content auto`: **30 / 90 / 280**. `min-content` is the widest unbreakable piece (30), `max-content` is everything on one line (90), and `auto` took the rest (400 − 30 − 90).
- **`fit-content(150px)`.** With a 90px-wide content, the track was **90** (content smaller than the limit); with 300px-wide content, it was **150** (clamped to the limit).
- **`minmax(100px, 200px)`** with 300px-wide content in a roomy grid resolved to **200** (the max wins when there is room and the content wants more). This matches the "floor and ceiling" model.
- **Percentages** are percentages of the grid container's content box, and **gaps are added on top**: `50% 50%` with `column-gap: 20px` gave two 200px tracks with the second at x = 220, and `scrollWidth` of 420. Use `fr` when you have gaps.

### 4.2 `auto` tracks: content floor, equal sharing, stretch

`auto` tracks size to their content, then **share leftover space equally**, not in proportion to content. Measured: width 400, columns `auto auto auto` with contents 50px, 150px and nothing: **116.66 / 216.67 / 66.67**. Total content is 200; the other 200 was split equally (66.67 each) on top of each track's content size.

Two switches change this:

- A **non-default `justify-content`** (anything but `normal`/`stretch`) stops `auto` tracks from stretching. Measured: columns `100px auto` with `justify-content: center`: the `auto` track became **0px** and the first track sat at x = 150 (centered alone). With `end`, the auto track was also 0 at x = 400.
- The same rule applies to rows with `align-content`. Measured: a 200px-tall container with two empty `auto` rows gave **100 / 100** (stretched). With `align-content: start`, the rows were their content height (**10 / 10**).

### 4.3 `fr`, its hidden minimum, and the blowout

`1fr` is shorthand for `minmax(auto, 1fr)`. The `auto` minimum means a track will not shrink below the content's minimum size.

Measured in a 300px-wide container:

| Columns | Item contents | Tracks |
|---|---|---|
| `1fr 1fr` | 400px-wide child, empty | **400 / 0** (overflows, `scrollWidth` 400) |
| `minmax(0, 1fr) minmax(0, 1fr)` | same | **150 / 150** (the child still overflows its own track) |
| `1fr 1fr` + `min-width: 0` on the first item | same | **150 / 150** |
| `1fr 1fr` | 50px and 250px children | **50 / 250** (not 150 / 150) |

Why the last row: the second track's floor (250) is larger than an even 150 share, so it keeps its floor and the first track gets what remains (50). I am explaining this from the spec's algorithm (a track whose floor exceeds its fr share is frozen at its floor); the measurement is what I verified.

Other measured `fr` facts:

- **`fr` values that sum to less than 1 leave free space.** `.25fr .25fr` in 400px gave **100 / 100**, not 200 / 200 (each takes a quarter of the leftover). Do not write `0.5fr 0.5fr` expecting full width.
- **`minmax(150px, 1fr) 1fr`** in a 200px container: **150 / 50**. The floor wins first; the other track gets the rest.
- **`minmax(100px, 200px) 1fr`** with 300px content in the first track: **200 / 200**: the fixed max stops the first track at 200 and the `fr` track takes the rest.
- **`fr` rows need a definite height.** A 300px-tall container with `grid-template-rows: 1fr 2fr` gave **100 / 200**.

**Rule:** if a grid column holds text, code, images, tables or user content, write `minmax(0, 1fr)` (or put `min-width: 0` on the items) unless you want the content to push the layout.

### 4.4 `repeat()`, `auto-fill` and `auto-fit`

`repeat(3, 1fr)` is plain repetition. `repeat(auto-fill, <track>)` and `repeat(auto-fit, <track>)` repeat **as many tracks as fit**, which requires a definite or max size to count against.

Measured, width 400, two items:

| Template | Computed `grid-template-columns` |
|---|---|
| `repeat(auto-fill, 100px)` | `100px 100px 100px 100px` |
| `repeat(auto-fit, 100px)` | `100px 100px 0px 0px` |
| `repeat(auto-fill, minmax(100px, 1fr))` | `100px 100px 100px 100px` (items 100 wide) |
| `repeat(auto-fit, minmax(100px, 1fr))` | `200px 200px 0px 0px` (items 200 wide) |

So **`auto-fill` keeps the empty tracks** (they exist, empty), while **`auto-fit` collapses empty tracks to 0**, which lets `1fr` tracks grow into the freed space. With five items, `auto-fit` and `auto-fill` are identical (four 100px tracks, the fifth item wraps to row 2).

**How many tracks fit?** The count is the largest number whose *minimum* sizes plus gaps fit. Measured with `minmax(100px, 1fr)` and six items: width **399** gave three 133px columns; width **400** gave four 100px columns. With 350px width and `gap: 10px`: three columns (110 each, `(350 − 20) / 3`). Fixed tracks: `repeat(auto-fill, 150px)` with `gap: 20px` in 400px gave two columns; the third item wrapped to row 2 at y = 30 in my test.

**The responsive card grid:**

```css
.cards {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
}
```

- `minmax(…, 1fr)`: tracks are at least the min, then grow to fill the row.
- `auto-fit` (not `auto-fill`): with few cards, they grow instead of leaving empty tracks.
- `min(100%, 200px)`: when the container is narrower than 200px, the floor becomes 100% instead of forcing overflow. Measured in a 150px container: with `min(100%, 200px)` the grid fit (**150px** track, `scrollWidth` 150); with plain `minmax(200px, 1fr)` it overflowed (**200px** track, `scrollWidth` 200).

Trade-off: `auto-fit` with one card stretches that card across the whole row. If you want cards to keep a maximum width, use `auto-fill` (the empty tracks stay), or cap the track with a fixed maximum such as `minmax(200px, 320px)`; I did not measure how that interacts with `justify-content`.

### 4.5 Implicit tracks: `grid-auto-rows`, `grid-auto-columns`

Implicit tracks default to `auto`. Set them to control row heights:

```css
.feed { display: grid; grid-auto-rows: minmax(40px, auto); }
```

Measured: with `minmax(40px, auto)`, an item with 10px content got a **40px** row and an item with 60px content got a **60px** row (grows with content, never below 40). This is the standard way to get "at least N tall, but never clip".

### 4.6 `grid-auto-flow: column`

`grid-auto-flow: column` fills a column before starting the next, and the new tracks are **columns** (sized by `grid-auto-columns`). Measured with `grid-template-rows: repeat(2, 20px)`, `grid-auto-columns: 50px` and five items: item x positions **0, 0, 50, 50, 100** (two per column; three implicit columns). Use it for lists that should flow down then across (a "two-line" ticker, a vertical tag cloud).

### 4.7 Sparse vs dense with spans

The L25 case (columns 3, 2, 1) generalizes: sparse placement never revisits earlier gaps. Measured in a 3 × 100px grid with 20px rows and items `span 2`, `span 2`, plain:

| Flow | Item 3 position |
|---|---|
| sparse (default) | (200, 20): after item 2 in row 2; the hole at (200, 0) stays empty |
| `dense` | (200, 0): backfills the hole in row 1 |

`dense` produces the tightest packing and is common for photo/tile grids, but it changes **visual order**, so Tab and reading order no longer match what users see (L25 4.9; `reading-flow` is Chrome-measured only).

### 4.8 Distributing tracks: `justify-content` and `align-content`

When the tracks (plus gaps) are smaller than the container, `justify-content` (columns) and `align-content` (rows) place the **whole track set**. Measured positions for two 100px columns in 400px (x of each track) and two 20px rows in a 200px-tall container (y of each track):

| Value | Columns x | Rows y |
|---|---|---|
| `center` | 100, 200 | 80, 100 |
| `end` | 200, 300 | 160, 180 |
| `space-between` | 0, 300 | 0, 180 |
| `space-around` | 50, 250 | 40, 140 |
| `space-evenly` | 66.7, 233.3 | 53.3, 126.7 |
| `normal` / `stretch` | 0, 100 (fixed tracks do not stretch) | 0, 20 |

`stretch` only affects `auto` tracks (4.2). These are **different from `justify-items`/`align-items`**, which move items inside their areas (L25 4.7).

### 4.9 Debugging overflow: what the audit looks for

The two sizing bugs you will see most are (a) used tracks wider than the container (a floor larger than the share) and (b) free space left over (an `fr` sum below 1, fixed tracks, or content distribution). `trackAudit()` in section 7 reports both, plus items whose content is wider than their box.

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Floor/ceiling model, `1fr` = `minmax(auto, 1fr)` | Standard | CSS Grid Layout Module Level 1; behaviour measured |
| Blowout 400/0, 150/150 fix, 50/250 | Standard behaviour | measured; "why" is from the spec algorithm |
| `auto-fill` keeps empty tracks, `auto-fit` collapses them | Standard | measured |
| Track-count thresholds (399 vs 400) | Standard | measured |
| `min(100%, 200px)` overflow guard | Pattern | measured |
| Content distribution values | Standard | measured |
| `fr` sum below 1 | Standard | measured |
| Percentage tracks plus gaps overflow | Standard | measured |
| Stretching `minmax(…, 1fr)` tracks under `justify-content: center` | **Not measured** | only the `auto` case was |
| Percentage `row-gap` in auto-height grids | **Unexplained** | see L25; avoid |
| Subgrid, masonry/grid-lanes | Out of scope | L27 / later |

---

## 5. Syntax and examples

```css
/* The four tracks you will use most */
.a { grid-template-columns: 240px minmax(0, 1fr); }                      /* sidebar + safe fluid column */
.b { grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 1rem; }     /* 12-column system */
.c { grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); }  /* responsive cards */
.d { grid-template-columns: [full-start] minmax(1rem, 1fr) [content-start] minmax(0, 60ch) [content-end] minmax(1rem, 1fr) [full-end]; }

/* Rows */
.e { grid-auto-rows: minmax(4rem, auto); }          /* at least 4rem, grows with content */
.f { grid-template-rows: auto 1fr auto; min-height: 100dvh; }   /* header, flexible main, footer */

/* Flow */
.g { grid-auto-flow: row dense; }                   /* backfill holes (check reading order) */
.h { grid-template-rows: repeat(3, auto); grid-auto-flow: column; }   /* fill columns first */
```

Notes:

- `repeat(12, minmax(0, 1fr))` is the safe form of `repeat(12, 1fr)`.
- Mixed units are fine: `200px 1fr 20%`. Gaps are added on top of percentage tracks (4.1).
- Per spec, `auto-fill`/`auto-fit` need a definite track size (or a definite minimum or maximum) to count repetitions; I did not test which combinations Chrome rejects, so if a declaration is dropped, look for it struck through in DevTools.

---

## 6. Step-by-step behavior: tracing `1fr 1fr` with a long child

Container 300px, columns `1fr 1fr`, first item contains a 400px-wide box.

1. **Placement:** item A in column 1, item B in column 2 (L25).
2. **Floors:** `1fr` means `minmax(auto, 1fr)`, so each track's floor is its item's min-content contribution: A needs 400, B needs 0.
3. **Leftover for `fr`:** 300 − (floors that exceed the fair share). A's floor (400) already exceeds half of 300.
4. **Result:** column 1 = 400, column 2 = 0 (measured **400 / 0**), the grid's `scrollWidth` is 400 against its 300px box.
5. **Fix:** `minmax(0, 1fr)` sets the floor to 0, leftover is shared 150 / 150 (measured), and A's child now overflows its own track instead of the grid. Add `overflow: hidden`, `min-width: 0`, wrapping (`overflow-wrap: anywhere`) or `max-width: 100%` on the child to deal with that overflow.

---

## 7. Visual demonstration: the playground and the audit helper

Save as `grid-sizing-playground.html` and open it. It prints PASS/FAIL per check and `11 / 11` at the end.

```html
<!doctype html>
<meta charset="utf-8">
<title>L26 grid sizing playground</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  .g { display: grid; background: #eef; outline: 2px solid #444; margin: 0 0 6px; }
  .g > * { background: #9bd; outline: 1px solid #035; min-height: 10px; }
  .f { float: left; width: 30px; height: 10px; background: #357; }
  h3 { margin: 14px 0 4px; font-size: 14px; }
  #pass { font-weight: 700; }
</style>

<h3>1 · auto-fill keeps empty tracks, auto-fit collapses them (2 items, 400px, <code>minmax(100px,1fr)</code>)</h3>
<div class="g" id="fill" style="width:400px; grid-template-columns:repeat(auto-fill,minmax(100px,1fr))"><div></div><div></div></div>
<div class="g" id="fit"  style="width:400px; grid-template-columns:repeat(auto-fit,minmax(100px,1fr))"><div></div><div></div></div>

<h3>2 · <code>1fr</code> has an automatic minimum; <code>minmax(0,1fr)</code> does not (container 300px, 400px child)</h3>
<div class="g" id="blow"  style="width:300px; grid-template-columns:1fr 1fr"><div><div style="width:400px;height:5px"></div></div><div></div></div>
<div class="g" id="blow0" style="width:300px; grid-template-columns:minmax(0,1fr) minmax(0,1fr)"><div><div style="width:400px;height:5px"></div></div><div></div></div>

<h3>3 · intrinsic keywords: <code>min-content max-content auto</code> (three floats of 30px in each item)</h3>
<div class="g" id="intr" style="width:400px; grid-template-columns:min-content max-content auto">
  <div><i class="f"></i><i class="f"></i><i class="f"></i></div><div><i class="f"></i><i class="f"></i><i class="f"></i></div><div><i class="f"></i><i class="f"></i><i class="f"></i></div>
</div>

<h3>4 · <code>fr</code> sum below 1 leaves free space: <code>.25fr .25fr</code> in 400px</h3>
<div class="g" id="frac" style="width:400px; grid-template-columns:.25fr .25fr"><div></div><div></div></div>

<h3>5 · content distribution moves tracks: <code>space-evenly</code>, and <code>center</code> collapses an empty <code>auto</code> track</h3>
<div class="g" id="evenly" style="width:400px; grid-template-columns:100px 100px; justify-content:space-evenly"><div></div><div></div></div>
<div class="g" id="autoc" style="width:400px; grid-template-columns:100px auto; justify-content:center"><div></div><div></div></div>

<h3>6 · sparse vs dense with spans (<code>span 2</code>, <code>span 2</code>, plain)</h3>
<div class="g" id="sparse" style="width:300px; grid-template-columns:repeat(3,100px); grid-auto-rows:20px"><div style="grid-column:span 2"></div><div style="grid-column:span 2"></div><div></div></div>
<div class="g" id="dense"  style="width:300px; grid-template-columns:repeat(3,100px); grid-auto-rows:20px; grid-auto-flow:dense"><div style="grid-column:span 2"></div><div style="grid-column:span 2"></div><div></div></div>

<h3>7 · <code>grid-auto-flow: column</code> with two template rows creates implicit columns</h3>
<div class="g" id="colflow" style="width:400px; grid-template-rows:repeat(2,20px); grid-auto-flow:column; grid-auto-columns:50px"><div></div><div></div><div></div><div></div><div></div></div>

<h3>8 · <code>minmax(min(100%,200px),1fr)</code> in a 150px container does not overflow; plain <code>minmax(200px,1fr)</code> does</h3>
<div class="g" id="safe"   style="width:150px; grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr))"><div></div><div></div></div>
<div class="g" id="unsafe" style="width:150px; grid-template-columns:repeat(auto-fill,minmax(200px,1fr))"><div></div><div></div></div>

<p id="pass">running checks…</p>
<script>
  const $ = id => document.getElementById(id);
  const cols = id => getComputedStyle($(id)).gridTemplateColumns.split(' ').map(parseFloat);
  const pos = id => [...$(id).children].map(e => { const r = e.getBoundingClientRect(), c = $(id).getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width }; });
  const eq = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.1);
  const checks = [
    ['1a auto-fill keeps 4 tracks of 100', () => eq(cols('fill'), [100, 100, 100, 100])],
    ['1b auto-fit collapses empty tracks: 200 200 0 0', () => eq(cols('fit'), [200, 200, 0, 0])],
    ['2a 1fr minimum: 400 / 0 and the grid overflows', () => eq(cols('blow'), [400, 0]) && $('blow').scrollWidth === 400],
    ['2b minmax(0,1fr): tracks stay 150 / 150 (the child still overflows its track)', () => eq(cols('blow0'), [150, 150])],
    ['3 min-content / max-content / auto = 30 / 90 / 280', () => eq(cols('intr'), [30, 90, 280])],
    ['4 .25fr .25fr = 100 / 100 in 400px', () => eq(cols('frac'), [100, 100])],
    ['5a space-evenly: tracks start at 66.67 and 233.33', () => { const p = pos('evenly'); return Math.abs(p[0].x - 66.67) < 0.1 && Math.abs(p[1].x - 233.33) < 0.1; }],
    ['5b justify-content:center stops auto tracks stretching', () => eq(cols('autoc'), [100, 0]) && Math.abs(pos('autoc')[0].x - 150) < 0.1],
    ['6 sparse puts item 3 at (200,20); dense at (200,0)', () => pos('sparse')[2].y === 20 && pos('dense')[2].y === 0 && pos('dense')[2].x === 200],
    ['7 auto-flow column: x = 0,0,50,50,100', () => pos('colflow').map(p => p.x).join() === '0,0,50,50,100'],
    ['8 min(100%,200px) avoids overflow; plain 200px overflows', () => $('safe').scrollWidth === 150 && $('unsafe').scrollWidth === 200],
  ];
  let ok = 0;
  checks.forEach(([n, f]) => { let r = false; try { r = f(); } catch (e) {} ok += r; console.log(r ? 'PASS' : 'FAIL', n); });
  $('pass').textContent = ok + ' / ' + checks.length + ' checks pass';
  console.log(ok + ' / ' + checks.length);
</script>
```

For any grid, select it in DevTools and run `trackAudit($0)` (paste the function first). It prints the used track sizes, compares them with the container's content width, and flags items whose content is wider than their box. Measured on the playground: `blow` reported "TRACKS OVERFLOW by 100px", `blow0` reported "fills" plus "item 0 content wider than its box by 250 px", and `frac` reported "free space 200px".

```js
function trackAudit(g) {
  const cs = getComputedStyle(g), px = parseFloat;
  const sizes = v => v.split(/\s+/).filter(t => /px$/.test(t)).map(px);
  const cols = sizes(cs.gridTemplateColumns), gap = px(cs.columnGap) || 0;
  const content = g.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
  const used = cols.reduce((a, b) => a + b, 0) + gap * Math.max(cols.length - 1, 0);
  console.log('tracks', cols.join(' | '), '· used', +used.toFixed(1), 'of', +content.toFixed(1),
    used > content + 0.5 ? '→ TRACKS OVERFLOW by ' + +(used - content).toFixed(1) + 'px (a 1fr minimum? use minmax(0,1fr) or min-width:0)'
                         : used < content - 0.5 ? '→ free space ' + +(content - used).toFixed(1) + 'px (fr sum < 1, fixed tracks, or content distribution)' : '→ fills');
  [...g.children].forEach((e, i) => { if (e.scrollWidth > e.clientWidth + 0.5) console.log('item', i, 'content wider than its box by', e.scrollWidth - e.clientWidth, 'px'); });
}
```

It reads only columns (rows work the same way with `gridTemplateRows` and heights). Combine it with `gridReport()` from Lesson 25 for line numbers.

---

## 8. Real-world applications

- **Card galleries** (4.4), product lists, photo walls.
- **Application shells:** `grid-template-columns: 16rem minmax(0, 1fr)`; the `minmax(0, 1fr)` stops tables or code blocks in the main column from pushing the shell wider.
- **12-column systems:** `repeat(12, minmax(0, 1fr))` plus `grid-column: span 4` items (what many UI libraries emit).
- **Dashboards:** `grid-auto-rows: minmax(8rem, auto)` and `dense` for mixed tile sizes (check reading order).
- **Pricing tables / comparison rows:** equal columns with `repeat(n, minmax(0, 1fr))`.
- **Data tables** that need a sticky first column plus flexible columns: a grid with `auto` first track (content width) and `1fr` remainder.

---

## 9. Alternatives and trade-offs

| Need | Choice | Trade-off |
|---|---|---|
| Equal-width columns that never blow out | `repeat(n, minmax(0, 1fr))` | content may overflow its own track (handle it) |
| Equal columns that respect content | `repeat(n, 1fr)` | blowout risk |
| Responsive card grid, any count | `repeat(auto-fit, minmax(min(100%, W), 1fr))` | one card stretches full width |
| Same, but cards cap at W | `auto-fill` + `minmax(W, max)` or `max-width` on cards | empty tracks stay |
| Wrapping chips of different widths | flex wrap (L22) | columns do not align across rows |
| Column count by breakpoint | media/container queries (L29–L31) | more CSS, exact control |
| Magazine text flow | multicol (L16) | different model |

Rule of thumb: **grid when columns must align across rows; `minmax(0, 1fr)` when any column holds user content.**

---

## 10. Common mistakes and misconceptions

1. **"`1fr` means equal width."** It means an equal share of leftover space, never below the content's floor (400/0 and 50/250 above).
2. **Using `repeat(3, 1fr)` for content columns.** Blowout; use `minmax(0, 1fr)`.
3. **Writing `0.5fr 0.5fr` for two halves.** The fr sum is below 1 and free space remains (measured 100/100 with `.25fr`).
4. **Mixing percentages and gaps** and wondering about the horizontal scrollbar (420 vs 400 above).
5. **Thinking `auto-fit` and `auto-fill` differ when the row is full.** They differ only when there are fewer items than tracks.
6. **Forgetting `min(100%, W)`.** `minmax(W, 1fr)` overflows containers narrower than W.
7. **Expecting `justify-content: center` to keep `auto` tracks stretching.** It collapses empty `auto` tracks to 0 (measured).
8. **Using `auto-flow: dense` and ignoring reading order.**
9. **Sizing rows with `height` on items** instead of `grid-auto-rows`. The row follows the item's content-based contribution, and you lose consistency.
10. **Assuming `auto` tracks split space by content size.** They share *extra* space equally (116.66 / 216.67 / 66.67).

---

## 11. Debugging techniques

1. Run `trackAudit($0)`: overflow, leftover space, content wider than its box.
2. In DevTools' grid overlay, enable track size labels to see used sizes.
3. If a column is wider than expected, find the item whose min-content is large (long word, image, `<pre>`, table) and test with `min-width: 0` on it.
4. If tracks are 0, check for `auto-fit` collapse or an empty `auto` track under a non-default `justify-content`.
5. If a card grid overflows on phones, look for `minmax(<fixed>, …)` without `min(100%, …)`.
6. If the row is taller than you want, check `grid-auto-rows`, then `align-content: stretch` on an `auto`-row grid with extra height (rows stretch to fill; measured 100/100).
7. Compare computed `gridTemplateColumns` (used sizes) with what you wrote.

---

## 12. Best practices

- Prefer `minmax(0, 1fr)` over `1fr` for any column that may contain unbounded content.
- Put `min(100%, W)` inside `minmax()` for responsive card grids.
- Use `gap` for gutters and fr/minmax for widths; avoid percentage tracks with gaps.
- Set `grid-auto-rows` explicitly for implicit rows; use `minmax(min, auto)` instead of fixed heights.
- Reach for `auto-fit` when few items should grow, `auto-fill` when the grid rhythm should stay constant.
- Keep `dense` for decorative collections; avoid it for content with a reading order, or add `reading-flow` knowing its support limits.
- Verify with `trackAudit()` at 320px width before shipping.

---

## 13. Exercises

Predict first, then check. All answers were measured in Chrome 153.

**E1.** `grid-template-columns: .25fr .25fr` in a 400px container. Track widths?
<details markdown="1"><summary>Answer</summary>100 / 100. The fr sum is 0.5, so only half of the leftover space is used.</details>

**E2.** 300px container, `1fr 1fr`, the first item holds a 400px-wide box. Track widths and `scrollWidth`? Then with `minmax(0, 1fr) minmax(0, 1fr)`?
<details markdown="1"><summary>Answer</summary>400 / 0 and `scrollWidth` 400. With `minmax(0, 1fr)`: 150 / 150 (the box still overflows its track).</details>

**E3.** 300px container, `1fr 1fr`, children 50px and 250px wide. Track widths?
<details markdown="1"><summary>Answer</summary>50 / 250.</details>

**E4.** Three items each holding three 30px floats, width 400, columns `min-content max-content auto`. Widths?
<details markdown="1"><summary>Answer</summary>30 / 90 / 280.</details>

**E5.** 400px container, two items. Computed template for `repeat(auto-fill, minmax(100px, 1fr))` and for `auto-fit`?
<details markdown="1"><summary>Answer</summary>`100px 100px 100px 100px` vs `200px 200px 0px 0px`.</details>

**E6.** `repeat(auto-fill, minmax(100px, 1fr))`, six items, container width 399 then 400. Columns and widths?
<details markdown="1"><summary>Answer</summary>399: three columns of 133. 400: four columns of 100.</details>

**E7.** A 150px container with `repeat(auto-fill, minmax(200px, 1fr))` then with `minmax(min(100%, 200px), 1fr)`. Track width and `scrollWidth`?
<details markdown="1"><summary>Answer</summary>200 and 200 (overflow). Then 150 and 150 (fits).</details>

**E8.** Two 100px columns in 400px with `justify-content: space-evenly`; and columns `100px auto` with `justify-content: center`. Positions and the auto track's width?
<details markdown="1"><summary>Answer</summary>x ≈ 66.7 and 233.3. In the second case the auto track is 0 and the first track is at x = 150.</details>

**E9.** 3 × 100px columns, 20px rows, items `span 2`, `span 2`, plain. Position of the third item sparse vs `dense`?
<details markdown="1"><summary>Answer</summary>Sparse (200, 20); dense (200, 0).</details>

**E10.** `grid-template-rows: repeat(2, 20px); grid-auto-flow: column; grid-auto-columns: 50px`, five items. x positions? Then a 200px-tall container with two empty `auto` rows: heights by default and with `align-content: start`?
<details markdown="1"><summary>Answer</summary>x = 0, 0, 50, 50, 100. Rows: 100 / 100 by default (stretch). With `start`, the rows shrink to their content (10 / 10 for items with a 10px minimum height).</details>

---

## 14. Active recall (without looking)

1. Write `1fr` in `minmax()` form. Why does it matter?
2. What are the floor and ceiling of `auto`, `min-content`, `max-content`, `fit-content(L)`?
3. How do `auto` tracks share leftover space?
4. What does `justify-content: center` do to an empty `auto` track?
5. What is the difference between `auto-fill` and `auto-fit`?
6. Write the responsive card grid and say what each of `auto-fit`, `minmax`, `min(100%, W)` is for.
7. What does `.25fr .25fr` do?
8. Sparse vs `dense` with spans: what happens to holes?
9. Which property moves tracks and which moves items inside areas?

---

## 15. Interview preparation

1. **Why does my `1fr 1fr 1fr` grid overflow?** `1fr` has an automatic minimum (content). A long word, image or `<pre>` sets a floor larger than the share. Use `minmax(0, 1fr)` or `min-width: 0` on the item.
2. **`auto-fill` vs `auto-fit`?** Both create as many tracks as fit. `auto-fill` keeps empty tracks; `auto-fit` collapses empty ones to 0 so `fr` tracks grow.
3. **Write a responsive card grid without media queries.** `repeat(auto-fit, minmax(min(100%, 16rem), 1fr))`; explain `min()` as the small-screen guard.
4. **How does grid size an `auto` track?** From content min/max contributions; leftover space is shared equally among `auto` tracks if `justify-content`/`align-content` is `normal`/`stretch`.
5. **When would you pick `auto-fill`?** When the number of columns should stay constant regardless of the item count, for example alignment with other grids.
6. **How do you give implicit rows a minimum height without clipping?** `grid-auto-rows: minmax(min, auto)`.
7. **Grid vs flex wrap for galleries?** Grid aligns columns across rows; flex wrap sizes each line independently.
8. **What is the downside of `dense`?** It reorders visually; Tab and screen reader order stay in DOM order.

---

## 16. Key takeaways

- Every track has a **floor and a ceiling**; the algorithm fills between them.
- `1fr` = `minmax(auto, 1fr)`; **`minmax(0, 1fr)` is the safe column**.
- `auto` tracks share extra space **equally**; non-default content distribution stops that.
- `fr` sums below 1 leave free space; percentages plus gaps overflow.
- `auto-fill` keeps empty tracks, `auto-fit` collapses them.
- The card grid is `repeat(auto-fit, minmax(min(100%, W), 1fr))`.
- `grid-auto-rows: minmax(min, auto)` gives minimum heights that grow.
- `justify-content`/`align-content` move **tracks**; `justify-items`/`align-items` move **items**.
- `dense` fills holes but changes visual order.
- Use `trackAudit()` to find overflowing or leftover space.

---

## 17. References

- MDN: [`grid-template-columns`](https://developer.mozilla.org/en-US/docs/Web/CSS/grid-template-columns), [`minmax()`](https://developer.mozilla.org/en-US/docs/Web/CSS/minmax), [`repeat()`](https://developer.mozilla.org/en-US/docs/Web/CSS/repeat), [`fit-content()`](https://developer.mozilla.org/en-US/docs/Web/CSS/fit-content_function), [`grid-auto-flow`](https://developer.mozilla.org/en-US/docs/Web/CSS/grid-auto-flow), [Grid layout and auto-placement](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Auto-placement_in_grid_layout), [Realizing common layouts using grid](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Realizing_common_layouts_using_grid_layout).
- Specification: [CSS Grid Layout Module Level 1 — Grid Sizing](https://www.w3.org/TR/css-grid-1/#layout-algorithm).
- Baseline status: [web-features explorer: grid](https://web-platform-dx.github.io/web-features-explorer/features/grid).

*Say `next` for Lesson 27 — Grid III: Areas, Alignment, Nesting and Subgrid.*
