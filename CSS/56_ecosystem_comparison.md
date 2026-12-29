---
layout: default
title: "Lesson 56 — Comparing Styling Approaches"
---
# Lesson 56 — Comparing Styling Approaches

> Module 23 — Ecosystem · Lesson 1 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 55](55_css_in_angular_and_libraries.md) · Next: Lesson 57 — Utility-first Deep Dive (Tailwind) and Decision Framework *(say `next`)*

**Prerequisites:** [Lesson 55](55_css_in_angular_and_libraries.md) (required). Relevant: [Lesson 53](53_compat_and_tooling.md) (build transforms), [Lesson 54](54_css_in_react_nextjs.md) (CSS Modules, React and Next.js), [Lesson 33](33_layers_nesting_scope.md) (layers, nesting), [Lesson 34](34_custom_properties.md) (custom properties), [Lesson 02](02_cascade_and_inheritance.md) (specificity and order).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. **In the page:** the playground in section 7 passes 29/29. It was mutation-tested with 64 deliberate breakages: 61 make at least one check fail, 2 make the page throw before it prints a total (removing the 800 px pass leaves a reference undefined; counted as detected, but noted), and 1 is an equivalent mutation I could not make fail (see below). **Outside the page** (one run each, on these versions): **Sass 1.108.2, Less 4.9.1, Lightning CSS (CSS Modules and minification), styled-components 6.7.0, Emotion (`@emotion/css` 11.13.5, `@emotion/react` 11.14.0), Tailwind CSS 4.3.5 (CLI), UnoCSS 66.13.0 with `preset-wind4`, Vanilla Extract (`@vanilla-extract/css` 1.21.3), esbuild 0.28.2, React 19.3.1, Node 22.23.5.** Everything below describes **those versions** building **one small button**. **Not measured:** runtime performance (style recalculation, injection cost), Tailwind's source-file scanning with dynamic class names, framework integrations (Next.js, Angular), React Server Components, other versions, Safari and Firefox.
>
> **What went wrong, kept in view.** (1) My first Vanilla Extract build printed `class="undefined undefined"`: my class-map regex expected double quotes and the processed file uses single quotes. (2) UnoCSS was **not equivalent** on the first comparison (the border stayed `outset`, the text colour was not applied) because I had switched its preflights off; with preflights it is equivalent (check 13 keeps the failing case). Its hover colours then came back as `oklab(...)` strings, which I compared only after converting them to RGB through a canvas, so "equal" means *equal after conversion*. (3) My first specificity numbers were wrong in four different ways: Tailwind and UnoCSS showed (0,3,0) because my toy counted an escaped `\[` in a class name as an attribute selector and mis-split a comma inside `:where(...)`; styled-components showed (0,2,1) because the stylesheet contains a marker rule `data-styled.g1[id=…]`; CSS Modules showed (0,1,0) because Lightning CSS keeps native nesting and the inner `&:hover` is read alone. The playground now resolves nesting, ignores that marker and checks the toy on six known selectors. (4) The mutation round found a fixture where an unlayered rule won even *without* the layer (the unlayered rule came last); I reordered it so the layer is what decides. The one equivalent mutation replaces a parenthesis-aware comma split by a plain one inside the `:is()` branch of the toy; with these data the `[^()]*` pattern cannot match nested parentheses anyway, so the two behave the same. (5) Everything about maintenance status and server-component support below is **Reported**, not measured.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L55)* How much specificity does Angular's emulated encapsulation add to a selector, and how?
2. *(L54)* What does a CSS Module change about a class name, and what does it leave alone?
3. *(L53)* A declaration has a bogus value; another uses a missing `var()`. Which one falls back?
4. *(L33)* A layered rule and an unlayered rule compete. Who wins, and does specificity matter?
5. *(L34)* Do custom properties inherit?
6. *(L35)* What are the three tiers of a token system?

(Answers: 1. +1 class-level weight, through an attribute added to every compound selector · 2. renames classes; leaves specificity, order and structure alone · 3. the bogus value falls back to the previous declaration; a `var()` that is missing makes the declaration invalid at computed-value time and does not fall back · 4. unlayered wins; specificity only matters inside one layer · 5. yes, by default · 6. primitive, semantic, component)

---

## 1. Learning objectives

By the end you can:

- Describe, for each of nine approaches, **when** the CSS is produced (author time, build time, run time) and **what** reaches the browser.
- Compare approaches on measured axes (CSS bytes, markup bytes, JavaScript bytes, rule count, specificity, source order) instead of by taste.
- Explain why two approaches that render identically can differ ten-fold in markup size or in the number of rules.
- Predict how dynamic values behave in each family (per-value rules versus one rule plus a custom property).
- Say which claims about an approach are standards, tool behaviour, convention or reported opinion.

---

## 2. Context and motivation

You work in Angular, React and Next.js, so the choice of a styling approach is usually made *for* you by a framework default or by an inherited codebase, and defended with slogans. The only way to argue with a slogan is to hold the output constant. This lesson builds the **same button** nine ways and compares what each toolchain really emits.

Two cautions up front. First, one button is a tiny experiment: it can tell you what a tool produces, not how a 400-component application scales. Second, taste and team factors (learning curve, tooling, hiring) are real and are **not** measured here; they appear in section 9 as engineering judgment.

---

## 3. Conceptual explanation (mental model)

Place each approach on two axes: **when the CSS is generated** and **what the unit of output is**.

| Approach | CSS generated | Unit of output | Scoping mechanism |
|---|---|---|---|
| Plain CSS | author time | your rules | none (global); convention such as BEM |
| Sass, Less | build time (preprocessor) | your rules | none (global) |
| CSS Modules | build time | your rules, classes renamed | hashed class names |
| Vanilla Extract | build time (TypeScript evaluated) | your rules, classes renamed | generated class names |
| styled-components, Emotion | run time (also server-render time) | one rule set per distinct style | generated class names |
| Tailwind, UnoCSS | build time (scanning your sources) | one rule per utility used | none; utilities are global classes |

```
author time          build time                         run time
-----------          ----------                         --------
plain CSS ---------------------------------------------> browser
Sass/Less -----> compiler -----> CSS --------------------> browser
CSS Modules ----> bundler (rename) -> CSS ---------------> browser
Vanilla Extract -> evaluate .css.ts -> CSS --------------> browser
Tailwind/Uno ---> scan sources -> utility CSS -----------> browser
styled/Emotion ---------------------------> JS library builds + injects CSS in the browser
```

The rest of the lesson fills this table with numbers.

---

## 4. Technical explanation

### 4.1 The method: one spec, nine builds

The spec (every build implements exactly this): `.btn` is `font: 14px/1.2 Arial, sans-serif; padding: 6px 12px; border-radius: 6px; border: 1px solid #0a6; cursor: pointer`. Variants: *primary* (green background, white text, darker green on hover), *ghost* (transparent background, green text, light green on hover) and *large* (`padding: 10px 20px`). `:disabled` has opacity .5 and `cursor: not-allowed`. At `min-width: 600px` the padding becomes `8px 14px` (large: `12px 24px`). Four buttons: `b1` primary, `b2` primary large, `b3` ghost, `b4` ghost large and disabled.

"Equivalent" is defined, and checked, as: the same computed values for 15 properties on all four buttons at a 500 px and an 800 px viewport (checks 4 to 12), and the same hover background for `b1` and `b3`, measured **outside** the page because a page cannot force `:hover`. All nine passed once UnoCSS had its preflights (section 4.4).

### 4.2 What each toolchain emitted (measured)

| Approach | CSS as emitted (bytes) | Minified (bytes) | Minified + gzip | Rules | `class` attribute bytes (4 buttons) |
|---|---:|---:|---:|---:|---:|
| Plain CSS (BEM) | 487 | 403 | 253 | 9 | 76 |
| Sass | 531 | 403 | 253 | 9 | 76 |
| Less | 532 | 403 | 253 | 9 | 76 |
| CSS Modules (Lightning CSS) | 549 | 403 | 264 | 9 | 116 |
| styled-components | 1348 | 1128 | 353 | 17 | 64 |
| Emotion (`@emotion/css`) | 463 | 435 | 262 | 9 | 90 |
| Tailwind (utilities only) | 1779 | 1776 | 858 | 24 | 938 |
| UnoCSS (`preset-wind4`, with preflights) | 5983 | 5345 | 1869 | 58 | 938 |
| Vanilla Extract | 527 | 399 | 247 | 9 | 76 |

*Minified* is Lightning CSS's minifier applied by me to every output so the columns compare like with like; for styled-components and Emotion the first column is what their own runtime emitted. "Rules" counts style rules the browser parsed (nested rules included); for Tailwind and UnoCSS it includes theme and reset rules. Tailwind with its reset and theme included (the "full" build) was 5431 bytes minified and 1883 gzipped, so **the gap between Tailwind and UnoCSS above is mostly the reset**, not the utilities. One run each; byte counts depend on these versions.

Reading the table:

- **The compile-time group is indistinguishable in size.** Sass, Less, plain CSS and Vanilla Extract all minify to about 400 bytes; their gzip sizes are within 6 bytes (the playground's check 14 tests the raw outputs, within 40 bytes). Sass and Less variables, mixins and loops left **no trace** in the output (check 19); that is the entire point of a preprocessor, and also why neither can change a value at run time.
- **CSS Modules adds only the hash**: markup grows from 76 to 116 class bytes (every class name carries a prefix such as `RvOhzW_`).
- **Utility-first moves bytes from the stylesheet to the markup**: about 12 times more `class` attribute bytes (938 against 76, check 16) for a stylesheet that is, in the Tailwind case, three to four times larger *because it contains one rule per distinct utility*. This is arithmetic, not a verdict: a large application reuses the same utilities, so the stylesheet stops growing while the markup keeps growing. Whether that wins overall is not answerable from one button (section 4.9).
- **styled-components emitted a full rule set per variant**: 17 rules instead of 9, because each distinct combination of props produced its own class containing *all* declarations (`.jqazzD`, `.esYSsc`, … in the output). Emotion, written with one `css` call per concern, produced 9 rules, because a call produces a class per call and I joined the classes by hand. That difference is about *how I composed*, not about the libraries: it is shown, not generalised (check 17).

### 4.3 Build-time tools: Sass, Less, CSS Modules, Vanilla Extract

- **Sass and Less** are preprocessors: variables, mixins, loops and nesting are resolved before the browser sees anything (check 19). Native CSS has since gained custom properties and nesting (Lessons 34 and 33); the remaining differences are loops, maps, mixins and functions. Measured here: Sass `&--#{$name}` generated modifier classes that native nesting cannot (Lesson 53 showed the same for `&-suffix`).
- **CSS Modules** (Lesson 54): classes renamed, nothing else; selector structure and source order unchanged. Measured: every class carries the same prefix and no plain name survives (check 20). Lightning CSS kept native nesting in its output; Chrome 153 reads it correctly (equivalence, check 7).
- **Vanilla Extract** evaluates TypeScript files with the extension `.css.ts` **at build time** and emits ordinary CSS; the class names come out as short identifiers (`erokgm0`, `erokgm1`, …) and the CSS contains no runtime code (check 21). Reported by its documentation: "zero-runtime", the code in the `.css.ts` files is not in the final bundle. What I measured agrees (the output is plain CSS), and I did not look at its bundler plugins beyond one programmatic build.

### 4.4 Atomic generators: Tailwind and UnoCSS

Both read your source text for class strings and generate **one rule per utility used**. In my markup I used arbitrary values for everything (`px-[12px]`, `bg-[#0a6]`, `min-[600px]:py-[8px]`, `[font:14px/1.2_Arial,sans-serif]`) so that both tools could reproduce the exact spec. Measured:

- **Tailwind v4 puts utilities inside `@layer utilities`** (check 26), so an unlayered rule beats any utility regardless of order (check 25), the same cascade-layer behaviour as Lesson 33. This is a property of the generated CSS, measured.
- **UnoCSS `preset-wind4` without its preflights was not equivalent**: the `border` utility left `border-style: outset` and white text came out black. Tailwind's `border` utility sets the style by itself. With the preflights (the reset layer that sets border style and defines the opacity variables) UnoCSS matched the reference (checks 11 and 13). **The lesson is not "UnoCSS is worse":** the two projects divide the work between utilities and a base layer differently, and a missing preflight is a configuration choice that produced a visible difference.
- Both generate `@property` or `@supports` blocks for their internal variables (visible in the output), which is part of the 5 KB figure for UnoCSS above.

### 4.5 Runtime CSS-in-JS: styled-components and Emotion

Measured through server rendering (`ServerStyleSheet` + `renderToString` for styled-components, `@emotion/css/create-instance` for Emotion): both turn template literals into class names and rules at run time. They differ from the build-time group in **three measurable ways**.

1. **JavaScript cost.** Bundling React DOM's `createRoot` plus one small component with esbuild (minified, production):

| Bundle | Minified | Minified + gzip |
|---|---:|---:|
| React DOM client only | 222 758 | 68 880 |
| + styled-components | 250 144 (+27 386) | 79 720 (+10 840) |
| + `@emotion/css` | 238 303 (+15 545) | 74 895 (+6 015) |
| + `@emotion/react` (`css` prop) | 241 948 (+19 190) | 76 066 (+7 186) |

One build each, tree-shaking as esbuild did it; the CSS-in-JS libraries have more features than I imported.

{:start="2"}
2. **Dynamic values produce rules.** One hundred different widths interpolated into a styled-components template emitted 100 rules (3672 bytes); Emotion produced 100 classes (2316 bytes). The same effect with a custom property (`attrs` setting `--w` in a `style` prop, one rule `width: var(--w)`) emitted **1 rule (151 bytes)** and moved the values into the markup (checks 27 and 28 show the equivalent plain-CSS pair: 100 rules versus 1 rule, both giving the same 100 widths). Tailwind arbitrary values behave like the first case: 100 `w-[Npx]` classes generated 100 rules (2540 bytes) in UnoCSS (measured with UnoCSS only; I did not run the same loop through the Tailwind CLI).
3. **The work happens in the browser** (or in the server render), so the cost is not in the CSS file. I did **not** measure that cost (no timings), so I make no claim about speed.

### 4.6 Specificity and source order

All nine approaches topped out at specificity **(0,2,0)** (check 18): the class-plus-`:hover` and class-plus-`:disabled` rules. None of them needs, or uses, ids or long selectors. What differs is **who controls the order**:

- Plain CSS, Sass, Less: you do, by file order.
- CSS Modules, Vanilla Extract: the bundler's CSS order (Lesson 54 measured a case where navigation changed it).
- Tailwind, UnoCSS: the generator's order; for two utilities that conflict, **the later rule in the stylesheet wins, never the later class in the attribute** (check 24, which holds for any approach with single-class rules).
- styled-components, Emotion: injection order, i.e. the order the components or calls are first used.

A cascade layer sidesteps that for utilities (Tailwind) and for libraries (Lesson 55). The ceiling being equal, the real hazard is **order**, not weight.

### 4.7 Maintenance and ecosystem (Reported)

These are not measured; they can change quickly and I did not verify the current state beyond reading these pages.

- The styled-components maintainer wrote in 2025 that the project is in "maintenance mode" and recommended against adopting it, or most other CSS-in-JS, for new projects; a later update from March 2026 says a lot has changed since, and the project's own anniversary post says it is still shipping. I installed 6.7.0 and server-rendered with it successfully, which tells you nothing about the future. Its documented limitation with React Server Components is Reported (Lesson 54).
- Vanilla Extract, CSS Modules and the utility generators do not depend on React context at run time; that is a consequence of the architecture (their CSS is produced before the browser), and it is why they are usually called "server-component friendly". I did not run any of them in a server-components application.

### 4.8 Putting the axes together

| Axis | Plain / Sass / Less | CSS Modules | Vanilla Extract | styled / Emotion | Tailwind / UnoCSS |
|---|---|---|---|---|---|
| Stylesheet size (1 button, min+gz) | 247-253 | 264 | 247 | 262-353 | 858-1869 (reset included) |
| Markup size | smallest | +40 bytes | smallest | smallest | about 12x |
| JS added | none | none | none (build time) | 6-11 KB gzip | none |
| Dynamic value by itself | custom property | custom property | `createVar`/inline (Not verified) | a rule per value, or a custom property | a rule per value, or a custom property |
| Scoping | convention | hashed classes | hashed classes | hashed classes | global utilities |
| Type safety | none | typed imports with a plugin (Not measured) | yes (TypeScript source) | with TypeScript | class names are strings |

The `createVar` and typed-import entries, and the type-safety row, are from my own prior knowledge and **were not verified or exercised this session** (Not measured); the other cells are the measurements above.

### 4.9 What this lesson cannot tell you

- Anything at **scale**: one four-button page cannot show how utility CSS plateaus or how a runtime library behaves with thousands of components.
- **Runtime performance**: no timings were taken.
- Tailwind and UnoCSS **source scanning**: dynamic class names built by string concatenation may not be detected; I did not test this, so I make no claim.
- Framework integration, hot reload, error messages, editor support, hiring and learning curve.
- Other versions: all numbers are for the versions in the header.

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Computed styles equal across nine builds (500/800 px) | Implementation behaviour (Chrome 153), measured | Checks 4 to 12 |
| Hover colours equal | Measured outside the page, after RGB conversion | Playwright, once |
| UnoCSS without preflights is not equivalent | Tool configuration, measured | Check 13 |
| Sass/Less variables vanish from output | Tool behaviour, measured | Check 19 |
| Byte, rule and bundle numbers | Measured once, these versions only | Tool runs, section 4.2 and 4.5 |
| Utilities live in `@layer utilities` | Tool behaviour, measured | Checks 25 and 26 |
| An unlayered rule beats a layered one | Standard (cascade layers) | Check 25 |
| Later rule wins at equal specificity | Standard | Check 24 |
| Per-value rules for dynamic values | Tool behaviour, measured (styled, Emotion, UnoCSS) | Section 4.5 |
| One rule + custom property for dynamic values | Standard (custom properties), measured | Checks 27, 28 and 4.5 |
| styled-components maintenance mode; RSC limitation | Reported | Maintainer's posts; Lesson 54 |
| Vanilla Extract "zero-runtime" | Reported, consistent with measurement | Project documentation |
| Runtime speed, scale, source scanning | Not measured | Section 4.9 |
| "Which approach is best" | Engineering judgment, not a measurement | Section 9 |

---

## 5. Syntax and examples

The same two pieces in each source form (abridged, from the files I built):

```css
/* plain / BEM */
.btn--primary { background: #0a6; color: #fff; }
.btn--primary:hover { background: #085; }
```

```scss
// Sass
$variants: (primary: (bg: #0a6, fg: #fff, hover: #085), ghost: (bg: transparent, fg: #0a6, hover: #e6f7f0));
.btn { @each $name, $v in $variants { &--#{$name} { background: map.get($v, bg); color: map.get($v, fg);
  &:hover { background: map.get($v, hover); } } } }
```

```less
// Less
.pad(@y, @x) { padding: @y @x; }
.btn { .pad(6px, 12px); &--lg { .pad(10px, 20px); } }
```

```ts
// Vanilla Extract (btn.css.ts)
export const variant = styleVariants({
  primary: { background: '#0a6', color: '#fff', selectors: { '&:hover': { background: '#085' } } },
});
```

```js
// styled-components: one component, props choose the declarations
const SBtn = styled.button`
  background: ${(p) => (p.$v === 'primary' ? '#0a6' : 'transparent')};
  &:hover { background: ${(p) => (p.$v === 'primary' ? '#085' : '#e6f7f0')}; }
`;
// Emotion: one css call per concern, classes joined by hand
const primary = css`background: #0a6; color: #fff; &:hover { background: #085; }`;
```

```html
<!-- Tailwind / UnoCSS, arbitrary values so the output matches the spec -->
<button class="[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] py-[6px] px-[12px]
  min-[600px]:py-[8px] min-[600px]:px-[14px] bg-[#0a6] text-white hover:bg-[#085]
  disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">Go</button>
```

---

## 6. Step-by-step behaviour: "the same button, ten times the markup"

1. Plain CSS: `class="btn btn--primary"` is 25 characters; the stylesheet holds the declarations once.
2. A build-time tool (Sass, Less, Modules, Vanilla Extract) changes only how those declarations were authored; the browser receives about the same 400 bytes.
3. A utility generator scans `class="px-[12px] bg-[#0a6] …"`, finds each token and writes one rule for it; the declarations now live in the **markup tokens**, and the stylesheet is the dictionary.
4. A runtime library hashes a template literal at render time, injects `.jqazzD{…}` into a `<style>` and puts `jqazzD` on the element; a new combination of props creates a new class with all its declarations repeated.
5. A dynamic width has two representations: a class per value (rules grow with the number of values) or one rule plus a custom property set per element (rules stay constant; the markup carries the value).

---

## 7. Visual demonstration: the playground and the outside-the-page probe

### 7.1 Playground

Save as `play.html` and open it in Chrome. It embeds the **build output** of all nine implementations (CSS and HTML as strings, about 16 KB), loads each into an iframe at 500 and 800 px and compares computed styles with the plain-CSS reference; then it checks size relations, rule counts, specificity (with a small toy function verified on six selectors), source order, layers and dynamic-value strategies. It cannot test hover or run the toolchains; those are in 7.2.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L56 Comparing styling approaches playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: nine implementations of one button (plain CSS, Sass, Less, CSS Modules, styled-components, Emotion, Tailwind, UnoCSS, Vanilla Extract) are loaded as their <em>build output</em> into iframes of 500 and 800 px and compared by computed style; then size, rule count, specificity, source order, layers and dynamic-value strategies. Tool builds and bundle sizes were measured outside the page (see the lesson). Hover cannot be forced from inside a page, so hover colours were measured outside.</p>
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
  const DATA = {"plain": {"css": ".btn { font: 14px/1.2 Arial, sans-serif; padding: 6px 12px; border-radius: 6px; border: 1px solid #0a6; cursor: pointer; }\n.btn--primary { background: #0a6; color: #fff; }\n.btn--primary:hover { background: #085; }\n.btn--ghost { background: transparent; color: #0a6; }\n.btn--ghost:hover { background: #e6f7f0; }\n.btn--lg { padding: 10px 20px; }\n.btn:disabled { opacity: .5; cursor: not-allowed; }\n@media (min-width: 600px) { .btn { padding: 8px 14px; } .btn--lg { padding: 12px 24px; } }\n", "html": "<button class=\"btn btn--primary\" id=\"b1\">Go</button><button class=\"btn btn--primary btn--lg\" id=\"b2\">Go</button><button class=\"btn btn--ghost\" id=\"b3\">Go</button><button class=\"btn btn--ghost btn--lg\" disabled id=\"b4\">Go</button>"}, "sass": {"css": ".btn {\n  font: 14px/1.2 Arial, sans-serif;\n  padding: 6px 12px;\n  border-radius: 6px;\n  border: 1px solid #0a6;\n  cursor: pointer;\n}\n.btn--primary {\n  background: #0a6;\n  color: #fff;\n}\n.btn--primary:hover {\n  background: #085;\n}\n.btn--ghost {\n  background: transparent;\n  color: #0a6;\n}\n.btn--ghost:hover {\n  background: #e6f7f0;\n}\n.btn--lg {\n  padding: 10px 20px;\n}\n.btn:disabled {\n  opacity: 0.5;\n  cursor: not-allowed;\n}\n@media (min-width: 600px) {\n  .btn {\n    padding: 8px 14px;\n  }\n  .btn--lg {\n    padding: 12px 24px;\n  }\n}", "html": "<button class=\"btn btn--primary\" id=\"b1\">Go</button><button class=\"btn btn--primary btn--lg\" id=\"b2\">Go</button><button class=\"btn btn--ghost\" id=\"b3\">Go</button><button class=\"btn btn--ghost btn--lg\" disabled id=\"b4\">Go</button>"}, "less": {"css": ".btn {\n  font: 14px/1.2 Arial, sans-serif;\n  padding: 6px 12px;\n  border-radius: 6px;\n  border: 1px solid #0a6;\n  cursor: pointer;\n}\n.btn--primary {\n  background: #0a6;\n  color: #fff;\n}\n.btn--primary:hover {\n  background: #085;\n}\n.btn--ghost {\n  background: transparent;\n  color: #0a6;\n}\n.btn--ghost:hover {\n  background: #e6f7f0;\n}\n.btn--lg {\n  padding: 10px 20px;\n}\n.btn:disabled {\n  opacity: 0.5;\n  cursor: not-allowed;\n}\n@media (min-width: 600px) {\n  .btn {\n    padding: 8px 14px;\n  }\n  .btn--lg {\n    padding: 12px 24px;\n  }\n}\n", "html": "<button class=\"btn btn--primary\" id=\"b1\">Go</button><button class=\"btn btn--primary btn--lg\" id=\"b2\">Go</button><button class=\"btn btn--ghost\" id=\"b3\">Go</button><button class=\"btn btn--ghost btn--lg\" disabled id=\"b4\">Go</button>"}, "cssmodules": {"css": ".RvOhzW_btn {\n  cursor: pointer;\n  border: 1px solid #0a6;\n  border-radius: 6px;\n  padding: 6px 12px;\n  font: 14px / 1.2 Arial, sans-serif;\n\n  &:disabled {\n    opacity: .5;\n    cursor: not-allowed;\n  }\n}\n\n.RvOhzW_primary {\n  color: #fff;\n  background: #0a6;\n\n  &:hover {\n    background: #085;\n  }\n}\n\n.RvOhzW_ghost {\n  color: #0a6;\n  background: none;\n\n  &:hover {\n    background: #e6f7f0;\n  }\n}\n\n.RvOhzW_lg {\n  padding: 10px 20px;\n}\n\n@media (width >= 600px) {\n  .RvOhzW_btn {\n    padding: 8px 14px;\n  }\n\n  .RvOhzW_lg {\n    padding: 12px 24px;\n  }\n}\n", "html": "<button class=\"RvOhzW_btn RvOhzW_primary\" id=\"b1\">Go</button><button class=\"RvOhzW_btn RvOhzW_primary RvOhzW_lg\" id=\"b2\">Go</button><button class=\"RvOhzW_btn RvOhzW_ghost\" id=\"b3\">Go</button><button class=\"RvOhzW_btn RvOhzW_ghost RvOhzW_lg\" disabled id=\"b4\">Go</button>"}, "styled": {"css": ".jqazzD{font:14px/1.2 Arial,sans-serif;padding:6px 12px;border-radius:6px;border:1px solid #0a6;cursor:pointer;background:#0a6;color:#fff;}/*!sc*/\n.jqazzD:hover{background:#085;}/*!sc*/\n.jqazzD:disabled{opacity:.5;cursor:not-allowed;}/*!sc*/\n@media (min-width: 600px){.jqazzD{padding:8px 14px;}}/*!sc*/\n.esYSsc{font:14px/1.2 Arial,sans-serif;padding:6px 12px;border-radius:6px;border:1px solid #0a6;cursor:pointer;background:#0a6;color:#fff;padding:10px 20px;}/*!sc*/\n.esYSsc:hover{background:#085;}/*!sc*/\n.esYSsc:disabled{opacity:.5;cursor:not-allowed;}/*!sc*/\n@media (min-width: 600px){.esYSsc{padding:12px 24px;}}/*!sc*/\n.iQOZMd{font:14px/1.2 Arial,sans-serif;padding:6px 12px;border-radius:6px;border:1px solid #0a6;cursor:pointer;background:transparent;color:#0a6;}/*!sc*/\n.iQOZMd:hover{background:#e6f7f0;}/*!sc*/\n.iQOZMd:disabled{opacity:.5;cursor:not-allowed;}/*!sc*/\n@media (min-width: 600px){.iQOZMd{padding:8px 14px;}}/*!sc*/\n.eBIRgy{font:14px/1.2 Arial,sans-serif;padding:6px 12px;border-radius:6px;border:1px solid #0a6;cursor:pointer;background:transparent;color:#0a6;padding:10px 20px;}/*!sc*/\n.eBIRgy:hover{background:#e6f7f0;}/*!sc*/\n.eBIRgy:disabled{opacity:.5;cursor:not-allowed;}/*!sc*/\n@media (min-width: 600px){.eBIRgy{padding:12px 24px;}}/*!sc*/\ndata-styled.g1[id=\"sc-bdnzsD\"]{content:\"jqazzD,esYSsc,iQOZMd,eBIRgy,\"}/*!sc*/\n", "html": "<button id=\"b1\" class=\"sc-bdnzsD jqazzD\">Go</button><button id=\"b2\" class=\"sc-bdnzsD esYSsc\">Go</button><button id=\"b3\" class=\"sc-bdnzsD iQOZMd\">Go</button><button disabled=\"\" id=\"b4\" class=\"sc-bdnzsD eBIRgy\">Go</button>"}, "emotion": {"css": ".e-r5189w{font:14px/1.2 Arial,sans-serif;padding:6px 12px;border-radius:6px;border:1px solid #0a6;cursor:pointer;}.e-r5189w:disabled{opacity:.5;cursor:not-allowed;}@media (min-width: 600px){.e-r5189w{padding:8px 14px;}}\n.e-4sg4xe{background:#0a6;color:#fff;}.e-4sg4xe:hover{background:#085;}\n.e-1hu4atx{background:transparent;color:#0a6;}.e-1hu4atx:hover{background:#e6f7f0;}\n.e-1d0tq5w{padding:10px 20px;}@media (min-width: 600px){.e-1d0tq5w{padding:12px 24px;}}", "html": "<button class=\"e-r5189w e-4sg4xe\" id=\"b1\">Go</button><button class=\"e-r5189w e-4sg4xe e-1d0tq5w\" id=\"b2\">Go</button><button class=\"e-r5189w e-1hu4atx\" id=\"b3\">Go</button><button class=\"e-r5189w e-1hu4atx e-1d0tq5w\" disabled id=\"b4\">Go</button>"}, "tailwind": {"css": "/*! tailwindcss v4.3.5 | MIT License | https://tailwindcss.com */\n@layer properties{@supports (((-webkit-hyphens:none)) and (not (margin-trim:block))) or ((-moz-orient:inline) and (not (color:rgb(from red r g b)))){*,:before,:after,::backdrop{--tw-border-style:solid}}}@layer theme{:root,:host{--font-sans:-apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, \"Helvetica Neue\", \"Noto Sans\", Arial, sans-serif, \"Apple Color Emoji\", \"Segoe UI Emoji\", \"Segoe UI Symbol\", \"Noto Color Emoji\";--font-mono:ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, \"Liberation Mono\", \"Courier New\", monospace;--color-white:#fff;--default-font-family:var(--font-sans);--default-mono-font-family:var(--font-mono)}}@layer base,components;@layer utilities{.table{display:table}.cursor-pointer{cursor:pointer}.rounded-\\[6px\\]{border-radius:6px}.border{border-style:var(--tw-border-style);border-width:1px}.border-\\[\\#0a6\\]{border-color:#0a6}.bg-\\[\\#0a6\\]{background-color:#0a6}.bg-transparent{background-color:#0000}.px-\\[12px\\]{padding-inline:12px}.px-\\[20px\\]{padding-inline:20px}.py-\\[6px\\]{padding-block:6px}.py-\\[10px\\]{padding-block:10px}.text-\\[\\#0a6\\]{color:#0a6}.text-white{color:var(--color-white)}.\\[font\\:14px\\/1\\.2_Arial\\,sans-serif\\]{font:14px/1.2 Arial,sans-serif}@media (hover:hover){.hover\\:bg-\\[\\#085\\]:hover{background-color:#085}.hover\\:bg-\\[\\#e6f7f0\\]:hover{background-color:#e6f7f0}}.disabled\\:cursor-not-allowed:disabled{cursor:not-allowed}.disabled\\:opacity-50:disabled{opacity:.5}@media (min-width:600px){.min-\\[600px\\]\\:px-\\[14px\\]{padding-inline:14px}.min-\\[600px\\]\\:px-\\[24px\\]{padding-inline:24px}.min-\\[600px\\]\\:py-\\[8px\\]{padding-block:8px}.min-\\[600px\\]\\:py-\\[12px\\]{padding-block:12px}}}@property --tw-border-style{syntax:\"*\";inherits:false;initial-value:solid}", "html": "<button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[6px] px-[12px] min-[600px]:py-[8px] min-[600px]:px-[14px] bg-[#0a6] text-white hover:bg-[#085]\" id=\"b1\">Go</button><button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[10px] px-[20px] min-[600px]:py-[12px] min-[600px]:px-[24px] bg-[#0a6] text-white hover:bg-[#085]\" id=\"b2\">Go</button><button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[6px] px-[12px] min-[600px]:py-[8px] min-[600px]:px-[14px] bg-transparent text-[#0a6] hover:bg-[#e6f7f0]\" id=\"b3\">Go</button><button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[10px] px-[20px] min-[600px]:py-[12px] min-[600px]:px-[24px] bg-transparent text-[#0a6] hover:bg-[#e6f7f0]\" disabled id=\"b4\">Go</button>"}, "unocss": {"css": "/* layer: properties */\n@supports ((-webkit-hyphens: none) and (not (margin-trim: inline))) or ((-moz-orient: inline) and (not (color:rgb(from red r g b)))){*, ::before, ::after, ::backdrop{--un-bg-opacity:100%;--un-border-opacity:100%;--un-text-opacity:100%;}}\n@property --un-text-opacity{syntax:\"<percentage>\";inherits:false;initial-value:100%;}\n@property --un-border-opacity{syntax:\"<percentage>\";inherits:false;initial-value:100%;}\n@property --un-bg-opacity{syntax:\"<percentage>\";inherits:false;initial-value:100%;}\n/* layer: theme */\n:root, :host { --colors-white: #fff; --default-font-family: var(--font-sans); --default-monoFont-family: var(--font-mono); --font-mono: ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,\"Liberation Mono\",\"Courier New\",monospace; --font-sans: ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,\"Helvetica Neue\",Arial,\"Noto Sans\",sans-serif,\"Apple Color Emoji\",\"Segoe UI Emoji\",\"Segoe UI Symbol\",\"Noto Color Emoji\"; }\n/* layer: base */\n *, ::after, ::before, ::backdrop, ::file-selector-button { box-sizing: border-box;  margin: 0;  padding: 0;  border: 0 solid;  }  html, :host { line-height: 1.5;  -webkit-text-size-adjust: 100%;  tab-size: 4;  font-family: var( --default-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', 'Noto Sans', Arial, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji' );  font-feature-settings: var(--default-font-featureSettings, normal);  font-variation-settings: var(--default-font-variationSettings, normal);  -webkit-tap-highlight-color: transparent;  }  hr { height: 0;  color: inherit;  border-top-width: 1px;  }  abbr:where([title]) { -webkit-text-decoration: underline dotted; text-decoration: underline dotted; }  h1, h2, h3, h4, h5, h6 { font-size: inherit; font-weight: inherit; }  a { color: inherit; -webkit-text-decoration: inherit; text-decoration: inherit; }  b, strong { font-weight: bolder; }  code, kbd, samp, pre { font-family: var( --default-monoFont-family, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace );  font-feature-settings: var(--default-monoFont-featureSettings, normal);  font-variation-settings: var(--default-monoFont-variationSettings, normal);  font-size: 1em;  }  small { font-size: 80%; }  sub, sup { font-size: 75%; line-height: 0; position: relative; vertical-align: baseline; } sub { bottom: -0.25em; } sup { top: -0.5em; }  table { text-indent: 0;  border-color: inherit;  border-collapse: collapse;  }  :-moz-focusring:where(:not(iframe)) { outline: auto; }  progress { vertical-align: baseline; }  summary { display: list-item; }  ol, ul, menu { list-style: none; }  img, svg, video, canvas, audio, iframe, embed, object { display: block;  vertical-align: middle;  }  img, video { max-width: 100%; height: auto; }  button, input, select, optgroup, textarea, ::file-selector-button { font: inherit;  font-feature-settings: inherit;  font-variation-settings: inherit;  letter-spacing: inherit;  color: inherit;  border-radius: 0;  background-color: transparent;  opacity: 1;  }  :where(select:is([multiple], [size])) optgroup { font-weight: bolder; }  :where(select:is([multiple], [size])) optgroup option { padding-inline-start: 20px; }  ::file-selector-button { margin-inline-end: 4px; }  ::placeholder { opacity: 1; }  @supports (not (-webkit-appearance: -apple-pay-button))  or (contain-intrinsic-size: 1px)  { ::placeholder { color: color-mix(in oklab, currentcolor 50%, transparent); } }  textarea { resize: vertical; }  ::-webkit-search-decoration { -webkit-appearance: none; }  ::-webkit-date-and-time-value { min-height: 1lh;  text-align: inherit;  }  ::-webkit-datetime-edit { display: inline-flex; }  ::-webkit-datetime-edit-fields-wrapper { padding: 0; } ::-webkit-datetime-edit, ::-webkit-datetime-edit-year-field, ::-webkit-datetime-edit-month-field, ::-webkit-datetime-edit-day-field, ::-webkit-datetime-edit-hour-field, ::-webkit-datetime-edit-minute-field, ::-webkit-datetime-edit-second-field, ::-webkit-datetime-edit-millisecond-field, ::-webkit-datetime-edit-meridiem-field { padding-block: 0; }  ::-webkit-calendar-picker-indicator { line-height: 1; }  :-moz-ui-invalid { box-shadow: none; }  button, input:where([type='button'], [type='reset'], [type='submit']), ::file-selector-button { appearance: button; }  ::-webkit-inner-spin-button, ::-webkit-outer-spin-button { height: auto; }  [hidden]:where(:not([hidden~='until-found'])) { display: none !important; }\n/* layer: default */\n.text-\\[\\#0a6\\]{color:color-mix(in oklab, #0a6 var(--un-text-opacity), transparent);}\n.text-white{color:color-mix(in srgb, var(--colors-white) var(--un-text-opacity), transparent);}\n.px-\\[12px\\]{padding-inline:12px;}\n.px-\\[20px\\]{padding-inline:20px;}\n.py-\\[10px\\]{padding-block:10px;}\n.py-\\[6px\\]{padding-block:6px;}\n.border{border-width:1px;}\n.border-\\[\\#0a6\\]{border-color:color-mix(in oklab, #0a6 var(--un-border-opacity), transparent);}\n.rounded-\\[6px\\]{border-radius:6px;}\n.bg-\\[\\#0a6\\]{background-color:color-mix(in oklab, #0a6 var(--un-bg-opacity), transparent);}\n.bg-transparent{background-color:transparent;}\n.hover\\:bg-\\[\\#085\\]:hover{background-color:color-mix(in oklab, #085 var(--un-bg-opacity), transparent);}\n.hover\\:bg-\\[\\#e6f7f0\\]:hover{background-color:color-mix(in oklab, #e6f7f0 var(--un-bg-opacity), transparent);}\n.disabled\\:opacity-50:disabled{opacity:50%;}\n.cursor-pointer{cursor:pointer;}\n.disabled\\:cursor-not-allowed:disabled{cursor:not-allowed;}\n.\\[font\\:14px\\/1\\.2_Arial\\,sans-serif\\]{font:14px/1.2 Arial,sans-serif;}\n@media (min-width: 600px){\n.min-\\[600px\\]\\:px-\\[14px\\]{padding-inline:14px;}\n.min-\\[600px\\]\\:px-\\[24px\\]{padding-inline:24px;}\n.min-\\[600px\\]\\:py-\\[12px\\]{padding-block:12px;}\n.min-\\[600px\\]\\:py-\\[8px\\]{padding-block:8px;}\n}\n@supports (color: color-mix(in lab, red, red)){\n.text-white{color:color-mix(in oklab, var(--colors-white) var(--un-text-opacity), transparent);}\n}", "html": "<button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[6px] px-[12px] min-[600px]:py-[8px] min-[600px]:px-[14px] bg-[#0a6] text-white hover:bg-[#085]\" id=\"b1\">Go</button><button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[10px] px-[20px] min-[600px]:py-[12px] min-[600px]:px-[24px] bg-[#0a6] text-white hover:bg-[#085]\" id=\"b2\">Go</button><button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[6px] px-[12px] min-[600px]:py-[8px] min-[600px]:px-[14px] bg-transparent text-[#0a6] hover:bg-[#e6f7f0]\" id=\"b3\">Go</button><button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[10px] px-[20px] min-[600px]:py-[12px] min-[600px]:px-[24px] bg-transparent text-[#0a6] hover:bg-[#e6f7f0]\" disabled id=\"b4\">Go</button>"}, "vanilla": {"css": ".erokgm0 {\n  font: 14px/1.2 Arial, sans-serif;\n  padding: 6px 12px;\n  border-radius: 6px;\n  border: 1px solid #0a6;\n  cursor: pointer;\n}\n.erokgm0:disabled {\n  opacity: 0.5;\n  cursor: not-allowed;\n}\n.erokgm1 {\n  background: #0a6;\n  color: #fff;\n}\n.erokgm1:hover {\n  background: #085;\n}\n.erokgm2 {\n  background: transparent;\n  color: #0a6;\n}\n.erokgm2:hover {\n  background: #e6f7f0;\n}\n.erokgm3 {\n  padding: 10px 20px;\n}\n@media (min-width: 600px) {\n  .erokgm0 {\n    padding: 8px 14px;\n  }\n  .erokgm3 {\n    padding: 12px 24px;\n  }\n}", "html": "<button class=\"erokgm0 erokgm1\" id=\"b1\">Go</button><button class=\"erokgm0 erokgm1 erokgm3\" id=\"b2\">Go</button><button class=\"erokgm0 erokgm2\" id=\"b3\">Go</button><button class=\"erokgm0 erokgm2 erokgm3\" disabled id=\"b4\">Go</button>"}, "unocss_nopre": {"css": "/* layer: properties */\n@property --un-text-opacity{syntax:\"<percentage>\";inherits:false;initial-value:100%;}\n@property --un-border-opacity{syntax:\"<percentage>\";inherits:false;initial-value:100%;}\n@property --un-bg-opacity{syntax:\"<percentage>\";inherits:false;initial-value:100%;}\n/* layer: default */\n.text-\\[\\#0a6\\]{color:color-mix(in oklab, #0a6 var(--un-text-opacity), transparent);}\n.text-white{color:color-mix(in srgb, var(--colors-white) var(--un-text-opacity), transparent);}\n.px-\\[12px\\]{padding-inline:12px;}\n.px-\\[20px\\]{padding-inline:20px;}\n.py-\\[10px\\]{padding-block:10px;}\n.py-\\[6px\\]{padding-block:6px;}\n.border{border-width:1px;}\n.border-\\[\\#0a6\\]{border-color:color-mix(in oklab, #0a6 var(--un-border-opacity), transparent);}\n.rounded-\\[6px\\]{border-radius:6px;}\n.bg-\\[\\#0a6\\]{background-color:color-mix(in oklab, #0a6 var(--un-bg-opacity), transparent);}\n.bg-transparent{background-color:transparent;}\n.hover\\:bg-\\[\\#085\\]:hover{background-color:color-mix(in oklab, #085 var(--un-bg-opacity), transparent);}\n.hover\\:bg-\\[\\#e6f7f0\\]:hover{background-color:color-mix(in oklab, #e6f7f0 var(--un-bg-opacity), transparent);}\n.disabled\\:opacity-50:disabled{opacity:50%;}\n.cursor-pointer{cursor:pointer;}\n.disabled\\:cursor-not-allowed:disabled{cursor:not-allowed;}\n.\\[font\\:14px\\/1\\.2_Arial\\,sans-serif\\]{font:14px/1.2 Arial,sans-serif;}\n@media (min-width: 600px){\n.min-\\[600px\\]\\:px-\\[14px\\]{padding-inline:14px;}\n.min-\\[600px\\]\\:px-\\[24px\\]{padding-inline:24px;}\n.min-\\[600px\\]\\:py-\\[12px\\]{padding-block:12px;}\n.min-\\[600px\\]\\:py-\\[8px\\]{padding-block:8px;}\n}\n@supports (color: color-mix(in lab, red, red)){\n.text-white{color:color-mix(in oklab, var(--colors-white) var(--un-text-opacity), transparent);}\n}", "html": "<button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[6px] px-[12px] min-[600px]:py-[8px] min-[600px]:px-[14px] bg-[#0a6] text-white hover:bg-[#085]\" id=\"b1\">Go</button><button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[10px] px-[20px] min-[600px]:py-[12px] min-[600px]:px-[24px] bg-[#0a6] text-white hover:bg-[#085]\" id=\"b2\">Go</button><button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[6px] px-[12px] min-[600px]:py-[8px] min-[600px]:px-[14px] bg-transparent text-[#0a6] hover:bg-[#e6f7f0]\" id=\"b3\">Go</button><button class=\"[font:14px/1.2_Arial,sans-serif] border border-[#0a6] rounded-[6px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed py-[10px] px-[20px] min-[600px]:py-[12px] min-[600px]:px-[24px] bg-transparent text-[#0a6] hover:bg-[#e6f7f0]\" disabled id=\"b4\">Go</button>"}};
  const PROPS = ['fontSize','lineHeight','fontFamily','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopLeftRadius','borderTopWidth','borderTopStyle','borderTopColor','cursor','opacity','backgroundColor','color'];
  const COLORS = ['borderTopColor','backgroundColor','color'];
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { colorSpace: 'srgb' });
  const norm = (v) => { if (!/^(oklab|oklch|color|lab)/.test(v)) return v; cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = v; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; };
  // load one implementation into an iframe of a given width and read computed styles
  const load = async (name, width, extraCss = '') => {
    const f = document.createElement('iframe'); f.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:200px;border:0`;
    f.srcdoc = `<!doctype html><meta charset=utf-8><style>${DATA[name].css}${extraCss}</style><body style="margin:0">${DATA[name].html}`;
    document.body.append(f); await new Promise((r) => (f.onload = r)); await frames(1);
    const w = f.contentWindow, d = f.contentDocument;
    const read = () => { const o = {}; for (const id of ['b1','b2','b3','b4']) { const c = w.getComputedStyle(d.getElementById(id)); o[id] = {}; for (const p of PROPS) o[id][p] = COLORS.includes(p) ? norm(c[p]) : c[p]; } return o; };
    return { f, w, d, read, done: () => f.remove() };
  };
  const diffs = (a, b) => { const o = []; for (const id in a) for (const p of PROPS) if (a[id][p] !== b[id][p]) o.push(`${id}.${p}: ${a[id][p]} != ${b[id][p]}`); return o; };
  const NAMES = ['plain','sass','less','cssmodules','styled','emotion','tailwind','unocss','vanilla'];
  // gzip length of a string (Chrome's CompressionStream)
  const gz = async (s) => { const st = new Blob([s]).stream().pipeThrough(new CompressionStream('gzip')); return (await new Response(st).arrayBuffer()).byteLength; };
  // toy specificity of one selector (handles :is/:where/:not/:hover/attributes/classes/ids/types)
  const spec = (s) => {
    let a = 0, b = 0, c = 0; s = s.trim();
    s = s.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, ' ');
    s = s.replace(/:(is|not|has)\(([^()]*)\)/g, (m, f, x) => { let best = [0, 0, 0]; for (const part of topSplit(x)) { const t = spec(part); if (t[0] > best[0] || (t[0] === best[0] && (t[1] > best[1] || (t[1] === best[1] && t[2] > best[2])))) best = t; } a += best[0]; b += best[1]; c += best[2]; return ' '; });
    s = s.replace(/\.(?:\\.|[\w-])+/g, () => { b++; return ' '; });
    s = s.replace(/#[\w-]+/g, () => { a++; return ' '; });
    s = s.replace(/\[[^\]]*\]/g, () => { b++; return ' '; });
    s = s.replace(/::[\w-]+(\([^)]*\))?/g, () => { c++; return ' '; });
    s = s.replace(/:[\w-]+(\([^)]*\))?/g, () => { b++; return ' '; });
    s = s.replace(/(^|[\s>+~])([a-zA-Z][\w-]*)/g, () => { c++; return ' '; });
    return [a, b, c];
  };
  const cmp = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  // flatten a stylesheet's style rules (resolving native nesting) -> list of full selectors
  const topSplit = (t) => { const o = []; let d = 0, cur = ''; for (const ch of t) { if ('([' .includes(ch)) d++; if (')]'.includes(ch)) d--; if (ch === ',' && d === 0) { o.push(cur.trim()); cur = ''; } else cur += ch; } o.push(cur.trim()); return o; };
  const flat = (rules, parent = null, out = []) => {
    for (const r of rules) {
      if (r.selectorText !== undefined) {
        const sels = topSplit(r.selectorText).map((x) => parent ? (x.includes('&') ? x.replace(/&/g, `:is(${parent})`) : `:is(${parent}) ${x}`) : x);
        out.push(...sels); if (r.cssRules && r.cssRules.length) flat(r.cssRules, sels.join(', '), out);
      } else if (r.cssRules) flat(r.cssRules, parent, out);
    } return out;
  };
  const sheetInfo = (d) => { const sels = []; let n = 0; const count = (rs) => { for (const r of rs) { if (r.selectorText !== undefined) n++; if (r.cssRules) count(r.cssRules); } }; for (const sh of d.styleSheets) { count(sh.cssRules); sels.push(...flat(sh.cssRules)); }
    const real = sels.filter((s) => !/^data-styled|^\*|^:root|^:host|^::backdrop/.test(s)); let m = [0, 0, 0]; for (const s of real) { const t = spec(s); if (cmp(t, m) > 0) m = t; } return { rules: n, maxSpec: m }; };
  const px = (s) => parseFloat(s);

  // ================= checks =================
  (async () => {
    const ref = {}; for (const w of [500, 800]) { const L = await load('plain', w); ref[w] = L.read(); L.done(); }
    check('the reference (plain CSS) renders the spec: primary b1 white on green, ghost b3 green on transparent', ref[500].b1.color === 'rgb(255, 255, 255)' && ref[500].b1.backgroundColor === 'rgb(0, 170, 102)' && ref[500].b3.color === 'rgb(0, 170, 102)' && ref[500].b3.backgroundColor === 'rgba(0, 0, 0, 0)', [ref[500].b1.color, ref[500].b3.backgroundColor]);
    check('the reference has padding 6px 12px at 500px and 8px 14px at 800px for b1, and 12px 24px for b2 at 800px', ref[500].b1.paddingTop === '6px' && ref[500].b1.paddingLeft === '12px' && ref[800].b1.paddingTop === '8px' && ref[800].b1.paddingLeft === '14px' && ref[800].b2.paddingTop === '12px' && ref[800].b2.paddingLeft === '24px', [ref[800].b1.paddingTop, ref[800].b2.paddingLeft]);
    check('the disabled button b4 has opacity .5 and cursor not-allowed; b1 has cursor pointer', ref[500].b4.opacity === '0.5' && ref[500].b4.cursor === 'not-allowed' && ref[500].b1.cursor === 'pointer', [ref[500].b4.opacity, ref[500].b4.cursor]);
    const info = {};
    for (const n of NAMES) {
      const all = [];
      for (const w of [500, 800]) { const L = await load(n, w); all.push(...diffs(L.read(), ref[w]).map((x) => w + ':' + x)); if (w === 800) info[n] = sheetInfo(L.d); L.done(); }
      check(`${n}: computed styles of all four buttons equal the reference at 500 and 800 px (15 properties each)`, all.length === 0, all.slice(0, 3));
    }
    {
      const L = await load('unocss_nopre', 500); const d = diffs(L.read(), ref[500]); L.done();
      check('unocss built WITHOUT preflights is not equivalent: the border stays outset and the text colour is not applied', d.some((x) => /b1\.borderTopStyle: outset/.test(x)) && d.some((x) => /b1\.color/.test(x)), d.slice(0, 2));
    }
    // sizes (gzip of the raw build output; minified sizes were measured outside)
    const G = {}; for (const n of NAMES) G[n] = await gz(DATA[n].css);
    check('gzip of the raw CSS: plain, Sass, Less and Vanilla Extract are within 40 bytes of one another', Math.max(G.plain, G.sass, G.less, G.vanilla) - Math.min(G.plain, G.sass, G.less, G.vanilla) < 40, [G.plain, G.sass, G.less, G.vanilla]);
    check('the atomic outputs are larger than the component-scoped ones: tailwind gz > 2x plain gz, unocss (with preflights) gz > tailwind gz', G.tailwind > 2 * G.plain && G.unocss > G.tailwind, [G.plain, G.tailwind, G.unocss]);
    const cls = (n) => [...DATA[n].html.matchAll(/class="([^"]*)"/g)].reduce((t, m) => t + m[1].length, 0);
    check('the markup pays instead: the class attributes of the utility versions are more than 8x those of plain CSS', cls('tailwind') > 8 * cls('plain') && cls('unocss') === cls('tailwind'), [cls('plain'), cls('tailwind'), cls('unocss')]);
    check('styled-components emits one rule set per variant (17 rules for 4 buttons) where plain, Sass, Less, Emotion and Vanilla Extract emit 9', info.styled.rules > info.plain.rules && info.plain.rules === 9 && info.emotion.rules === 9 && info.vanilla.rules === 9 && info.sass.rules === 9, [info.styled.rules, info.plain.rules]);
    check('every approach tops out at specificity (0,2,0) once nesting is resolved (the hover and disabled rules)', NAMES.every((n) => cmp(info[n].maxSpec, [0, 2, 0]) === 0), NAMES.map((n) => n + ':' + info[n].maxSpec.join('.')));
    check('Sass and Less leave nothing of their variables in the output; the output has no dollar sign or at-variable', !/\$/.test(DATA.sass.css) && !/@[a-z]+:/.test(DATA.less.css), [DATA.sass.css.includes('$'), DATA.less.css.includes('@c')]);
    check('CSS Modules renames: every class in the markup carries the same hash prefix and none of the plain names survive unprefixed', /^[\w-]{6,}_btn$/.test(DATA.cssmodules.html.match(/class="([^" ]*)/)[1]) && !/class="btn/.test(DATA.cssmodules.html), DATA.cssmodules.html.match(/class="([^"]*)"/)[1]);
    check('Vanilla Extract class names are short build-time identifiers and the CSS holds no runtime code', /class="[a-z0-9]{5,10} [a-z0-9]{5,10}"/.test(DATA.vanilla.html) && !/function|=>/.test(DATA.vanilla.css), DATA.vanilla.html.match(/class="([^"]*)"/)[1]);

    {
      const T = [['.btn', [0, 1, 0]], ['.btn:hover', [0, 2, 0]], [':is(.a, #b) p', [1, 0, 1]], [':where(.a, .b) p', [0, 0, 1]], ['button[disabled]:not(.x)', [0, 2, 1]], ['.min-\\[600px\\]\\:px-\\[14px\\]', [0, 1, 0]]];
      const bad = T.filter(([sel, want]) => !eq(spec(sel), want)).map(([sel]) => sel);
      check('the toy specificity function agrees with the standard on six selectors (including :is with a comma, :where and an escaped class)', bad.length === 0, bad);
      const f = document.createElement('iframe'); f.srcdoc = '<style>:is(.a, .b) p, .c { color: red } .d { &:is(.e, .f) { color: red } }</style>'; document.body.append(f); await new Promise((r) => (f.onload = r));
      const fl = flat(f.contentDocument.styleSheets[0].cssRules); f.remove();
      check('flattening keeps a comma inside :is intact and resolves nesting: the two top-level selectors, the parent .d and the nested rule as :is(.d):is(.e, .f)', eq(fl, [':is(.a, .b) p', '.c', '.d', ':is(.d):is(.e, .f)']), fl);
    }

    // ---- source order, not class order, decides ties (all approaches) ----
    {
      const host = (css, cls) => { const f = document.createElement('iframe'); f.srcdoc = `<style>${css}</style><p class="${cls}" id="t">x</p>`; document.body.append(f); return new Promise((r) => (f.onload = r)).then(() => { const c = f.contentWindow.getComputedStyle(f.contentDocument.getElementById('t')).color; f.remove(); return c; }); };
      const css = '.red{color:red}.blue{color:blue}';
      const a = await host(css, 'red blue'), b = await host(css, 'blue red');
      check('two classes of equal specificity: the later rule in the sheet wins whatever the order in the class attribute (this governs CSS Modules, Tailwind, UnoCSS and Vanilla Extract alike)', a === 'rgb(0, 0, 255)' && b === 'rgb(0, 0, 255)', [a, b]);
      const lay = await host('.mine{color:blue} @layer utilities{.u{color:red}}', 'u mine');
      const lay2 = await host('.mine{color:blue} @layer utilities{.u{color:red}}', 'mine u');
      check('Tailwind v4 puts utilities in a cascade layer: an unlayered rule beats a utility without specificity tricks', lay === 'rgb(0, 0, 255)' && lay2 === 'rgb(0, 0, 255)' && /@layer utilities/.test(DATA.tailwind.css), [lay, lay2]);
      check('in the Tailwind output the utility classes really sit inside the layer, not just the theme', /@layer utilities\s*\{[^]*\.px-\\\[12px\\\]/.test(DATA.tailwind.css) || /@layer utilities\s*\{[^]*px-/.test(DATA.tailwind.css), DATA.tailwind.css.indexOf('@layer utilities'));
    }

    // ---- dynamic values: three strategies ----
    {
      const vals = Array.from({ length: 100 }, (_, i) => 10 + i * 3);
      const run = async (css, htmlFn) => { const f = document.createElement('iframe'); f.style.cssText = 'position:absolute;width:600px;height:50px'; f.srcdoc = `<style>${css}</style><body style="margin:0">${vals.map(htmlFn).join('')}`; document.body.append(f); await new Promise((r) => (f.onload = r)); const d = f.contentDocument; const ws = [...d.querySelectorAll('.b')].map((e) => px(f.contentWindow.getComputedStyle(e).width)); let n = 0; const c = (rs) => { for (const r of rs) { if (r.selectorText !== undefined) n++; if (r.cssRules) c(r.cssRules); } }; for (const sh of d.styleSheets) c(sh.cssRules); f.remove(); return { ws, n }; };
      const perValue = await run(vals.map((v) => `.w${v}{width:${v}px}`).join(''), (v) => `<i class="b w${v}" style="display:block"></i>`);
      const custom = await run('.b{display:block;width:var(--w)}', (v) => `<i class="b" style="--w:${v}px"></i>`);
      check('a class per value (what a dynamic styled-components or Emotion interpolation produces) gives the right widths with 100 rules', eq(perValue.ws, vals) && perValue.n === 100, [perValue.n]);
      check('one rule plus an inline custom property gives the same 100 widths with 1 rule', eq(custom.ws, vals) && custom.n === 1, [custom.n]);
      const inline = custom.ws.length; check('the inline custom property carries the value in the markup instead (about 17 bytes per element)', vals.map((v) => `style="--w:${v}px"`).join('').length / vals.length > 15, [inline]);
    }
    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })();
</script>
```

### 7.2 Outside the page: the toolchain runs (`/tmp/l56`)

`src/` holds `plain.css`, `btn.scss`, `btn.less`, `btn.module.css`, `btn.css.ts`. `build1.js` compiles plain, Sass, Less and CSS Modules (Lightning CSS with `cssModules: true`); `build2.js` renders styled-components through `ServerStyleSheet` and Emotion through `@emotion/css/create-instance`; `build3.js` runs the Tailwind CLI (v4) and UnoCSS's `createGenerator` with `preset-wind4`, and compiles the `.css.ts` file with `@vanilla-extract/integration`. `meas.py` loads each output in Chrome at 500 and 800 px, hovers `b1` and `b3`, and normalises colours. `dyn.js` renders 100 widths through each dynamic strategy. The bundle sizes come from esbuild with `--minify` and `NODE_ENV=production`.

---

## 8. Real-world applications

- **Design-system library for several apps:** build-time CSS (Modules or Vanilla Extract) with tokens as custom properties, shipped in a layer (Lesson 55). No runtime dependency for consumers.
- **Application with many one-off layouts:** utilities remove the naming problem; the cost is markup size and a convention for repeated patterns (Lesson 57).
- **Legacy React codebase on styled-components:** keep it; the question is whether migration pays, which one button cannot answer. Dynamic values are where it bites (4.5).
- **Content site:** plain CSS or Sass is enough; the measurements show nothing else is smaller.
- **Mixed stacks (Angular + React microfrontends):** an approach that emits plain CSS with no runtime (any build-time one) is the only family that is framework-neutral.

---

## 9. Alternatives and trade-offs

Engineering judgment, built on section 4's numbers and not a measurement:

| If you value… | Lean toward | Because (measured or Reported) |
|---|---|---|
| Smallest output, no runtime | plain, Sass, Vanilla Extract, Modules | 247-264 gz bytes, no JS added |
| Co-located, type-checked styles with no runtime | Vanilla Extract | build-time TypeScript (Reported) |
| Fewer naming decisions, fast iteration | Tailwind or UnoCSS | utilities in markup; larger markup (measured) |
| Dynamic styles from props | a custom property approach, in any family | 1 rule instead of 100 (measured) |
| An existing runtime codebase | stay, and measure first | maintenance status is Reported and changing |

There is no row for "best": it depends on team, scale and constraints that this lesson did not measure.

---

## 10. Common mistakes and misconceptions

1. **"Utility CSS produces less CSS, so it is lighter."** Per button it produced more CSS (858 gz against 253) and about 12 times more class bytes; it can still win at scale, which I did not measure.
2. **"CSS-in-JS is always slower."** I took no timings. What I measured was bytes of JavaScript (+6 to +11 KB gzip) and rule counts.
3. **"CSS Modules scopes specificity."** It renames classes; specificity and order are unchanged (Lesson 54).
4. **"Sass variables are like custom properties."** They disappear at build time (check 19); custom properties exist at run time.
5. **"Later class in the attribute wins."** The later rule in the stylesheet wins (check 24).
6. **"Dynamic values need CSS-in-JS."** A custom property set per element does the job with one rule (4.5).
7. **Comparing without a layer or reset.** UnoCSS without its preflights was not equivalent (4.4).
8. **Comparing minified output to unminified.** The table says which is which; mixing them would have hidden the Sass/Less equality.

---

## 11. Debugging techniques

- **"Which rule did my class produce?"** Open DevTools, select the element and read the matched rules; for Emotion and styled-components look for the generated class in the `<style>` tags (Emotion and styled-components inject them dynamically).
- **"My utility is ignored."** Look for an unlayered rule (it beats `@layer utilities`) or for source order between two utilities.
- **"UnoCSS output is missing a border or colour."** Check whether the preflights are included.
- **"Why is the bundle bigger?"** Build with esbuild or your bundler's analyzer and compare with and without the library, as in 4.5.
- **"Rule explosion."** Count rules for a dynamic component by rendering with 100 values, as `dyn.js` did.
- **Equivalence check for a migration:** load old and new in the same browser and diff computed styles for the key states (the playground's `load` and `diffs`).

---

## 12. Best practices

- Compare approaches by **output**, with the same spec, before comparing by taste.
- Put dynamic values in **custom properties**; keep rules finite.
- Ship library CSS in a **layer**; keep utilities in one.
- Keep tokens in custom properties so they survive any approach (Lessons 34 and 35).
- Treat maintenance status as a risk to re-check at adoption time, not as a fact to memorise.
- When you report a number, name the version and say it was measured once.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in the playground or the tool runs.

**E1.** Do Sass, Less and plain CSS differ in the CSS the browser receives for the button?
<details markdown="1"><summary>Answer</summary>Not in minified size (403 bytes each) or gzip (253), and not in computed styles (checks 4 to 6).</details>

**E2.** Which approach added the most JavaScript, and about how much?
<details markdown="1"><summary>Answer</summary>styled-components, +27 KB minified and +10.8 KB gzip over React DOM alone (4.5).</details>

**E3.** A utility button has `class="text-red-500 text-blue-500"`. Which colour applies?
<details markdown="1"><summary>Answer</summary>Whichever rule comes later in the generated stylesheet, not the later class (check 24).</details>

**E4.** An unlayered `.btn { padding: 0 }` and the utility `px-[12px]` in `@layer utilities`. Padding?
<details markdown="1"><summary>Answer</summary>0: the unlayered rule wins (check 25).</details>

**E5.** 100 different widths: how many rules in styled-components with a prop interpolation? And with a custom property?
<details markdown="1"><summary>Answer</summary>100 versus 1 (4.5; checks 27 and 28 show the equivalent plain pair).</details>

**E6.** Why did UnoCSS show a black, outset-bordered button at first?
<details markdown="1"><summary>Answer</summary>The preflights (reset and variables) were switched off; `border` did not set a style and the opacity variables were undefined (4.4, check 13).</details>

**E7.** What is the maximum specificity in any of the nine outputs?
<details markdown="1"><summary>Answer</summary>(0,2,0) (check 18); an artefact (nesting or a marker rule) can make a naive reading say otherwise.</details>

**E8.** Where does Tailwind move bytes compared with plain CSS?
<details markdown="1"><summary>Answer</summary>Into the markup: about 12 times more class bytes (check 16).</details>

**E9 (project; you run it).** Take one component of your own, implement it in two approaches you use, and compare minified+gzip CSS, `class` bytes, rule count and, with `meas.py`-style diffing, computed styles. Record numbers and versions. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. When is the CSS generated in each of the nine approaches?
2. What did Sass loops and variables leave in the output?
3. Why did styled-components emit 17 rules for four buttons?
4. What does a utility generator move from the stylesheet to the markup?
5. What decides which of two conflicting utilities wins?
6. What happened to UnoCSS without preflights, and why?
7. Why is a 12x markup difference not a verdict on utility CSS?
8. What are the two representations of a dynamic value, and how many rules does each create?
9. How much JavaScript did the runtime libraries add (order of magnitude)?
10. Which claims in this lesson are Reported rather than measured?

---

## 15. Interview preparation

1. "Compare CSS Modules, CSS-in-JS and Tailwind." — Answer by *when* CSS is generated, what is emitted, and what you measured; avoid slogans.
2. "Is CSS-in-JS dead?" — Maintenance status is Reported and changing; the technical issues are runtime cost and server components; propose measuring.
3. "How would you handle a dynamic colour per user?" — A custom property on the element, one rule.
4. "Why does my utility not override?" — Layer, source order or specificity; read the cascade.
5. "Sass or native CSS?" — Native custom properties and nesting cover much; Sass still has loops, maps and functions.
6. "How would you evaluate a styling choice for a team?" — Same spec, measure output and bundle, then add the unmeasured axes (hiring, tooling) as judgment.
7. Practical: given two implementations, produce the diff of computed styles and the rule count.

---

## 16. Key takeaways

- Group approaches by **when** CSS is generated: author, build or run time.
- One button, nine builds: all equivalent in rendering, from 247 to 1869 bytes gzip of CSS and 76 to 938 bytes of class attributes.
- Build-time preprocessing leaves no trace; Sass/Less and Vanilla Extract matched plain CSS in size.
- Utility CSS trades stylesheet size for markup size; atomic output is layered in Tailwind.
- Runtime libraries add 6 to 11 KB gzip of JavaScript and one rule per distinct dynamic value.
- Dynamic values: one rule plus a custom property.
- Specificity ceilings were equal (0,2,0); **order** is where approaches differ.
- Maintenance claims are Reported; scale and runtime speed are not measured.

---

## 17. References

- styled-components: ["Thank you" (maintainer's 2025 post)](https://opencollective.com/styled-components/updates/thank-you), ["A Whole New World" (March 2026)](https://opencollective.com/styled-components/updates/a-whole-new-world), [Celebrating a decade](https://styled-components.com/blog/celebrating-a-decade-of-styled-components).
- Vanilla Extract: [documentation site](https://vanilla-extract.style/).
- Starting points for the other tools (not opened this session, no claim above rests on them): [Tailwind CSS](https://tailwindcss.com/docs), [UnoCSS](https://unocss.dev/), [Emotion](https://emotion.sh/docs/introduction), [Sass](https://sass-lang.com/documentation/), [Less](https://lesscss.org/), [CSS Modules](https://github.com/css-modules/css-modules).
- MDN: [`@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [CSS nesting](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_nesting).
- In this course: [Lesson 02](02_cascade_and_inheritance.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 34](34_custom_properties.md), [Lesson 35](35_property_tokens_theming.md), [Lesson 53](53_compat_and_tooling.md), [Lesson 54](54_css_in_react_nextjs.md), [Lesson 55](55_css_in_angular_and_libraries.md).

*Say `next` for Lesson 57 — Utility-first Deep Dive (Tailwind) and Decision Framework (see the roadmap).*
