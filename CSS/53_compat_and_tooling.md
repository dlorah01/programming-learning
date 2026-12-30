---
layout: default
title: "Lesson 53 — Compatibility, `@supports`, PostCSS, Sass and Build Tooling"
---
# Lesson 53 — Compatibility, `@supports`, PostCSS, Sass and Build Tooling

> Module 21 — Compatibility and tooling · Lesson 1 of 1 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Review R07](R07_review_internals.md) · Next: Lesson 54 — CSS in React and Next.js *(say `next`)*

**Prerequisites:** [Lesson 44](44_emerging_platform.md) (required: support tiers and failure modes). Relevant: [Lesson 47](47_parsing_dom_cssom_style.md) (error recovery), [Lesson 50](50_loading_performance.md) (`@import`), [Lesson 33](33_layers_nesting_scope.md) (native nesting), [Lesson 34](34_custom_properties.md) (`var()`), [Lesson 35](35_property_tokens_theming.md) (tokens).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-26. **In the page:** the playground in section 7 passes 24/24 and was mutation-tested with 32 deliberate breakages: 30 fail at least one check and two are **equivalent** (the `=== true` versus `!== false` test in `featureReport()` and `supportedName()`; the only difference is a thrown error, and check 24 shows that `CSS.supports()` never throws for a string, so the branch is unreachable). **Outside the page:** the tool probes in section 7.2 ran in Node 22.23.5 with postcss 8.5.33, autoprefixer 10.7.0, sass 1.108.2, lightningcss 1.33.0, browserslist 4.29.6, postcss-preset-env 11.6.3, cssnano 9.9.0 and caniuse-lite 1.0.30001828, once each. Tool output depends on those versions and on the data inside them, so re-run the probes before relying on a number. Only Chrome was measured; Safari and Firefox statements are marked **Reported** or **Not measured**.
>
> **What went wrong, kept in view.** (1) I first tried `CSS.supports('not (display:grid)')` as a positive example; it is false, because `display:grid` is supported, so the check uses `not (display:bogus)`. (2) The first playground passed 23/23 on the first run, which was too easy: one check was mislabelled and never tested the unsupported branch, and a tier check only tested the type of its result (a mutation survived). Both were rewritten. (3) My first fallback demonstration used `display:block; display:grid`, but dropping `display:block` on a `div` changes nothing, so the probes use `height`, `position`, `width` and colour instead. (4) Lightning CSS removes a fallback when no target needs it and keeps it for an older target (section 4.9); I found no documentation confirming why, so that explanation is an inference.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L44)* How do a feature's support tier and its failure mode decide the pattern you ship?
2. *(L47)* What happens to a declaration with an invalid value, and to the declaration before it?
3. *(L50)* Where must an `@import` sit, and what happens to it elsewhere?
4. *(L33)* What does `&` stand for in native nesting?
5. *(L34)* When is a `var()` reference invalid, and what does the property become?
6. *(L52)* Across unlayered and layered normal rules, which wins?

(Answers: 1. tier says how many users lack it, failure mode says what they see; harmless failures ship plainly, breaking ones need a fallback or a query · 2. it is dropped at parse time and the earlier declaration stays · 3. before every rule except `@charset` and `@layer` statements; later it is dropped · 4. the parent selector as written · 5. at computed-value time, when the variable is missing, and the property becomes `unset` · 6. unlayered beats any layer; among layers the later wins)

---

## 1. Learning objectives

By the end you can:

- Choose between four ways to ship a newer feature: plain use, a cascade fallback, a feature query and a build-time transform, and say why.
- Write correct `@supports` conditions (declarations, `selector()`, `at-rule()`, `font-format()`, `font-tech()`, `and`, `or`, `not`) and predict what a malformed one does.
- Explain why `color: red; color: bogus` falls back and `color: red; color: var(--missing)` does not.
- Set a support target (Browserslist or Baseline) and say what data it reads.
- State what Autoprefixer, PostCSS, `postcss-preset-env`, Lightning CSS, Sass and a minifier each do, and what none of them can do.
- Predict when a minifier removes your fallback.
- Decide whether a project still needs Sass.

---

## 2. Context and motivation

You work in Angular, React and Next.js, and you do not write the build chain by hand: the framework's CLI or bundler hands your CSS to PostCSS or a similar pipeline. That is convenient until one of three things goes wrong: a feature you used is missing for a share of your users; the build removes or rewrites a line you wrote on purpose; or the pipeline's targets disagree with the product's. Lesson 44 gave you the tiers. This lesson gives you the mechanisms: the cascade's own fallback, the feature query, and the build tools that rewrite CSS before it ships.

The skill is not "memorise the support table". It is knowing which of four mechanisms applies, how to test it in the browser, and how to read the tool's output.

---

## 3. Conceptual explanation (mental model)

**Four mechanisms, from cheapest to most expensive.**

1. **Plain use.** The feature is old enough, or its failure is harmless (a missing `accent-color` just shows the default control). Ship it.
2. **Cascade fallback.** Write the safe declaration first and the new one after it. A browser that does not understand the later value drops it at parse time and keeps the earlier one. This works only for *parse-time* invalidity.
3. **Feature query.** `@supports` (or `@import … supports()`) lets a whole block depend on a test. Use it when the new feature changes several properties together (a grid layout) or when the unsupported value would *parse* but misbehave.
4. **Build-time transform.** A tool rewrites the CSS for your targets: prefixes, lowered nesting, colour fallbacks. It can only rewrite what has an equivalent; it cannot polyfill layout.

```
        new feature
            |
   harmless if missing? ---- yes ---> plain use
            | no
   one declaration, parse-time invalid when unsupported? --- yes ---> cascade fallback
            | no
   several properties, or value parses but misbehaves? ---- yes ---> @supports
            | no
   has a syntactic equivalent for old targets? ------------ yes ---> build-time transform
            | no
   decide: raise the target, or accept the broken experience for that tier
```

**A tool is a function from (CSS, targets) to CSS.** Same input, different targets, different output (section 7.2). The targets are data, not code: they come from your Browserslist query, or a Baseline year, or an explicit engine list, and from the version of the data package that resolves it.

---

## 4. Technical explanation

### 4.1 Support is a matrix, and failure has a shape

Support varies by engine, version, platform and flag. Baseline condenses that into two labels: a feature is *newly available* when it works in all core browsers, and *widely available* after thirty months more (Reported; see the web.dev definition in section 17). Baseline answers "is it interoperable"; it does not tell you your users' versions, so it complements analytics, it does not replace them.

The shape of the failure matters more than the table:

| Failure shape | Example | What you do |
|---|---|---|
| Ignored, harmless | `accent-color`, `text-wrap: balance` | Use plainly |
| Ignored, layout differs | `100dvh` height | Cascade fallback (`100vh` first) |
| Parses but misbehaves | a `var()` the old browser cannot resolve | Feature query or avoid |
| Whole feature missing | grid, anchors | Query plus a complete fallback layout |

### 4.2 Parse-time and computed-time invalidity (measured, checks 13 and 14)

A declaration whose value the parser rejects is **dropped** and the earlier declaration stays: `color: red; color: bogus` computes `red`. A `var()` reference is different. The parser accepts any value containing `var()`, so the declaration survives; if the variable is missing at computed-value time, the property becomes `unset`. In check 14 `color: red; color: var(--nope)` computed to the inherited blue, not red. **A fallback chain therefore works for unsupported values and fails for unresolvable variables.** If you need both, use the `var(--x, fallback)` form for the variable and the chain for the feature.

### 4.3 `@supports`

**Forms.** The condition is built from:

- a declaration in parentheses: `(display: grid)`;
- `selector(…)`: tests whether the selector *syntax* is understood, not whether anything matches (`selector(:has(a))`);
- `at-rule(@name)`: tests an at-rule by name (Chrome 153: true for `@keyframes`, `@container`, `@starting-style`; false for an unknown name);
- `font-format(woff2)` and `font-tech(color-COLRv1)`;
- `not`, `and`, `or`.

**Rules measured in Chrome 153 (checks 1 to 8):**

- `CSS.supports('display', 'grid')` is true; an unknown property, or a known property with an invalid value, is false.
- The one-argument form works with or without outer parentheses.
- `not` needs its operand in parentheses: `not (display:bogus)` is true, `not display:bogus` is false (invalid).
- **Mixing `and` with `or` without parentheses is invalid, and an `@supports` rule with an invalid condition is dropped whole** (check 8: zero rules in the sheet).
- An unknown *function* in a condition is not an error: it evaluates false. So `foo(bar)` is false, `not foo(bar)` is true, `(display:grid) and foo(bar)` is false and `(display:grid) or foo(bar)` is true (check 7). This is how the specification lets new functions be introduced safely, and it means an old browser takes the *false* branch of any query written with a function it does not know.
- A malformed condition string passed to `CSS.supports()` returns false and does not throw; only a call with no argument throws `TypeError` (check 24).

**The rule object.** The rule is a `CSSSupportsRule`; its `conditionText` is kept nearly as written, with inner whitespace preserved (check 9). A rule whose condition is false stays in the sheet with its child rules and none of them apply (check 11). `@supports` nests inside `@layer`, inside `@media` and inside a style rule with native nesting (check 12).

**`@import … supports()`.** `@import url(…) supports(display:grid)` loads and applies the sheet only when the condition is true (check 20). It is one of the few ways to gate a whole stylesheet by feature; remember Lesson 50: an import costs a request, and it must still come first.

**The JavaScript side.** `CSS.supports()` answers the same question. `'display' in el.style` does **not**: it asks whether the *property* exists, and it is true even when you assign an invalid value that is then discarded (check 16).

### 4.4 Progressive enhancement, in the right order

```css
.gallery { display: flex; flex-wrap: wrap; gap: 1rem; }           /* works everywhere you target */
@supports (grid-template-rows: subgrid) {
  .gallery { display: grid; grid-template-columns: repeat(3, 1fr); }
}
```

- Write the **base** unconditionally; put the enhancement in the query. `@supports not (…)` is for the rare case where the fallback is large and the modern path is the default.
- Do not wrap a feature in a query that tests only for itself: an unknown at-rule or property is already ignored by CSS (Reported: Chrome's modern-web-guidance page makes the same point for `at-rule()`). Use `at-rule()` when support for the at-rule is narrower than support for `at-rule()` itself, or test something that pairs with it.
- A query only helps for features the browser can *report*. A feature whose parsing is supported while its behaviour is buggy needs a different answer (a flag in your own code, or a raised target).

### 4.5 Targets: Browserslist and Baseline

Build tools do not ask the browser what it supports; they read a **target list**. Browserslist resolves queries such as `defaults`, `last 2 Chrome versions` or `baseline widely available` against **caniuse-lite**, a data package. Two consequences follow, both measured:

- On this machine `last 2 Chrome versions` resolved to `chrome 158` and `chrome 157`, although the installed Chrome is 153: the target list comes from the data package, not from the browser that is running (section 7.2).
- `defaults` resolved to 39 browser entries; `baseline widely available` resolved to 138 and `baseline 2023` to 159 with these package versions. Do not read meaning into the counts beyond "the query resolves, and it depends on the data".

Keep the target list in one place (`browserslist` in `package.json` or a `.browserslistrc`) so Autoprefixer, `postcss-preset-env` and any other tool read the same thing, and update `caniuse-lite` deliberately.

### 4.6 Vendor prefixes and Autoprefixer

A prefix was a way to ship an unfinished feature under an engine-specific name. Today you mostly meet them as aliases that WebKit-family browsers keep. In Chrome 153: `-webkit-appearance` and `-webkit-user-select` are supported, `-moz-appearance` and `-moz-user-select` are not (check 17), and `style.webkitBackgroundClip = 'text'` writes the same value as `background-clip: text` (check 18).

Autoprefixer reads your targets and adds the prefixes they still need. Measured (section 7.2): for the input `user-select, display:flex, backdrop-filter, appearance`:

| Target | Output |
|---|---|
| `last 2 Chrome versions` | unchanged |
| `Chrome 153` | unchanged |
| `Safari 12` | `-webkit-` added to `user-select`, `backdrop-filter` and `appearance` |
| `defaults` | `-webkit-` and `-moz-` added to both `user-select` and `appearance`; nothing added to `backdrop-filter` or `display:flex` |

Prefixes are never typed by hand in modern code; they are generated for the targets.

### 4.7 Transforms: PostCSS, `postcss-preset-env`, Lightning CSS

**PostCSS** is a parser, a tree and a plugin API; on its own it does nothing. Autoprefixer, `postcss-preset-env` and cssnano are plugins.

**`postcss-preset-env`** converts newer syntax for your targets (it bundles many plugins, selected by stage and target). **Lightning CSS** does parsing, lowering, prefixing and minifying in one native tool.

Measured lowering (section 7.2, Lightning CSS, targets as shown):

| Input | Target Chrome 90 | Target Chrome 153 |
|---|---|---|
| native nesting (`&:hover`, `.x &`, nested `@media`) | flattened to separate rules | kept nested, `@media (width >= 600px)` |
| `oklch()` colour | hex fallback, then `lab()` | kept |
| `color-mix(in srgb, …)` | resolved to a hex colour | resolved to a hex colour |
| `light-dark()` | `var(--lightningcss-light, …) var(--lightningcss-dark, …)` toggle | kept |

`postcss-preset-env` with Chrome 90 and stage 2 produced `rgb()` for the `oklch` and `color-mix` inputs and a `--csstools-light-dark-toggle` variable pattern for `light-dark()`. **Both tools are doing build-time rewriting that a feature query cannot do, and neither can emulate layout features** such as anchor positioning or subgrid: for those you need a query and a complete fallback.

One consequence worth stating: a tool's lowered output is code you did not write. Open the built CSS and read it before you trust the pipeline.

### 4.8 Sass in a world with native nesting and variables

Sass still does what CSS cannot: compile-time variables and maps, mixins and functions, loops, modules (`@use`), and **names built by `&`**. Measured (section 7.2): `&-big` inside `.btn` produced `.btn-big`. Native nesting cannot do that: in Chrome 153 `.a { &-b { … } }` drops the `&-b` rule and keeps `& .c` (check 21).

What Sass no longer needs to do: plain nesting, and runtime theming with variables. Compile-time Sass variables are baked in; custom properties (Lesson 34) change at runtime, inherit and can be overridden per component. I used `math.div(10px, 4)` for division, which printed `2.5px`, and `@use` must come first in a file (Sass raised an error when I placed it after other rules).

A reasonable rule (Engineering judgment): keep Sass if you rely on mixins, maps, loops or `&-suffix` naming; do not add it for nesting and variables alone.

### 4.9 Minifiers and your fallbacks

A minifier may merge or remove a repeated declaration, which is exactly what a fallback is. Measured (section 7.2):

| Input | cssnano (default preset) | Lightning CSS minify, no targets | with target Chrome 90 |
|---|---|---|---|
| `height:100vh; height:100dvh` | both kept | `100dvh` only | both kept |
| `position:relative; position:sticky` | both kept | `sticky` only | `sticky` only (Chrome 90 supports it) |
| `width:100%; width:stretch` | both kept | `stretch` only | both kept |
| `color:red; color:oklch(…)` | both kept | `oklch` only | both kept |
| `display:-webkit-box; display:flex` | both kept | both kept | `flex` only |

Reading it: **Lightning CSS keeps a fallback only when a target needs it**, and with no targets it assumes everything is supported (the explanation is my inference from these runs, not confirmed against its documentation). cssnano kept every fallback in these cases. Neither result is wrong, but the consequence is real: if you minify with no targets, or targets newer than your real users, your hand-written fallback disappears from the shipped CSS. The fix is to give the minifier the same targets as the rest of the pipeline, and to check the built file.

A second check: cssnano printed `@supports(display:grid){…}` with no space after the keyword, and Chrome 153 parsed it correctly (the rule serialised as `@supports (display:grid)`). That is one engine; I did not test others.

### 4.10 What this lesson cannot tell you

- Safari and Firefox behaviour: I measured Chrome only.
- Real-world support percentages: Baseline and caniuse describe browser versions, not your traffic.
- Whether a tool's output is *visually* right: the probes compare text output, and I checked rendering only for the minified `@supports` case.
- How your framework wires the pipeline: Angular, Next.js and Vite each choose defaults and versions (Lesson 54 and 55).

### 4.11 Source classification

| Claim | Class | Basis |
|---|---|---|
| `@supports` forms, operator rules, unknown-function behaviour, nesting, `@import supports()` (checks 1 to 12, 20) | Standard behaviour, confirmed in Chrome 153 | in the page |
| Parse-time versus computed-time fallback (checks 13 and 14) | Standard behaviour, confirmed in Chrome 153 | in the page |
| Prefix aliases in Chrome (checks 17 to 19) | Implementation behaviour | in the page |
| `at-rule()` true for `@keyframes`, `@container`, `@starting-style` in Chrome 153 | Implementation behaviour | in the page |
| `at-rule()` first shipped in Chrome/Edge 148, Firefox 157 and Safari 27.3 (Baseline newly available, 2026-12-14) | **Reported** | compat data of 2026-12-17, not re-measured |
| Baseline "newly" and "widely" definitions, 30 months | **Reported** | web.dev, MDN |
| Autoprefixer, Lightning CSS, `postcss-preset-env`, cssnano, Sass outputs | Implementation behaviour of those versions | **outside the page**, one run each |
| Why Lightning CSS keeps or drops a fallback | **Engineering judgment** (inference from the runs) | not confirmed in its documentation |
| Browserslist counts (`defaults` 39, `baseline widely available` 138) | Implementation behaviour of that data version | **outside the page**, one run |
| Other engines | **Not measured** | |

---

## 5. Syntax and examples

```css
/* 1. cascade fallback: parse-time invalid when unsupported */
.hero { height: 100vh; height: 100dvh; }

/* 2. feature query with a function and a combinator */
@supports selector(:has(a)) and (display: grid) { .card:has(img) { grid-template-columns: 1fr 2fr; } }

/* 3. parentheses are required when and/or mix */
@supports ((display: grid) and (gap: 1rem)) or (display: flex) { .row { gap: 1rem; } }

/* 4. gating a whole stylesheet */
@import url("enhanced.css") supports(display: grid);

/* 5. a font by format and technology */
@supports font-format(woff2) and font-tech(variations) { @font-face { font-family: V; src: url(v.woff2) format("woff2"); } }
```

```js
// the same test from script
if (CSS.supports('selector(:has(a))')) document.documentElement.classList.add('has-has');
```

```json
{ "browserslist": ["defaults", "not dead"] }
```

```js
// postcss.config.js (shape; check your framework's own config first)
module.exports = { plugins: { autoprefixer: {}, cssnano: { preset: 'default' } } };
```

---

## 6. Step-by-step behaviour: "the hero is the wrong height on an old browser"

You wrote `.hero { min-height: 100dvh; }`. A user on an older browser sees a hero as tall as nothing in particular.

1. The old parser meets `100dvh`, does not know the unit and **drops the declaration** at parse time.
2. No earlier declaration exists, so the property keeps its initial value (`min-height: 0`).
3. Fix at the source: write `min-height: 100vh; min-height: 100dvh;`. The old browser drops the second line and keeps the first; a new one uses the second.
4. Build step: Autoprefixer does nothing here (not a prefix issue), and a minifier with no targets may remove your hand-written fallback (section 4.9).
5. Verify in the built CSS that both lines survive, then check the real browser or a device. In Chrome 153 the later value wins (check 15).

---

## 7. Visual demonstration: the playground and the outside-the-page probes

### 7.1 Playground

Save as `play.html` and open it in Chrome; it prints a PASS/FAIL line per check and a total. Every check records what Chrome did, so a failure on another build is a finding, not a bug in the page.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L53 Feature queries and compatibility playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: feature queries (<code>@supports</code>, <code>CSS.supports</code>, <code>@import supports()</code>), fallback chains, vendor-prefix aliases, native nesting versus Sass, and a small feature-report helper. Build-tool behaviour is measured outside the page (see the lesson).</p>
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



  // ================= helpers =================
  const S = (...a) => { try { return CSS.supports(...a); } catch (e) { return 'ERR ' + e.name; } };
  // course tooling 1: feature report. Each feature is a supports condition string; returns {name: boolean}
  const featureReport = (features) => Object.fromEntries(Object.entries(features).map(([k, cond]) => [k, S(cond) === true]));
  // course tooling 2: find a supported spelling of a property (prefixed or not), or null
  const supportedName = (prop, value, prefixes = ['', '-webkit-', '-moz-']) => { for (const p of prefixes) if (S(p + prop, value) === true) return p + prop; return null; };
  // course tooling 3: the declaration that wins from an ordered list of fallbacks, measured in a scene
  const winner = (prop, values, hostCss = '') => scene(`<div id="t">x</div>`, (root) => {
    const style = document.createElement('style'); style.textContent = '#t{' + values.map((v) => prop + ':' + v).join(';') + '}'; root.append(style);
    return getComputedStyle(root.getElementById('t')).getPropertyValue(prop);
  }, hostCss);
  const sheetOf = (css) => { const s = new CSSStyleSheet(); s.replaceSync(css); return s; };
  const withStyle = async (css, fn) => { const st = document.createElement('style'); st.textContent = css; document.head.append(st); try { return await fn(st); } finally { st.remove(); } };

  // ================= checks =================
  (async () => { try {
    // --- declaration feature queries
    check('two-argument form is true only for a valid property and value', eq([S('display', 'grid'), S('display', 'bogus'), S('color', 'bogus'), S('bogusprop', '1')], [true, false, false, false]));
    check('one-argument form works with and without parentheses; an unparenthesised and/or mix is invalid', eq([S('(display:grid)'), S('display: grid'), S('(display:grid) and (color:red)'), S('(display:grid) and (color:red) or (x:y)')], [true, true, true, false]));
    check('not needs parentheses around its operand', eq([S('not (display:bogus)'), S('not display:bogus'), S('not (display:grid)')], [true, false, false]));
    check('selector() tests selector syntax, not matching', eq([S('selector(:has(a))'), S('selector(:bogus)'), S('selector(a >> b)'), S('selector(a > b)')], [true, false, false, true]));
    check('at-rule() accepts known at-rule names only', eq([S('at-rule(@keyframes)'), S('at-rule(@container)'), S('at-rule(@starting-style)'), S('at-rule(@bogus)')], [true, true, true, false]), 'Chrome 153');
    check('font-format() and font-tech() report supported names', eq([S('font-format(woff2)'), S('font-format(bogus)'), S('font-tech(color-COLRv1)'), S('font-tech(variations)')], [true, false, true, true]));
    check('an unknown function evaluates false, so not-unknown is true and or-unknown keeps the other branch', eq([S('foo(bar)'), S('not foo(bar)'), S('(display:grid) and foo(bar)'), S('(display:grid) or foo(bar)')], [false, true, false, true]));
    // --- the rule object
    const s1 = sheetOf('@supports (display:grid) and (color:red) or (x:y){a{color:red}}');
    check('a mixed and/or condition without parentheses drops the whole rule', s1.cssRules.length === 0);
    const s2 = sheetOf('@supports   (  display :  grid ) and (not (x:y)){a{color:red}}');
    check('the rule is a CSSSupportsRule and keeps its condition text nearly as written', s2.cssRules[0] instanceof CSSSupportsRule && s2.cssRules[0].conditionText === '( display : grid ) and (not (x:y))', s2.cssRules[0].conditionText);
    const s3 = sheetOf('@supports not foo(bar){a{color:red}}');
    check('a rule with an unknown function still parses', s3.cssRules.length === 1 && s3.cssRules[0].conditionText === 'not foo(bar)');
    const colours = await scene('<p id="a">a</p><p id="b">b</p><p id="c">c</p>', (root) => {
      const st = document.createElement('style'); st.textContent = 'p{color:red}@supports (display:grid){#a{color:green}}@supports (display:bogus){#b{color:green}}@supports not (display:bogus){#c{color:green}}'; root.append(st);
      return ['a', 'b', 'c'].map((i) => getComputedStyle(root.getElementById(i)).color);
    });
    check('a false condition leaves its rules in the sheet but unapplied', eq(colours, ['rgb(0, 128, 0)', 'rgb(255, 0, 0)', 'rgb(0, 128, 0)']), colours);
    const nested = await scene('<div class="w"><p id="n">n</p></div>', (root) => {
      const st = document.createElement('style'); st.textContent = '@layer base{@media (min-width:1px){@supports (display:grid){p{color:green}}}} .w{color:red;@supports (display:grid){& p{background:green}}}'; root.append(st);
      const p = root.getElementById('n'); return [getComputedStyle(p).color, getComputedStyle(p).backgroundColor];
    });
    check('@supports nests inside @layer and @media, and inside a style rule with native nesting', eq(nested, ['rgb(0, 128, 0)', 'rgb(0, 128, 0)']), nested);
    // --- fallbacks by parse-time versus computed-time invalidity
    check('an invalid value is dropped at parse time, so the earlier declaration stays', await winner('color', ['red', 'bogus']) === 'rgb(255, 0, 0)');
    check('var() with no value is invalid only at computed-value time, so the fallback does not survive', await winner('color', ['red', 'var(--nope)'], 'color:rgb(0,0,255)') === 'rgb(0, 0, 255)', 'inherited value, not red');
    check('a later supported value wins and a later invalid one falls back to the earlier declaration', eq([await winner('height', ['100px', '100dvh']) !== '100px', await winner('height', ['100px', 'bogus']) === '100px'], [true, true]), 'dvh is supported in Chrome 153');
    // --- the property is not the value
    const d = document.createElement('div'); d.style.display = 'bogus';
    check('"prop in style" answers about the property, not the value', eq(['display' in d.style, 'bogusProp' in d.style, d.style.display, S('display', 'bogus')], [true, false, '', false]));
    // --- prefixes
    check('Chrome accepts -webkit- spellings and rejects -moz- ones', eq([S('-webkit-appearance', 'none'), S('-moz-appearance', 'none'), S('-webkit-user-select', 'none'), S('-moz-user-select', 'none')], [true, false, true, false]));
    const dd = document.createElement('div'); dd.style.webkitBackgroundClip = 'text';
    check('a -webkit- alias writes the same longhand as the unprefixed property', dd.style.backgroundClip === 'text' && dd.style.getPropertyValue('-webkit-background-clip') === 'text');
    check('supportedName() picks the first supported spelling', eq([supportedName('appearance', 'none'), supportedName('user-select', 'none'), supportedName('bogusprop', '1')], ['appearance', 'user-select', null]));
    // --- @import supports()
    const imp = async (cond) => withStyle(`@import url("data:text/css,%23imp%7Bcolor%3Argb(1%2C2%2C3)%7D") ${cond};`, async () => {
      const p = document.createElement('p'); p.id = 'imp'; p.textContent = 'i'; document.body.append(p); await sleep(300); const c = getComputedStyle(p).color; p.remove(); return c; });
    check('@import supports(cond) loads when true and is skipped when false', eq([await imp('supports(display:grid)'), await imp('supports(display:bogus)')], ['rgb(1, 2, 3)', 'rgb(0, 0, 0)']));
    // --- native nesting is not Sass
    const s4 = sheetOf('.a{ &-b{color:red} & .c{color:blue} }');
    check('native nesting cannot build names with &-suffix; Sass can', s4.cssRules[0].cssRules.length === 1 && /& \.c/.test(s4.cssRules[0].cssText) && !/-b/.test(s4.cssRules[0].cssText), s4.cssRules[0].cssText.replace(/\s+/g, ' '));
    // --- the report helper
    const rep = featureReport({ grid: '(display:grid)', has: 'selector(:has(a))', cq: 'at-rule(@container)', bogus: '(display:bogus)', unk: 'foo(bar)' });
    check('featureReport() returns a boolean per named condition', eq(rep, { grid: true, has: true, cq: true, bogus: false, unk: false }), rep);
    // --- a plain-object mapping of this lesson's tiers in Chrome 153 (measured, not a support table)
    const tiers = featureReport({ anchor: '(anchor-name:--a)', interpolate: '(interpolate-size:allow-keywords)', fieldSizing: '(field-sizing:content)', ifFn: '(width:if(media(width>1px):1px;else:2px))' });
    check('a tier probe reports four newer features as supported in Chrome 153 (measured on this build, not a support table)', eq(tiers, { anchor: true, interpolate: true, fieldSizing: true, ifFn: true }), tiers);
    const thrown = []; for (const c of ['(', ')', 'display:', ':grid', '', '@@', 'selector(']) thrown.push(S(c)); let none; try { CSS.supports(); none = 'no throw'; } catch (e) { none = e.name; }
    check('malformed condition strings return false and never throw; only a call with no argument throws', eq([thrown, none], [[false, false, false, false, false, false, false], 'TypeError']), 'so the helpers need no catch for string input');
  } catch (e) { check('crash ' + e.name + ': ' + e.message, false); }
  document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`; })();
</script>
```

### 7.2 Outside the page: the build tools (`p1.js`, `p2.js`)

These ran in Node with the versions in the header. Install with `npm i postcss autoprefixer sass lightningcss browserslist postcss-preset-env cssnano`. The key script (the fallback survival probe, `p2.js`):

```js
const postcss = require('postcss'), lc = require('lightningcss'), nano = require('cssnano');
(async () => {
  const cases = { vh: '.a{height:100vh;height:100dvh}', sticky: '.a{position:relative;position:sticky}',
    stretch: '.a{width:100%;width:stretch}', color: '.a{color:red;color:oklch(60% .2 30)}',
    vendor: '.a{display:-webkit-box;display:flex}' };
  for (const [k, c] of Object.entries(cases)) {
    const out = ['nano=' + (await postcss([nano()]).process(c, { from: undefined })).css];
    for (const [n, t] of [['none', undefined], ['c90', { chrome: 90 << 16 }], ['c153', { chrome: 153 << 16 }]])
      out.push('lc-' + n + '=' + Buffer.from(lc.transform({ filename: 'a.css', code: Buffer.from(c), minify: true, targets: t }).code).toString());
    console.log(k, c, '\n  ' + out.join('\n  '));
  }
})();
```

Other probes (Autoprefixer with four target lists, `browserslist()` queries, Sass compile of a mixin/`&-suffix` example, Lightning nesting and colour lowering at three targets, `postcss-preset-env` at Chrome 90) are summarised in sections 4.5 to 4.9. Results are one run each.

---

## 8. Real-world applications

- A design system that ships `dvh` heights, `:has()` cards and container queries, with `@supports` only around the layout-changing parts.
- An app that serves two bundles (modern and legacy) chosen by targets; the same CSS source, two outputs.
- A component library that keeps Sass for `&-modifier` naming and a mixin layer, while using custom properties for theming.
- A Next.js or Angular project where the framework's PostCSS defaults and a project `browserslist` must agree, checked by reading the built CSS in CI.

---

## 9. Alternatives and trade-offs

| Option | Wins | Costs |
|---|---|---|
| Plain use of a new feature | no code, no bytes | breaks for users whose browser lacks it |
| Cascade fallback | tiny, no tooling | works only for parse-time invalid values |
| `@supports` | clear, whole-block gating | can only ask what the browser can report; duplicates CSS |
| Build-time transform | invisible to authors | output depends on targets and tool versions; cannot polyfill layout |
| Two bundles | each user gets suited CSS | build and cache complexity |
| Raise the target | simplest | drops users; decide with analytics |

---

## 10. Common mistakes and misconceptions

- **"My fallback `color: var(--x)` after `color: red` is protected."** No: a `var()` declaration is not dropped at parse time (section 4.2).
- **Mixing `and` and `or` without parentheses.** The whole rule is dropped (check 8).
- **`not display:grid` without parentheses.** Invalid; it is false, not "the opposite".
- **Using `'x' in el.style` to detect value support.** It tests the property only (check 16).
- **Wrapping a feature in a query that tests only itself.** CSS already ignores what it does not know.
- **Hand-typing prefixes.** They go stale; generate them from targets.
- **Believing `last 2 Chrome versions` means your installed Chrome.** It reads `caniuse-lite` (section 4.5).
- **Minifying with no targets and trusting the fallback survived.** It may not have (section 4.9).
- **Keeping Sass for nesting and variables alone.** Native features cover both; keep it for what only it does.
- **Treating Baseline as your traffic.** It describes browsers, not users.

---

## 11. Debugging techniques

1. **Is the feature understood?** In the console: `CSS.supports('prop', 'value')` for a declaration, `CSS.supports('selector(…)')` for a selector.
2. **Did the declaration survive the parser?** Elements panel: an unknown declaration appears crossed out or is absent; compare with the CSSOM (Lesson 47).
3. **Did my build remove or rewrite it?** Diff the source against the built CSS; look for missing fallback lines and generated blocks.
4. **Which targets did the tool use?** Run `npx browserslist` in the project and compare with what you think you support.
5. **Is the data old?** Check the `caniuse-lite` version; update it deliberately.
6. **Did a query evaluate the way I think?** Apply the same condition to a test element, or evaluate it with `CSS.supports` in the console.
7. **Does the minifier have the same targets?** Pass them explicitly.

---

## 12. Best practices

- Choose the cheapest mechanism that works (section 3), and write the base experience first.
- Keep one target list for the whole pipeline.
- Use `@supports` for layout-changing features; use the cascade for single declarations.
- Parenthesise every combined condition.
- Read the built CSS for any rule you care about; automate that check for fallbacks that matter.
- Update `caniuse-lite` and the CSS tools on a schedule, and re-read the output after an upgrade.
- Prefer custom properties for runtime values; keep Sass for compile-time needs.
- Test on a real older device or a recorded engine for features where the failure is layout.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in Chrome 153 or in the tool probes.

**E1.** `color: red; color: bogus` — what colour?
<details markdown="1"><summary>Answer</summary>Red; the invalid declaration is dropped at parse time (check 13).</details>

**E2.** `color: red; color: var(--nope)` inside a blue parent?
<details markdown="1"><summary>Answer</summary>Blue (inherited); the `var()` declaration survives parsing and becomes `unset` (check 14).</details>

**E3.** `@supports (a) and (b) or (c) { … }` — what happens?
<details markdown="1"><summary>Answer</summary>The condition is invalid and the whole rule is dropped (check 8).</details>

**E4.** `CSS.supports('not (display:grid)')` in Chrome 153?
<details markdown="1"><summary>Answer</summary>False, because `display: grid` is supported.</details>

**E5.** `CSS.supports('(display:grid) or foo(bar)')`?
<details markdown="1"><summary>Answer</summary>True; the unknown function evaluates false and `or` keeps the other branch (check 7).</details>

**E6.** Can native nesting express `.btn { &-big { … } }`?
<details markdown="1"><summary>Answer</summary>No; the rule is dropped in Chrome 153 (check 21). Sass compiles it to `.btn-big`.</details>

**E7.** With Lightning CSS and no targets, does `height:100vh; height:100dvh` keep both lines?
<details markdown="1"><summary>Answer</summary>No, only `100dvh`; with target Chrome 90 both stayed (section 4.9).</details>

**E8.** What does Autoprefixer add for `user-select` with target `Safari 12`?
<details markdown="1"><summary>Answer</summary>`-webkit-user-select` (section 4.6, one run).</details>

**E9 (project; you run it).** Take one real stylesheet from your codebase. List every feature newer than your target list, and for each choose a mechanism from section 3. Build the CSS with your real pipeline and check that each fallback survives in the output. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. What are the four mechanisms, and what decides between them?
2. Why does a bogus value fall back but a missing variable does not?
3. What happens to an `@supports` rule with a mixed `and`/`or` condition?
4. What does an unknown function in a condition evaluate to?
5. What does `@import … supports()` do?
6. Where do Browserslist queries get their data?
7. What does Autoprefixer need to know to add prefixes?
8. Name two things Lightning CSS or `postcss-preset-env` can lower, and one thing they cannot.
9. What can Sass do that native nesting cannot?
10. When can a minifier remove your fallback?

---

## 15. Interview preparation

1. "How do you ship a feature that is not in every browser?" — Four mechanisms, chosen by failure shape.
2. "Why did my fallback not work?" — Parse-time versus computed-time invalidity; a `var()` declaration is not dropped.
3. "What is Baseline, and what are its limits?" — Interoperability labels, not your traffic.
4. "Do we still need Sass?" — Only for mixins, maps, loops, modules and `&-suffix` names.
5. "What does Autoprefixer actually read?" — Your targets, via Browserslist and caniuse-lite.
6. "Our minifier deleted a line. Why?" — It may remove a fallback when targets do not need it.
7. Practical: given a CSS file and a target list, mark which declarations need a fallback and which can ship plain.

---

## 16. Key takeaways

- Choose the cheapest mechanism: plain use, cascade fallback, feature query, build transform.
- A bogus value falls back; a missing variable does not.
- `@supports` needs parentheses for `not` and for mixed `and`/`or`; an unknown function is false.
- Targets are data (Browserslist, Baseline) that tools read, not the browser you run.
- Tools turn (CSS, targets) into CSS; read the output.
- Minifiers can remove fallbacks; give them the same targets.
- Keep Sass for what native CSS cannot do.
- Unmeasured: other engines, and why Lightning CSS keeps a fallback only for older targets.

---

## 17. References

- MDN: [`@supports`](https://developer.mozilla.org/en-US/docs/Web/CSS/@supports), [`CSS.supports()`](https://developer.mozilla.org/en-US/docs/Web/API/CSS/supports_static), [Using feature queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_conditional_rules/Using_feature_queries).
- Chrome: [Conditionally apply CSS based on at-rule support](https://developer.chrome.com/docs/modern-web-guidance/guides/css/atrule-support-conditionals).
- Baseline: [A definition update for Baseline](https://web.dev/blog/baseline-definition-update), [How to choose your Baseline target](https://web.dev/articles/how-to-choose-your-baseline-target), [Baseline](https://web.dev/baseline).
- Support data (re-check before shipping): [caniuse: `@supports at-rule()`](https://caniuse.com/mdn-css_at-rules_supports_at-rule), <https://webstatus.dev/>.
- Tools: [PostCSS](https://postcss.org/), [Autoprefixer](https://github.com/postcss/autoprefixer), [Browserslist](https://github.com/browserslist/browserslist), [`postcss-preset-env`](https://github.com/csstools/postcss-plugins/tree/main/plugin-packs/postcss-preset-env), [Lightning CSS](https://lightningcss.dev/), [Sass](https://sass-lang.com/documentation/), [cssnano](https://cssnano.github.io/cssnano/).
- In this course: [Lesson 33](33_layers_nesting_scope.md), [Lesson 34](34_custom_properties.md), [Lesson 44](44_emerging_platform.md), [Lesson 47](47_parsing_dom_cssom_style.md), [Lesson 50](50_loading_performance.md), [Review R07](R07_review_internals.md).

*Say `next` for Lesson 54 — CSS in React and Next.js (see the roadmap).*
