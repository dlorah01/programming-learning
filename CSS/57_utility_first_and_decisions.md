---
layout: default
title: "Lesson 57 — Utility-first Deep Dive (Tailwind) and Decision Framework"
---
{% raw %}

# Lesson 57 — Utility-first Deep Dive (Tailwind) and Decision Framework

> Module 23 — Ecosystem · Lesson 2 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 56](56_ecosystem_comparison.md) · Next: Lesson 58 — App Shells, Navigation, Headers, Sidebars *(say `next`)*

**Prerequisites:** [Lesson 56](56_ecosystem_comparison.md) (required). Relevant: [Lesson 33](33_layers_nesting_scope.md) (layers), [Lesson 34](34_custom_properties.md) and [Lesson 35](35_property_tokens_theming.md) (tokens), [Lesson 02](02_cascade_and_inheritance.md), [Lesson 53](53_compat_and_tooling.md), [Lesson 54](54_css_in_react_nextjs.md), [Lesson 55](55_css_in_angular_and_libraries.md).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. **In the page:** the playground in section 7 passes 26/26 and was mutation-tested with 35 deliberate breakages: 34 make at least one check fail and 1 is equivalent (see below). **Outside the page** (one run each): **Tailwind CSS and `@tailwindcss/cli` 4.3.5, Node 22.23.5**, run on small hand-made HTML files. **The decision function in section 4.7 is engineering judgment written as code; its checks test that the code does what it says, not that its scores are right.** **Not measured:** UnoCSS beyond Lesson 56, Tailwind with a framework plugin (Vite, PostCSS, Next.js), runtime performance, large real applications, editor tooling, other Tailwind versions, Safari and Firefox.
>
> **What went wrong, kept in view.** (1) My first "theme" test emitted classes I had not asked for: Tailwind scans the working directory by default, so an earlier `p.html` and `a.html` in the same folder were scanned as well as the file I listed with `@source`; I repeated the measurement in an empty folder (this is itself a finding, section 4.1). (2) In the same first run I had imported only `theme.css` and `utilities.css` and then added a components block: the layers came out in order of first appearance (theme, utilities, components), so my `.card` would have beaten utilities, the reverse of the full import. I keep this as check 10 and 11. (3) The first playground run failed one layer check because I assumed the full build prints a layer-order statement; it does not, it emits the layer blocks in order. (4) The mutation round found eight survivors; seven were repaired (the scanner's colour list, number pattern and list of bare words were never exercised with malformed tokens, its de-duplication never with repeats, an important-modifier test where the important rule also came last so nothing proved the `!`, the no-runtime constraint was untested, and one option's markup score was never exercised). The eighth is equivalent: removing the conjunct `P[3][2] === P[4][2]` cannot fail because the embedded data satisfy it; mutating the data itself does fail. (5) The plateau figures use a **synthetic pool of 32 utilities** drawn at random, so they show the mechanism, not what a real application will do.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L56)* When is the CSS generated for Sass, CSS Modules, styled-components and Tailwind?
2. *(L56)* What did utility CSS move from the stylesheet to the markup, and by how much for one button?
3. *(L56)* How do you keep a dynamic value to one rule?
4. *(L55)* Who wins between a layered library rule and an unlayered application rule?
5. *(L34)* What happens to a `var()` reference when the custom property is overridden on a subtree?
6. *(L33)* If two layers are declared without an order statement, which is stronger?

(Answers: 1. build time for Sass, CSS Modules and Tailwind; run time for styled-components · 2. declarations, into the class attribute; about 12x the class bytes (938 against 76) · 3. a custom property set on the element plus one rule · 4. the unlayered one, at any specificity · 5. the new value applies on that subtree and below · 6. the layer that appeared later in source order)

---

## 1. Learning objectives

By the end you can:

- Explain how a utility generator decides which CSS to emit, and why dynamic class-name construction breaks it.
- Predict how a utility stylesheet grows (and stops growing) as markup grows.
- Use theme variables as tokens, and say which utilities follow a token override and which do not.
- State what `@apply` really does, where component classes sit in the layer order, and what `!` compiles to.
- Apply an explicit decision procedure (hard constraints, then weighted preferences) to a styling choice, and say which parts are measured and which are judgment.

---

## 2. Context and motivation

Lesson 56 compared nine approaches on one button. This lesson goes deeper on the one that provokes the strongest opinions, utility-first CSS, by asking mechanical questions: how does the generator find class names, what does the stylesheet look like as an application grows, how do tokens and component classes fit in, and which parts of the cascade does it use (layers, `!important`, media queries)?

Then it turns to the question you actually have to answer in a team: which approach should we use? The honest answer is a procedure, not a verdict: filter by hard constraints, weigh the rest, and be explicit about which inputs are measured and which are opinion.

---

## 3. Conceptual explanation (mental model)

A utility generator is a **dictionary compiler**. The dictionary is the set of utilities it knows (`p-4`, `text-red-500`, `hover:underline`, `w-[40px]`); your source files are searched for tokens; every token that is a *complete, valid* entry gets one rule; everything else is ignored silently.

```
 source files ──> tokens ──> filter: complete + valid utility? ──> one rule each ──> layered stylesheet
                                   │
                         "text-{{c}}-500"  no
                         "w-[${n}px]"      no
                         "text-red-500"    yes
```

Consequences you can derive and then check: the output depends on **text**, not on runtime values; the stylesheet size depends on the number of **distinct** utilities, not on the number of elements; theme values become **custom properties** that utilities reference; and the cascade position of everything is decided by **layers**, not by selector weight.

---

## 4. Technical explanation

### 4.1 How the generator finds classes (measured)

I wrote one HTML file with three lines: complete class strings (`p-4 text-red-500 hover:underline`), dynamic fragments (`text-{{c}}-500`, `bg-${color}-200`, `w-[${n}px]`, and `mt-' + (x?'2':'4') + '`) and two complete strings (`mt-2 mt-4`). The Tailwind CLI generated **exactly five rules**: `p-4`, `text-red-500`, `hover:underline`, `mt-2` and `mt-4`. None of the dynamic fragments produced anything (check 1 and 2). The fragments `mt-` and `'2'` are not utilities, and the concatenation was not evaluated.

A toy scanner in the playground (regular-expression based, not Tailwind's extractor) reproduces this result on the same file, finds complete strings such as `w-[40px]` (check 3), rejects partial tokens (check 4), and finds a utility held in a lookup table but not one built by concatenation (check 5). The toy proves nothing about Tailwind's internals; it is a checked model of what the measured output shows.

Also measured: Tailwind **scanned every file in the working directory** even though I had listed one file with `@source`: the output contained classes from older files I had left in the same folder (section "What went wrong"). In a real project this is the project root; I did not measure how `.gitignore` or other exclusions interact with it.

### 4.2 How the stylesheet grows (measured)

I generated HTML files of N elements, each with 8 utilities sampled at random from a **synthetic pool of 32**, and built the CSS each time:

| Elements | Markup bytes | CSS bytes (minified) | CSS gzip |
|---:|---:|---:|---:|
| 1 | 112 | 1036 | 522 |
| 10 | 965 | 4185 | 1269 |
| 100 | 9 508 | 4331 | 1307 |
| 1 000 | 93 777 | 4331 | 1307 |
| 5 000 | 469 875 | 4331 | 1307 |

The CSS is the *dictionary of utilities used*: it stops growing once the pool is exhausted (checks 6 to 8) while the markup keeps growing linearly (check 7). This is the mechanism behind the claim "utility CSS plateaus". **The limit of the evidence:** a real application's pool is larger and keeps drifting, arbitrary values (`w-[137px]`) each add a rule (Lesson 56 measured 100 rules for 100 arbitrary widths in UnoCSS), and I did not test any real codebase. The plateau is real for the mechanism and unproven for your project.

### 4.3 Layers, `@apply` and component classes (measured)

- The full import (`@import "tailwindcss"`) emits its layers in the order **theme, base, components, utilities**, so a utility beats a class in `components` (check 9, in Chrome). It does not print an order statement; the blocks simply appear in that order (check 11).
- With a **reduced import** of only the theme and the utilities, followed by my own `@layer components`, the order was theme, utilities, components: the component class would then **beat** utilities (check 10, check 11). If you split the imports, declare the order yourself.
- `@apply bg-brand p-4 rounded-card` compiled into a class holding **copies of the declarations** as `var()` references (check 16); it is not an alias. A button using both `class="card"` and `bg-brand` therefore carries the background declaration twice in the stylesheet (check 17).
- A leading `!` (`!p-2`) compiled to `padding: …  !important` (check 19) and beat a normal utility that came later in the sheet (check 18).
- `dark:` compiled to `@media (prefers-color-scheme: dark)` by default (check 20), not to a class. `hover:` was wrapped in `@media (hover:hover)` in the same output; I read that in the CSS and did not test it on a device without hover.

### 4.4 Tokens: `@theme` and what follows an override (measured)

`@theme { --color-brand: #0a6; --radius-card: 12px; }` produced `--color-brand` and `--radius-card` in the theme layer, and `bg-brand` compiled to `background-color: var(--color-brand)`; `rounded-card` to `border-radius: var(--radius-card)`.

- Overriding `--color-brand: crimson` on a subtree changed `bg-brand` there and **only** there (check 13): the token system and the cascade (Lessons 34 and 35) are the same thing.
- `bg-[#0a6]` **ignored** the override (check 14): an arbitrary value is a literal, not a token. Arbitrary values are an escape hatch that silently leaves the design system.
- **Unused theme variables are not emitted**: a `--color-unused` declared in `@theme` was absent from the output (check 15); with `@theme static` it was emitted (measured, not in the playground).
- Spacing utilities compile to `calc(var(--spacing) * N)`, so one variable scales them all.

### 4.5 When utilities help and when they hurt

Mechanisms, from what was measured; the judgment is mine.

| Situation | Effect | Basis |
|---|---|---|
| Many components reusing a small vocabulary | CSS stays flat while markup grows | 4.2, measured with a synthetic pool |
| Design tokens as the only source of values | consistent; escaping with `[#0a6]` breaks re-theming | 4.4, measured |
| Dynamic values from data | arbitrary values cannot be built at run time; use a custom property | 4.1 and Lesson 56 |
| A long class list repeated in many places | duplication in markup; extract a component or `@apply` (which copies declarations) | 4.3, measured |
| Mixing with hand-written CSS | an unlayered rule beats any utility (Lesson 56, check 25); component classes lose to utilities only if the layer order is intact | 4.3 |
| Reading markup | long attribute lists are harder to scan | Engineering judgment |
| Onboarding and naming | no names to invent; a vocabulary to learn | Engineering judgment |

### 4.6 Team trade-offs (engineering judgment)

Not measured. Factors that recur: how many people edit styles and whether they share a vocabulary (utilities give one for free; BEM or modules need conventions), whether designers hand over tokens (they map to `@theme` directly), how much of the UI is data-driven (pushes toward custom properties), whether the code runs in server components or several frameworks (pushes away from runtime libraries, Lesson 56), and the migration cost of whatever exists today. The cost of switching is usually larger than the difference in output between two good options.

### 4.7 A decision procedure (engineering judgment, as code)

1. **Hard constraints first.** Server components required? No JavaScript runtime allowed? Must work across several frameworks? Each removes options outright (checks 21, 22, 25).
2. **Then weigh what is left** with explicit weights on dynamic values, naming effort, markup size and type-safety (check 23). Ties break alphabetically so the output is reproducible (check 24).
3. **An unknown constraint is an error**, not a silent default (check 26).
4. **Then measure** one real component in the top two options (Lesson 56, exercise E9), because the scores are judgment.

The function's scores are *my* opinion, written down so you can argue with them: the point of the exercise is that the argument is about a number you can see.

### 4.8 What this lesson cannot tell you

- Large real codebases: plateau, duplication and churn.
- Tailwind with Vite, PostCSS, Next.js or Angular; source detection with exclusions.
- UnoCSS differences beyond Lesson 56.
- Runtime performance of style recalculation with many classes.
- Editor, linting and formatting tools, class sorting.
- Other versions of Tailwind (earlier majors configured themes in JavaScript; I did not run them).

### 4.9 Source classification

| Claim | Class | Basis |
|---|---|---|
| Only complete valid class strings are generated; dynamic fragments are not | Tool behaviour, measured (Tailwind CLI 4.3.5, one run) | Checks 1, 2 |
| The toy scanner matches the CLI on that file | Toy model checked against measurement | Checks 1 to 5 |
| CSS plateau and linear markup | Tool behaviour, measured on a synthetic pool | Checks 6 to 8 |
| Layer order of the full import vs a reduced import | Tool behaviour, measured | Checks 9 to 11 |
| A later unlayered or later-layer rule wins as shown | Standard (cascade layers), executed in Chrome | Checks 9, 10 |
| `@theme` variables, token override, arbitrary values | Tool behaviour plus standard custom properties, measured | Checks 12 to 15 |
| `@apply` copies declarations; `!` becomes `!important` | Tool behaviour, measured | Checks 16 to 19 |
| `dark:` uses `prefers-color-scheme` by default | Tool behaviour, read from output | Check 20 |
| `hover:` wrapped in `@media (hover:hover)` | Read from output, not tested on a device | Section 4.3 |
| Decision function | Engineering judgment; code tested only for what it does | Checks 21 to 26 |
| Team trade-offs, readability, onboarding | Engineering judgment | 4.5, 4.6 |
| Real-application behaviour | Not measured | 4.8 |

---

## 5. Syntax and examples

```css
/* tokens: @theme variables become custom properties and utilities */
@import "tailwindcss";
@theme { --color-brand: #0a6; --radius-card: 12px; }

/* a component class built from utilities (copies the declarations) */
@layer components { .card { @apply bg-brand p-4 rounded-card; } }
```

```html
<button class="bg-brand text-white rounded-card p-4 dark:bg-black">Go</button>   <!-- complete strings: generated -->
<button class="!p-2 p-4">!</button>                                                <!-- important modifier -->
```

```js
// Not found by the scanner: the class name never appears as a complete string
const cls = 'text-' + color + '-500';
// Found: the complete strings appear in the source
const cls = { error: 'text-red-500', ok: 'text-green-500' }[state];
// A runtime value: one rule plus a custom property
<div class="w-[var(--w)]" style={{ '--w': width + 'px' }} />
```

---

## 6. Step-by-step behaviour: "my utility class has no effect"

1. Is the class a **complete string** somewhere in the scanned files? If it is built by concatenation, it does not exist in the CSS (4.1).
2. Is it a **valid** utility in this version, and is its value in the theme? A theme value that was never used is not emitted, but a used one is.
3. Is another rule **unlayered**? It beats every utility (Lesson 56).
4. Are your **component classes** in a layer that sits above the utilities because you split the imports (4.3)?
5. Is there a `!` or `!important` elsewhere?
6. Is the variant wrapped in a **media query** (`dark:` is a media query by default; `hover:` has a hover media wrapper)?
7. Is the value an **arbitrary value** that ignores an override you expected to apply (4.4)?

---

## 7. Visual demonstration: the playground and the outside-the-page probe

### 7.1 Playground

Save as `play.html` and open it in Chrome. It embeds the measured outputs (the scanned file, the plateau table, two real Tailwind builds) and runs in Chrome: a toy scanner checked against the CLI result, layer-order behaviour, tokens and overrides on real compiled CSS, `@apply` and `!`, and the decision function with its constraints.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L57 Utility-first and decision framework playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: a toy utility scanner checked against what the real Tailwind v4.3.5 CLI generated; the measured plateau of CSS size against markup growth; Tailwind-style layers, tokens, <code>@apply</code> and the important modifier executed in Chrome using real build output; and a small, explicit, rule-based decision function (engineering judgment, not a measurement).</p>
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
  const D = {"a_html": "<div class=\"p-4 text-red-500 hover:underline\"></div>\n<div class=\"text-{{c}}-500 bg-${color}-200 w-[${n}px] mt-' + (x?'2':'4') + '\"></div>\n<div class=\"mt-2 mt-4\"></div>\n", "t2": "/*! tailwindcss v4.3.5 | MIT License | https://tailwindcss.com */\n@layer theme {\n  :root, :host {\n    --color-black: #000;\n    --color-white: #fff;\n    --spacing: 0.25rem;\n    --color-brand: #0a6;\n    --radius-card: 12px;\n  }\n}\n@layer utilities {\n  .rounded-card {\n    border-radius: var(--radius-card);\n  }\n  .bg-brand {\n    background-color: var(--color-brand);\n  }\n  .\\!p-2 {\n    padding: calc(var(--spacing) * 2) !important;\n  }\n  .p-4 {\n    padding: calc(var(--spacing) * 4);\n  }\n  .text-white {\n    color: var(--color-white);\n  }\n  @media (prefers-color-scheme: dark) {\n    .dark\\:bg-black {\n      background-color: var(--color-black);\n    }\n  }\n}\n@layer components {\n  .card {\n    border-radius: var(--radius-card);\n    background-color: var(--color-brand);\n    padding: calc(var(--spacing) * 4);\n  }\n}\n", "t4": "/*! tailwindcss v4.3.5 | MIT License | https://tailwindcss.com */\n@layer theme{:root,:host{--font-sans:-apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, \"Helvetica Neue\", \"Noto Sans\", Arial, sans-serif, \"Apple Color Emoji\", \"Segoe UI Emoji\", \"Segoe UI Symbol\", \"Noto Color Emoji\";--font-mono:ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, \"Liberation Mono\", \"Courier New\", monospace;--color-black:#000;--color-white:#fff;--spacing:.25rem;--default-font-family:var(--font-sans);--default-mono-font-family:var(--font-mono);--color-brand:#0a6}}@layer base{*,:after,:before,::backdrop{box-sizing:border-box;border:0 solid;margin:0;padding:0}::file-selector-button{box-sizing:border-box;border:0 solid;margin:0;padding:0}html,:host{-webkit-text-size-adjust:100%;tab-size:4;line-height:1.5;font-family:var(--default-font-family,-apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, \"Helvetica Neue\", \"Noto Sans\", Arial, sans-serif, \"Apple Color Emoji\", \"Segoe UI Emoji\", \"Segoe UI Symbol\", \"Noto Color Emoji\");font-feature-settings:var(--default-font-feature-settings,normal);font-variation-settings:var(--default-font-variation-settings,normal);-webkit-tap-highlight-color:transparent}hr{height:0;color:inherit;border-top-width:1px}abbr:where([title]){-webkit-text-decoration:underline dotted;text-decoration:underline dotted}h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}a{color:inherit;-webkit-text-decoration:inherit;-webkit-text-decoration:inherit;-webkit-text-decoration:inherit;text-decoration:inherit}b,strong{font-weight:bolder}code,kbd,samp,pre{font-family:var(--default-mono-font-family,ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, \"Liberation Mono\", \"Courier New\", monospace);font-feature-settings:var(--default-mono-font-feature-settings,normal);font-variation-settings:var(--default-mono-font-variation-settings,normal);font-size:1em}small{font-size:80%}sub,sup{vertical-align:baseline;font-size:75%;line-height:0;position:relative}sub{bottom:-.25em}sup{top:-.5em}table{text-indent:0;border-color:inherit;border-collapse:collapse}:-moz-focusring:where(:not(iframe)){outline:auto}progress{vertical-align:baseline}summary{display:list-item}ol,ul,menu{list-style:none}img,svg,video,canvas,audio,iframe,embed,object{vertical-align:middle;display:block}img,video{max-width:100%;height:auto}button,input,select,optgroup,textarea{font:inherit;font-feature-settings:inherit;font-variation-settings:inherit;letter-spacing:inherit;color:inherit;opacity:1;background-color:#0000;border-radius:0}::file-selector-button{font:inherit;font-feature-settings:inherit;font-variation-settings:inherit;letter-spacing:inherit;color:inherit;opacity:1;background-color:#0000;border-radius:0}:where(select:is([multiple],[size])) optgroup{font-weight:bolder}:where(select:is([multiple],[size])) optgroup option{padding-inline-start:20px}::file-selector-button{margin-inline-end:4px}::placeholder{opacity:1}@supports (not ((-webkit-appearance:-apple-pay-button))) or (contain-intrinsic-size:1px){::placeholder{color:currentColor}@supports (color:color-mix(in lab, red, red)){::placeholder{color:color-mix(in oklab, currentcolor 50%, transparent)}}}textarea{resize:vertical}::-webkit-search-decoration{-webkit-appearance:none}::-webkit-date-and-time-value{min-height:1lh;text-align:inherit}::-webkit-datetime-edit{display:inline-flex}::-webkit-datetime-edit-fields-wrapper{padding:0}::-webkit-datetime-edit{padding-block:0}::-webkit-datetime-edit-year-field{padding-block:0}::-webkit-datetime-edit-month-field{padding-block:0}::-webkit-datetime-edit-day-field{padding-block:0}::-webkit-datetime-edit-hour-field{padding-block:0}::-webkit-datetime-edit-minute-field{padding-block:0}::-webkit-datetime-edit-second-field{padding-block:0}::-webkit-datetime-edit-millisecond-field{padding-block:0}::-webkit-datetime-edit-meridiem-field{padding-block:0}::-webkit-calendar-picker-indicator{line-height:1}:-moz-ui-invalid{box-shadow:none}button,input:where([type=button],[type=reset],[type=submit]){appearance:button}::file-selector-button{appearance:button}::-webkit-inner-spin-button{height:auto}::-webkit-outer-spin-button{height:auto}[hidden]:where(:not([hidden=until-found])){display:none!important}}@layer components{.card{background-color:var(--color-brand);padding:calc(var(--spacing) * 4)}}@layer utilities{.bg-brand{background-color:var(--color-brand)}.\\!p-2{padding:calc(var(--spacing) * 2)!important}.p-4{padding:calc(var(--spacing) * 4)}.text-white{color:var(--color-white)}@media (prefers-color-scheme:dark){.dark\\:bg-black{background-color:var(--color-black)}}}", "scan_measured": ["hover:underline", "mt-2", "mt-4", "p-4", "text-red-500"], "plateau": [[1, 112, 1036, 522], [10, 965, 4185, 1269], [100, 9508, 4331, 1307], [1000, 93777, 4331, 1307], [5000, 469875, 4331, 1307]], "b_html": "<button class=\"bg-brand text-white rounded-card p-4 dark:bg-black !p-2 card\"></button>\n"};
  const frame = async (html, css = '', width = 400) => { const f = document.createElement('iframe'); f.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:120px;border:0`; f.srcdoc = `<!doctype html><meta charset=utf-8><style>${css}</style><body style="margin:0">${html}`; document.body.append(f); await new Promise((r) => (f.onload = r)); return { d: f.contentDocument, w: f.contentWindow, cs: (sel, p) => f.contentWindow.getComputedStyle(f.contentDocument.querySelector(sel))[p], done: () => f.remove() }; };
  // ---- toy utility scanner: candidate tokens = runs of non-space, non-quote characters; generate only complete, valid utilities ----
  const COLORS = ['red', 'blue', 'gray', 'green'];
  const valid = (t) => {
    let m = t.match(/^((?:hover|dark|md):)?(.*)$/); const body = m[2];
    if (/^(p|px|py|m|mt|mb|gap)-\d+$/.test(body)) return true;
    if (/^(text|bg)-(red|blue|gray|green)-(50|100|200|300|400|500|600|700|800|900)$/.test(body)) return true;
    if (/^w-\[\d+px\]$/.test(body)) return true;
    return ['underline', 'flex', 'truncate'].includes(body);
  };
  const scan = (text) => [...new Set(text.split(/[\s"'`]+/).filter(Boolean).filter(valid))].sort();
  // ---- decision function (engineering judgment, explicit rules) ----
  const OPTS = {
    plain:      { runtime: false, rscSafe: true,  dynamic: 1, naming: 0, markup: 2, typed: 0, neutral: true },
    sass:       { runtime: false, rscSafe: true,  dynamic: 1, naming: 0, markup: 2, typed: 0, neutral: true },
    modules:    { runtime: false, rscSafe: true,  dynamic: 1, naming: 1, markup: 2, typed: 1, neutral: false },
    vanilla:    { runtime: false, rscSafe: true,  dynamic: 1, naming: 1, markup: 2, typed: 2, neutral: false },
    runtimecss: { runtime: true,  rscSafe: false, dynamic: 2, naming: 2, markup: 2, typed: 2, neutral: false },
    utility:    { runtime: false, rscSafe: true,  dynamic: 1, naming: 2, markup: 0, typed: 0, neutral: true },
  };
  const decide = (hard, weights) => {
    const bad = Object.keys(hard).filter((k) => !['noRuntime', 'rsc', 'neutral'].includes(k)); if (bad.length) throw new Error('unknown constraint ' + bad);
    const kept = Object.keys(OPTS).filter((n) => !(hard.noRuntime && OPTS[n].runtime) && !(hard.rsc && !OPTS[n].rscSafe) && !(hard.neutral && !OPTS[n].neutral));
    const score = (n) => ['dynamic', 'naming', 'markup', 'typed'].reduce((t, k) => t + (weights[k] || 0) * OPTS[n][k], 0);
    return kept.map((n) => [n, score(n)]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  };

  // ================= checks =================
  (async () => {
    // ---- scanner ----
    const got = scan(D.a_html);
    check('the toy scanner finds exactly the five complete utilities the real Tailwind CLI generated from the same file', eq(got, D.scan_measured), got);
    check('dynamic fragments produce nothing: text-{{c}}-500, bg-${color}-200 and w-[${n}px] are not generated by the toy (and were not generated by the CLI)', !got.some((t) => /\{|\$/.test(t)) && !D.scan_measured.some((t) => /\{|\$/.test(t)), got);
    check('the same utilities written as complete strings are found: text-red-500 and w-[40px] and bg-gray-200', eq(scan('<i class="text-red-500 w-[40px]"> bg-gray-200'), ['bg-gray-200', 'text-red-500', 'w-[40px]']), scan('text-red-500 w-[40px] bg-gray-200'));
    check('malformed or partial tokens are not utilities: mt-, p-x, gap-, bare hover and dark, and repeats collapse to one', eq(scan('mt- p-x gap- hover dark'), []) && eq(scan('flex flex'), ['flex']) && eq(scan('text-{{c}}-500'), []), scan('mt- p-x gap- hover dark'));
    check('a complete string assembled from a lookup table is found, a concatenation is not: "text-red-500" yes, "text-" + c no', eq(scan('const m = { err: "text-red-500" }; const k = "text-" + c;'), ['text-red-500']), scan('const m = { err: "text-red-500" }; const k = "text-" + c;'));
    // ---- plateau ----
    const P = D.plateau;
    check('measured: CSS size stops growing once the utility pool is exhausted (100, 1000 and 5000 components give the same CSS bytes)', P[2][2] === P[3][2] && P[3][2] === P[4][2], P.map((r) => r[2]));
    check('measured: markup grows linearly with components (5000 components have 50x the markup of 100, within 5 percent)', Math.abs(P[4][1] / P[2][1] - 49.4) < 2.5, P[4][1] / P[2][1]);
    check('measured: the CSS was still growing between 1 and 100 components (1036 to 4331 bytes), so the plateau is reached by reuse and not by being tiny', P[0][2] < P[1][2] && P[1][2] < P[2][2], P.map((r) => r[2]));
    // ---- layers: default order vs reduced import (utilities vs components) ----
    {
      const c = await frame('<p id="p" class="u card">x</p>', '@layer theme, base, components, utilities; @layer components{.card{color:red}} @layer utilities{.u{color:blue}}');
      const r = c.cs('#p', 'color'); c.done();
      check('with the default order statement (theme, base, components, utilities) a utility beats a component class', r === 'rgb(0, 0, 255)', r);
      const c2 = await frame('<p id="p" class="u card">x</p>', '@layer utilities{.u{color:blue}} @layer components{.card{color:red}}');
      const r2 = c2.cs('#p', 'color'); c2.done();
      check('without the order statement the layers are ordered by first appearance, so a component class declared after utilities beats a utility', r2 === 'rgb(255, 0, 0)', r2);
      const order = (css) => [...css.matchAll(/@layer (theme|base|components|utilities|properties)\s*\{/g)].map((m) => m[1]).filter((x, k, a) => a.indexOf(x) === k);
      check('measured: the full import emits its layers in the order theme, base, components, utilities, and the reduced import of this lesson (theme + utilities only, plus a components block) emits utilities before components', eq(order(D.t4).filter((x) => x !== 'properties'), ['theme', 'base', 'components', 'utilities']) && eq(order(D.t2), ['theme', 'utilities', 'components']), [order(D.t4), order(D.t2)]);
    }
    // ---- tokens: @theme variables ----
    {
      const html = D.b_html.replace('class="', 'id="b" class="').replace('card"', 'card"');
      const f = await frame(html, D.t2);
      const base = f.cs('#b', 'backgroundColor'); f.done();
      check('the card button, measured with the real build output, resolves bg-brand to the token colour #0a6', base === 'rgb(0, 170, 102)', base);
      const f2 = await frame('<div style="--color-brand:crimson"><i id="u" class="bg-brand">x</i></div><i id="v" class="bg-brand">y</i>', D.t2);
      const u = f2.cs('#u', 'backgroundColor'), v = f2.cs('#v', 'backgroundColor'); f2.done();
      check('re-theming at run time: overriding --color-brand on a subtree changes bg-brand there and nowhere else', u === 'rgb(220, 20, 60)' && v === 'rgb(0, 170, 102)', [u, v]);
      const f3 = await frame('<div style="--color-brand:crimson"><i id="w" class="bg-[#0a6]">x</i></div>', D.t2 + '.bg-\\[\\#0a6\\]{background-color:#0a6}');
      const w = f3.cs('#w', 'backgroundColor'); f3.done();
      check('an arbitrary value is not a token: bg-[#0a6] ignores the override', w === 'rgb(0, 170, 102)', w);
      check('measured: unused theme variables are not emitted (--color-unused declared in @theme is absent from the output), and brand is present', !/color-unused/.test(D.t2) && /--color-brand:\s*#0a6/.test(D.t2), D.t2.includes('color-unused'));
    }
    // ---- @apply copies declarations; ! makes important ----
    {
      const cardRule = D.t2.match(/\.card\s*\{([^}]*)\}/)[1];
      check('measured: @apply copied three declarations into .card (background, padding, radius) as var() references, not as class aliases', /background-color:\s*var\(--color-brand\)/.test(cardRule) && /padding:\s*calc\(var\(--spacing\) \* 4\)/.test(cardRule) && /border-radius:\s*var\(--radius-card\)/.test(cardRule), cardRule.replace(/\s+/g, ' '));
      const bgDecls = (D.t2.match(/background-color:\s*var\(--color-brand\)/g) || []).length;
      check('so a button using both the class card and the utility bg-brand carries the declaration twice in the stylesheet (2 occurrences)', bgDecls === 2, bgDecls);
      const f = await frame('<p id="a" class="!p-2 p-4">x</p><p id="b" class="p-4">y</p>', D.t2);
      const a = f.cs('#a', 'paddingTop'), b = f.cs('#b', 'paddingTop'); f.done();
      check('the important modifier wins over a normal utility that comes later in the sheet: class "!p-2 p-4" gives 8px, while p-4 alone gives 16px', a === '8px' && b === '16px', [a, b]);
      check('the ! modifier compiles to !important in the output', /\\!p-2\s*\{[^}]*!important/.test(D.t2), D.t2.match(/\\!p-2[^}]*/)[0]);
      check('measured: the dark variant compiled to a prefers-color-scheme media query, not to a class', /@media \(prefers-color-scheme: dark\)\s*\{\s*\.dark\\:bg-black/.test(D.t2), 1);
    }
    // ---- decision function ----
    {
      const w = { dynamic: 1, naming: 1, markup: 1, typed: 0 };
      const r = decide({ rsc: true }, w).map((x) => x[0]);
      check('hard constraint: a server-components requirement removes the runtime CSS-in-JS option and nothing else', !r.includes('runtimecss') && r.length === 5, r);
      check('hard constraint: framework neutrality leaves only plain, sass and utility', eq(decide({ neutral: true }, w).map((x) => x[0]).sort(), ['plain', 'sass', 'utility']), decide({ neutral: true }, w));
      const r1 = decide({}, { dynamic: 0, naming: 3, markup: 0, typed: 0 })[0][0], r2 = decide({}, { dynamic: 0, naming: 0, markup: 3, typed: 0 })[0][0];
      check('weights change the winner: caring only about naming effort puts runtime CSS-in-JS first (its tie with utility goes to alphabetical order), caring only about markup size puts a build-time option first', r1 === 'runtimecss' && r2 !== 'utility' && r2 !== 'runtimecss', [r1, r2]);
      check('the function is deterministic and ties break alphabetically', eq(decide({}, { dynamic: 0, naming: 0, markup: 0, typed: 0 }).map((x) => x[0]), Object.keys(OPTS).sort()), decide({}, { dynamic: 0, naming: 0, markup: 0, typed: 0 }).map((x) => x[0]));
      check('the no-runtime constraint removes the runtime CSS-in-JS option too, and a markup-only weighting puts the utility option last', !decide({ noRuntime: true }, w).some((x) => x[0] === 'runtimecss') && decide({}, { dynamic: 0, naming: 0, markup: 3, typed: 0 }).at(-1)[0] === 'utility', decide({}, { dynamic: 0, naming: 0, markup: 3, typed: 0 }));
      let threw = false; try { decide({ ssr: true }, w); } catch (e) { threw = true; }
      check('an unknown constraint is an error, not silently ignored', threw, threw);
    }
    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })();
</script>
```

### 7.2 Outside the page: the Tailwind CLI runs (`/tmp/l57`)

`src/a.html` (the scanner test file); `src/t1.css` (`@import "tailwindcss/theme.css" layer(theme); @import "tailwindcss/utilities.css" layer(utilities); @source "./a.html";`); a loop that wrote N-element HTML files from a 32-utility pool and built with `npx @tailwindcss/cli -i … -o … --minify`; in an empty folder `c/`: `t2.css` (`@theme` with `brand`, `card`, an unused variable, and an `@apply` component) and `t3.css` (`@theme static`) and `t4.css` (full `@import "tailwindcss"`).

---

## 8. Real-world applications

- **Design-system-backed product UI:** tokens in `@theme`, utilities for layout, a small set of component classes for repeated patterns; avoid arbitrary colours.
- **Data-driven styling (charts, user colours):** custom properties set per element; do not build class names.
- **Library embedding:** put third-party CSS in a layer so utilities and your overrides win (Lesson 55).
- **Migration from CSS-in-JS:** measure rule counts and bundle first (Lesson 56) so the argument is about numbers.

---

## 9. Alternatives and trade-offs

| Alternative | Gain | Cost |
|---|---|---|
| Utilities only | one vocabulary, flat CSS | long class lists, escaping the tokens |
| Utilities + `@apply` components | shorter markup | duplicated declarations in CSS; layer order to maintain |
| Build-time scoped CSS (Modules, Vanilla Extract) | readable markup | naming, files, a second place to look |
| Runtime CSS-in-JS | co-location, dynamic props | JS bytes, rule growth, Reported server-component limits |
| Plain CSS with tokens | no tooling | conventions to enforce |

Engineering judgment throughout: none of these rows is a measurement of your team.

---

## 10. Common mistakes and misconceptions

1. **Building class names by concatenation.** The generator never sees the full string (4.1).
2. **Assuming `@apply` is an alias.** It copies declarations (4.3).
3. **Splitting the Tailwind imports without an order.** Components can beat utilities (4.3).
4. **Using arbitrary colours and expecting re-theming.** They ignore the token (4.4).
5. **Expecting an unused theme variable to exist.** It is not emitted unless static (4.4).
6. **Thinking the plateau proves utility CSS is smaller.** It shows the shape, on a synthetic pool (4.2).
7. **Treating `dark:` as a class toggle.** By default it follows the system preference (4.3).
8. **Believing a decision score is a measurement.** It is an opinion with arithmetic (4.7).

---

## 11. Debugging techniques

- **Is the rule in the output?** Search the built CSS for the escaped class (`\!p-2`, `\[\#0a6\]`).
- **Which layer wins?** Read the layer order of the built file; layers appear in order of first block.
- **Why is the colour wrong?** Inspect the computed `background-color` and the custom property it resolves; check whether the class is an arbitrary value.
- **Why is a class missing?** Search your source for the complete string; check the scanned folders.
- **Why is CSS larger than expected?** Count rules created by arbitrary values and by variants.

---

## 12. Best practices

- Write complete class strings, or map state to complete strings.
- Use tokens through `@theme`; allow arbitrary values only deliberately.
- Declare layer order whenever you split imports.
- Keep dynamic values in custom properties.
- Extract repeated patterns into components of your UI framework first, `@apply` second.
- Record the decision inputs (constraints, weights) in the repository so the choice can be revisited.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in the playground or the CLI runs.

**E1.** `class={"text-" + color + "-500"}`. Is any CSS generated?
<details markdown="1"><summary>Answer</summary>No: the complete string never appears (checks 2 and 5).</details>

**E2.** 1 000 elements reuse the same 32 utilities. Compared with 100 elements, what happens to the CSS and the markup?
<details markdown="1"><summary>Answer</summary>CSS: same bytes; markup: about 10 times larger (checks 6 and 7).</details>

**E3.** `.card { @apply bg-brand }` and an element with `class="card bg-brand"`. How many background declarations are in the stylesheet?
<details markdown="1"><summary>Answer</summary>Two: one in `.card`, one in the utility (check 17).</details>

**E4.** `--color-brand` is overridden on a wrapper. Does `bg-[#0a6]` inside follow?
<details markdown="1"><summary>Answer</summary>No (check 14).</details>

**E5.** After a split import (theme + utilities, then your components), who wins between `.card` and a utility?
<details markdown="1"><summary>Answer</summary>The component class, because layers are ordered by first appearance (checks 10 and 11).</details>

**E6.** `class="!p-2 p-4"`: which padding?
<details markdown="1"><summary>Answer</summary>The important one, `p-2` (check 18).</details>

**E7.** Server components are required. Which option is removed first?
<details markdown="1"><summary>Answer</summary>Runtime CSS-in-JS (check 21; the underlying fact is Reported).</details>

**E8.** An unused `--color-unused` in `@theme`: where does it appear?
<details markdown="1"><summary>Answer</summary>Nowhere in the output, unless `@theme static` (check 15).</details>

**E9 (project; you run it).** For one real component, write down your hard constraints and weights, run the decision function with them, then build the top two options and compare size, rules and computed styles as in Lesson 56. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. What does the generator search, and what must a class string look like for a rule to exist?
2. Why does the stylesheet stop growing, and what breaks that?
3. In what order does the full import emit layers? What changes with a split import?
4. What does `@apply` produce?
5. What does `!` compile to?
6. Which utilities follow a token override and which do not?
7. Why are unused theme variables missing?
8. What is the default meaning of `dark:`?
9. What are hard constraints versus weights?
10. Which parts of this lesson are judgment?

---

## 15. Interview preparation

1. "Why did my dynamic Tailwind class not work?" — The complete string must appear in source; use a lookup table or a custom property.
2. "Does Tailwind make CSS smaller?" — Per button no; it plateaus with reuse; measure on your code.
3. "How do you theme with Tailwind?" — Tokens in `@theme`, custom properties; avoid arbitrary colours.
4. "What does `@apply` do?" — Copies declarations; layer order matters.
5. "Utilities or CSS Modules?" — Walk through constraints, then weights, then measure.
6. "How do you override a utility?" — Unlayered rule, `!`, or a layer ordered above.
7. Practical: given a class that does nothing, run the checklist in section 6.

---

## 16. Key takeaways

- A utility generator is a dictionary compiler over **text**; only complete valid strings produce rules.
- Stylesheet size follows distinct utilities; markup follows elements.
- Theme values are custom properties; arbitrary values are literals.
- `@apply` copies declarations; component and utility order is a layer-order question.
- `!` is `!important`; `dark:` is a media query by default.
- Decide by hard constraints, then explicit weights, then a measurement; label what is judgment.

---

## 17. References

- Tailwind CSS (not opened this session; no claim above rests on the documentation, only on the CLI runs): [documentation](https://tailwindcss.com/docs).
- MDN: [`@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [`@media` `hover`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/hover), [`prefers-color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-color-scheme).
- In this course: [Lesson 02](02_cascade_and_inheritance.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 34](34_custom_properties.md), [Lesson 35](35_property_tokens_theming.md), [Lesson 55](55_css_in_angular_and_libraries.md), [Lesson 56](56_ecosystem_comparison.md).

*Say `next` for Lesson 58 — App Shells, Navigation, Headers, Sidebars (see the roadmap).*
{% endraw %}
