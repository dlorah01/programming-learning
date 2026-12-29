---
layout: default
title: "Lesson 01 — How CSS Works: Syntax, Delivery, Parsing, and the Rendering Pipeline"
---
{% raw %}

# Lesson 01 — How CSS Works: Syntax, Delivery, Parsing, and the Rendering Pipeline

> Module 1 — CSS foundations and mental models · Lesson 1 of 4 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Next: Lesson 02 — The Cascade and Inheritance *(say `next`)*

**Prerequisites:** basic HTML. Nothing else. You already use CSS daily; this lesson rebuilds the foundation at a technical level so every later lesson (cascade, layout, performance) has something precise to hang on.

---

## 1. Learning objectives

By the end of this lesson you should be able to:

1. Describe CSS as a **declarative, error-tolerant, rule-based language** and say what that implies for how you debug it.
2. Name every part of a stylesheet (rulesets, selectors, declarations, at-rules, comments) using precise terminology.
3. Predict exactly what a browser does with **invalid** CSS (unknown property, bad value, missing semicolon, bad selector in a list).
4. List every way CSS enters a document and explain the **performance and ordering** consequences of each.
5. Explain what a **user-agent stylesheet** is, find it in DevTools, and say why it matters (including quirks mode).
6. Sketch the pipeline **bytes → tokens → CSSOM → style → layout → paint → composite**, and say which stage a given problem belongs to.
7. Explain how the three **origins** (UA, user, author) relate, as a preview of the cascade.

---

## 2. Context and motivation

### The problem CSS solves
HTML describes *structure and meaning* (a heading, a list, a form). It deliberately says nothing about *presentation*. Early web pages mixed the two (`<font color="red">`, `<center>`), which made sites impossible to restyle, impossible to adapt to different devices, and inaccessible to users who needed different presentation.

CSS (Cascading Style Sheets) separates the concerns: **one document, many presentations**. Its design goals explain a lot of "weird" behavior you will meet later:

| Design goal | Consequence you will see |
|---|---|
| Multiple style sources must coexist (browser, user, page author) | The **cascade** exists: a defined algorithm resolves conflicts |
| Pages must survive browsers that don't know newer features | **Error recovery**: unknown things are skipped, not fatal |
| One declaration should style many elements | **Selectors** and **inheritance** |
| Layout must adapt to unknown viewport/user settings | Values are **relative and resolved late** (percentages, `auto`, `em`, intrinsic sizing) |

### A short history (why the platform looks the way it does)
- **1994** — Håkon Wium Lie proposes CSS; Bert Bos collaborates on the design. The "cascading" idea (multiple sheets, weighted) is there from the start.
- **1996** — **CSS1** becomes a W3C Recommendation: fonts, colors, margins, basic box model.
- **1998** — **CSS2**: positioning, `z-index`, media types, tables. It was under-specified in places, so browsers diverged.
- **2011** — **CSS 2.1** (a corrected, implementable CSS2) becomes a Recommendation, after a very long process. Real interoperability finally arrives.
- **2000s–today** — **CSS3 is not one spec**. CSS was split into **modules** (Selectors, Backgrounds & Borders, Flexbox, Grid, Color…), each versioned independently as "Level 3", "Level 4"… There will not be a "CSS4"; instead, the CSS Working Group publishes periodic **snapshots** of what is stable.
- **~2017 onward** — Grid and custom properties reach broad support; the 2020s bring container queries, `:has()`, cascade layers, nesting, new color spaces, and more. We cover these in later modules with support status verified at that time.

> **Why history matters for you:** many "legacy" techniques (floats for layout, clearfix, `*zoom`, vendor-prefix soup) are workarounds for missing features. Knowing *why* they existed tells you when you can safely delete them.

---

## 3. Conceptual explanation (intuitive mental model)

Think of CSS as **a list of conditional style instructions** that the browser evaluates against a tree:

> "For every element that matches *this condition*, set *these properties* to *these values*."

You do not write a *program* that runs top to bottom changing things. You supply **rules**; the browser decides, for every element and every property, which rule wins, and then computes a final value. Order of rules matters only as one tie-breaker inside that decision (Lesson 02).

Three metaphors worth keeping:

1. **A legal system, not a script.** Many laws (rules) from different authorities (UA, user, author) may apply to one person (element). A precedence procedure decides which law governs each question (property).
2. **A spreadsheet.** Values are *derived*: `em`, percentages, `var()`, `calc()` resolve from other values. Change an input and dependent values recompute.
3. **A pipeline.** CSS is one input to a multi-stage rendering pipeline. A "CSS bug" is nearly always a bug in one specific stage. Learning to *name the stage* is half of debugging.

---

## 4. Technical explanation (precise rules)

### 4.1 Anatomy of a stylesheet

```css
/* A comment. Only this syntax exists. */

@import url("reset.css") layer(reset);        /* at-rule (statement form) */

.card > .title,                               /* selector list: two complex selectors */
.card .subtitle {                             /* ← prelude ends at "{" */
  color: #1f2937;                             /* declaration: property : value ; */
  margin-block: 0.5rem 1rem;
}                                             /* ← end of declaration block */

@media (min-width: 48rem) {                   /* at-rule (block form) containing rules */
  .card { padding: 2rem; }
}
```

Terminology (use it precisely; interviewers do):

| Term | Meaning | Example |
|---|---|---|
| **Stylesheet** | A list of rules | the whole file |
| **Style rule / ruleset** | selector list + `{ declaration block }` | `.card { … }` |
| **At-rule** | Starts with `@`; either a statement ending in `;` or a block | `@import …;`, `@media … { }` |
| **Selector (list)** | The condition: *which elements?* | `.card > .title, .card .subtitle` |
| **Declaration block** | `{ … }` containing declarations | |
| **Declaration** | `property: value` (optionally `!important`) | `color: red` |
| **Property** | What aspect to style | `color` |
| **Value** | What to set it to; made of tokens, keywords, functions | `#1f2937`, `0.5rem 1rem`, `calc(1rem + 2vw)` |
| **Function** | `name( … )` producing a value | `rgb()`, `var()`, `clamp()` |
| **Shorthand / longhand** | `margin` vs `margin-top`… | |

### 4.2 Tokenization and whitespace

The CSS Syntax specification defines how text becomes **tokens** (identifiers, numbers, dimensions like `12px`, strings, functions, delimiters). Parsing happens on tokens, not on characters. Practical consequences:

- Whitespace/newlines between tokens are insignificant: `margin:0 auto` and a multi-line version are identical.
- Whitespace **is** significant in some places: inside strings and `url()`, between compound and complex selectors (`.a .b` ≠ `.a.b`), and required around `+` and `-` inside `calc()` (`calc(1px+2px)` is invalid; `calc(1px + 2px)` is valid).
- **Case:** property names, keywords and at-rule names are ASCII case-insensitive (`COLOR: RED` works, though don't write it). **Class and ID selector matching is case-sensitive in standards mode** (but case-insensitive in quirks mode, see 4.7). **Custom property names are case-sensitive** (`--Gap` ≠ `--gap`).
- Comments are `/* … */` only. `// comment` is *not* a comment: it becomes part of the next declaration/selector and breaks it (see 4.3).
- Identifiers may contain letters, digits, `-`, `_`, non-ASCII characters, and escapes; they can't start with a digit. `.2col` is not a valid class selector; write `.\32 col` or rename it.

### 4.3 Error recovery (the most important part of the syntax)

CSS parsers must follow **defined recovery rules**. The guiding principle: *drop the smallest thing that is wrong, then continue.*

| Situation | Result |
|---|---|
| Unknown **property** (`colour: red`) | That declaration is dropped. Other declarations in the block still apply. |
| Known property, **invalid value** (`width: banana`) | That declaration is dropped. A *previous* valid declaration for the same property (earlier in the cascade) remains in force. |
| **Missing semicolon** between declarations | Two declarations merge into one garbage declaration → both lost. |
| `//` comment | Swallowed into the following text → following declaration usually lost. |
| **Unknown selector** (`a:unknown-pseudo`) in a *comma-separated list* | The **entire rule is invalid and ignored** (every selector in that rule). |
| Unknown **at-rule** (`@frobnicate { … }`) | Ignored along with its block. |
| Unclosed `{` at end of file | The block is closed automatically at EOF. |
| Extra stray `}` | Generally recovered from by skipping to a safe point. Don't rely on it. |

Worked example:

```css
.btn {
  color: white
  background: blue;      /* missing ; above → the parser sees:  color: "white background: blue"  */
  padding: 8px 16px;     /* this one is fine */
}
```

The first "declaration" is `color: white background: blue`. That is not a valid `color` value, so it is dropped. Result: the button has **neither** `color` nor `background` from this rule, but **does** have `padding`. This is a classic bug where "half my rule works".

Second example:

```css
h1, h2:fancy-new-pseudo { margin: 0; }
```

If the browser doesn't know `:fancy-new-pseudo`, the *whole rule* is dropped, so `h1` loses its `margin: 0` too. That is why you should **not** combine a brand-new selector with old ones in a single selector list (the exception is selectors passed *inside* `:is()` / `:where()`, which use a *forgiving* list; Lesson 07).

**Why error recovery exists:** it is what lets you ship new CSS to old browsers. It is also the basis of **progressive enhancement by duplication**:

```css
.hero { color: #336699; }                 /* every browser understands this */
.hero { color: oklch(55% 0.1 250); }      /* old engines drop this line; new engines use it */
```

> **Edge case — `var()` breaks this trick.** A declaration containing `var()` is accepted at parse time regardless of whether the final substituted value will be valid. If the substitution later fails, the property becomes invalid **at computed-value time** and behaves like `unset`; it does **not** fall back to the earlier declaration. We return to this in Lessons 04 and 34.

### 4.4 Styles come from three origins

Every declaration belongs to a stylesheet with an **origin**:

1. **User-agent (UA)** — the browser's built-in defaults (`h1` is bold and large, `a` is blue/underlined, `div` is `display: block`).
2. **User** — the person's own preferences (e.g. browser-level settings, assistive tools, user stylesheets in browsers that support them). Rare but important for accessibility.
3. **Author** — *your* CSS.

Preview of the cascade (full treatment in Lesson 02): for **normal** declarations, author beats user beats UA. For `!important` declarations the order is **reversed** (UA important > user important > author important). That reversal exists so a user who *needs* large text or high contrast can override a page.

### 4.5 Ways to get CSS into a document

| Method | Syntax | Notes |
|---|---|---|
| External stylesheet | `<link rel="stylesheet" href="app.css">` | Standard, cacheable, discovered early by the HTML preload scanner, **render-blocking** |
| Embedded | `<style> … </style>` | No extra request; not cached separately; good for small critical CSS |
| Inline style attribute | `<p style="color:red">` | No selector; declarations only; highest priority among *normal* author declarations; can't express media queries or pseudo-classes |
| `@import` | `@import url("x.css");` at the top of a stylesheet | Discovered only **after** the importing CSS downloads and parses → serial waterfall; avoid in production |
| JS: CSSOM | `el.style.color = 'red'`; `sheet.insertRule(...)` | Mutates inline style or a stylesheet's rules at runtime |
| JS: constructed stylesheets | `const s = new CSSStyleSheet(); s.replaceSync(css); document.adoptedStyleSheets = [s]` | Shareable across shadow roots; used by web components and some CSS-in-JS runtimes |
| HTTP `Link:` header, `<link rel="preload" as="style">` | | Hints/loads earlier; preload does not apply the sheet by itself |

**Ordering and blocking facts (important for performance later, Lesson 50):**

- A `<link rel="stylesheet">` blocks **rendering** (the browser avoids painting unstyled content) and also delays **script execution** that comes after it, because scripts may query styles (`getComputedStyle`).
- A `<link>` with a `media` attribute that doesn't currently match (`media="print"`) still downloads but is **not render-blocking**.
- `@import` must appear before any other rules, except `@charset` and `@layer` statements.
- The relative **source order** of `<link>`/`<style>` elements is part of the cascade (later sheets win ties, Lesson 02).

### 4.6 What the browser does with your CSS (parse → CSSOM)

1. **Bytes → characters.** Decoded using the HTTP charset, a BOM, or `@charset`; UTF-8 is the default you want.
2. **Characters → tokens → rules.** The tokenizer/parser (per the CSS Syntax spec) produces a list of rules and declarations, applying the recovery rules from 4.3.
3. **Rules → CSSOM.** The **CSS Object Model** is the in-memory, scriptable representation: `document.styleSheets[0].cssRules[0].style.color`. Engines also build optimized internal structures (e.g. indexing rules by rightmost class/ID/tag so lookups are fast).
4. The HTML parser independently builds the **DOM**.

Note: DOM and CSSOM are separate trees. The DOM knows elements and attributes; the CSSOM knows rules and declarations. **Style calculation** is what joins them (4.8).

### 4.7 User-agent stylesheet, quirks mode, and "reset" styles

The browser ships a default stylesheet. The HTML Standard's *Rendering* section documents a suggested one; engines implement their own variants. Examples (typical values; engines differ in details):

```css
/* conceptual UA stylesheet excerpt */
html, body, div, p, h1, ul, section { display: block; }
body { margin: 8px; }
h1   { font-size: 2em; font-weight: bold; margin-block: 0.67em; }
a:-webkit-any-link { color: -webkit-link; text-decoration: underline; }  /* engine-specific pseudo */
ul   { padding-inline-start: 40px; list-style-type: disc; }
```

Consequences:

- The 8px margin around your page and the big gaps above `h1` are **not** "browser bugs": they are real rules from the UA origin, which you override with author rules.
- The UA sheet has the **lowest priority** of normal declarations, but because it applies to *every* page, many "mystery" styles come from it.
- `display: block` on `div` is a UA default. HTML elements don't intrinsically "be" block; CSS says so. (This matters in Lesson 12.)
- **Resets/normalizers** (e.g. `* { margin: 0; box-sizing: border-box }`) are author CSS that reduce UA differences. They're a convention, not a requirement. Modern minimal resets are a few lines.

**Quirks mode.** Without `<!DOCTYPE html>`, browsers fall back to *quirks mode*, emulating 1990s behavior: different box-model details in some cases, table/`line-height` quirks, **case-insensitive class/ID matching**, and more. Always start documents with `<!DOCTYPE html>`. You can verify with `document.compatMode` (`"CSS1Compat"` = standards, `"BackCompat"` = quirks).

### 4.8 From CSS to pixels: the rendering pipeline (overview)

```
HTML bytes ─► tokens ─► DOM ───────────┐
                                       ├─► STYLE CALCULATION ─► LAYOUT ─► PAINT ─► COMPOSITE ─► screen
CSS bytes ─► tokens ─► rules ─► CSSOM ─┘     (which rules apply,    (sizes &     (draw        (assemble
                                              resolve the cascade,    positions)   layers to    layers on
                                              compute values)                      pixels)      the GPU/CPU)
```

| Stage | Question it answers | Typical bugs that live here |
|---|---|---|
| Parse | What did the author write? | Syntax errors, dropped declarations |
| **Style calculation** | Which declarations apply to each element and what are the computed values? | Specificity/cascade conflicts, inheritance surprises, `var()` failures |
| **Layout** | How big is each box and where is it? | Overflow, collapsing margins, flex/grid sizing, containing blocks |
| **Paint** | What do the pixels of each box look like (backgrounds, text, borders, shadows)? | Expensive effects, clipping, blend modes |
| **Composite** | How are layers combined (z-order, transforms, opacity)? | Stacking, animation smoothness |

Terminology note: you will see "render tree" in many tutorials. The specs don't define one object by that name; engines have *layout trees / box trees* and *paint/layer trees*. The idea (a tree of boxes that actually render; `display: none` elements produce no box) is what matters. Lesson 47–48 go deep; for now: **changing a property forces re-running from the earliest stage it affects**. `color` can skip layout; `width` cannot.

### 4.9 Computed style is not the same as the CSS you wrote

For each element and each property the browser derives **one final value**. Even if you wrote `font-size: 1.25rem`, the *computed* value is an absolute length in pixels (`20px`). You can always see the result:

```js
getComputedStyle(document.querySelector('h1')).fontSize   // "32px"
```

This final, resolved value is what DevTools' **Computed** tab shows. We formalize the stages (declared → cascaded → specified → computed → used → actual) in Lesson 04.

---

## 5. Syntax and examples

### Example A — A dashboard stat card (rule anatomy, three delivery methods)

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Stat card</title>

  <!-- 1. External: cacheable, parallel download, render-blocking -->
  <link rel="stylesheet" href="stat-card.css">

  <!-- 2. Embedded: small, page-specific -->
  <style>
    .stat-card__value { font-variant-numeric: tabular-nums; }
  </style>
</head>
<body>
  <article class="stat-card">
    <h2 class="stat-card__label">Monthly revenue</h2>
    <p class="stat-card__value">$48,210</p>
    <!-- 3. Inline: one-off, dynamic value from data (e.g. a progress width) -->
    <div class="stat-card__bar"><span style="width: 72%"></span></div>
  </article>
</body>
</html>
```

```css
/* stat-card.css */
.stat-card {
  padding: 1.5rem;
  border: 1px solid #e5e7eb;
  border-radius: 0.75rem;
  background: #fff;
  max-inline-size: 20rem;
}
.stat-card__label { margin: 0; font-size: 0.875rem; color: #6b7280; }
.stat-card__value { margin: 0.25rem 0 1rem; font-size: 2rem; font-weight: 700; }
.stat-card__bar   { block-size: 0.5rem; background: #e5e7eb; border-radius: 99px; overflow: hidden; }
.stat-card__bar > span { display: block; block-size: 100%; background: #2563eb; }
```

Inline `style="width: 72%"` is appropriate here because the value is *data*, not design. Everything that is *design* lives in selectors.

### Example B — How it looks in React / Next.js / Angular (same CSS, different delivery)

```jsx
// React (Vite): the bundler turns this import into a <link> (production) or <style> (dev/HMR).
import './stat-card.css';
export function StatCard({ label, value, pct }) {
  return (
    <article className="stat-card">
      <h2 className="stat-card__label">{label}</h2>
      <p className="stat-card__value">{value}</p>
      <div className="stat-card__bar"><span style={{ width: `${pct}%` }} /></div>
    </article>
  );
}
```

```tsx
// Next.js (App Router): global CSS may be imported in the root layout;
// CSS Modules (stat-card.module.css) produce locally-scoped class names.
import styles from './stat-card.module.css';
export default function StatCard() { return <article className={styles.card}>…</article>; }
```

```ts
// Angular: component styles are compiled and, by default, emulate encapsulation
// by adding generated attributes (e.g. _ngcontent-abc) to elements and selectors.
@Component({ selector: 'app-stat-card', templateUrl: './stat-card.html', styleUrl: './stat-card.css' })
export class StatCardComponent {}
```

**Teaching point:** the *CSS language rules* (syntax, cascade, error recovery) are identical in all three; frameworks only change **how rules reach the document** and **how class names/selectors are generated**. Framework-specific behavior is covered in Lessons 54–55.

### Example C — A lab file for experiments

Save as `lab-01.html`, open in a browser, and keep DevTools open.

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Lab 01</title>
<style>
  /* EXPERIMENT 1: which of these apply? Predict, then check the Styles pane. */
  .a { color: red
       background: yellow;
       padding: 8px; }

  /* EXPERIMENT 2: one invalid selector in a list */
  h1, p:not-a-real-pseudo { text-decoration: underline; }

  /* EXPERIMENT 3: fallback by duplication */
  .c { color: #336699; }
  .c { color: oklch(55% 0.1 250); }

  /* EXPERIMENT 4: IACVT with var() */
  :root { --brand: banana; }
  .d { color: green; }
  .d { color: var(--brand); }

  // EXPERIMENT 5: this is not a comment
  .e { color: purple; }
</style>
</head>
<body>
  <h1>Heading</h1>
  <p class="a">Experiment 1</p>
  <p class="c">Experiment 3</p>
  <p class="d">Experiment 4</p>
  <p class="e">Experiment 5</p>
</body>
</html>
```

---

## 6. Step-by-step behavior: how the browser evaluates `.a`

For `.a { color: red <newline> background: yellow; padding: 8px; }`:

1. **Tokenize:** `color`, `:`, `red`, `background`, `:`, `yellow`, `;`, `padding`, `:`, `8px`, `;`.
2. **Parse declarations:** a declaration runs until `;` or `}`. The first one is `color : red background : yellow`.
3. **Validate against the grammar of `color`:** `color` accepts *one* `<color>`. `red background: yellow` is not a valid `<color>` → **declaration dropped**.
4. **Next declaration:** `padding: 8px` → valid → kept.
5. **CSSOM result:** rule `.a` with a single declaration `padding: 8px`.
6. **Style calculation** for `<p class="a">`: matching rule found, padding = `8px`. Color/background come from inheritance and defaults (black text, transparent background).

Check in DevTools: the Styles pane shows the invalid declaration struck through with a warning icon (Chrome and Firefox surface this), and Computed shows no yellow background.

---

## 7. Visual demonstrations

### The three trees
```
DOM                        CSSOM                          Computed style (per element)
html                       UA sheet   (h1{…} body{…})     h1 → font-size: 32px; margin-top: 21.44px; color: rgb(0,0,0) …
 └ body                    Author     (.a{…} .c{…})       p.a → padding: 8px; …
    ├ h1                   Inline     (style attrs)
    └ p.a
```

### Origin precedence (normal vs important), preview

```
 LOWER priority ───────────────────────────────────────────────► HIGHER priority

 NORMAL declarations:     UA  <  User  <  Author
 !IMPORTANT declarations: Author-important  <  User-important  <  UA-important
                          (reversed, so users/browsers can protect accessibility needs)
 (Animations and transitions slot in around these; see Lesson 02.)
```

### Pipeline cost map (preview)
```
Change color          → Style ─────────────────► Paint ─► Composite
Change width          → Style ─► Layout ───────► Paint ─► Composite
Change transform      → Style ───────────────────────────► Composite   (if on its own layer)
```
(Details and caveats in Lessons 48 and 51; the point here is that stages are ordered and cumulative.)

---

## 8. Real-world applications

- **Debugging "why is there 8px of space around my page?"** → UA `body { margin: 8px }`. A reset or your own rule removes it.
- **A design system rolling out `oklch()` colors** → duplicates `color` declarations (or uses `@supports`) so older browsers keep working; this relies on parse-time error recovery.
- **Performance work on a marketing landing page** → moving from `@import` chains to `<link>` tags, inlining a few KB of above-the-fold CSS, and understanding that `<link>` blocks rendering.
- **Micro-frontends / web components** → constructed stylesheets (`adoptedStyleSheets`) allow one parsed sheet to be shared by many shadow roots instead of cloned per component.
- **Accessibility** → Windows High Contrast/forced colors mode and user font-size preferences work *because* of the origin/importance model.

---

## 9. Alternatives and trade-offs

| Decision | Option A | Option B | Trade-off |
|---|---|---|---|
| Delivery of main CSS | One large `<link>` | Multiple route-level `<link>`s | Fewer requests/simpler caching vs less unused CSS per page |
| Critical CSS | Inline small critical CSS in `<style>` + async-load the rest | Single blocking `<link>` | Faster first paint vs complexity/duplication/caching (Lesson 50) |
| One-off dynamic values | `style=""` | CSS custom property set inline (`style="--pct: 72"`) | Inline properties are simple; custom properties keep design logic in CSS and support media queries/animations |
| Reset | None (trust UA) | Minimal reset | Consistency vs having to re-add useful defaults |
| Fallbacks for new features | Duplicate declarations | `@supports (…)` | Duplication is compact but only works for plain values; `@supports` is explicit and works for selectors/at-rules too (Lesson 53) |

---

## 10. Common mistakes and misconceptions

1. **"CSS is run top to bottom like code."** No: it's a declarative set of rules resolved by the cascade; order is *one* tiebreaker.
2. **Missing semicolon** → two declarations silently lost.
3. **Using `//` comments.**
4. **Mixing new and old selectors in one comma list** → whole rule dropped in older engines.
5. **Believing the fallback-declaration trick works with `var()`.**
6. **Treating UA defaults as browser bugs** instead of looking up the UA rule.
7. **Forgetting the doctype**, entering quirks mode.
8. **Using `@import` for convenience** and creating serial request chains.
9. **"Inline styles are always bad."** They are a poor place for *design decisions* but fine for per-instance data. The real downside is that they can't use selectors/media queries and are hard to override.
10. **Confusing the *specified* CSS with the *computed* result** when debugging (always check the Computed tab).

---

## 11. Debugging techniques

1. **Inspect the element** → *Styles* pane (rules in cascade order, overridden ones struck through, invalid ones flagged) and *Computed* pane (final values; click a property to see which rule supplied it).
2. **See UA styles:** in the Styles pane, rules labeled **"user agent stylesheet"** show the UA origin. In Firefox, the Inspector has a setting to show/hide "Browser Styles". To see a page with no author CSS at all, build a bare HTML file with no `<link>`/`<style>`.
3. **Inspect the CSSOM from the console:**
   ```js
   [...document.styleSheets].map(s => [s.href ?? 'inline', s.cssRules.length])
   document.styleSheets[0].cssRules[0].cssText
   ```
   (Cross-origin stylesheets throw a security error when you read `cssRules`.)
4. **Check mode:** `document.compatMode`.
5. **Validate syntax** with a linter (Stylelint) or editor integration; they catch missing semicolons and unknown properties before the browser silently drops them.
6. **Isolate:** comment out chunks, or create a minimal HTML file (Lesson 52 formalizes this).
7. **Ask: which pipeline stage?** Wrong *value* → style stage. Wrong *size/position* → layout. Wrong *appearance at correct geometry* → paint. Wrong *layering/animation* → composite.

---

## 12. Best practices

- Always include `<!DOCTYPE html>`, `<meta charset="utf-8">` and the viewport meta tag.
- Prefer `<link>` over `@import`; keep CSS in files/modules for caching and tooling.
- Put **design decisions in selectors**, **per-instance data in inline custom properties or `style`**.
- Write one declaration per line, always end with `;`, use a formatter (Prettier) and a linter (Stylelint).
- Use comments to explain **why**, not what; section long files by purpose.
- Keep fallbacks adjacent to the enhanced declaration.
- Don't fight the UA sheet blindly; know what it does (a minimal reset is fine, a giant one is rarely needed).

---

## 13. Exercises

*(Do them in order. Predict before opening the browser. Say **why** in one sentence for each.)*

**E1 — Prediction (Experiment 1).** In `lab-01.html`, for `.a`: what is the text color, background color, and padding of the paragraph? Which declarations survive?

**E2 — Prediction (Experiment 2).** Is the `h1` underlined? Is the `p`? Why?

**E3 — Prediction (Experiment 3).** In a browser that supports `oklch()`, which color wins? In one that doesn't, which wins? Which stage of the pipeline drops the unsupported line?

**E4 — Prediction (Experiment 4).** `.d` has `color: green` then `color: var(--brand)` where `--brand: banana`. What color is the text? What would it be if `--brand` were undefined and you wrote `var(--brand, green)`? Check **Computed** for the reason.

**E5 — Prediction (Experiment 5).** Why is `.e` not purple? What exactly was ignored? Fix it two ways.

**E6 — Inspection.** Without writing any CSS, open an empty HTML page containing `<h1>Hi</h1><p>x</p><ul><li>a</li></ul>`. In DevTools list five properties whose values come from the **user agent stylesheet**. For `h1`, compute the margin in px if the font-size is 32px and the UA margin is `0.67em`.

**E7 — Delivery experiment.** Create `a.css` containing `@import url("b.css");` and `b.css` containing `body { background: #eef; }`. Link `a.css` from a page; open DevTools → Network and observe the request waterfall. Then link both files directly with two `<link>` tags. Compare timing (use *Network throttling: Fast 4G* to exaggerate). Explain the difference.

**E8 — Quirks mode.** Remove the doctype from the lab file and run `document.compatMode`. Then create `<div class="Box">` with a rule `.box { background: gold }`. In standards mode, does it match? In quirks mode?

**E9 — Code review.** What is wrong with each of these? Fix them.
```css
.nav a:hover,
.nav a:focus-visible-within { text-decoration: underline }   /* (a) */

.price { margin: 0 padding: 0; }                              /* (b) */

.card { width: calc(100%-2rem); }                             /* (c) */

.toast { color: red; color: var(--toast-color); }             /* (d) assume --toast-color might be missing */
```

**E10 — Reflection (write 3–4 sentences).** Explain to a teammate why shipping `oklch()` colors via a duplicate declaration is safe, but doing the same with `var()` is not.

<details markdown="1">
<summary><strong>Self-check answers (open only after you have attempted and explained)</strong></summary>

- **E1:** `color` and `background` are dropped (merged by the missing `;`). Text is inherited/default (black), background transparent, `padding: 8px` applies.
- **E2:** Neither. The selector list contains an invalid selector (`p:not-a-real-pseudo`), so the entire rule is invalid and ignored.
- **E3:** Supporting browser: the later `oklch()` wins (same specificity, later source order). Non-supporting: the `oklch()` declaration was dropped at **parse** time, so `#336699` remains.
- **E4:** Text is **not** green; it is the inherited/default color. `var(--brand)` is valid at parse time; at computed-value time `banana` is not a `<color>`, so the declaration is "invalid at computed-value time" and `color` behaves like `unset` (inherited → typically black). With an undefined variable and fallback `green`, the fallback is used. DevTools shows the declaration flagged as invalid at computed-value time.
- **E5:** `// EXPERIMENT 5: this is not a comment .e { color: purple; }` is parsed as the *prelude* of a rule beginning `// EXPERIMENT 5: …`; it is an invalid selector, so the `.e` rule is lost. Fix: use `/* … */`, or put the comment on its own line inside valid syntax, or delete it.
- **E6:** e.g. `display`, `margin`, `font-size`, `font-weight`, `padding-inline-start`, `list-style-type`. `h1` margin = 0.67 × 32 = **21.44px**.
- **E7:** `@import` is discovered only after `a.css` is downloaded and parsed, so `b.css` starts later (serial). Two `<link>` tags are discovered by the HTML parser/preload scanner and download in parallel.
- **E8:** `document.compatMode` is `"BackCompat"`. In quirks mode `.box` matches `class="Box"` (case-insensitive); in standards mode it does not.
- **E9:** (a) `:focus-visible-within` doesn't exist (the real one is `:focus-within`, or `:has(:focus-visible)`): the whole rule is dropped, including the `:hover` part. (b) missing `;` after `0`. (c) `calc(100%-2rem)` needs spaces around `-`. (d) the `var()` declaration doesn't fall back to `red`; supply a fallback `var(--toast-color, red)`.
- **E10:** Plain-value declarations are validated at parse time, and unsupported ones are discarded, leaving the earlier one. `var()` declarations can't be validated until the variable is substituted, so they're "valid" at parse time and replace the earlier declaration; if substitution yields something invalid, the result is `unset`, not the earlier value.
</details>

---

## 14. Active recall (close the lesson and answer from memory)

1. List the parts of a style rule and the parts of a declaration.
2. What happens to a declaration with an unknown property? with an invalid value? to a *rule* whose selector list contains one unknown selector?
3. Name the three style-sheet origins. Which wins for normal declarations? for `!important`? Why is it reversed?
4. List five ways CSS can enter a document. Which one is discovered late, and why does that hurt?
5. Which pipeline stages run after the CSSOM is built? Give one bug type for each.
6. What does "invalid at computed-value time" mean and which feature causes it?
7. What does a missing doctype do?
8. Why is the 8px page margin there?
9. Does `<link rel="stylesheet">` block rendering? scripts? What about `media="print"`?
10. What is the difference between the CSS you *wrote* and the *computed* style?

*(These questions are re-asked in Lessons 02–03 and in Review R01.)*

---

## 15. Interview preparation

**Q1. What does "cascading" mean in CSS?**
*Model answer:* Multiple declarations from different sources (UA, user, author), selectors of different specificity, and different source positions can target the same property on the same element. The cascade is the defined algorithm that sorts those competing declarations by origin and importance, context, layer, specificity and finally order, and picks one winner per property per element. (Detail in Lesson 02.)

**Q2. What happens when a browser encounters CSS it doesn't understand?**
*Model answer:* The parser applies standard error-recovery. Unknown properties or invalid values: only that declaration is discarded. Unknown at-rules: ignored with their block. An invalid selector in a selector list invalidates the whole rule (except inside forgiving lists like `:is()`). This is what makes progressive enhancement possible. The notable exception to "invalid is dropped at parse time" is `var()`, which is validated at computed-value time.

**Q3. `<link>` vs `@import`, and which should you use?**
*Model answer:* `<link>` is discoverable by the HTML preload scanner so the file downloads in parallel with other resources. `@import` is only discovered once the parent stylesheet has been fetched and parsed, creating a request chain and delaying render; so use `<link>` (or bundler-level imports) in production.

**Q4. Why does an external stylesheet block rendering?**
*Model answer:* To avoid a flash of unstyled content and layout churn, the browser waits for blocking stylesheets before first paint; it also holds script execution after the stylesheet because scripts can read computed styles. That's why CSS size and delivery directly affect FCP/LCP.

**Q5. What is the user-agent stylesheet and why is it relevant?**
*Model answer:* The browser's built-in default styles, lowest-priority origin. It explains default margins, display types, heading sizes and link styles. Authors override it; users rely on the origin/importance model for accessibility overrides.

**Q6. Walk me through what happens between receiving CSS and seeing pixels.**
*Model answer:* Bytes are decoded and tokenized; rules are parsed into the CSSOM; HTML becomes the DOM; style calculation matches selectors, resolves the cascade, and computes values for every element; layout computes geometry; paint records draw operations per layer; compositing assembles layers (applying transforms/opacity) to the screen. Changes re-run from the earliest affected stage.

**Q7. (Senior) How would you ship a new CSS feature while supporting older browsers?**
*Model answer:* Use progressive enhancement: baseline declaration first, enhanced declaration after (works for plain values because unsupported values are dropped), or `@supports` for selectors/at-rules/layout modes; never put new selectors in the same list as old ones; verify support in compatibility data and measure real user browser share rather than guessing.

---

## 16. Key takeaways

- CSS is a **declarative, error-tolerant rule system** whose conflicts are resolved by the **cascade**, not by execution order.
- Precise vocabulary: stylesheet → rules (style rules, at-rules) → selectors + declaration blocks → declarations (property: value).
- **Error recovery drops the smallest invalid unit**, except an invalid selector in a list kills the whole rule; `var()` is validated late.
- Styles have **origins** (UA, user, author); the UA sheet explains many default behaviors; `!important` reverses origin order.
- CSS arrives via `<link>`, `<style>`, inline attributes, `@import`, constructed stylesheets and the CSSOM; `<link>` is render-blocking, `@import` is a waterfall risk.
- The pipeline **parse → CSSOM → style → layout → paint → composite** gives you a vocabulary for locating any bug or performance issue.
- Always use `<!DOCTYPE html>` to stay out of quirks mode.

---

## 17. References

*(Pages below are stable landing/spec pages; check them for current details rather than relying on memory.)*

- CSS Syntax Module Level 3 (tokenization, parsing, error recovery): <https://www.w3.org/TR/css-syntax-3/>
- CSS Cascading and Inheritance (origins, cascade): <https://drafts.csswg.org/css-cascade/>
- CSS Object Model (CSSOM): <https://drafts.csswg.org/cssom/>
- HTML Standard — *Rendering* (suggested UA stylesheet) and *Link types / stylesheets*: <https://html.spec.whatwg.org/multipage/rendering.html>
- MDN — CSS: <https://developer.mozilla.org/en-US/docs/Web/CSS>
- MDN — Constructable stylesheets / `CSSStyleSheet`: <https://developer.mozilla.org/en-US/docs/Web/API/CSSStyleSheet>
- MDN — Quirks mode and standards mode: <https://developer.mozilla.org/en-US/docs/Web/HTML/Guides/Quirks_mode_and_standards_mode>
- web.dev — Learn CSS: <https://web.dev/learn/css>
- web.dev — Render-blocking CSS: <https://web.dev/articles/critical-rendering-path/render-blocking-css>
- Chrome for Developers — Inspect and edit CSS: <https://developer.chrome.com/docs/devtools/css>

**Source classification used in this course:** *Standard* (specs) · *Browser implementation detail* · *Convention* · *Framework-specific* · *Experimental* · *Personal recommendation*. In this lesson: sections 4.1–4.5 are **standard**; 4.6 mixes standard (parsing) with **implementation detail** (internal indexing); 4.7 default values are **implementation-dependent**; section 12 is **convention/recommendation**.

---

*Say `next` for Lesson 02 — The Cascade and Inheritance.*
{% endraw %}
