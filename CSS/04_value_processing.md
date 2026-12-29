---
layout: default
title: "Lesson 04 — The Value Processing Model"
---
# Lesson 04 — The Value Processing Model

> Module 1 — CSS foundations and mental models · Lesson 4 of 4 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [03 — Specificity, Source Order, `!important` and Layers](03_specificity_and_importance.md) · Next: Review R01 — Foundations *(say `next`)*

**Prerequisites:** [Lesson 02](02_cascade_and_inheritance.md) (cascade, defaulting, inheritance) and [Lesson 03](03_specificity_and_importance.md) (importance, layers). This lesson finishes the story: *after* the cascade picks a winner, what happens to the value until pixels are drawn?

---

## 0. Warm-up retrieval (from Lessons 01–03, answer before reading on)

1. Name the three style-sheet origins.
2. What is "defaulting", and what are its two outcomes?
3. Which value does a child inherit: declared, specified, or computed?
4. Specificity of `:is(#a, .b) p`? Of `:where(#a) p`?
5. For *important* declarations, which layer wins: the first or the last?

(Answers: UA / user / author · when nothing wins: inherit parent's computed value, or initial · computed · `(1,0,1)` and `(0,0,1)` · the first.)

---

## 1. Learning objectives

After this lesson you can:

1. Name and explain the six value stages: **declared → cascaded → specified → computed → used → actual**, and say which pipeline stage performs each.
2. Predict the *computed* value of a property (including `em`, `rem`, `%`, `calc()`, keywords, `border-width` with `border-style: none`, `url()`).
3. Explain why `getComputedStyle()` returns **resolved values** and when that equals the *used* value (layout-dependent properties) versus the *computed* value.
4. Explain why relative units like `em` can compound through inheritance and why `line-height` numbers don't.
5. Use `initial`, `inherit`, `unset`, `revert`, `revert-layer` and `all` correctly, including what each does in each origin/layer.
6. Explain "invalid at computed-value time" for `var()` and predict its result.
7. Use this model to debug "I wrote X but the browser used Y."

---

## 2. Context and motivation

When you write `width: 50%` or `font-size: 1.25em`, there is no pixel value yet. The browser can't know it until it knows the parent's size, the parent's font size, the viewport and the user's settings. CSS therefore processes a value in **stages**, resolving what can be resolved as early as possible and deferring the rest to the point where the information exists.

Why does the spec define six named stages? Because behavior differs by stage:

- *Inheritance* passes the **computed** value; so `em` becomes a fixed length *before* children see it.
- *Transitions and animations* interpolate **computed** values.
- *JavaScript* (`getComputedStyle`) reads **resolved** values, which are sometimes computed and sometimes used.
- *Layout* produces **used** values (a percentage becomes pixels only now).
- *Rendering* hardware can't draw fractional pixels or unavailable fonts, producing **actual** values.

Everyday bugs trace back to confusing the stages: a nested list whose text shrinks with every level (`em` compounding), `line-height` that's too tight in children (percentage inherited as a length), a transition that doesn't animate (`auto` can't interpolate), JS that reads `"auto"` instead of pixels (display none), or a width that "isn't what I wrote" (`box-sizing`).

---

## 3. Conceptual explanation (mental model)

Picture a value moving down an assembly line:

```
   WRITTEN        WINNER       WITH DEFAULTS    "ABSOLUTISED"      AFTER LAYOUT      AFTER DEVICE
 ┌──────────┐   ┌──────────┐   ┌───────────┐   ┌────────────┐   ┌─────────────┐   ┌─────────────┐
 │ DECLARED │──►│ CASCADED │──►│ SPECIFIED │──►│  COMPUTED  │──►│    USED     │──►│   ACTUAL    │
 └──────────┘   └──────────┘   └───────────┘   └────────────┘   └─────────────┘   └─────────────┘
   every           the          or inherit/      em→px, rem→px,   % → px, auto →    rounded to device
 candidate       cascade's      initial if       keywords →        real size,        pixels, fallback
 declaration      winner         none won        absolute values   flex/grid sizes   font substitution
   (L01–L03)       (L02)          (L02)           STYLE STAGE      LAYOUT STAGE      PAINT/RASTER
```

Key mental shifts:

- **"Computed" is not "final".** It means "resolved as far as possible *without doing layout*." Percentages and `auto` generally stay as they are.
- **Inheritance happens at the computed stage.** Children inherit the *computed* value, so absolute lengths (px) flow down, not `em` expressions.
- **"Used" is the layout answer.** The size and position of a box.
- **"Actual" is the device answer.** Pixel snapping, font fallback, minimum font-size settings.

---

## 4. Technical explanation

### 4.1 The six stages, precisely

| Stage | Definition | Produced by | Example for `width: 50%` on a 400px-wide container |
|---|---|---|---|
| **Declared** | Every declaration that applies to the element (one property can have many). | Parse + selector matching | `50%` (from `.a`), `100%` (from `.b`) … |
| **Cascaded** | The single winner of the cascade, or none. | Cascade (L02–L03) | `50%` |
| **Specified** | Cascaded value if any; otherwise the default (inherit or initial). `inherit/initial/unset/revert…` keywords are resolved here. | Defaulting | `50%` |
| **Computed** | The specified value resolved as far as possible **without layout**: relative units → absolute, relative keywords → numbers/lengths, URLs → absolute, inheritance applied; percentages that depend on layout stay. | Style calculation | `50%` (still a percentage) |
| **Used** | The computed value with remaining layout dependencies resolved: percentages, `auto`, flex/grid sizing. | Layout | `200px` |
| **Actual** | The used value adjusted for the environment: rounding to device pixels, font fallback, minimum font size, color gamut. | Paint/raster | `200px` (or e.g. `200.5px` → snapped for painting) |

### 4.2 What "computing" does (the rules you must know)

| Specified | Computed | Notes |
|---|---|---|
| `font-size: 1.25em` | parent's computed font-size × 1.25 (px) | For `font-size` only, `em` is relative to the **parent's** font-size |
| `padding: 1em` | element's **own** computed `font-size` × 1 (px) | For every other property, `em` uses the element's own font-size |
| `margin: 2rem` | root element's computed `font-size` × 2 (px) | `rem` is relative to `:root` computed font-size |
| `width: 10vw` | viewport width ÷ 10 (px) | Viewport length is known without layout |
| `width: 50%` | `50%` | Stays percentage |
| `width: calc(2em + 10px)` | single length, e.g. `42px` | If it contains no percentage |
| `width: calc(50% + 10px)` | stays a `calc()` (percentage part unresolved) | Used value computed at layout |
| `width: auto`, `margin: auto` | `auto` | Used value determined by layout |
| `font-weight: bolder` | number relative to parent's computed weight (e.g. `700`) | Relative keyword → absolute |
| `font-size: larger / smaller` | relative to parent's font-size | |
| `border-width: medium` | an absolute length (typically `3px`) | Keyword → length |
| `border: 5px none red` | `border-top-width: 0px` (and the other sides) | **Computed border-width is `0` when border-style is `none`/`hidden`** |
| `background: url(img.png)` | the **absolute URL** | URLs are resolved against the stylesheet's base |
| `color: red` | `rgb(255, 0, 0)` | Color keywords/hex/hsl → a canonical color form |
| `line-height: 1.5` | `1.5` (number) | Stays a number so children recompute |
| `line-height: 150%` | length (e.g. `30px`) | Percent resolved against own font-size, then inherited as a length |
| `line-height: normal` | `normal` | |
| `display: inline` on a floated or absolutely-positioned element | `block` | **Blockification**: the *computed* `display` changes |
| `all: unset`, `inherit`, etc. | replaced by the resulting value | |

Notes:

- *Which pseudo-stage handles `var()`?* `var()` is substituted during computation, and the result is then parsed and computed like any other value (4.6).
- *Transitions/animations* interpolate **computed values**, so `height: auto → 100px` can't animate (no computed numeric value for `auto`); the newer `interpolate-size`/`calc-size()` features address this (Lesson 38/44, with support caveats).
- *Percent* values resolve at layout against different references depending on the property (containing block width, height, own font-size...). Details in Lesson 41.

### 4.3 Used values: what layout adds

Layout resolves:

- `width/height: auto`: block-level boxes fill the containing block's width; height from content.
- Percentages for `width`, `padding`, `margin`, `top/left`, etc.
- `margin: auto` centering → actual pixel margins.
- Flex and grid sizing (`flex`, `fr`, `minmax()`).
- `min-width`/`max-width` clamping (e.g. `max-width: 600px` caps a `width: 100%` result).
- `box-sizing` effects (what number the used `width` refers to).

Example: container 1000px; child `width: 800px; margin: 0 auto`. Computed: `margin-left: auto`. Used: `100px`. `getComputedStyle(child).marginLeft` → `"100px"`. (See 4.5.)

### 4.4 Actual values

The environment may force adjustments:

- **Device pixel rounding:** layout can be fractional (LayoutUnit, typically 1/64 px in Blink and similar subpixel units in other engines), but painting snaps edges for crisp rendering. Borders are commonly snapped to whole device pixels: a `0.5px` border on a 1x display may be rounded to `1px` or `0` depending on engine behavior (verify in your target browsers).
- **Font substitution:** if the first family isn't available, the actual font is the next one.
- **Minimum font size / text zoom** user settings.
- **Color gamut:** a color outside the display gamut is mapped (Lesson 10).

Rarely visible in JS: `getComputedStyle` does **not** expose "actual values" in general.

### 4.5 Resolved values (what `getComputedStyle()` returns)

CSSOM defines a **resolved value** per property:

- For most properties: the **computed value** (serialized).
- For **layout-dependent properties** (`width`, `height`, `margin-*`, `padding-*`, `top/right/bottom/left`, `inset-*`, `line-height` in practice, and a few more), when the element has a layout box (i.e. it is rendered), the resolved value is the **used value**. If the element isn't rendered (`display: none`) it falls back to the computed value.
- `visibility` is a special case (resolved value = used value in some cases).

```js
const el = $0;
getComputedStyle(el).width;       // "200px"  used (box is rendered)
getComputedStyle(el).fontSize;    // "20px"   computed (already absolute)
el.hidden = true;                 // display: none
getComputedStyle(el).width;       // "50%" or "auto" → computed value; no layout
```

This explains a frequent confusion: "DevTools shows `auto` in Styles but `412px` in Computed." Styles shows declarations; Computed shows resolved values.

### 4.6 `var()` and "invalid at computed-value time"

`var()` substitution occurs at computed-value time: the declaration is **valid at parse time** if its *syntax* could be valid (the parser doesn't know the variable's value). After substitution:

- If the resulting value is **valid** for the property, it's used.
- If **invalid**, the property is *invalid at computed-value time (IACVT)* and takes its **unset** behavior: inherited property → inherits; non-inherited → initial. It does **not** fall back to an earlier declaration from the cascade (the cascade already chose this declaration).
- A fallback inside `var(--x, fallback)` handles only a *missing* variable (a "guaranteed-invalid value"), not a present but wrong-type variable.

```css
:root { --pad: banana; }
.box { padding: 10px; }           /* declared earlier, same specificity */
.box { padding: var(--pad); }     /* wins the cascade → IACVT → padding: unset → initial (0, plus UA) */
```
Result: padding is `0`, **not** `10px`. Typed registered custom properties (`@property`, Lesson 35) let invalid values be caught earlier.

### 4.7 CSS-wide keywords in depth

Every property accepts these five. They are resolved at the **specified** stage.

| Keyword | Result |
|---|---|
| `initial` | The property's **initial value as defined by its specification** (not the UA stylesheet) |
| `inherit` | The **parent's computed value** (for the root element: the initial value) |
| `unset` | `inherit` if the property is inherited, otherwise `initial` |
| `revert` | Roll back to the value the cascade would give from the **previous origin**: in the author origin: user (if any), else UA; in the user origin: UA; in the UA origin: acts as `unset`. If the lower origin has no declaration for the property, you get `unset` behavior |
| `revert-layer` | Roll back to the value from the **previous cascade layer** (within the same origin). If the declaration is in the first layer or unlayered styles with no layers below, it falls through like `revert` |

Examples with `<div>`:

| Declaration | Resulting `display` | Why |
|---|---|---|
| `display: initial` | `inline` | The spec's initial value |
| `display: revert` | `block` | The UA stylesheet declares `div { display: block }` |
| `display: unset` | `inline` | `display` isn't inherited → initial |
| `display: inherit` | parent's display | |

And for `color`:

| Declaration on `<p>` | Resulting `color` | Why |
|---|---|---|
| `color: initial` | the spec's initial (`CanvasText`, a system color; typically black in light schemes, light in dark schemes) | Not necessarily black |
| `color: revert` | the UA's declaration for `p`'s color if any; otherwise `unset` → inherited | The UA doesn't declare `p { color }`, so effectively inherit |
| `color: unset` | inherited | |

`all` applies a CSS-wide keyword to every property (except `direction`, `unicode-bidi`, custom properties): `all: revert` strips author styles from a subtree, a standard technique for isolating embedded content (use sparingly; it also reverts things you do want, such as `display` on custom elements).

### 4.8 `revert-layer` example

```css
@layer base, theme, state;
@layer base  { .btn { background: #2563eb; } }
@layer theme { .btn { background: #7c3aed; } }
@layer state { .btn.plain { background: revert-layer; } }
```
For `<button class="btn plain">`: `state` wins the cascade, but its value says "roll back one layer", so the result is the **theme** layer's `#7c3aed`, not base. Useful for "undo this layer's override" without hard-coding the underlying value.

---

## 5. Syntax and examples

### Example A: `em` compounding in a nested menu

```css
.menu    { font-size: 1.2em; }
.menu ul { font-size: 1.2em; }       /* each nested ul multiplies */
```
Root 16px → `.menu` 19.2px → nested `ul` 23.04px → next 27.65px … This is *computed-value inheritance*: each element's `em` is relative to its parent's **computed** value. Fix: use `rem` (always relative to root) or set the size only once with `.menu, .menu ul { font-size: 1.2rem; }`.

### Example B: `em` means different things for different properties

```css
.card {
  font-size: 1.25em;   /* relative to PARENT's font-size  (16px → 20px) */
  padding: 1em;        /* relative to the element's OWN font-size → 20px */
  margin: 2rem;        /* relative to root font-size → 32px */
}
```
This distinction is why `padding` in `em` scales with the component's text size, a useful property for buttons (scalable component) and a hazard when nested.

### Example C: Observing computed vs used in the console

```html
<div id="wrap" style="width: 1000px">
  <div id="box" style="width: 800px; margin: 0 auto; font-size: 1.25em; padding: 1em; border: 5px none red">
    Hello
  </div>
</div>
```
```js
const cs = getComputedStyle(document.getElementById('box'));
cs.fontSize;          // "20px"   (computed: 1.25 × 16)
cs.paddingLeft;       // "20px"   (computed: 1em × own font-size)
cs.marginLeft;        // "100px"  (USED: auto resolved by layout)
cs.borderTopWidth;    // "0px"    (computed: style none → width 0)
cs.width;             // "800px"  (used)
```

### Example D: A design-system reset using `revert`

```css
/* Inside a Markdown/rich-text region, give native elements their UA look back
   even though the app's global reset zeroed them */
.prose :is(h1, h2, h3, p, ul, ol, blockquote) {
  margin: revert;
  padding: revert;
  list-style: revert;
}
```
Instead of re-declaring `margin: 1em 0` etc., you let the UA stylesheet's values return. (Mind: `revert` depends on the UA stylesheet values, which differ slightly per engine.)

### Example E: Transition limitation visible at the computed stage

```css
.panel { height: 0; overflow: hidden; transition: height .3s; }
.panel.open { height: auto; }     /* transition won't run: auto has no computed numeric value */
```
Workarounds: animate `grid-template-rows: 0fr → 1fr`, or use `max-height` (approximation), or `interpolate-size`/`calc-size()` where supported (Lessons 38 and 44).

### Example F: React / Next / Angular angle

```tsx
// Reading resolved values in a React effect (client only)
useEffect(() => {
  const el = ref.current!;
  const { width, marginLeft } = getComputedStyle(el);   // resolved: used values if rendered
  // For SSR/Next.js: this must run in the browser, not on the server (no layout there).
}, []);
```
Angular: `getComputedStyle(this.el.nativeElement)` in `ngAfterViewInit` (after the view is laid out). Prefer CSS to compute things; read resolved values only when JS genuinely needs geometry (and batch reads before writes to avoid layout thrash, Lesson 51).

---

## 6. Step-by-step behavior: processing `.card` through all stages

```css
:root  { font-size: 20px; }
.card  { font-size: 1.5em; padding: 1em; width: 50%; border: medium solid; margin-inline: auto; }
```
`<body>` is 800px wide and the card is a block in it; `body` font-size is inherited 20px.

| Property | Declared / Cascaded | Specified | Computed | Used | Actual |
|---|---|---|---|---|---|
| `font-size` | `1.5em` | `1.5em` | `30px` (1.5 × parent 20px) | `30px` | `30px` (unless min-font-size etc.) |
| `padding-left` | `1em` | `1em` | `30px` (own computed font-size) | `30px` | `30px` |
| `width` | `50%` | `50%` | `50%` | `400px` | `400px` |
| `border-top-width` | `medium` | `medium` | `3px` (keyword → length) | `3px` | `3px` (device-px snapped) |
| `margin-left` | `auto` | `auto` | `auto` | `167px` (see note) | snapped |
| `color` | none | inherit | parent's computed color | same | same |
| `float` | none | initial `none` | `none` | | |

(Note for `margin-left`, assuming `box-sizing: content-box`: container 800 − (width 400 + padding 2×30 + border 2×3) = 334px of free space, split equally → 167px each side. Box-model details come in Lesson 11; the point here is that `auto` stays `auto` until layout.)

---

## 7. Visual demonstration

```
          STYLE STAGE (per element, no geometry needed)         LAYOUT STAGE           PAINT STAGE
 ┌─────────────────────────────────────────────────────┐   ┌────────────────┐    ┌────────────────┐
 │ declared ► cascaded ► specified ► COMPUTED          │──►│ USED           │───►│ ACTUAL         │
 │  (L01-03)   (L02-03)   (defaulting)  em→px, kw→len  │   │ %→px, auto→px  │    │ snapped px,    │
 │                                       inherited ▼   │   │ flex/grid size │    │ font fallback  │
 │                                    children inherit │   └────────────────┘    └────────────────┘
 └─────────────────────────────────────────────────────┘
 getComputedStyle() ──► RESOLVED value = computed (most props)  or  used (layout-dependent props on rendered elements)
 Transitions/animations interpolate COMPUTED values.
```

Compounding `em`:

```
 root 16px ─► .menu 1.2em = 19.2px ─► ul 1.2em = 23.04px ─► ul 1.2em = 27.65px
 root 16px ─► .menu 1.2rem = 19.2px ─► ul 1.2rem = 19.2px ─► ul 1.2rem = 19.2px   ✔ rem doesn't compound
```

---

## 8. Real-world applications

- **Accessible scalable UI**: sizes in `rem`/`em` follow the user's default font size (set on `html` as `100%`, not `16px`). Buttons using `em` padding scale with their own text.
- **Design tokens** (`--space-2: .5rem`): custom properties inherit their *computed* token values; with typed `@property`, computed values become real lengths.
- **Animations**: designers hit "my height transition doesn't work" at the computed stage (`auto`). Knowing why guides the workaround.
- **Debugging layout**: DevTools' Computed pane (resolved values) vs Styles pane (declarations) tells you instantly whether a surprising size is a *declared* issue or a *layout* result.
- **Component libraries** use `revert-layer`/`all` carefully for resettable variants; mis-using `all: unset` breaks focus styles/`display`.
- **Next.js/React**: SSR has no layout; any logic that depends on used values (measuring) must run client-side, after hydration.
- **Angular**: reading `getComputedStyle` before the view is attached/rendered yields computed (not used) values for layout-dependent properties.

---

## 9. Alternatives and trade-offs

| Decision | Option A | Option B | Trade-off |
|---|---|---|---|
| Font sizes | `rem` | `em` | `rem`: predictable, no compounding; `em`: components scale with local context (and compound if nested) |
| Line-height | unitless | `%`/`px` | unitless adapts to descendants' sizes; fixed lengths don't |
| Reset to defaults | `revert` | re-declaring values | `revert` tracks the UA sheet (engine differences); re-declaring is explicit but duplicated |
| Isolating third-party regions | `all: revert` / `all: initial` | Shadow DOM / iframes / layers | `all` is cheap but blunt and doesn't stop *their* CSS from leaking in; Shadow DOM isolates both ways |
| Reading geometry in JS | `getComputedStyle` | `getBoundingClientRect`, `ResizeObserver` | Both can force layout; observers avoid polling |
| Animating to intrinsic size | `grid-template-rows` / `max-height` hacks | `interpolate-size` / `calc-size()` | Hacks work everywhere but are approximate; new features are cleaner but need support checks |

---

## 10. Common mistakes and misconceptions

1. "**Computed value = final pixel value.**" No: percentages and `auto` remain until layout.
2. "`getComputedStyle().width` returns what I wrote." It returns the **used** width in px for rendered elements.
3. **`em` is always relative to the parent.** Only for `font-size`; elsewhere it's the element's own font-size.
4. **`initial` = browser default.** It's the spec's initial value; `revert` is the UA default.
5. "`unset` and `revert` are the same."
6. **Percent `line-height`** inherited as a length (Lesson 02).
7. **Fallback for `var()` handles wrong values.** It handles only *missing* variables.
8. Thinking IACVT falls back to the previous declaration.
9. **Animating `auto`.**
10. Setting `html { font-size: 16px }` and blocking user preference scaling (use `100%` or `1rem` multiples; Lesson 45).
11. Forgetting blockification: a floated `<span>` has computed `display: block`.
12. Expecting `border-width` to be non-zero when `border-style: none`.
13. Expecting `getComputedStyle` to reflect `:hover` state without actually being in that state.
14. Expecting `getComputedStyle` to work on `display: none` for layout-dependent props.

---

## 11. Debugging techniques

1. **Styles vs Computed pane:** *Styles* = declarations; *Computed* = resolved values. Click an arrow beside a computed property to jump to the winning declaration.
2. **Console:**
   ```js
   const cs = getComputedStyle($0);
   ['fontSize','lineHeight','width','marginLeft','borderTopWidth','display'].map(p => [p, cs[p]]);
   ```
3. **Was it a layout result?** Check Computed `width` vs the declared `width`: if different, think `box-sizing`, `min/max`, flex/grid, `margin: auto`, containing block.
4. **Is a `var()` failing?** DevTools marks IACVT declarations (struck/warning icon). Inspect `getComputedStyle($0).getPropertyValue('--x')`.
5. **Transition not running?** Compare the start and end computed values: if either is `auto` (or a keyword without numeric value), nothing to interpolate.
6. **Check the root:** `getComputedStyle(document.documentElement).fontSize` tells you the `rem` basis.
7. **Check blockification**: computed `display` of floated/absolute elements.
8. **DevTools "Show all" / grouping** helps find which property is unexpectedly set.
9. Watch out: reading layout-dependent resolved values can **force a synchronous layout**; don't do it in a loop interleaved with writes (Lesson 51).

---

## 12. Best practices

- Set `html { font-size: 100% }` (or leave the default) and size with `rem`; use `em` intentionally for components that should scale with their own text.
- Use unitless `line-height`.
- Prefer `revert`/`revert-layer` over re-declaring magic numbers when you truly mean "give me the previous cascade result".
- Use `all: unset` rarely, and then restore `display`, focus styles, and accessibility-critical behavior.
- Provide fallbacks for missing custom properties (`var(--x, 1rem)`), and register typed properties when invalid values are plausible (Lesson 35).
- Never rely on `getComputedStyle` to read values for `display: none` or detached elements.
- Think in stages when debugging: *Which stage produced this number?*

---

## 13. Exercises

*(Predict first; confirm in the console with `getComputedStyle`; explain in terms of stages.)*

**E1.** `html { font-size: 20px }`. `.a { font-size: 1.5rem; padding: 1em; margin-left: 2rem; }` Give the computed `font-size`, `padding-left`, `margin-left` of `.a`.

**E2.** Parent `font-size: 20px`. `.c { font-size: 1.5em }` and its child `.d { font-size: 1.5em; padding: 2em; }`. What are the computed `font-size` of `.c` and `.d`, and the computed `padding-left` of `.d`?

**E3.** `border: 5px none red;` What's `getComputedStyle(el).borderTopWidth`? Change `none` to `solid`: now? Why?

**E4.** `#wrap {width: 400px}` `#box {width: 50%; margin: 0 auto; padding: 0; border: 0}`: (a) the *computed* width, (b) the resolved value from `getComputedStyle`, (c) what changes if `#wrap` is `display: none`?

**E5.** `.p { font-size: 20px; line-height: 1.5 }` `.q { font-size: 20px; line-height: 150% }` and the child `<small style="font-size: 10px">` in each. What is `getComputedStyle(small).lineHeight`? Why do they differ?

**E6.** Predict the resulting `display` of a `<div>` for `initial`, `revert`, `unset`, and `all: unset`. Then for a `<span>`.

**E7.** `:root { --pad: banana }` and `.box { padding: 10px }`, `.box { padding: var(--pad) }`. What's the padding? Now change the second to `padding: var(--missing, 4px)`. Now?

**E8.** Given
```css
@layer base, theme, state;
@layer base  { .btn { background: #2563eb; } }
@layer theme { .btn { background: #7c3aed; } }
@layer state { .btn.plain { background: revert-layer; } }
.btn.plain { background: revert-layer; }  /* UNLAYERED copy */
```
What background does `<button class="btn plain">` get from just the layered `state` rule? And with the unlayered copy present?

**E9 (transitions).** Why won't `.panel { height: 0; transition: height .3s } .panel.open { height: auto }` animate? Propose two workarounds and list a drawback of each.

**E10 (interleaving, L02–L03).** `p { color: red !important }` in an author sheet; `p.note { color: revert }` in the author sheet. What is the computed `color` of `<p class="note">`? (Think: which declaration wins the cascade, then what does the winning *keyword* do?)

<details markdown="1">
<summary><strong>Self-check answers (attempt first)</strong></summary>

- **E1:** `font-size: 30px` (1.5rem × 20), `padding-left: 30px` (1em of own 30px), `margin-left: 40px` (2rem × 20).
- **E2:** `.c` 30px; `.d` 45px (1.5 × parent's 30); `.d` padding-left = 2 × 45 = 90px.
- **E3:** `0px` with `none` (the style makes the computed width 0); `5px` with `solid`.
- **E4:** (a) `50%`. (b) `200px` (used; the element is rendered). (c) With `#wrap {display:none}` the element isn't rendered, so the resolved value falls back to the computed `50%`.
- **E5:** `.p`: `line-height: 1.5` is inherited as a number → child's used line-height `15px`. `.q`: 150% × 20px = `30px` is inherited as a length → child `30px`.
- **E6:** `div`: initial → `inline`, revert → `block`, unset → `inline`, `all: unset` → `display` becomes `inline`. `span`: all four give `inline`.
- **E7:** First: padding is `0` (IACVT → `unset` → initial; plus any UA padding for the element), **not** `10px`. Second: `var(--missing, 4px)` → the variable is missing so the fallback is used → `4px`.
- **E8:** Layered only: `state` wins, `revert-layer` → the `theme` layer's value `#7c3aed`. With the unlayered copy present, unlayered beats layered, so that copy wins; `revert-layer` in unlayered styles rolls back to the layered stack → the result is still `#7c3aed` (the winner of the layers below). The value is the same but you now depend on the unlayered rule's presence (so be deliberate).
- **E9:** `auto` has no computed numeric value to interpolate. Workarounds: animate `grid-template-rows: 0fr → 1fr` (needs a wrapper structure and content `min-height: 0`); or `max-height` to an upper bound (timing is off, the bound is arbitrary); or `interpolate-size: allow-keywords` where supported (verify support; progressive enhancement).
- **E10:** The important `p { color: red !important }` wins the cascade (importance beats the normal `p.note` declaration), so `revert` is never applied; computed `color` is `red`.
</details>

---

## 14. Active recall (without looking)

1. List the six value stages in order and say which pipeline stage handles each.
2. What does "computed" mean, and which things does it *not* resolve?
3. What's the difference between *computed*, *used* and *resolved* values? Give examples.
4. What does a child inherit: `1.2em` or `19.2px`? Why does that matter?
5. `em` for `font-size` vs `em` for `padding`?
6. What is the computed `border-width` when `border-style: none`?
7. What do `initial`, `inherit`, `unset`, `revert`, `revert-layer` each do?
8. What does "invalid at computed-value time" mean and what's the result?
9. Why can't `height: auto` be transitioned?
10. *(L03)* Why can't an ancestor's ID rule beat a child's class for `color`? What's the specificity of `:is(#a, .b)`?
11. *(L02)* State the cascade sort order.

*(Re-asked in Review R01.)*

---

## 15. Interview preparation

**Q1. What's the difference between computed and used values?**
*Model answer:* Computed values are resolved without layout (relative units to absolute, keywords to numbers, inheritance); percentages and `auto` stay. Used values finish what depends on layout (percentages to px, `auto` to real size). Inheritance and animations operate on computed values; `getComputedStyle` returns resolved values that are used values for layout-dependent properties on rendered elements.

**Q2. Why does `em` sometimes compound?**
*Model answer:* `font-size: 1.2em` is relative to the parent's computed font-size, and the child's computed font-size is what its own children inherit, so each nesting level multiplies. `rem` always refers to the root, so it doesn't compound.

**Q3. What does `getComputedStyle` return for `width: 50%`?**
*Model answer:* For a rendered element, the used width in pixels (e.g. `200px`); for `display: none`, the computed value (`50%`/`auto`).

**Q4. Explain `unset`, `revert`, `initial`.**
*Model answer:* `initial` = the spec's initial value; `unset` = inherit if inheritable else initial; `revert` = roll back to the previous origin (author → UA/user), typically the UA default; `revert-layer` = roll back to the previous layer. `display: initial` on a `div` is `inline`, `revert` is `block`.

**Q5. What happens if a custom property used in `var()` has an invalid value for the property?**
*Model answer:* The declaration is invalid at computed-value time; the property behaves as `unset` (inherit or initial), not as the earlier cascade candidate. A fallback in `var()` only covers a missing variable. Registered `@property` types give stricter, earlier handling.

**Q6. Why can't I transition to `height: auto`?**
*Model answer:* Transitions interpolate computed values; `auto` has no numeric computed value. Use grid-row `0fr→1fr`, bounded `max-height`, or `interpolate-size`/`calc-size()` where supported.

**Q7. (Senior) A design system uses `rem` for type and `em` for button padding. A designer nests a button inside a larger-font card and complains the padding "grew". Explain and propose options.**
*Model answer:* `em` padding resolves against the button's own computed font-size, which it inherits/declares; if the button inherits font-size from the card, padding scales with it. Options: set button font-size explicitly via a token; use `rem`/tokens for padding if it should be context-independent; or expose a size custom property (`--btn-size`) so scaling is a deliberate API.

---

## 16. Key takeaways

- Six stages: **declared → cascaded → specified → computed → used → actual**; style stage, layout stage, paint stage respectively.
- **Computed ≠ final**: percentages/`auto` remain until layout; inheritance passes computed values; animations interpolate computed values.
- `em` means parent's font-size **only for `font-size`**; otherwise own font-size; `rem` = root.
- `getComputedStyle` returns **resolved** values: used for layout-dependent properties on rendered elements.
- CSS-wide keywords are resolved at the specified stage: `initial` (spec), `inherit`, `unset`, `revert` (UA/user), `revert-layer` (previous layer).
- `var()` failures are **IACVT**: `unset`, not the previous declaration.
- Think in stages to debug: *where did this number come from?*

---

## 17. References

- CSS Cascading and Inheritance: Value processing (declared/cascaded/specified/computed/used/actual): <https://drafts.csswg.org/css-cascade/#value-stages>
- CSS Values and Units: <https://drafts.csswg.org/css-values/>
- CSSOM: Resolved values: <https://drafts.csswg.org/cssom/#resolved-values>
- CSS Variables (custom properties, IACVT): <https://drafts.csswg.org/css-variables/>
- MDN: Value processing and CSS-wide keywords: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_cascade/Value_processing>
- MDN: `getComputedStyle`: <https://developer.mozilla.org/en-US/docs/Web/API/Window/getComputedStyle>
- MDN: `revert`, `revert-layer`, `unset`, `initial`, `inherit`: <https://developer.mozilla.org/en-US/docs/Web/CSS/revert>
- web.dev: Learn CSS: <https://web.dev/learn/css>
- Chrome for Developers: Inspect computed styles: <https://developer.chrome.com/docs/devtools/css/reference>

**Source classification:** 4.1–4.3, 4.5–4.8 *Standard* (CSS Cascade, CSS Values, CSSOM); 4.4 mixes *standard* (actual value concept) and *implementation details* (subpixel units, border snapping differ by engine); section 8 framework notes *Framework-specific*; sections 9 and 12 *Recommendations/conventions*; `interpolate-size`/`calc-size()` *newer/partial support, verify (Lesson 44)*.

---

*Say `next` for Review R01: Foundations (cumulative retrieval and debugging challenges on Lessons 01–04).*
