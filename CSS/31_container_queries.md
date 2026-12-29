---
layout: default
title: "Lesson 31 — Container Queries and Adaptive Components"
---
# Lesson 31 — Container Queries and Adaptive Components

> Module 10 — Responsive design · Lesson 3 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 30 — Fluid Layouts and Responsive Images](30_fluid_layout_and_images.md) · Next: Lesson 32 — Architecture Methodologies *(say `next`)*

**Prerequisites:** [Lesson 29](29_media_queries.md) (media queries: what they ask), [Lesson 30](30_fluid_layout_and_images.md) (fluid sizing), [Lesson 12](12_flow_and_formatting_contexts.md) (formatting contexts and margin collapsing), [Lesson 26](26_grid_sizing_autoplacement.md) (`auto-fit` grids: a container shapes its children).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright and `getComputedStyle()`/`getBoundingClientRect()`. The playground in section 7 is one page with a **self-checking console script**: it passes 14/14, and I verified that seven deliberate edits (a changed width threshold, a changed `em` threshold, a changed style-query value, a changed range, a changed unit multiplier, a changed slot threshold, and removing `container-type`) each make the matching check fail. Only Chrome was measured; support for other browsers comes from the sources cited, and anything I did not measure is labelled spec-based or unmeasured.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L29)* What does a media query ask about, and how much specificity does `@media` add?
2. *(L29)* `html { font-size: 20px }`, viewport 700px, `@media (min-width: 40em)`: true or false?
3. *(L30)* Why does `sizes="100vw"` on a 300px image fetch the 1600w file?
4. *(L12)* Does a block's child margin collapse through a parent with `overflow: auto`? Why?
5. *(L26)* In which situation is `auto-fit` better than a card component with its own breakpoints?
6. *(L30)* Write a fluid wrapper that has a 1rem gutter and a 60rem maximum.

(Answers: 1. the viewport/device/user environment; **none** (order decides ties) · 2. true; the breakpoint is 640px because queries use the initial 16px · 3. `sizes` is a promise the browser believes before layout · 4. no; `overflow` other than `visible` creates a block formatting context, which stops collapsing with children · 5. when the only adaptation is "how many columns fit"; a component needs its own query when its *internal* layout changes · 6. `width: min(100% - 2rem, 60rem); margin-inline: auto`.)

---

## 1. Learning objectives

After this lesson you can:

1. Explain what problem container queries solve that media queries cannot, using the "same card, two places" example.
2. Establish a query container with `container-type` (`inline-size`, `size`) and name it with `container-name` or the `container` shorthand.
3. Write size queries (`@container (width >= 400px)`) and predict boundaries, nesting, naming and the rule that a container never matches its own query.
4. Use container query units (`cqw`, `cqi`, `cqb`, `cqmin`, `cqmax`) and predict their fallback when there is no container.
5. Predict the side effects of containment: collapsed intrinsic width, independent margins, no query container on inline boxes.
6. Write style queries on custom properties and know their support and limits.
7. State the support status of scroll-state queries and decide whether they are usable.
8. Choose between media queries, container queries, and intrinsic layout for a given component.
9. Audit a page with `cqReport()`.

---

## 2. Context and motivation

L29 ended with a limitation: a media query asks about the **viewport**, but a component does not live in the viewport. A "product card" may sit in a full-width list, a 300px sidebar, a modal and a three-column grid, and the viewport is the same in all of them. Before container queries you had three bad options: breakpoints per placement (the component knows about its context), JavaScript with `ResizeObserver`, or a layout so intrinsic that the component never needed a switch.

A container query inverts the question: **the component asks about the space it was given**. The component then works anywhere, which is what a design-system component should do. For a senior engineer in Angular or React this is the first CSS feature that matches the component model: the component's CSS carries its own responsive behaviour and does not depend on the page that renders it.

Support differs by query type, so the status is part of the lesson: size queries are Baseline Widely available; style queries on custom properties became Baseline Newly available in May 2026; scroll-state queries are not in Baseline (section 4.8).

---

## 3. Conceptual explanation (mental model)

**Mental model: a media query is a question to the room; a container query is a question to the parent box.**

- A **query container** is an ancestor that *volunteers* to be measured. You opt in with `container-type`.
- A `@container` rule styles **descendants** of the container, never the container itself (measured). The component that asks and the box that answers are different elements.
- The browser picks the **nearest** ancestor that qualifies (or the nearest with a given name).
- Size containment is the price: to answer "how wide are you?" without a circular dependency, the container's size cannot depend on its content in the queried dimension. That is why a container can collapse to zero width in shrink-to-fit contexts (measured, section 4.6).

Two sentences to remember:

1. **Container queries ask about the box the component was given, not the screen.**
2. **To query a box, the box must not depend on its content in that axis.**

The mechanism behind (2) is CSS containment; I measured its visible effects (section 4.6), not the spec text.

---

## 4. Technical explanation

### 4.1 Establishing a container

```css
.card-slot { container-type: inline-size; }            /* query the inline size */
.card-slot { container: card / inline-size; }          /* shorthand: name / type */
.card-slot { container-name: card; container-type: inline-size; }
```

| `container-type` | Queryable | Consequence |
|---|---|---|
| `normal` (initial) | style queries only | not a size container |
| `inline-size` | inline dimension (width in horizontal writing) | inline size cannot depend on content |
| `size` | both dimensions | **both** sizes cannot depend on content; needs an explicit height |

Prefer `inline-size`. Measured: a `container-type: size` block with a 100px child was **0px high**; an `inline-size` one was 100px.

### 4.2 Writing size queries

```css
@container (width >= 400px) { .card { flex-direction: row; } }
@container card (min-width: 400px) { … }   /* only containers named "card" */
```

Both the range and the legacy syntax work. Measured at container widths 399/400/401: range → false/true/true; `min-width: 400px` → false/true/true. (Features other than `width`, such as `height`, `inline-size`, `block-size`, `aspect-ratio` and `orientation`, are in the spec and **not measured here**.)

**The container is never styled by its own query.** With `.c { container-type: inline-size; background: red }` and `@container (width >= 400px) { .c { background: blue } .k { background: blue } }`, a 500px `.c` stayed red and its child `.k` turned blue. Wrap: component root inside, container outside.

**No container ancestor, no match.** `@container (width >= 1px)` on an element with no container ancestor stayed unmatched.

### 4.3 Choosing the container: nearest, named, skipping

Measured with `.a` (600px) containing `.b` (300px), both containers:

| Query | Matches for a descendant of `.b`? |
|---|---|
| unnamed `(width >= 500px)` | **no** (nearest container is `.b`, 300px) |
| named `outer (width >= 500px)` | **yes** (600px) |
| named `inner (width >= 500px)` | no (300px) |

An ancestor that is **not** a container is skipped: with a 600px container, a plain 300px `div`, then the element, the query (`>= 500px`) matched. Names are how you reach past a nearer container: give every component container a name.

### 4.4 Units that use the container

`cqw` / `cqh` are 1% of the container's width / height; `cqi` / `cqb` are the inline / block versions; `cqmin` / `cqmax` the smaller / larger of `cqi`, `cqb`. Measured with a 500 × 300 container (`10×` the unit):

| Container | `cqw` | `cqh` | `cqi` | `cqmin` | `cqmax` |
|---|---|---|---|---|---|
| `inline-size`, 500 × 300 | 50 | **70** | 50 | 50 | **70** |
| `size`, 500 × 300 | 50 | 30 | 50 | 30 | 50 |
| none (viewport 1000 × 700) | 100 | 70 | 100 | – | – |

Reading the first row: an `inline-size` container has no queryable height, so `cqh`/`cqb` fall back to a **viewport-based length** (70 = 10% of the 700px viewport height; the spec says the small viewport unit, which I cannot distinguish from this desktop window). With **no container** at all, `cqw`/`cqi` equal `vw`-based values (100 at a 1000px viewport), so a component using `cqi` degrades to viewport units instead of breaking.

**Nesting and self.** A `cqw` uses the **nearest** container (10cqw inside a 300px container inside a 600px one = 30). A container's *own* `cqw` refers to its **ancestor** container: an element with `container-type: inline-size; width: 50cqw` in a 600px container was 300px.

Use: `font-size: clamp(1rem, 4cqi, 1.6rem)` is 16px in a 300px container and 24px in a 600px one (measured in the playground); `padding: 3cqi`.

### 4.5 Relative units inside the condition

In a media query `em` is the initial 16px (L29). In a container query it is the **container's** font size. Measured: container font 20px, `(min-width: 20em)`: 330px → false, 400px → true (threshold 400px). At font 16px the threshold was 320px (true at 320). So a container query scales with the component's text, a media query does not.

### 4.6 What containment does to the box

| Observation | Measured |
|---|---|
| Flex item with `container-type: inline-size` | width **0** (an ordinary sibling with the same text: 108.5) |
| `inline-block`, `float`, `auto` grid column with the container | width **0** |
| `container-type: size` block | height **0** unless explicit |
| Child `margin-top: 30px` inside a parent with `margin-top: 20px` | with the container: parent top 20, child top 50, so the child is **30** below the parent's top (no collapse); without it both sit at 30 (the margins collapse into one 30px margin) |
| Absolute / fixed child with no `position` on the container | positioned against the page, not the container (offsets 0, 0 although the container had a 50px margin) |
| `display: inline` with `container-type: inline-size` | computed value is set, but a query **never matches** |
| `display: contents` with the container | query does not match |

So: give the container an explicit or stretched inline size (`width: 100%`, a `1fr` track, `flex: 1`, a block-level box). A zero-width container is the most common reason a query "does nothing"; `cqReport()` flags it. The absolute/fixed result is a statement about Chrome 153 (the spec text on layout containment has changed over time; I measured the behaviour, not the text).

### 4.7 Style queries

```css
.theme { --density: compact; }
@container style(--density: compact) { .item { padding: .25rem; } }
```

Measured: matched for a descendant (blue), did **not** match the element that sets the custom property, and the nearest ancestor's value wins (an inner `--v: wide` overrode an outer `compact`). `style(--on)` (boolean form) and `style(--n > 5)` with `--n: 7` both matched. No `container-type` is needed: **every element is a style container by default** (spec; a query from a `:root` custom property matched in my test).

**Not everything is queryable:** `style(display: grid)` on a grid parent did **not** match in Chrome 153; treat style queries as custom-property queries. Other browsers were not tested here for this.

Support (reported): style queries on custom properties are Baseline Newly available since 2026-05-19, with Chrome 111, Edge 111, Firefox 151 and Safari 18 as the first versions. The range form `style(--n > 5)` worked in Chrome 153 but I did not find per-browser support for the range form, so treat it as **Chrome-measured only**.

### 4.8 Scroll-state queries

```css
.header { position: sticky; top: 0; container-type: scroll-state; }
@container scroll-state(stuck: top) { .header__inner { box-shadow: … } }
```

Measured in Chrome 153: a sticky container's `scroll-state(stuck: top)` was false at rest and true after scrolling 300px; a scroll container's `scroll-state(scrollable: top)` was false at the top and true after scrolling 100px. Support (reported): the web-features explorer lists the feature as **Limited availability**; caniuse shows Edge 133+ supported while Firefox is not supported through the versions listed and Safari on iOS is marked unsupported. Use it as progressive enhancement only (a sticky header without the shadow must still look correct).

### 4.9 Media query or container query?

| Question | Use |
|---|---|
| Does the **page layout** change (nav collapses, sidebar appears)? | media query |
| Does a **component's own layout** change with the space it gets? | container query |
| Does the user have a preference (`prefers-*`, `hover`)? | media query (only media queries ask the user/device) |
| Does the arrangement only change the *number of columns*? | intrinsic `auto-fit` grid (L26), no query |
| Does a component change with a **variant** set by a parent (density, theme)? | style query or a class/attribute |

They compose: the page shell uses media queries to decide how wide the slot is; the component uses a container query to adapt to that slot.

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Boundaries at 399/400/401; range and `min-width` | Standard | measured |
| Container never matches itself; descendant does | Standard | measured |
| Nearest / named / skipped non-container | Standard | measured |
| `cq*` units and fallbacks | Standard / Implementation | measured; the exact fallback unit (small vs large viewport) not distinguished |
| `em` in `@container` = container font size | Standard | measured |
| Zero width in shrink-to-fit contexts; `size` height 0 | Standard (containment) | measured |
| No margin collapse through the container | Standard (independent formatting context) | measured |
| No absolute/fixed containing block from `container-type` | **Implementation behaviour** | Chrome 153 only |
| Inline box / `display: contents` cannot be a container | Standard / Implementation | measured in Chrome |
| Style queries: descendants only, nearest value wins, custom properties | Standard | measured |
| `style(display: grid)` does not match | **Implementation behaviour** | Chrome 153 only |
| `style(--n > 5)` range form | **Implementation behaviour** | Chrome 153 only |
| Scroll-state `stuck` and `scrollable` | **Implementation behaviour** | Chrome 153 only; support is limited |
| Size container queries Baseline Widely available since 2025-08-14 (Newly available February 2023) | Reported | web-features explorer and web.dev, fetched today |
| Style queries Baseline Newly available since 2026-05-19; versions | Reported | web-features explorer and web.dev digest, fetched today |
| Scroll-state queries: limited availability; Chrome/Edge 133+ | Reported | web-features explorer and caniuse, fetched today |
| `height`/`aspect-ratio`/`orientation` container features | **Spec statement, not measured** | |
| Every element is a style container by default | Spec statement | W3C CSS Conditional 5 text, partly confirmed by the `:root` test |
| Content-based queries are impossible to avoid cycles | **Spec rationale, not measured** | |
| Component-library structure advice | **Engineering judgment** | |

---

## 5. Syntax and examples

**Card that adapts to its slot**

```css
.slot { container: card / inline-size; }
.card { display: grid; gap: .75rem; }
@container card (width >= 480px) {
  .card { grid-template-columns: 10rem 1fr; }
}
.card__title { font-size: clamp(1rem, 4cqi, 1.5rem); }
```

**Container wrapper with a named, stretched container**

```css
.card-list > li { container: card / inline-size; }   /* li is a block/grid/flex item with a defined width */
```

**Tokens and variants with style queries**

```css
.panel { --density: compact; }
@container style(--density: compact) { .row { padding-block: .25rem; } }
```

**Combined (size and style, measured to match)**

```css
@container (width >= 30rem) and style(--layout: split) { … }
```

**Sticky header enhancement (progressive)**

```css
.site-header { position: sticky; top: 0; container-type: scroll-state; }
@container scroll-state(stuck: top) { .site-header__bar { box-shadow: 0 1px 0 #0003; } }
```

---

## 6. Step-by-step behavior: what the browser does

1. Style resolution finds the element and the `@container` rules whose selectors match.
2. For each rule it finds the **query container**: the nearest ancestor (excluding the element itself) with a qualifying `container-type` and, if the rule names one, that name.
3. It evaluates the condition against the container's current size (or style, or scroll state).
4. If the container's size changed, affected descendants are re-styled: **layout of the container first, then style of descendants, then their layout**. Because the container's size does not depend on the descendants (containment), there is no cycle.
5. If the container is too small/large for a rule, nothing is applied; the base styles are the fallback.

(The ordering in step 4 is the spec's model; I measured only its results.)

---

## 7. Visual demonstration: the playground and the container audit

Save as `container-playground.html` and open it. It shows the same card in a 300px and a 600px slot at one viewport, prints PASS/FAIL per check and `14 / 14` at the end. Run `cqReport()` in the console on this or any page: it lists every query container (type, name, size, flags such as "inline size 0") and every `@container` rule with how many elements it matches and how many of those have **no container ancestor**.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L31 container queries playground</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: ui-monospace, monospace; font-size: 12px; }
  .pass { color: #070; } .fail { color: #b00; font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }

  /* The same card in two places: only the CONTAINER width differs, the viewport is shared. */
  .slot { container: slot / inline-size; outline: 1px solid #357; margin: 0 0 8px; }
  .card { display: flex; flex-direction: column; gap: 4px; padding: 6px; background: #eef; }
  @container slot (width >= 400px) { .card { flex-direction: row; } }
  .demo .card b { font-size: clamp(1rem, 4cqi, 1.6rem); }

  /* Lab rules used by the checks (all inside #lab) */
  #lab .c400 { container-type: inline-size; }
  #lab .i { background: red; } #lab .j { background: red; }
  @container (width >= 400px) { #lab .i { background: blue; } }
  @container (min-width: 400px) { #lab .j { background: blue; } }
  #lab .self { background: red; }
  @container (width >= 400px) { #lab .self { background: blue; } }
  #lab .out { background: red; }
  @container outer (width >= 500px) { #lab .out { background: blue; } }
  #lab .inn { background: red; }
  @container inner (width >= 500px) { #lab .inn { background: blue; } }
  #lab .em { background: red; }
  @container (min-width: 20em) { #lab .em { background: blue; } }
  #lab .sty { background: red; }
  @container style(--v: compact) { #lab .sty { background: blue; } }
  #lab .rng { background: red; }
  @container style(--n > 5) { #lab .rng { background: blue; } }
  #lab .nocont { background: red; }
  @container (width >= 1px) { #lab .nocont { background: blue; } }
  #lab .inl { background: red; }
  @container (width >= 1px) { #lab .inl { background: blue; } }
</style>

<h3>One component, two containers, one viewport (<code>@container slot (width &gt;= 400px)</code>)</h3>
<div class="demo">
  <div class="slot" style="width: 300px"><div class="card" data-k="narrow"><b>Card</b><span>container 300px</span></div></div>
  <div class="slot" style="width: 600px"><div class="card" data-k="wide"><b>Card</b><span>container 600px</span></div></div>
</div>
<div id="lab" style="position: absolute; left: -9999px; top: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const mk = html => { const d = document.createElement('div'); d.innerHTML = html; lab.append(d); return d; };
  const bg = el => getComputedStyle(el).backgroundColor;
  const BLUE = 'rgb(0, 0, 255)', RED = 'rgb(255, 0, 0)';
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok);
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  const w = el => el.getBoundingClientRect().width;

  // 1. Boundary 399 / 400, range and legacy syntax
  const bounds = [399, 400].map(px => { const d = mk(`<div class="c400" style="width:${px}px"><div class="i">x</div><div class="j">x</div></div>`); return [bg(d.querySelector('.i')), bg(d.querySelector('.j'))]; });
  check('1 boundary 399/400 (range and min-width)', bounds[0].join() === [RED, RED].join() && bounds[1].join() === [BLUE, BLUE].join(), bounds.map(b => b.join('|')).join('  '));

  // 2. The container is never styled by its own query; its descendant is
  const d2 = mk(`<div class="c400 self" style="width:500px"><div class="i">x</div></div>`);
  check('2 container itself not matched, descendant matched', bg(d2.firstChild) === RED && bg(d2.querySelector('.i')) === BLUE);

  // 3. No container ancestor -> never matches
  const d3 = mk(`<div class="nocont">x</div>`);
  check('3 no container ancestor: no match', bg(d3.firstChild) === RED);

  // 4. Names: named query picks that ancestor; unnamed picks the nearest container
  const d4 = mk(`<div class="c400" style="container:outer/inline-size;width:600px"><div style="container:inner/inline-size;width:300px"><div class="out">x</div><div class="inn">x</div><div class="i">x</div></div></div>`);
  check('4 outer matches / inner does not / unnamed uses nearest (300 -> no)', bg(d4.querySelector('.out')) === BLUE && bg(d4.querySelector('.inn')) === RED && bg(d4.querySelector('.i')) === RED);

  // 5. A non-container between is skipped
  const d5 = mk(`<div class="c400" style="width:600px"><div style="width:300px"><div class="i">x</div></div></div>`);
  check('5 non-container parent is skipped', bg(d5.querySelector('.i')) === BLUE);

  // 6. Container units: cqw of nearest container; a container's own cqw refers to its ancestor
  const d6 = mk(`<div class="c400" style="width:600px"><div class="c400" style="width:300px"><div id="u6" style="width:10cqw"></div></div><div id="o6" class="c400" style="width:50cqw"></div></div>`);
  check('6 10cqw in a 300px container = 30; own 50cqw in a 600px parent = 300', w(d6.querySelector('#u6')) === 30 && w(d6.querySelector('#o6')) === 300, `${w(d6.querySelector('#u6'))} / ${w(d6.querySelector('#o6'))}`);

  // 7. em in a container query is the container's font size
  const em = [330, 400].map(px => { const d = mk(`<div class="c400" style="width:${px}px;font-size:20px"><div class="em">x</div></div>`); return bg(d.querySelector('.em')); });
  check('7 (min-width: 20em) with a 20px container font: 330 no, 400 yes', em[0] === RED && em[1] === BLUE, em.join(' | '));

  // 8. Inline-size containment collapses the intrinsic width of shrink-to-fit boxes
  const d8 = mk(`<div style="display:flex"><div class="c400" id="a8"><p style="margin:0">Some text here</p></div><div id="n8"><p style="margin:0">Some text here</p></div></div>`);
  check('8 flex item with container-type: width 0, normal sibling > 0', w(d8.querySelector('#a8')) === 0 && w(d8.querySelector('#n8')) > 0, `${w(d8.querySelector('#a8'))} / ${w(d8.querySelector('#n8')).toFixed(1)}`);

  // 9. container-type: size also removes the height (needs an explicit one)
  const d9 = mk(`<div id="s9" style="container-type:size;width:300px"><div style="height:100px">c</div></div><div id="i9" class="c400" style="width:300px"><div style="height:100px">c</div></div>`);
  check('9 size container height 0, inline-size container height 100', d9.querySelector('#s9').getBoundingClientRect().height === 0 && d9.querySelector('#i9').getBoundingClientRect().height === 100);

  // 10. Style queries: descendants only, nearest ancestor value wins, range form
  const d10 = mk(`<div style="--v:compact"><div class="sty">x</div><div style="--v:wide"><div class="sty" id="n10">x</div></div></div><div class="sty" id="self10" style="--v:compact"></div><div style="--n:7"><div class="rng">x</div></div>`);
  check('10 style(--v: compact): child yes, inner wide no, self no; style(--n > 5) yes',
    bg(d10.querySelector('.sty')) === BLUE && bg(d10.querySelector('#n10')) === RED && bg(d10.querySelector('#self10')) === RED && bg(d10.querySelector('.rng')) === BLUE);

  // 11. A query container blocks margin collapsing with its child
  const d11 = mk(`<div class="c400" style="margin-top:20px;width:100px"><div id="m11" style="margin-top:30px">x</div></div>`);
  const t11 = d11.querySelector('#m11').getBoundingClientRect().top - d11.firstChild.getBoundingClientRect().top;
  check('11 child margin does not collapse out of the container', t11 === 30, `child offset ${t11}`);

  // 12. An inline box cannot be a query container
  const d12 = mk(`<span class="c400"><b class="inl">x</b></span>`);
  check('12 inline span with container-type: computed inline-size, no query match', getComputedStyle(d12.firstChild).containerType === 'inline-size' && bg(d12.querySelector('.inl')) === RED);

  // 13. Same component, same viewport, different containers -> different layout
  const dirs = [...document.querySelectorAll('.demo .card')].map(c => getComputedStyle(c).flexDirection);
  check('13 same card: 300px slot column, 600px slot row', dirs.join() === 'column,row', dirs.join(' / '));

  // 14. Container units inside the component: 4cqi of 300px = 12 -> clamped to 16px; of 600px = 24
  const fs = [...document.querySelectorAll('.demo .card b')].map(b => parseFloat(getComputedStyle(b).fontSize));
  check('14 clamp(1rem, 4cqi, 1.6rem): 300px -> 16, 600px -> 24', fs.join() === '16,24', fs.join(' / '));

  const n = results.filter(Boolean).length;
  document.getElementById('sum').textContent = `${n} / ${results.length}`;
  console.log(`L31 checks: ${n} / ${results.length}`);

  // Console helper: list query containers and audit @container rules.
  window.cqReport = () => {
    const isC = el => { const t = getComputedStyle(el).containerType; return t && t !== 'normal'; };
    const containers = [...document.querySelectorAll('*')].filter(isC).map(el => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      return { el: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''),
        type: cs.containerType, name: cs.containerName, w: Math.round(r.width), h: Math.round(r.height),
        flags: [r.width === 0 ? 'inline size 0 (shrink-to-fit?)' : '', cs.containerType === 'size' && r.height === 0 ? 'size container with 0 height' : '', cs.display === 'inline' ? 'inline box: cannot be a container' : ''].filter(Boolean).join('; ') || 'ok' };
    });
    console.table(containers);
    const rules = [];
    const walk = list => { for (const r of list) { if (r instanceof CSSContainerRule) rules.push(r); else if (r.cssRules) walk(r.cssRules); } };
    for (const ss of document.styleSheets) { try { walk(ss.cssRules); } catch (e) {} }
    const rows = rules.map(r => {
      const sel = [...r.cssRules].filter(x => x.selectorText).map(x => x.selectorText);
      let matched = 0, orphan = 0;
      for (const s of sel) for (const el of document.querySelectorAll(s)) {
        matched++;
        let p = el.parentElement, ok = false;
        while (p) { if (r.conditionText.startsWith('style(') || (isC(p) && (!r.containerName || getComputedStyle(p).containerName.split(/\s+/).includes(r.containerName)))) { ok = true; break; } p = p.parentElement; }
        if (!ok) orphan++;
      }
      return { query: ((r.containerName ? r.containerName + ' ' : '') + r.containerQuery).slice(0, 50), matchedElements: matched, noContainerAncestor: orphan, flags: orphan ? 'rule can never match for these elements' : (matched ? 'ok' : 'matches no element') };
    });
    console.table(rows); return { containers, rows };
  };
</script>
```

How to use it: open DevTools, resize the window and confirm the two cards keep their layouts (the container does not change). Edit `width: 600px` on a slot to 380px and watch the card flip. Change a threshold to see the matching check fail. Run `cqReport()`: the fourth rule row is flagged "can never match" because it matches an element that is itself the only container in its tree, which is the "container never matches itself" case.

---

## 8. Real-world applications

- **Design-system cards, list rows, stat tiles**: one component, three placements, no placement-specific classes.
- **Dashboards with draggable/resizable widgets**: widget layout follows its tile, not the page.
- **Content in a CMS**: a block does not know whether an editor puts it in a sidebar.
- **Micro-frontends / widgets embedded in other pages**: the host layout is unknown, so media queries are unusable.
- **Angular / React**: put `container-type` on the wrapper your component renders into (host element with `display: block`), and the queries inside the component's styles. In Angular, with view encapsulation, the `:host` is the natural container (judgment, not measured with Angular).
- **Theming/density**: style queries on a custom property replace passing a `compact` prop through five components (judgment).

---

## 9. Alternatives and trade-offs

| Approach | Strength | Cost |
|---|---|---|
| Container query | component-local, works anywhere | needs a wrapper container; containment side effects; slot must have a defined inline size |
| Media query | page-level and user preferences | the component must know the page |
| Intrinsic layout (`auto-fit`, `flex-wrap`, `clamp()`) | no queries at all | cannot change the *structure* of the component |
| `ResizeObserver` + class | works anywhere, arbitrary logic | JS, flash on first render, hydration concerns |
| Variant class/prop | explicit | pushes layout knowledge to the parent |
| Style query | variant from the context | custom properties only; newly available; the container must be an ancestor |

---

## 10. Common mistakes and misconceptions

1. **Querying the container from itself** (`.c` styled by `@container` on `.c`): never matches.
2. **No `container-type`**: no size container at all (in the playground, removing it fails eight of the 14 checks).
3. **A container that collapses to 0 width** (flex item, `inline-block`, `float`, `auto` column).
4. **`container-type: size` without a height.**
5. **Putting the container on an inline element or `display: contents`.**
6. **Unnamed queries hitting the wrong container** when components nest.
7. **Using `em` as if it were the root's** (it is the container's).
8. **Assuming a container is a positioning context** (not in Chrome 153).
9. **Expecting `style(display: grid)` to work.**
10. **Using container queries for user preferences or hover**: only media queries ask about the device and the user.
11. **Relying on scroll-state queries** without a fallback.

---

## 11. Debugging techniques

1. `cqReport()`: containers (type, name, size, flags) and rules (matches, no container ancestor).
2. DevTools Elements: look for a container badge next to the element (judgment: I did not open DevTools in this session).
3. Check the computed `container-type` and `container-name` on the suspected ancestor.
4. If a query never matches: is the element itself the only container? Is the container `display: inline`/`contents`? Is its width 0?
5. Temporarily set `outline` and an explicit `width` on the container to see whether the threshold is the problem.
6. If a nested component picks the wrong container, name the container and the query.
7. `getComputedStyle(el).fontSize` of the container to explain an `em` threshold.

---

## 12. Best practices

- Container on a **wrapper**, query on the **inside**; one name per component (`container: card / inline-size`).
- Use `inline-size` unless you truly need height.
- Give the container a definite inline size from layout (`width: 100%`, grid track, flex-basis).
- Express thresholds in `em`/`rem` or `cqi`-friendly lengths so they scale with the component's text (measured behaviour of `em`).
- Keep page-level decisions in media queries and component decisions in container queries.
- Use `cqi` units for padding and type that scale with the slot, with `clamp()` limits (L30).
- Treat scroll-state queries as progressive enhancement; check support for style-query ranges.
- Provide base styles that work with no query matching.

---

## 13. Exercises

Predict first, then check. E1–E10 were measured in Chrome 153.

**E1.** A 400px container: which of `(width >= 400px)`, `(width > 400px)`, `(min-width: 400px)` match at 399, 400 and 401?
<details markdown="1"><summary>Answer</summary>`>= 400`: false, true, true; `min-width: 400`: false, true, true. (`> 400px` is by definition false at 400; I measured only `>=` and `min-width`.)</details>

**E2.** `.c { container-type: inline-size }` and `@container (width >= 400px) { .c { background: blue } .k { background: blue } }` with a 500px `.c`. Which is blue?
<details markdown="1"><summary>Answer</summary>`.k` only. The container is not styled by its own query.</details>

**E3.** `.a` is a 600px container named `outer`, containing `.b`, a 300px container named `inner`, containing three elements: one in `@container (width >= 500px)`, one in `@container outer (width >= 500px)`, one in `@container inner (width >= 500px)`. Which match?
<details markdown="1"><summary>Answer</summary>Only the `outer` one (the unnamed query uses the nearest container, `.b`, 300px).</details>

**E4.** A 600px container, a plain 300px `div` (not a container), then your element with `@container (width >= 500px)`. Match?
<details markdown="1"><summary>Answer</summary>Yes: the plain `div` is skipped.</details>

**E5.** A 500 × 300 `inline-size` container, then a `size` container of the same size. Widths of `10cqw`, `10cqi`, `10cqmin`, `10cqmax`, and height of `10cqh`, in each (viewport 1000 × 700)?
<details markdown="1"><summary>Answer</summary>`inline-size`: 50, 50, 50, **70**, 70 (the height-based units fall back to the viewport). `size`: 50, 50, 30, 50, 30.</details>

**E6.** `.a` 600px container, `.b` 300px container inside it, `.u` with `width: 10cqw` inside `.b`; and a container `.c` inside `.a` with `width: 50cqw`. Widths?
<details markdown="1"><summary>Answer</summary>`.u` 30; `.c` 300 (its own `cqw` refers to `.a`).</details>

**E7.** Container font-size 20px, `@container (min-width: 20em)`: match at 330px and 400px? And in a media query with `html { font-size: 20px }` and `(min-width: 40em)` at a 700px viewport?
<details markdown="1"><summary>Answer</summary>No, yes (threshold 400px). Media query: true (the breakpoint is 640px; media queries ignore the CSS font size).</details>

**E8.** Width of a flex item with `container-type: inline-size` and one line of text, and of its ordinary sibling with the same text?
<details markdown="1"><summary>Answer</summary>0 and 108.5 (the sibling's width is specific to my font).</details>

**E9.** A child with `margin-top: 30px` inside a parent with `margin-top: 20px`: distance from the parent's top edge to the child's top edge, with and without `container-type` on the parent?
<details markdown="1"><summary>Answer</summary>30 with the container (parent top 20, child top 50: no collapse) and 0 without it (both tops at 30: the margins collapse into one).</details>

**E10.** Style queries: `.p { --v: compact }` with a descendant under `@container style(--v: compact)`; the same but with an inner `--v: wide` wrapper; the element that sets `--v` itself; `style(display: grid)` on a grid parent; `style(--n > 5)` with `--n: 7`?
<details markdown="1"><summary>Answer</summary>Match; no match; no match; no match (Chrome 153); match (Chrome 153).</details>

---

## 14. Active recall (without looking)

1. What does `container-type: inline-size` establish and what does it cost?
2. Why does a container never match its own `@container` rule?
3. How do you reach an outer container from inside a nested one?
4. What do `cqi` and `cqh` fall back to when there is no suitable container?
5. What does `em` mean in a media query and in a container query?
6. Name three situations that collapse a container to zero width.
7. What can style queries query in Chrome 153, and what did not match?
8. What is the support status of size, style and scroll-state queries?
9. When do you pick a media query, a container query or an intrinsic layout?

---

## 15. Interview preparation

1. **What problem do container queries solve?** The component adapts to the space it gets, not the screen size; one component works in sidebar, grid and modal.
2. **How do you set one up?** Container on a wrapper (`container: name / inline-size`), query on the children; the container is not styled by its own query.
3. **Why `inline-size` rather than `size`?** `size` removes the block-size dependency and needs a definite height; `inline-size` is enough for almost every component.
4. **What are the pitfalls?** Zero-width containers (shrink-to-fit), no match on itself, `display: contents`/inline, nested unnamed queries picking the nearest container.
5. **Media vs container queries?** Media for page layout and user preferences; container for components; intrinsic layouts first (L26, L30).
6. **What are container units?** `cqi`/`cqw`… relative to the container; fall back to viewport-based lengths without a container (measured); good with `clamp()`.
7. **Style queries?** Query custom properties of an ancestor; Baseline Newly available (May 2026); only custom properties matched in my Chrome test.
8. **Scroll-state queries?** Style by `stuck`, `snapped`, `scrollable`; limited availability (Chrome/Edge); progressive enhancement.
9. **How do container queries relate to SSR/hydration?** They are pure CSS, so no mismatch (judgment; contrast with `useMediaQuery` in L29).

---

## 16. Key takeaways

- A container query asks the **parent box**; a media query asks the viewport/device/user.
- Opt in with `container-type`; prefer `inline-size`; name containers.
- The container is never matched by its own rule; the nearest qualifying ancestor answers; a plain ancestor is skipped.
- `cq*` units follow the nearest container and fall back to viewport lengths; inside a container query `em` is the container's.
- Containment has costs: zero intrinsic width, no margin collapsing through the container, no inline containers (and no containing block for positioned descendants in Chrome 153).
- Style queries (custom properties) are Baseline Newly available; scroll-state queries are limited.
- Keep page decisions in media queries, component decisions in container queries, and let intrinsic layout do the rest.

---

## 17. References

- MDN: [Container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries), [`@container`](https://developer.mozilla.org/en-US/docs/Web/CSS/@container), [`container-type`](https://developer.mozilla.org/en-US/docs/Web/CSS/container-type), [container query length units](https://developer.mozilla.org/en-US/docs/Web/CSS/length#container_query_length_units), [Using container style queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_size_and_style_queries).
- Specifications: [CSS Conditional Rules Level 5](https://www.w3.org/TR/css-conditional-5/), [CSS Containment Level 3](https://www.w3.org/TR/css-contain-3/).
- Support: [web-features explorer: container queries](https://web-platform-dx.github.io/web-features-explorer/features/container-queries), [container style queries](https://web-platform-dx.github.io/web-features-explorer/features/container-style-queries), [container scroll-state queries](https://web-platform-dx.github.io/web-features-explorer/features/container-scroll-state-queries), [web.dev: May 2026 Baseline digest](https://web.dev/blog/baseline-digest-may-2026), [web.dev: August 2025 Baseline digest](https://web.dev/blog/baseline-digest-aug-2025), [caniuse: scroll-state queries](https://caniuse.com/wf-container-scroll-state-queries).

*Say `next` for Lesson 32 — Architecture Methodologies.*
