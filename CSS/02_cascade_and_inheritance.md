---
layout: default
title: "Lesson 02 — The Cascade and Inheritance"
---
# Lesson 02 — The Cascade and Inheritance

> Module 1 — CSS foundations and mental models · Lesson 2 of 4 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [01 — How CSS Works](01_how_css_works.md) · Next: Lesson 03 — Specificity, Source Order, `!important` and Layers *(say `next`)*

**Prerequisites:** [Lesson 01](01_how_css_works.md): rulesets, declarations, origins, error recovery, the pipeline (you will use all of them here).

---

## 0. Warm-up retrieval (from Lesson 01, answer before reading on)

1. What are the three style-sheet origins?
2. What happens to a rule whose selector list contains one unknown selector?
3. After the CSSOM exists, which pipeline stage decides *which declarations apply to which element*?

(Answers: UA / user / author · the whole rule is dropped · style calculation.)

---

## 1. Learning objectives

After this lesson you can:

1. Explain that the cascade is a **per-element, per-property** sorting algorithm, not a per-rule one.
2. Recite the **cascade sort order** (relevance → origin & importance → context → element-attached styles → layers → specificity → scope proximity → order of appearance) and apply it to predict a winner.
3. Place **animations** and **transitions** in the origin/importance ordering.
4. Explain **inheritance**, the difference between inherited and non-inherited properties, and what exactly is inherited (the *computed value*).
5. Describe the **defaulting** step: what a property gets when no declaration wins.
6. Predict inheritance surprises (form controls, links, `em`/`%` line-height, custom properties).
7. Debug "why is this style not applying?" by tracing the cascade in DevTools.

---

## 2. Context and motivation

An element can receive conflicting values for the same property from many places: the browser's defaults, your global CSS, a component's CSS, a third-party widget, an inline style, a utility class, an animation. CSS needs a **deterministic, interoperable** way to pick exactly one value per property, otherwise two browsers (or two orders of `<link>` tags) could render the same page differently.

That is the **cascade**: *"Cascading" is the name of the language.* Without it, you would need either a single stylesheet author (impossible: users and browsers also have preferences) or an imperative "last write wins" model (fragile, order-dependent, hostile to accessibility).

**Inheritance** solves a different problem: if you set `font-family` on `body`, you don't want to repeat it on 300 elements. Some properties (text-related) are naturally *properties of a region of the document*; others (box-related) belong to *one box only*. CSS marks each property accordingly.

Common real-world fallout of not understanding this: global CSS leaking into a component library, "my style isn't applying", `!important` wars, form controls that ignore your font, and a design system that only works if stylesheets load in one precise order.

---

## 3. Conceptual explanation (mental model)

### The cascade = a tournament, per element, per property

```
For element E and property P:

  1. Collect every declaration for P whose selector matches E          (candidates)
  2. Sort the candidates by a fixed list of criteria, strongest first   (the cascade)
  3. The top candidate is the CASCADED VALUE
  4. If there are no candidates → DEFAULTING:
        P is inherited?     → take parent's computed value
        otherwise           → use P's initial value
```

Three things to burn in:

- **It is per property.** If `.a` sets `color: red; padding: 0` and `.b` sets `color: blue`, then an element with both can get `color` from `.b` and `padding` from `.a`. Rules are not "winners" or "losers" as a whole.
- **It sorts, it doesn't merge.** For one property, exactly one declaration wins (except where values are explicitly combined, like animations composing; or custom property values are not merged).
- **Defaulting is not part of the tournament.** Inheritance only supplies a value when *nobody* declared the property on that element.

### A courtroom analogy that holds up

Multiple "laws" (declarations) apply to one case (element + property). The court's procedure checks, in order: *whose law is it (origin)? is it marked critical (important)? is it from a special jurisdiction (context)? is it a direct order (inline)? which statute book (layer)? how specific is it? and, as the final tie-break, which was enacted most recently (order)?* The first criterion that distinguishes two laws decides; later criteria are never consulted.

That last sentence is the key to speed: **the criteria are lexicographic.** A single `!important` in a lower origin criterion is not "outweighed" by a bigger specificity; specificity isn't even looked at if an earlier criterion already picked a winner.

---

## 4. Technical explanation

### 4.1 The cascade sort order

Per the CSS Cascading and Inheritance specification, candidates are compared by the following criteria, **in this order** (first difference wins):

| # | Criterion | Rule of thumb |
|---|---|---|
| 1 | **Relevance** | Only declarations whose selector matches the element and that are in an applicable sheet (e.g. `@media` currently true) participate. |
| 2 | **Origin and importance** | See 4.2 |
| 3 | **Context** | Shadow DOM tree contexts (4.5) |
| 4 | **Element-attached styles** | The `style=""` attribute beats selector-based declarations *of the same origin/importance/context* |
| 5 | **Layers** | `@layer` order (4.6; full depth in Lessons 03 and 33) |
| 6 | **Specificity** | `(IDs, classes/attributes/pseudo-classes, types/pseudo-elements)` compared left to right (Lesson 03) |
| 7 | **Scope proximity** | With `@scope`, the closer scoping root wins (newer; Lesson 33) |
| 8 | **Order of appearance** | The **last** declaration wins |

> Spec nuance: older editions of the spec list "element-attached styles" as part of specificity (a leading `1,0,0,0` component). Modern drafts treat it as a separate step with the same effect for normal declarations.

### 4.2 Origin and importance: the full ordering

From **lowest** to **highest** priority:

```
 1  Normal   user-agent declarations
 2  Normal   user declarations
 3  Normal   author declarations              ← almost everything you write
 4  Animation declarations (@keyframes in effect)
 5  Important author declarations   (!important)
 6  Important user declarations
 7  Important user-agent declarations
 8  Transition declarations (while a transition is running)
```

Why this shape?

- **Author beats UA/user for normal declarations** so pages can design themselves.
- **Importance reverses the origin order** so a *user* (or the browser) can enforce accessibility needs (e.g. a mandatory high-contrast or minimum-size rule) over author preferences. Author `!important` is therefore *weaker* than user `!important`.
- **Animations sit above normal author rules**: a running `@keyframes` animation overrides your static declaration for the animated property, but an `!important` author declaration beats the animation (so you can pin a value).
- **Transitions sit above everything**, even important declarations, so a transition can't be blocked from visually running by an `!important` rule (this avoids jarring snaps).

### 4.3 Element-attached styles (`style=""`)

Among declarations with the same origin, importance and context, the `style` attribute wins over any selector, regardless of specificity. It does **not** beat:

- an `!important` declaration in a stylesheet when the inline declaration is not important (importance is compared first), nor
- an animation/transition (higher in the origin list).

```html
<p class="note" style="color: green">Inline</p>
```
```css
p.note.x.y.z      { color: red; }              /* high specificity, still loses */
.note             { color: red !important; }   /* important beats normal inline */
```
Result: `red`, because importance (criterion 2) is decided before the inline check (criterion 4). An inline `!important` would beat both.

### 4.4 Order of appearance

When everything above ties, **the later declaration wins**. "Later" is defined in terms of the document: stylesheets are ordered by their position in the document (the order of `<link>`/`<style>` elements, with `@import`ed sheets treated as if inlined at the import's location); declarations within a sheet by position.

Consequences:

- `<link>` order is part of your program. Reordering `reset.css` after `app.css` changes results.
- Dynamically inserted `<style>` tags (CSS-in-JS runtimes, HMR in dev servers) can reorder sheets, one reason dev and production sometimes differ.
- Within one rule, a repeated property: last one wins, but invalid ones are dropped first (Lesson 01), which is the basis of fallbacks.

### 4.5 Context (Shadow DOM) in one paragraph

For web components using shadow DOM, each tree is a **context**. For *normal* declarations, rules from the **outer** context (the page) beat rules from the **inner** shadow tree for the same element; for *important* declarations the order is reversed (inner wins). That is why a component can ship defaults, and the page can override them, but a component can also defend a critical value with `!important`. Pseudo-elements like `::part()` and mechanisms like custom properties are the sanctioned theming channels. (Angular's *emulated* encapsulation is not Shadow DOM; it is selector rewriting, so normal specificity rules apply: Lesson 55.)

### 4.6 Layers (preview)

`@layer` lets you declare explicit "strata" of CSS. For **normal** declarations: a **later** layer beats an earlier one, and **unlayered** styles beat all layered styles. For **important** declarations the order flips: an **earlier** layer's important beats a later one, and layered important beats unlayered important. Layer order is checked **before specificity**: a one-class rule in a later layer beats an ID selector in an earlier layer. Full treatment: Lessons 03 and 33.

### 4.7 Specificity (just enough for this lesson)

Specificity is a triple `(A, B, C)`:

- **A** = number of ID selectors,
- **B** = classes, attribute selectors, pseudo-classes,
- **C** = type selectors and pseudo-elements.

Compare component by component, left to right, as numbers *in separate columns* (not as a base-10 number: eleven classes never beat one ID). `*`, combinators and `:where()` contribute nothing. Full rules in Lesson 03.

### 4.8 What the cascade produces, and what comes next

The winner is the **cascaded value**. The full value pipeline, **declared → cascaded → specified → computed → used → actual**, is Lesson 04. For now:

- *Declared values*: all candidate declarations.
- *Cascaded value*: the winner (or none).
- *Specified value*: cascaded value, or if none, the result of **defaulting** (inherit or initial).
- *Computed value*: specified value resolved as far as possible without layout (relative units → absolute, `inherit` resolved...).

### 4.9 Inheritance

**Definition.** If a property is *inherited* and no declaration for it wins on an element, the element's value is the **computed value of that property on its parent**. If the property is *not* inherited, the element gets the property's **initial value**.

**What is inherited is the computed value**, not the text you wrote. That distinction produces some of the most interesting behavior:

```css
.article { font-size: 1.25rem; }          /* computed: 20px (if root is 16px) */
.article p { /* no font-size declared → inherits 20px */ }

.a { line-height: 1.5; }     /* a NUMBER: inherited as the number 1.5; children recompute against their own font-size */
.b { line-height: 150%; }    /* a PERCENTAGE: resolved against .b's own font-size → a fixed length, inherited as that length */
```

If a child has a larger font-size than the parent, `.a` gives it proportionally larger line height; `.b` gives it the parent's computed pixel line height, which is often too tight. This is why **unitless `line-height` is the recommended default**.

**Which properties inherit?** Each property definition in its specification states "Inherited: yes/no" (MDN shows it in the summary table of every property). Rule of thumb:

| Usually **inherited** (text/region-like) | Usually **not inherited** (box-like) |
|---|---|
| `color`, `font-*`, `line-height`, `letter-spacing`, `word-spacing`, `text-align`, `text-transform`, `text-indent`, `white-space`, `visibility`, `cursor`, `list-style-*`, `direction`, `writing-mode`, `quotes`, `border-collapse`, `caption-side`, `pointer-events`, `accent-color`, `color-scheme` | `margin`, `padding`, `border`, `background`, `width`/`height`, `display`, `position`, `top`/`left`/…, `overflow`, `z-index`, `opacity`, `transform`, `box-shadow`, `flex-*`, `grid-*`, `align-*`, `justify-*`, `text-decoration` (see below), `vertical-align` |
| **Custom properties** (`--*`) inherit by default | |

> **Verify rather than guess:** if you're unsure about a property, check "Inherited" on its MDN page or in the specification. Don't rely on the table above for edge properties.

Subtle cases:

- **`text-decoration` is not inherited**, yet an underline on a parent visually "runs through" children: the decoration is *propagated* to inline descendants and drawn across them, and **you cannot remove it from a child** by setting `text-decoration: none` on the child. (Lesson 15.)
- **`visibility` is inherited**, so a child can re-show itself inside a `visibility: hidden` parent with `visibility: visible`, unlike `display: none`.
- **Pseudo-elements** (`::before`, `::marker`…) inherit from their *originating element*.
- **Shadow DOM**: inheritance flows through the *flattened tree*; inherited properties (and custom properties) cross shadow boundaries into components. This is how theming via inherited custom properties works.
- **`<a>` color**: links don't "fail to inherit" color; the **UA stylesheet declares a color on `a:link`**, which is a declaration, so it wins over inheritance. Same for headings' `font-size` and `margin`.
- **Form controls** (`input`, `button`, `select`, `textarea`): the UA sheet sets `font` (and `color`, `letter-spacing`…) on them, so they don't inherit your `body` font. The idiom `input, button, select, textarea { font: inherit; }` opts back in.

### 4.10 Explicit control of defaulting

You can override the defaulting behavior per declaration with *CSS-wide keywords*:

| Keyword | Meaning (declaration-level) |
|---|---|
| `inherit` | Use the parent's computed value (even for non-inherited properties) |
| `initial` | Use the property's initial value from the spec (not the UA's!) |
| `unset` | `inherit` if the property is inherited, otherwise `initial` |
| `revert` | Roll back to what the **previous origin** would have produced (author → user → UA) |
| `revert-layer` | Roll back to what the **previous layer** would have produced |

Note `initial` can surprise: `display: initial` on a `div` yields `inline` (the spec's initial value), **not** `block` (the UA stylesheet's value). `revert` gives `block`. These are explored in Lesson 04.

### 4.11 `all` shorthand

`all` is a shorthand covering every property except `direction`, `unicode-bidi`, and custom properties. `all: unset` / `all: revert` is a powerful component isolation tool (and a blunt one). `all: initial` strips everything including `display` (turning `div` into `inline`), which is rarely what you want.

---

## 5. Syntax and examples

### Example A — Per-property resolution

```html
<button class="btn btn-primary" id="save">Save</button>
```
```css
button            { background: #ddd; color: #111; padding: 8px 12px; border: 0; }   /* (1) type */
.btn              { padding: 10px 16px; border-radius: 6px; }                         /* (2) class */
.btn-primary      { background: #2563eb; color: #fff; }                               /* (3) class, later */
```

| Property | Candidates | Winner | Why |
|---|---|---|---|
| `background` | (1) `0,0,1`, (3) `0,1,0` | (3) | specificity |
| `color` | (1), (3) | (3) | specificity |
| `padding` | (1) `0,0,1`, (2) `0,1,0` | (2) | specificity |
| `border` | (1) only | (1) | only candidate |
| `border-radius` | (2) only | (2) | only candidate |

The button's final style mixes values from three different rules.

### Example B — Same specificity, order decides

```css
.card { color: slategray; }
.card { color: black; }        /* wins: later */
```
```html
<link rel="stylesheet" href="base.css">    <!-- defines .card { color: slategray } -->
<link rel="stylesheet" href="theme.css">   <!-- defines .card { color: black }  → wins -->
```
Swap the `<link>` order → the result flips. This is why a robust architecture never *depends* on file order for correctness (Lesson 33, layers).

### Example C — A realistic "why won't my style apply?" in a SaaS dashboard

```css
/* library.css (third party table component) */
.ui-table td.cell--numeric { text-align: right; }          /* (0,2,1) */

/* app.css */
.billing .amount { text-align: left; }                      /* (0,2,0) → loses on specificity */
```
You wrote a more "app-specific" rule but lost: `(0,2,1)` > `(0,2,0)`. Options (best→worst): restructure to avoid conflict via a documented customization hook (custom property, `::part`), match specificity deliberately with a layer strategy, increase specificity (`.billing td.amount` → `(0,1,1)`, still loses; `.billing .ui-table td.amount` ties and wins by order), or `!important` as a last resort. The takeaway: pick the *mechanism*, not the weapon.

### Example D — Inheritance in a design system

```css
:root {
  --font-ui: system-ui, sans-serif;
  color: #1f2937;
  font: 16px/1.5 var(--font-ui);       /* shorthand sets size, line-height (unitless), family */
}
input, button, select, textarea { font: inherit; color: inherit; }
a { color: inherit; text-decoration: underline; }   /* opt links into inheritance */
```
Every component now sits in one typographic context by inheritance, so the design system *sets it once* instead of per component. In React/Next/Angular this block lives in the global stylesheet; component CSS then sets only what differs.

### Example E — Animation vs normal vs important

```css
.badge { background: gray; animation: pulse 1s infinite; }
@keyframes pulse { 50% { background: gold; } }

.badge.fixed { background: gray !important; }      /* pins the value: beats the animation */
```
Without `!important`, the keyframes win (animation origin > normal author). With it, important author beats animation.

---

## 6. Step-by-step behavior: resolving `color` on `<a class="link" id="x" style="color: purple">`

Given:
```css
a             { color: red; }                    /* author, normal, (0,0,1) */
.link         { color: blue; }                   /* author, normal, (0,1,0) */
#x            { color: green; }                  /* author, normal, (1,0,0) */
a.link        { color: orange !important; }      /* author, IMPORTANT, (0,1,1) */
/* UA: a:-webkit-any-link { color: -webkit-link }  (normal, UA) */
```
Browser's steps:

1. **Relevance:** all five declarations match `<a>`.
2. **Origin & importance:** the only *important* declaration is `a.link` (author-important) → it outranks all normal author, inline normal, and UA normal ones. Everything else is eliminated.
3. Contexts, inline, layers, specificity, order are not consulted: only one candidate remains.
4. **Cascaded value:** `orange`.

If you remove `!important`, step 2 leaves four author-normal + the inline declaration; step 4 (element-attached) picks `purple`; remove the inline too and specificity picks `#x` → `green`.

---

## 7. Visual demonstration

```
Candidates for `color` on <a class="link" id="x" style="color: purple">

  UA   normal      a:link{color}                    ┐
  Auth normal      a        (0,0,1)  red            │ eliminated by origin/importance (important exists)
  Auth normal      .link    (0,1,0)  blue           │
  Auth normal      #x       (1,0,0)  green          │
  Auth normal      inline   purple                  ┘
  Auth IMPORTANT   a.link   (0,1,1)  orange   ◄── winner at criterion #2
```

Before/after the important is removed:

```
  without !important:   inline (purple) > #x (green) > .link (blue) > a (red) > UA
                        criterion #4     criterion #6 …
```

### Inheritance tree

```
:root        font-size: 16px;  color: #1f2937     (inherited properties flow down ↓)
 └ body      (nothing declared → inherits 16px, #1f2937)
    └ main   font-size: 1.25rem → computed 20px
       ├ p   (nothing declared → inherits 20px)            margin: NOT inherited → initial 0, then UA gives 1em
       └ a   color declared by UA (a:link) → wins over inherited color
```

---

## 8. Real-world applications

- **Global typography and color**: set on `html`/`body` once; components inherit.
- **Theming through inheritance**: set `--color-bg`/`--color-fg` on a theme wrapper (`<div data-theme="dark">`); descendants inherit custom properties automatically (Lessons 34–35).
- **Third-party widget overrides** (date pickers, rich-text editors): understanding origin/specificity/order/layers tells you the least invasive override.
- **Design-system libraries** ship in a low-priority `@layer` so applications always win without specificity hacks (Lesson 33).
- **Next.js / React**: CSS Modules and global stylesheet ordering are cascade-order problems; the order that bundlers emit CSS chunks can differ between dev and prod, which is why relying on source order across components is fragile.
- **Angular**: component styles are scoped by selector rewriting, adding attribute selectors; this *raises specificity* of component rules relative to global rules, which is why a global `.btn` rule may "lose" to a component rule you never intended to be stronger.

---

## 9. Alternatives and trade-offs: tools for winning a conflict

| Tool | Pros | Cons / risks |
|---|---|---|
| Better architecture (avoid the conflict) | Scales; no escalation | Requires agreement/discipline |
| Source order | Simple, zero specificity | Fragile; breaks with bundler/CSS-in-JS ordering |
| Raise specificity | Local fix | Arms race; harder to override later |
| `:where()` to *lower* specificity of base styles | Overrides become trivial | Needs modern selector support (Lesson 07) |
| `@layer` | Explicit, specificity-independent ordering | Layered vs unlayered rule interplay confuses teams without conventions |
| `!important` | Immediate | Only another `!important` (or earlier layer/ origin) overrides it; destroys composability. Acceptable for utilities and accessibility overrides (e.g. `prefers-reduced-motion` resets) |
| Inline `style` | Beats selectors | Hard to override from CSS; no media queries/pseudo-classes |
| Custom properties as an API | Component exposes hooks (`--btn-bg`) | Needs design up front |

---

## 10. Common mistakes and misconceptions

1. **"The last rule in the file wins."** Only if all earlier criteria tie.
2. **"More selectors = stronger."** Specificity counts *kinds* of selectors; `div div div div` `(0,0,4)` loses to `.x` `(0,1,0)`.
3. **"A rule either applies or doesn't."** Per-property cascade means rules apply partially.
4. **"Inheritance means the child gets the parent's declared value."** It gets the *computed* value (`em`, `%`, `rem` already resolved; `line-height` number vs percentage).
5. **"`margin`/`padding`/`background` inherit."** They don't; `background` *appears* inherited because the initial value is transparent.
6. **"`inherit` and `unset` are the same."** `unset` is context-dependent (inherits only inheritable properties).
7. **"`initial` resets to browser defaults."** It resets to the *spec* initial value, e.g. `display: initial` → `inline`; use `revert` for UA defaults.
8. **"Inline styles always win."** Not against `!important` stylesheet declarations, animations or transitions.
9. **"My font isn't inherited by the input."** The UA stylesheet sets form control fonts; opt in with `font: inherit`.
10. **"Link color isn't inherited."** It is overridden by the UA's `a:link` declaration.
11. **Using `!important` to fix a one-off** and then needing `!important` for every future override.

---

## 11. Debugging techniques

1. **Styles pane** lists matching rules from highest to lowest priority; overridden declarations are struck through. A declaration absent from the list means its selector doesn't match (check the selector, the DOM state, `@media`, or a parse error).
2. **Computed pane**: expand a property to see which rule supplied the final value ("Show all" / the arrow icon).
3. **"Inherited from …" sections** in the Styles pane show which ancestors contribute inheritable declarations.
4. **Force state** (`:hover`, `:focus`, `:active`) with the DevTools state toggles to inspect pseudo-class rules.
5. **Check importance and layers**: DevTools shows `!important` markers and, in current Chrome and Firefox versions, layer names next to rules.
6. **Console verification:**
   ```js
   const el = $0;                              // currently selected element in DevTools
   getComputedStyle(el).color;                 // final value
   el.matches('.link');                        // does the selector match at all?
   ```
7. **Binary search the cascade:** disable declarations one by one in the Styles pane (checkboxes) to find which rule is actually responsible.
8. **When "nothing applies":** confirm (a) the file loaded (Network), (b) no parse error (struck-through/warning icon), (c) the selector matches, (d) the media query is active, (e) specificity/order/layer, (f) `var()` resolved.

---

## 12. Best practices

- Prefer **low, flat specificity** (single classes). Reserve IDs for anchors/JS hooks, not styling.
- **Don't rely on source order across files** for correctness; use layers or explicit hooks.
- Put **inheritable** settings (font, color, line-height) high up; keep **box** settings local.
- Use **unitless `line-height`**.
- Opt form controls into inheritance (`font: inherit`) in your reset.
- Treat `!important` as a documented exception (utilities, a11y overrides), not a debugging tool.
- Expose component customization through **custom properties**, not through selector-depth hacks.
- Let the **cascade work for you**: base → components → utilities → overrides, ideally encoded in layers (Lesson 33).

---

## 13. Exercises

*(Predict before testing. Explain in terms of the cascade criteria by number.)*

**E1.** For this HTML/CSS, what color is the paragraph? List the criterion that decides.
```html
<div id="app" class="panel"><p class="text">Hello</p></div>
```
```css
#app p            { color: red; }
.panel .text      { color: blue; }
p                 { color: green !important; }
```

**E2.** Same markup, but add `<p class="text" style="color: purple">`. Does the answer change? Add `!important` inside the inline style. Does it change now?

**E3.** Each rule below is in a different file: `a.css`, `b.css`. Which color wins for `<p class="x">` if the `<link>` order is `a.css` then `b.css`? Then reversed? Which specificity values are involved?
```css
/* a.css */ .x { color: red; }
/* b.css */ p.x { color: blue; }
/* c: */    .x { color: green; }   /* placed in a third file loaded last */
```

**E4 (inheritance).** Predict computed `font-size` and `line-height` (in px) of the `<small>` in each box:
```html
<div class="a"><small>text</small></div>
<div class="b"><small>text</small></div>
```
```css
.a { font-size: 20px; line-height: 1.5; }
.b { font-size: 20px; line-height: 150%; }
small { font-size: 10px; }
```

**E5.** Without looking it up first, classify as inherited / not inherited, then verify on MDN: `color`, `border-color`, `cursor`, `opacity`, `list-style-type`, `visibility`, `text-decoration-line`, `letter-spacing`, `overflow`, `--brand`.

**E6.** Your global CSS sets `body { font-family: Inter, sans-serif; }` but your `<input>` renders in a system font. Explain the *mechanism* (not just the fix) in two sentences, then fix it in one line.

**E7 (animation/important).** Predict the final background of `.badge` mid-animation, in these three cases: (a) as written in Example E; (b) with `.badge { background: gray !important }`; (c) while a `transition: background .3s` is running on hover that changes the background (assume the animation is removed).

**E8.** `display: initial` vs `display: revert` vs `display: unset` on a `<div>`: what is the resulting `display` for each? And for a `<span>`? Verify.

**E9 (debug scenario).** A teammate says "my `.btn-danger { background: red }` is ignored." DevTools shows it struck through by `.form .actions button { background: gray }`. Give three different fixes ranked by maintainability and say what each costs.

**E10 (interleaving, from Lesson 01).** A stylesheet has `.menu a:hover, .menu a:focus-visible-within { color: red; }`. Which Lesson 01 rule applies, and what is the effect on `:hover` styling? Fix it.

<details markdown="1">
<summary><strong>Self-check answers (attempt first)</strong></summary>

- **E1:** `green`. Criterion 2 (origin and importance): only `p` is `!important`, so it outranks both normal declarations before specificity is even considered.
- **E2:** Normal inline `purple` does **not** beat the important author declaration → still `green`. With inline `!important`: both important, same origin → criterion 4: inline wins → `purple`.
- **E3:** `a.css` then `b.css` then `c`: `.x` (0,1,0) green from file c wins over `.x` red by order **only if** specificity ties; but `p.x` is `(0,1,1)` > `(0,1,0)` so **blue** wins regardless of file order. The green rule would only win if it had at least `(0,1,1)`. Reversing link order changes nothing here: specificity (criterion 6) decides before order (8).
- **E4:** `.a small`: font-size 10px (declared on `small`); `line-height: 1.5` inherited as number → `15px`. `.b small`: `line-height: 150%` was computed on `.b` as `30px`, which is inherited as a length → `30px` on a 10px font (very loose).
- **E5:** inherited: `color`, `cursor`, `list-style-type`, `visibility`, `letter-spacing`, `--brand`. Not inherited: `border-color`, `opacity`, `text-decoration-line`, `overflow`.
- **E6:** The UA stylesheet declares `font` (and related) on form controls, which is a declaration and therefore beats inheritance. Fix: `input, button, select, textarea { font: inherit; }`.
- **E7:** (a) the animation's keyframe color (animation origin outranks normal author). (b) `gray` (important author beats animation). (c) the transitioning value (transition declarations outrank everything, including important, while running).
- **E8:** `div`: `initial` → `inline`; `revert` → `block`; `unset` → `initial` for non-inherited `display` → `inline`. `span`: `initial` → `inline`; `revert` → `inline`; `unset` → `inline`.
- **E9 (one good ranking):** (1) Lower the competing rule/restructure so `.form .actions button` isn't a blanket override, or place base styles in an earlier `@layer`: best, but needs agreement. (2) Add a scoped modifier with equal-or-higher specificity (`.form .actions .btn-danger`): quick, grows specificity. (3) `!important`: fastest, hardest to undo; document it.
- **E10:** Lesson 01 error recovery: one invalid selector in the list invalidates the whole rule, so `:hover` styling is lost too. Fix: use real selectors (`:focus-visible` / `:focus-within`) and keep the list valid in old engines.
</details>

---

## 14. Active recall (without looking)

1. State the cascade sort criteria in order.
2. Why is the order of origin reversed for `!important`? What do animations and transitions do relative to important?
3. What does "per-property" mean in "the cascade is per-property"?
4. Which value is inherited: the declared, specified or computed value? Give an example where it matters.
5. When does defaulting happen, and what are its two outcomes?
6. Why don't form controls inherit your body font?
7. `unset` vs `inherit` vs `initial` vs `revert`?
8. Does inline `style` beat `!important` in a stylesheet?
9. Why is unitless `line-height` preferred?
10. *(From Lesson 01)* Name three CSS delivery methods and one trade-off of each.

---

## 15. Interview preparation

**Q1. Explain the cascade to a junior developer.**
*Model answer:* It's the algorithm that picks one value per property per element when several declarations compete. It sorts candidates by origin and importance, then context, inline style, layers, specificity and finally source order. The first criterion that differs decides. It runs independently for each property, so an element's style can combine winners from different rules.

**Q2. Does specificity always decide which rule wins?**
*Model answer:* No. Importance/origin, shadow context, inline style and cascade layers are all evaluated before specificity. A low-specificity `!important` beats a high-specificity normal rule; a one-class rule in a later layer beats an ID selector in an earlier layer.

**Q3. What's inherited and why?**
*Model answer:* Properties flagged "inherited" in their spec get the parent's *computed* value when no declaration applies; typically text/region properties like color, font, and line-height. Box properties don't, to avoid child boxes copying margins/borders/backgrounds. Custom properties inherit by default, which makes them ideal for theming.

**Q4. Why does `line-height: 1.5` behave differently from `150%`?**
*Model answer:* A unitless number is inherited as a number and recomputed against each descendant's font-size; a percentage (or length) is resolved on the declaring element and the resulting absolute length is inherited.

**Q5. `!important` reversal across origins: explain.**
*Model answer:* Normal order is UA < user < author so authors can design pages. For important declarations it is author < user < UA so users and the browser can enforce accessibility needs that pages cannot override.

**Q6. (Senior) How do you stop specificity wars in a large codebase?**
*Model answer:* Keep selectors flat (single class), adopt a naming/scoping strategy (CSS Modules, BEM, `@scope`), define explicit layers (reset → base → components → utilities → overrides) so ordering doesn't depend on specificity or file order, lower third-party specificity with `:where()` or wrap vendor CSS in a low layer, expose customization through custom properties, and enforce rules with linting (e.g., max specificity, no IDs, restricted `!important`).

**Q7. A style works in dev but not production in a Next.js app. Where do you look?**
*Model answer:* Cascade order: CSS chunk ordering and `<link>` placement differ between dev (style injection/HMR) and prod (extracted, code-split CSS), so rules that tie on specificity can resolve differently. I'd inspect which rule wins in DevTools, check import order and module boundaries, and remove the order dependency (higher-quality selectors/layers).

---

## 16. Key takeaways

- The cascade is a **lexicographic sort** per **element × property**: origin/importance → context → inline → layers → specificity → scope → order.
- **Importance reverses origin order**; **animations > normal author**; **transitions beat everything**.
- Specificity is *one* criterion, not the whole story; **layers come before specificity**.
- **Defaulting** applies only when nothing wins: inherited property → parent's **computed** value, else **initial**.
- Text-like properties inherit, box-like ones don't; **custom properties inherit**.
- UA styles beat inheritance (links, form controls, headings): they are declarations.
- Prefer architecture (layers, flat selectors, custom property hooks) over escalation (`!important`).

---

## 17. References

- CSS Cascading and Inheritance (cascade sorting, origins, importance): <https://drafts.csswg.org/css-cascade/>
- CSS Cascade Level 4 — W3C Recommendation: <https://www.w3.org/TR/css-cascade-4/>
- MDN — The cascade: <https://developer.mozilla.org/en-US/docs/Web/CSS/Cascade>
- MDN — Inheritance: <https://developer.mozilla.org/en-US/docs/Web/CSS/Inheritance>
- web.dev — Learn CSS: Cascade: <https://web.dev/learn/css/the-cascade>
- web.dev — Learn CSS: Inheritance: <https://web.dev/learn/css/inheritance>
- Chrome for Developers — View and change CSS: <https://developer.chrome.com/docs/devtools/css>

**Source classification:** 4.1–4.4, 4.7–4.11 *Standard*; 4.5, 4.6 *Standard (newer; check support for `@scope`)*; the "UA beats inheritance" examples depend on *engine-specific UA stylesheets* (implementation detail); section 9 and 12 are *recommendations/conventions*; the Next.js and Angular remarks are *framework-specific behavior*.

---

*Say `next` for Lesson 03 — Specificity, Source Order, `!important` and Layers.*
