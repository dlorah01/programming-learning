---
layout: default
title: "Lesson 06 — Selectors II: Pseudo-classes and Pseudo-elements"
---
# Lesson 06 — Selectors II: Pseudo-classes and Pseudo-elements

> Module 2 — Selectors and selector logic · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [05 — Selectors I](05_selectors_basic_and_combinators.md) · Next: Lesson 07 — Selectors III: `:is()`, `:where()`, `:not()`, `:has()` and selector strategy *(say `next`)*

**Prerequisites:** [Lesson 05](05_selectors_basic_and_combinators.md) (compound/complex selectors, attributes, combinators) and [Lesson 03](03_specificity_and_importance.md) (specificity columns).

---

## 0. Warm-up retrieval (from Lessons 01–05, answer before reading on)

1. What does `.a .b` match compared to `.a > .b` and `.a.b`?
2. What do `[a^=""]` and `[a*=""]` match?
3. Why doesn't `input[value="x"]` follow what the user types?
4. Specificity of `.field input[aria-invalid="true"] + .error`?
5. *(L01)* Why can't you write `a, a:fancy-new-pseudo { … }` safely?

(Answers: descendant / direct child / same element · nothing · CSS reads attributes, not live properties · `(0,3,1)` · one invalid selector invalidates the whole rule.)

---

## 1. Learning objectives

After this lesson you can:

1. Distinguish **pseudo-classes** (conditions on an element) from **pseudo-elements** (parts of an element that act like elements) and state their specificity and syntax rules.
2. Compute `:nth-child(an+b [of S])` selections by hand and explain `-child` vs `-of-type`.
3. Choose correctly among `:hover`, `:focus`, `:focus-visible`, `:focus-within`, `:active`, and explain `:visited`'s privacy restrictions.
4. Style form states with `:disabled`, `:checked`, `:required`, `:placeholder-shown`, `:valid/:invalid`, and the interaction-aware `:user-valid/:user-invalid`.
5. Use `::before/::after`, `::marker`, `::selection`, `::placeholder`, `::first-line/::first-letter`, `::backdrop`, `::file-selector-button` and know which properties each allows.
6. Explain what pseudo-elements are **not** (DOM nodes, event targets, selectable by combinators) and how they inherit.
7. Write robust, support-aware pseudo selectors (no vendor-prefixed pseudo in a shared list).
8. Debug pseudo states in DevTools (force state, inspect `::before` nodes).

---

## 2. Context and motivation

Attributes and tree position (Lesson 05) can't express everything you need to style:

- *"This link is being hovered / was visited / is keyboard-focused"*: **dynamic state** that lives in the browser, not in the markup.
- *"Every third list item"*, *"the first child"*: **position** among siblings, without adding classes.
- *"The first line of this paragraph"*, *"the list bullet"*, *"the text the user has selected"*: **parts of an element** that have no element of their own.

Pseudo-classes and pseudo-elements add exactly these two capabilities, **without changing your HTML**. The CSS Working Group's design principle is also visible here: where possible the browser maintains the state (focus, validity, `:checked`), so you don't need JavaScript to mirror it into classes.

---

## 3. Conceptual explanation (mental model)

```
 PSEUDO-CLASS  (single colon)               PSEUDO-ELEMENT  (double colon)
 "select the element IF it is in state X"   "select / create a PART of the element"

   a:hover        ← the same <a>, filtered     p::first-line   ← a fragment of the paragraph's text
   li:nth-child(2) ← the same <li>, filtered  div::before     ← a generated box inside the div
   input:checked  ← the same <input>          li::marker      ← the bullet box of the <li>
   specificity: counts as a CLASS (0,1,0)     specificity: counts as a TYPE (0,0,1)
```

**Pseudo-class = a filter on real elements.** It narrows *which elements* match.
**Pseudo-element = an extra virtual thing attached to a real element.** It is not in the DOM; the browser's layout engine creates (or exposes) it in the box tree.

A good mental picture: pseudo-classes are **adjectives** ("hovered link"); pseudo-elements are **sub-parts** ("the bullet of this list item").

---

## 4. Technical explanation

### 4.1 Syntax and the rules that apply to all

- Pseudo-class: `:name` or `:name(argument)`. Pseudo-element: `::name` (the double colon, introduced in CSS3, distinguishes them).
- **Legacy single-colon forms** `:before`, `:after`, `:first-line`, `:first-letter` are still accepted as pseudo-elements for CSS2 compatibility. Write `::` for all new code.
- A selector can contain **many pseudo-classes** but generally **one pseudo-element, and it must come last** (a few, like `::part()`, `::slotted()` and certain user-action pseudo-classes after them, are exceptions defined by their specs).
- **Specificity:** pseudo-class `(0,1,0)`, pseudo-element `(0,0,1)` (Lesson 03). `a:not([href]):hover::before` = `(0,2,2)`.
- **Unknown pseudo-class/element → the whole rule is invalid** (Lesson 01). Therefore never put **vendor-prefixed** pseudo-elements in the same selector list as standard ones:

```css
/* ✗ in Firefox the ::-webkit-… part is unknown → the entire rule is dropped */
input::placeholder, input::-webkit-input-placeholder { color: gray; }

/* ✓ separate rules */
input::placeholder { color: gray; }
input::-webkit-input-placeholder { color: gray; }   /* only if you must support very old WebKit */
```
(Today `::placeholder` is universally supported; the prefixed form is only needed for ancient browsers.)

### 4.2 Structural pseudo-classes (position in the tree)

| Selector | Matches |
|---|---|
| `:root` | the document element (`<html>`); specificity `(0,1,0)` |
| `:empty` | element with **no children** (element or text). Whitespace text has historically counted as content in browsers; test before depending on it |
| `:first-child` / `:last-child` / `:only-child` | first/last/only **element child** of its parent, **of any type** |
| `:first-of-type` / `:last-of-type` / `:only-of-type` | first/last/only among siblings **with the same element type** |
| `:nth-child(an+b [of S])` | position `an+b` (n = 0, 1, 2, …) among **all element siblings** (optionally only those matching `S`) |
| `:nth-last-child(an+b [of S])` | same, counted from the end |
| `:nth-of-type(an+b)` / `:nth-last-of-type(an+b)` | position among siblings of the same type |

**The `an+b` microsyntax.** Positions are **1-based**. The element is selected if its position equals `a·n + b` for some integer `n ≥ 0`.

| Expression | Selects (positions) |
|---|---|
| `3` | only the 3rd |
| `odd` = `2n+1` | 1, 3, 5, … |
| `even` = `2n` | 2, 4, 6, … |
| `3n` | 3, 6, 9, … |
| `3n+2` | 2, 5, 8, … |
| `n+4` | 4, 5, 6, … (4th onward) |
| `-n+3` | 3, 2, 1 → the **first three** |
| `n+2` **and** `-n+4` (both pseudo-classes) | 2, 3, 4 (a range) |
| `2n-1` | 1, 3, 5 (same as odd; n=1 → 1) |
| `:nth-last-child(-n+2)` | the last two |

**`of S` (Selectors 4):** `li:nth-child(2 of .item)` counts only siblings matching `.item`, then picks the 2nd of those. Specificity: the pseudo-class `(0,1,0)` **plus** the most specific selector in `S`. It is available in current evergreen engines (Chrome 111+, Firefox 113+, Safari); check your support matrix. It solves a classic bug: *zebra stripes break when rows are hidden*.

```css
/* Rows hidden with [hidden]/display:none are still siblings, so plain :nth-child stripes get uneven */
tbody tr:nth-child(odd of :not([hidden])) { background: var(--stripe); }
```

**`-child` vs `-of-type`:** `p:first-child` requires the paragraph to be the **first child of any kind**; if an `<h2>` comes first it matches **nothing**. `p:first-of-type` matches the first `<p>` regardless of preceding headings. (`-of-type` ignores classes; it only looks at the **tag name**.)

### 4.3 Link and location pseudo-classes

| Selector | Matches |
|---|---|
| `:link` | unvisited links (`<a href>`, `<area href>`) |
| `:visited` | visited links (privacy-restricted) |
| `:any-link` | `:link` or `:visited`: any element with an `href` that is a link |
| `:target` | element whose `id` equals the URL fragment (`#section`) |
| `:target-within` | *(not widely supported; avoid)* |

**`:visited` privacy rules.** To prevent history sniffing, browsers restrict `:visited` to a few **color-related** properties (e.g. `color`, `background-color`, `border-color`, `outline-color`, `text-decoration-color`, `column-rule-color`, SVG `fill`/`stroke`), ignore alpha transparency, and make `getComputedStyle` report the *unvisited* style. You cannot change layout or add images based on visited state.

**LVHA order** (Lesson 03): `a:link`, `a:visited`, `a:hover`, `a:active`; all are `(0,1,1)`, so later wins. Modern refinement: use `a:any-link` for general link styling, then `:hover`, then `:active`, and keep `:focus-visible` rules explicit.

### 4.4 User-action pseudo-classes

| Selector | Matches | Notes |
|---|---|---|
| `:hover` | element under the pointer **and its ancestors** | No equivalent for keyboard/touch; sticky on touch devices |
| `:active` | element being activated (mouse button down, touch, in some cases keyboard Space/Enter) | |
| `:focus` | element has focus | Matches for **mouse clicks too** |
| `:focus-visible` | element has focus **and** the browser decides a focus indicator should be visible | Heuristic: keyboard focus → yes; mouse click on a button → no; text fields → always yes |
| `:focus-within` | element **or any descendant** has focus | Great for wrapper highlighting |

**`:focus` vs `:focus-visible`:** use `:focus-visible` for the focus ring (what keyboard users need) and **never** remove the default outline without a visible replacement (Lesson 45):

```css
/* ✗ removes the focus indicator for everyone */
button:focus { outline: none; }

/* ✓ clear ring for keyboard focus, no ring for mouse clicks */
button:focus-visible { outline: 3px solid var(--focus-ring); outline-offset: 2px; }
```

**Hover on touch devices.** On touch screens `:hover` is emulated and can "stick" after a tap. Guard hover-only enhancements: `@media (hover: hover) { .card:hover { … } }` (Lesson 29). Never put **essential** information or actions in `:hover` only.

**`:focus-within` example:** highlight a whole search field when its inner input is focused:
```css
.search:focus-within { box-shadow: 0 0 0 3px var(--focus-ring); }
```

### 4.5 Form and input-state pseudo-classes

| Selector | Matches |
|---|---|
| `:enabled` / `:disabled` | form controls that can/can't be interacted with (`disabled` attribute, or inside a disabled `<fieldset>`) |
| `:checked` | checked checkbox/radio, selected `<option>` |
| `:indeterminate` | indeterminate checkboxes, radio groups with none checked, `<progress>` without value |
| `:default` | default option/submit button in a form/checked-by-default |
| `:required` / `:optional` | by the `required` attribute |
| `:read-only` / `:read-write` | editable or not (also matches non-form elements: `contenteditable`) |
| `:placeholder-shown` | input whose placeholder is currently displayed (empty) |
| `:valid` / `:invalid` | constraint validation state; applies **immediately on page load** |
| `:in-range` / `:out-of-range` | for `min`/`max` inputs |
| `:user-valid` / `:user-invalid` | like valid/invalid but only **after the user has interacted** (newer; verify support) |
| `:autofill` | field filled by the browser (prefixed forms exist) |

**The classic UX bug:** `input:invalid { border-color: red }` paints every `required` empty field red **before the user typed anything**. Options:

```css
/* Best (where supported): only after interaction */
input:user-invalid { border-color: var(--danger); }

/* Compatible approximation: needs a placeholder attribute (even a single space) */
input:not(:placeholder-shown):invalid { border-color: var(--danger); }
```
Alternatively mark touched fields with JS (`data-touched`) and select `[data-touched]:invalid`. Also remember that **`:disabled` is live state**, whereas `[disabled]` is the attribute; prefer the pseudo-class (it also covers disabled fieldsets).

**Custom checkbox pattern (state-driven, no JS):**
```css
input[type="checkbox"] { position: absolute; opacity: 0; }            /* keep it focusable, hide visually */
input[type="checkbox"] + label::before { content: ""; display: inline-block; inline-size: 1em; block-size: 1em; border: 2px solid currentcolor; }
input[type="checkbox"]:checked + label::before { background: var(--brand); }
input[type="checkbox"]:focus-visible + label::before { outline: 3px solid var(--focus-ring); outline-offset: 2px; }
```
(Full treatment, including `accent-color` and `appearance`, in Lesson 40.)

### 4.6 Other useful pseudo-classes (brief)

- `:lang(en)` matches by language (content language semantic, inherited from `lang` attributes).
- `:dir(rtl)` matches by text direction.
- `:scope` the scoping root (for `querySelector` contexts and `@scope`).
- `:defined` custom elements that are defined.
- Newer, check support before use: `:modal` (element in modal state, e.g. `dialog:modal`), `:popover-open`, `:open` (details/dialog/select open state), `:fullscreen`, `:picture-in-picture`, `:playing`/`:paused`.
- `:not()`, `:is()`, `:where()`, `:has()` → Lesson 07.
- Shadow DOM: `:host`, `:host()`, `:host-context()` (Angular emulates `:host` in its default encapsulation).

### 4.7 Pseudo-elements

| Pseudo-element | What it is | Allowed styling (summary) |
|---|---|---|
| `::before`, `::after` | generated boxes as the **first/last child** of the element (inline by default), created only if `content` is not `none`/`normal` | Any property; commonly decorative |
| `::first-line` | the first formatted line of a block container | Limited: font, color, background, `text-*`, `word-spacing`, `letter-spacing`, `line-height`, … (no box properties like margin/padding) |
| `::first-letter` | the first letter of the first line | Limited: font, color, background, `margin`, `padding`, `border`, `float`, `initial-letter` (limited support) |
| `::marker` | list bullet/number (on `display: list-item`, including `<summary>`) | Very limited: `color`, `font-*`, `content`, `white-space`, `text-*`, animation/transition properties |
| `::selection` | text highlighted by the user | `color`, `background-color`, `text-decoration`, `text-shadow`, `-webkit-text-stroke`… |
| `::placeholder` | the placeholder text of inputs/textareas | Font and color-like properties; opacity quirks (browsers dim by default) |
| `::file-selector-button` | the button inside `<input type="file">` | Most button styling |
| `::backdrop` | the full-viewport layer behind a **top-layer** element (`<dialog>` shown modally, fullscreen, popover) | background, filters (`backdrop-filter`); *not* inherited from the dialog (Lesson 21) |
| `::highlight(name)` | ranges registered with the CSS Custom Highlight API | Limited text-decoration/color properties |
| `::part(name)`, `::slotted(sel)` | Shadow DOM parts exposed by a component / slotted light-DOM nodes | The design-system theming channel for web components |
| `::cue`, `::spelling-error`, `::grammar-error`, `::target-text` | media captions / spell-check / text fragments | very limited |
| `::view-transition-*` | View Transitions API parts | Lesson 38 |
| `::-webkit-scrollbar`, `::-webkit-slider-thumb`, `::-moz-range-thumb`… | **non-standard** engine-specific parts | Avoid when standard alternatives exist (`scrollbar-color`, `scrollbar-width`, `accent-color`) |

**What pseudo-elements are *not*:**

- **Not in the DOM.** You can't `querySelector('::before')`. You *can* read styles: `getComputedStyle(el, '::before').content`. (DevTools shows `::before`/`::after` as pseudo nodes in the Elements tree.)
- **Not event targets.** Clicking `::before` dispatches events to the **originating element**. `pointer-events` affects it as part of that element.
- **Not combinator targets.** `::before + span` is meaningless.
- **Not for replaced elements** with no content box: `img::before`, `input::before` are ignored in most cases (a notable exception is `::placeholder` and engine-specific internal parts).
- **Inherit from the originating element** (Lesson 02): `.title { color: red }` → `.title::before` is red unless overridden.
- **Accessibility:** text in `content` may be exposed to assistive technology, depending on browser/AT. Don't put essential content only in generated content; decorative content should have empty text (`content: ""`) or use the alternative text syntax where supported (Lesson 39).

**`::before/::after` details (full treatment in Lesson 39):**
- `content` is **required** to generate the box (`content: ""` for purely decorative boxes).
- It's `display: inline` by default; give it `display: block` / `inline-block` or position it to set width/height.
- Values: strings, `attr(data-label)`, `counter()`, `url()`, `open-quote`, … and gradients/images (as `<image>`).

---

## 5. Syntax and examples

### Example A: A complete interactive button (React/Next/Angular identical)

```css
.btn { background: var(--btn-bg, #2563eb); color: #fff; border: 0; padding: .5em 1em; border-radius: .375rem; }

@media (hover: hover) {
  .btn:hover:not(:disabled) { background: var(--btn-bg-hover, #1d4ed8); }       /* hover only where hover exists */
}
.btn:active:not(:disabled)  { transform: translateY(1px); }
.btn:focus-visible          { outline: 3px solid var(--focus-ring, #93c5fd); outline-offset: 2px; }
.btn:disabled,
.btn[aria-disabled="true"]  { opacity: .5; cursor: not-allowed; }
```
Specificities: `.btn:hover:not(:disabled)` = `(0,3,0)` (`.btn` + `:hover` + the `:not()` argument `:disabled`), which is higher than `.btn:disabled` `(0,2,0)`. Writing `:not(:disabled)` into the hover rule means a disabled button never gets the hover color in the first place, so we don't need to win a specificity fight later (`:not()` in depth: Lesson 07).

### Example B: Navigation with structural and state selectors

```css
.nav li + li                        { margin-inline-start: 1rem; }          /* spacing without gap */
.nav a:any-link                     { color: var(--link); text-decoration: none; }
.nav a:any-link:hover               { text-decoration: underline; }
.nav a[aria-current="page"]         { font-weight: 600; }
.nav li:last-child                  { margin-inline-start: auto; }          /* push "Logout" right in a flex row */
```

### Example C: Data table with filtering (and the zebra bug)

```html
<table class="data">
  <tbody>
    <tr><td>Alice</td></tr>
    <tr hidden><td>Bob (filtered out)</td></tr>
    <tr><td>Cara</td></tr>
    <tr><td>Dan</td></tr>
  </tbody>
</table>
```
```css
/* ✗ counts the hidden row; Cara (3rd child, odd) gets striped like Alice: visible rows both look "odd" */
.data tbody tr:nth-child(odd)                      { background: #f3f4f6; }

/* ✓ count only visible rows */
.data tbody tr:nth-child(odd of :not([hidden]))    { background: #f3f4f6; }
```
If you can't rely on `of S` support, compute striping in JS/server or use a `data-stripe` attribute on visible rows.

### Example D: Form field states

```css
.field input:user-invalid,                       /* after interaction (newer) */
.field input[aria-invalid="true"]                { border-color: var(--danger); }
.field input:focus-visible                       { outline: 2px solid var(--focus-ring); }
.field input:disabled                            { background: var(--surface-muted); }
.field:focus-within label                        { color: var(--brand); }               /* label highlights when its field is focused */
.field input::placeholder                        { color: var(--fg-muted); opacity: 1; }  /* normalize browser dimming */
.field input:required + label::after, .field label:has(+ input:required)::after { content: " *"; } /* see Lesson 07 for :has() */
```

### Example E: Content typography with pseudo-elements

```css
.article > p:first-of-type::first-letter { font-size: 3em; float: inline-start; line-height: .8; padding-inline-end: .1em; }
.article ::selection                    { background: color-mix(in oklch, var(--brand) 30%, white); color: inherit; }
.article li::marker                     { color: var(--brand); font-weight: 700; }
.article a[href^="http"]::after         { content: " ↗"; font-size: .8em; }          /* decorative: keep accessible name correct */
```

### Example F: Dialog backdrop (preview of Lesson 21)

```css
dialog::backdrop { background: rgb(0 0 0 / .5); backdrop-filter: blur(2px); }
```

### Example G: Framework notes

- **React/Next.js:** these are plain CSS; CSS Modules handle pseudo-classes/elements fine (`.btn:hover`). State classes aren't needed when ARIA/`:disabled` exist.
- **Angular:** emulated encapsulation adds the attribute to the *originating element*, e.g. `.btn[_ngcontent-c1]::before`; pseudo-elements work naturally. For the component's own host element use `:host`; parent-to-child styling is the problem (Lesson 05, Lesson 55).
- **Web components/design systems:** expose `::part()` hooks and custom properties for theming.

---

## 6. Step-by-step behavior

### 6.1 How `:nth-child(odd of :not([hidden]))` is evaluated

For `<tr>` elements A (visible), B (`hidden`), C (visible), D (visible):

1. The browser filters siblings by `S = :not([hidden])` → `[A, C, D]`.
2. It numbers **only those**: A=1, C=2, D=3.
3. `odd` = positions 1, 3 → **A and D**. B is not in the list so it can't match (the subject must itself match `S`).
4. Specificity: `:nth-child` pseudo-class `(0,1,0)` + `S`'s most specific `(0,1,0)` for `[hidden]` inside `:not()` + `tr` `(0,0,1)` = `(0,2,1)`.

Plain `:nth-child(odd)` numbers **all four** (A=1, B=2, C=3, D=4) → A, C. After hiding B, C and A are both striped: wrong.

### 6.2 How `::before` gets created

1. Style calculation computes styles for the element **and** its `::before`; if `content` is `normal`/`none`, no pseudo box exists.
2. If `content: ""`, layout inserts an inline box as the element's first child (in the box tree, not the DOM).
3. The box is sized from its `content`, `display`, `width/height` (for `inline`, width/height are ignored), etc.
4. Paint draws it as part of the originating element's painting (with its own background/border). It participates in stacking contexts like any box.

This explains the **"my `::before` isn't visible"** bug: with `content: ""`, `background: red` and no `display`/size, an inline box with no content has 0 width and height. Add `display: block; inline-size: …; block-size: …` or position it.

---

## 7. Visual demonstration

```
<li class="item">Buy milk</li>
 ┌─────────────────────────────────────────────┐
 │ ● ← li::marker   Buy milk  ← li::first-line  │
 │ ┌ ::before ┐  (not in DOM; created by CSS)   │
 │ └──────────┘ ← box generated before content  │
 │                    [text selected] ← li::selection (highlight)
 └─────────────────────────────────────────────┘
 li:hover / li:focus-visible / li:nth-child(2)  → filters on the real <li>
```

`:nth-child` family:

```
 positions:        1   2   3   4   5   6   7   8   9  10
 :nth-child(odd)   ■   ·   ■   ·   ■   ·   ■   ·   ■   ·
 :nth-child(3n+2)  ·   ■   ·   ·   ■   ·   ·   ■   ·   ·
 :nth-child(-n+3)  ■   ■   ■   ·   ·   ·   ·   ·   ·   ·
 :nth-child(n+8)   ·   ·   ·   ·   ·   ·   ·   ■   ■   ■
 :nth-last-child(2)·   ·   ·   ·   ·   ·   ·   ·   ■   ·
```

---

## 8. Real-world applications

- **Admin panels / data tables:** zebra rows (`of S`), hover highlight (guarded by `(hover: hover)`), selected rows via `[aria-selected="true"]`, sticky `th` (Lesson 59).
- **Forms/design systems:** a complete state matrix (`:hover`, `:active`, `:focus-visible`, `:disabled`, `:user-invalid`, `::placeholder`) is a core part of every input primitive.
- **E-commerce:** hover/focus on product cards (`:focus-within` for card-as-link patterns), quantity steppers, badges via `::after`.
- **Marketing/content sites:** drop caps (`::first-letter`), custom bullets (`::marker`), selection colors (`::selection`), link affordances (`::after`).
- **Dialogs/popovers:** `::backdrop` styling, `:modal`/`:popover-open` state hooks (newer; verify support).
- **Web components:** `::part()` as the public theming API.

---

## 9. Alternatives and trade-offs

| Need | Pseudo-class/element | Alternative | Trade-off |
|---|---|---|---|
| Hover/focus styling | `:hover`, `:focus-visible` | JS classes | CSS is declarative, no JS lag; JS gives control (e.g. touch) |
| Decorative icons/bullets | `::before/::after` | Real `<svg>`/`<img>`/`<span>` | Pseudo: no markup, but not accessible content, harder to animate/interact; real elements: semantic and focusable |
| Zebra rows | `:nth-child` | classes from the server/JS | `:nth-child(… of S)` handles dynamic rows; classes work everywhere but need bookkeeping |
| Invalid-state styling | `:user-invalid` | `[aria-invalid]` set by JS | `:user-invalid` is automatic; ARIA approach is portable and also communicates state to AT |
| Custom checkbox | `:checked + label::before` | a component with real `role="checkbox"` | CSS-only is light and accessible when the native input stays; ARIA-only widgets need full keyboard handling |
| First letter/line | `::first-letter`, `::first-line` | Wrapped spans | Pseudo-elements adapt to layout; spans are explicit but brittle |
| Scrollbars | `scrollbar-width/-color` | `::-webkit-scrollbar` | Standard is simple and cross-browser; WebKit pseudo gives full control but is non-standard |

---

## 10. Common mistakes and misconceptions

1. `p:first-child` expecting "the first paragraph" (use `p:first-of-type`).
2. Believing `:nth-child` ignores hidden/filtered elements.
3. `:nth-child(n+3)` misreading (3rd and later) and `:nth-child(-n+3)` (first three).
4. `outline: none` on `:focus` with no replacement.
5. Using `:focus` for rings (shows on mouse clicks) instead of `:focus-visible`.
6. Putting essential actions behind `:hover`.
7. Expecting `:visited` to change layout/backgrounds with images.
8. `input:invalid` styling pre-interaction.
9. `::before` without `content`, or with `content` but no `display`/size.
10. Assuming `::before` is in the DOM, clickable independently, or selectable with combinators.
11. Styling `::marker` with properties it doesn't allow (`padding`, `margin`).
12. Mixing vendor-prefixed pseudo-elements and standard ones in one selector list.
13. `img::before`, `input::before`.
14. Using `a:hover` before `a:link` (Lesson 03).
15. `:empty` expecting it to ignore whitespace-only text.
16. Using `:hover`-only dropdown menus that keyboard users can't open (use `:focus-within` + proper disclosure patterns, Lesson 60).
17. Treating `getComputedStyle(el)` as including `::before` values (pass the pseudo as second argument).

---

## 11. Debugging techniques

1. **Force state in DevTools:** Elements → Styles → `:hov` button → toggle `:hover`, `:active`, `:focus`, `:focus-visible`, `:focus-within`, `:visited`, and (Chrome) `:target`. Inspect and edit the state rules without moving the mouse.
2. **See pseudo-elements:** the Elements panel shows `::before`/`::after`/`::marker`/`::backdrop` nodes (backdrop under `#top-layer`). Select them to see their Styles.
3. **Check generated content:** `getComputedStyle($0, '::before').content` and `.display`.
4. **`nth-` debugging:** `[...$0.parentElement.children].indexOf($0) + 1` gives the 1-based position; compare against the formula. `$0.matches(':nth-child(3n+2)')`.
5. **Why isn't `:focus-visible` showing?** Click vs keyboard; test by Tab. Inspect `document.activeElement`.
6. **Form validity:** `$0.validity`, `$0.matches(':invalid')`, `$0.checkValidity()`.
7. **Rule missing from Styles?** Likely an invalid pseudo (typo/unsupported) invalidated the entire rule, so check the selector list for unsupported or prefixed pseudos.
8. **Emulate media:** DevTools → Rendering → emulate `hover: none` / `prefers-reduced-motion` to test guards.

---

## 12. Best practices

- Style **focus** with `:focus-visible` (+ `:focus-within` for wrappers); keep a visible indicator with ≥ 3:1 contrast against adjacent colors (Lesson 45).
- Guard hover-only enhancements with `@media (hover: hover)`; never hide essential content behind hover.
- Prefer **semantic state** (`:disabled`, `:checked`, `[aria-*]`) over bespoke classes.
- Use **`::before/::after` for decoration**, not content; keep the real content in the DOM.
- Keep **vendor-prefixed pseudo-elements** in separate rules.
- Use `-of-type` when you mean "the first/last/nth of this tag".
- Don't depend on `:empty` quirks; use `:has()`/classes if needed (Lesson 07).
- Use `:user-invalid` (with an `aria-invalid` fallback) for validation UX; test support.
- Order link/state rules deliberately (LVHA) and keep them in one place per component.
- Test states with DevTools' forced-state toggles and with the keyboard.

---

## 13. Exercises

**Lab markup**
```html
<ul class="list"><li>1</li><li>2</li><li>3</li><li>4</li><li>5</li><li>6</li><li>7</li><li>8</li><li>9</li><li>10</li></ul>

<div class="box">
  <h2>Title</h2>
  <p>A</p><p>B</p>
  <span>x</span>
  <p>C</p>
</div>

<form>
  <input id="a" type="text" required placeholder=" ">
  <input id="b" type="text" disabled>
  <input id="c" type="checkbox" checked>
  <label for="c">Subscribe</label>
</form>
```

**E1 — `an+b` math.** Which `li` positions does each select? `:nth-child(3n+2)`, `:nth-child(-n+3)`, `:nth-child(n+8)`, `:nth-last-child(2)`, `:nth-child(even)`, `:nth-child(n+3):nth-child(-n+6)`, `:nth-child(2n-1)`, `:nth-last-child(-n+2)`.

**E2 — `-child` vs `-of-type`.** On `.box`, predict the matched elements for: `p:first-child`, `p:first-of-type`, `p:last-child`, `p:nth-child(2)`, `p:nth-of-type(2)`, `span:only-of-type`, `h2:first-child`, `p:nth-last-of-type(1)`, `:only-child`.

**E3 — Focus.** For a `<button>` and an `<input type="text">` and a `<div tabindex="0">`: when does `:focus` match vs `:focus-visible` after (a) a mouse click and (b) tabbing? (Verify in your browser.)

**E4 — Forms.** Write CSS so that: (a) required empty fields are **not** red on load; (b) after the user leaves an invalid field it turns red (with `:user-invalid`, and a fallback using `:placeholder-shown` for browsers without it); (c) the checkbox's label gets a ✓ box built with `::before`; (d) the keyboard focus ring appears on that `::before`.

**E5 — Specificity.** Compute: `a:not([href]):hover::before`, `li:nth-child(2n+1 of .item)`, `*::before`, `::selection`, `:root` vs `html`, `.btn:hover:not(:disabled)`.

**E6 — Pseudo-element rules.** Which of these work, and why/why not? (a) `img::before { content: "★" }` (b) `li::marker { padding: 10px }` (c) `p::first-line { margin-top: 2rem }` (d) `.btn::before { background: red }` (no `content`) (e) `input::placeholder, input::-webkit-foo { color: gray }` in Firefox (f) `.title::before` where `.title { color: red }` and no color on `::before`.

**E7 — Debug.** (a) After filtering a table by adding `hidden` to rows, stripes are uneven. (b) A card's hover lift "sticks" on phones. (c) `button:focus { outline: none }` was added "because the ring looks ugly". (d) `.card::before { content: ""; background: gold }` shows nothing. (e) A hover-only dropdown can't be opened from the keyboard. Give the diagnosis and fix for each.

**E8 — Code review.**
```css
a:hover { color: red }
a:link { color: blue }
button:focus { outline: none }
input:invalid { border: 2px solid red }
.tooltip:hover::after { content: attr(data-tip); }
li:first-child, li::-moz-foo { margin: 0 }
.row:nth-child(2n+0) .cell:nth-child(2n+0) { background: #eee }
```

**E9 — Interleaving (L03/L05).** (a) With `a:link { color: blue }` and `.nav a { color: black }` which wins on an unvisited link? (b) What is the specificity of each? (c) Rewrite so that the nav link color wins regardless of order using a single class, and ensure `:hover` still works.

**E10 — Design.** Specify the complete state matrix (default, hover, active, focus-visible, disabled, loading, invalid) for a `<TextInput>` primitive in a design system, as CSS selectors only (no classes for native states), and explain which states also need `aria-*` attributes.

<details markdown="1">
<summary><strong>Self-check answers (attempt first)</strong></summary>

- **E1:** `3n+2` → 2,5,8 · `-n+3` → 1,2,3 · `n+8` → 8,9,10 · `:nth-last-child(2)` → 9 · `even` → 2,4,6,8,10 · `n+3` ∩ `-n+6` → 3,4,5,6 · `2n-1` → 1,3,5,7,9 · `:nth-last-child(-n+2)` → 9,10.
- **E2:** DOM order: `h2, p(A), p(B), span, p(C)`. `p:first-child` → none (first child is `h2`). `p:first-of-type` → A. `p:last-child` → C (last child of the div). `p:nth-child(2)` → A (second child). `p:nth-of-type(2)` → B. `span:only-of-type` → the span. `h2:first-child` → h2. `p:nth-last-of-type(1)` → C. `:only-child` → none.
- **E3:** Button: mouse click → `:focus` yes, `:focus-visible` typically **no**; Tab → both. Text input: both match in either case (text entry expects the keyboard). `div[tabindex=0]`: click → `:focus` yes, `:focus-visible` usually no; Tab → both. (Heuristics are defined by the spec but implemented by the browser; verify.)
- **E4:**
  ```css
  input:user-invalid { border-color: crimson; }                                  /* modern */
  @supports not selector(:user-invalid) {
    input:not(:placeholder-shown):invalid { border-color: crimson; }             /* fallback; needs placeholder (here " ") */
  }
  #c { position: absolute; opacity: 0; }
  #c + label::before { content: ""; display: inline-block; inline-size: 1em; block-size: 1em; border: 2px solid currentcolor; margin-inline-end: .5em; vertical-align: -.15em; }
  #c:checked + label::before { content: "✓"; text-align: center; line-height: 1; }
  #c:focus-visible + label::before { outline: 3px solid #93c5fd; outline-offset: 2px; }
  ```
  (Using an ID in the lab only for brevity; use classes in real code. `@supports selector()` is supported in current evergreen engines; check support.)
- **E5:** `a:not([href]):hover::before` → `(0,2,2)` · `li:nth-child(2n+1 of .item)` → `(0,2,1)` · `*::before` → `(0,0,1)` · `::selection` → `(0,0,1)` · `:root` `(0,1,0)` vs `html` `(0,0,1)` · `.btn:hover:not(:disabled)` → `(0,3,0)`.
- **E6:** (a) `img` has no content box → `::before` not generated (ignored). (b) `::marker` allows only a small property set; `padding` isn't one → ignored. (c) `::first-line` doesn't allow box properties like margin → ignored. (d) no `content` → no box → nothing. (e) In Firefox the unknown `-webkit-foo` pseudo invalidates the whole rule, so the `::placeholder` part is dropped too; split the rules. (f) it inherits `color: red` from the originating element.
- **E7:** (a) hidden rows still count in `:nth-child` → use `:nth-child(odd of :not([hidden]))`. (b) `:hover` emulation on touch → wrap in `@media (hover: hover)`. (c) removes the keyboard focus indicator (accessibility failure) → `:focus-visible { outline: … }` and leave the default/replace it. (d) inline box with no size → `display: block; inline-size/block-size` (or position). (e) hover-only → use a button with `aria-expanded` and `:focus-within`/state attributes (Lesson 60).
- **E8:** `a:hover` before `a:link` (order bug; use `a:any-link` then `:hover`) · `button:focus { outline: none }` (remove, use `:focus-visible` with a replacement) · `input:invalid` (pre-interaction red; use `:user-invalid`) · tooltip only on `:hover` (not keyboard-accessible; add `:focus-visible`/`:focus-within`, and generated content isn't reliably announced) · `li::-moz-foo` in the same list invalidates `li:first-child` in other browsers (separate rule) · `2n+0` is just `2n`/`even`; and the nested structural selectors couple to table structure (use `:nth-child(even)` or a class/`of S`).
- **E9:** (a) and (b) `a:link` is `(0,1,1)` and `.nav a` is `(0,1,1)`: equal specificity, so **source order** decides, which is the trap (whichever rule comes later wins). (c) `.nav__link { color: … }` → `(0,1,0)` loses to `a:link` `(0,1,1)`! Instead use `.nav__link:any-link` `(0,2,0)` (and `.nav__link:any-link:hover`), or put UA-like link rules in a lower `@layer base` so component rules win without arithmetic.
- **E10 (sample):**
  ```css
  .input                       { … }
  .input:hover:not(:disabled)  { border-color: var(--border-strong); }   /* inside @media (hover:hover) */
  .input:focus-visible         { outline: 2px solid var(--focus-ring); outline-offset: 1px; }
  .input:disabled              { background: var(--surface-muted); cursor: not-allowed; }
  .input[aria-busy="true"]     { background-image: var(--spinner); }       /* loading: semantic attribute */
  .input:user-invalid, .input[aria-invalid="true"] { border-color: var(--danger); }
  .input::placeholder          { color: var(--fg-muted); opacity: 1; }
  ```
  `aria-invalid`, `aria-busy`, `aria-describedby` (error text) need attributes because assistive tech can't see CSS state; `:disabled`, `:required`, `:user-invalid` are native and need no extra markup.
</details>

---

## 14. Active recall (without looking)

1. Pseudo-class vs pseudo-element: definition, syntax, specificity.
2. Explain `:nth-child(an+b)`: what `n` ranges over; give `odd`, `-n+3`, `n+4`.
3. `:first-child` vs `:first-of-type`? `:nth-child(2 of .x)`?
4. When does `:focus` match but `:focus-visible` not?
5. What can `:visited` change, and why?
6. Why is `input:invalid` problematic, and what's the modern alternative?
7. Why must `::before` have `content`? Why might it be invisible?
8. List five pseudo-elements and one restriction of each.
9. What are pseudo-elements *not*? (DOM, events, combinators…)
10. Why shouldn't you mix `::-webkit-…` and standard selectors in one list?
11. *(L05)* `.a > .b` vs `.a + .b` vs `.a ~ .b`?
12. *(L03)* `a:link` and `.nav a`: who wins at equal specificity?

*(Re-asked in Lesson 07 and Review R02.)*

---

## 15. Interview preparation

**Q1. Difference between a pseudo-class and a pseudo-element?**
*Model answer:* A pseudo-class selects existing elements based on state or position (`:hover`, `:nth-child`), written with one colon and counted as a class in specificity. A pseudo-element addresses a part of an element or a generated box that isn't a DOM node (`::before`, `::marker`, `::first-line`), written with two colons and counted as a type. Pseudo-elements appear last in a selector and aren't event targets themselves.

**Q2. `:focus` vs `:focus-visible` vs `:focus-within`?**
*Model answer:* `:focus` matches any focused element, including after mouse clicks. `:focus-visible` matches when the browser decides a focus indicator should show (keyboard focus, text inputs), so it's what you use for rings. `:focus-within` matches an element when it or a descendant is focused, useful for composite controls. Never remove outlines without a replacement.

**Q3. How would you stripe table rows that can be filtered?**
*Model answer:* `tr:nth-child(odd of :not([hidden]))` so only visible rows are counted; otherwise hidden rows break the alternation. Check support or fall back to server/JS-assigned classes.

**Q4. Why shouldn't hover be the only way to reveal content?**
*Model answer:* Touch devices have no true hover and keyboard users can't trigger it, so essential content/controls need focus/click equivalents; guard hover effects with `@media (hover: hover)`.

**Q5. What are limitations of `::before/::after`?**
*Model answer:* They need `content`, aren't in the DOM, can't be targeted by events/JS directly, don't apply to replaced elements, may or may not be exposed to assistive tech, and shouldn't hold essential content.

**Q6. How do you style form validity without annoying users?**
*Model answer:* Use `:user-invalid`/`:user-valid` where supported, otherwise `:not(:placeholder-shown):invalid` or JS-set `aria-invalid`/`data-touched`. `:invalid` alone flags empty required fields on load.

**Q7. (Senior) A third-party CSS file uses `::-webkit-scrollbar` and `::-moz-…` selectors together and breaks in Firefox. Why?**
*Model answer:* Selectors with unknown pseudo-elements invalidate the whole rule; combining prefixed and standard or other-engine selectors in one list makes the engine that doesn't know one drop all of them. Split into per-engine rules or use standard properties such as `scrollbar-color`/`scrollbar-width`.

---

## 16. Key takeaways

- **Pseudo-class = filter (`:`, `(0,1,0)`); pseudo-element = virtual part (`::`, `(0,0,1)`)**, last in the selector.
- `:nth-child(an+b)` counts **all element siblings** (1-based); `of S` filters the counting set; `-of-type` counts by tag.
- Focus: `:focus-visible` for rings, `:focus-within` for wrappers, never `outline: none` alone; hover: guard with `(hover: hover)`.
- `:visited` is privacy-restricted to color-like properties.
- Forms: prefer native state pseudo-classes; `:user-invalid` for post-interaction validation; keep ARIA in sync for assistive tech.
- `::before/::after` need `content`, are inline by default, are not in the DOM, not event targets, and not for replaced elements.
- Unknown pseudo → whole rule invalid: **never mix vendor-prefixed and standard pseudos in one list**.

---

## 17. References

- Selectors Level 4 (pseudo-classes): <https://www.w3.org/TR/selectors-4/>
- CSS Pseudo-Elements Module Level 4: <https://www.w3.org/TR/css-pseudo-4/>
- CSS Generated Content (`content`): <https://www.w3.org/TR/css-content-3/>
- MDN: Pseudo-classes: <https://developer.mozilla.org/en-US/docs/Web/CSS/Pseudo-classes>
- MDN: Pseudo-elements: <https://developer.mozilla.org/en-US/docs/Web/CSS/Pseudo-elements>
- MDN: `:nth-child()`: <https://developer.mozilla.org/en-US/docs/Web/CSS/:nth-child>
- MDN: `:focus-visible`: <https://developer.mozilla.org/en-US/docs/Web/CSS/:focus-visible>
- MDN: `:user-invalid`: <https://developer.mozilla.org/en-US/docs/Web/CSS/:user-invalid>
- web.dev: Learn CSS: Pseudo-classes / Pseudo-elements: <https://web.dev/learn/css/pseudo-classes>, <https://web.dev/learn/css/pseudo-elements>
- Chrome for Developers: force element state: <https://developer.chrome.com/docs/devtools/css/reference>

**Source classification:** 4.1–4.7 *Standard* (Selectors 4, Pseudo-Elements 4, HTML/Forms); `:focus-visible` heuristics *browser-implemented per spec guidance*; `:user-invalid`, `:modal`, `:popover-open`, `:open`, `of S`: *newer; verify support*; `::-webkit-*`/`::-moz-*` *non-standard engine specifics*; Angular/React notes *Framework-specific*; sections 9 and 12 *Recommendations*.

---

*Say `next` for Lesson 07: Selectors III: `:is()`, `:where()`, `:not()`, `:has()` and selector strategy.*
