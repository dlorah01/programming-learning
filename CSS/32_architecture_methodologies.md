---
layout: default
title: "Lesson 32 — Architecture Methodologies"
---
# Lesson 32 — Architecture Methodologies

> Module 11 — CSS architecture · Lesson 1 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 31 — Container Queries and Adaptive Components](31_container_queries.md) · Next: Lesson 33 — `@layer`, Nesting, `@scope`, Managing Specificity *(say `next`)*

**Prerequisites:** [Lesson 07](07_modern_selectors_and_strategy.md) (selector strategy, `:where()`), [Lesson 03](03_specificity_and_importance.md) (specificity, layers, `!important`), [Lesson 02](02_cascade_and_inheritance.md) (cascade order), [Lesson 31](31_container_queries.md) (components that adapt to their container).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright and `getComputedStyle()`. **What I measured is the browser's behaviour for the CSS that each methodology produces**, not the tools themselves: I did not run Tailwind, a CSS Modules loader, Angular or a BEM linter in this session. Where a lesson fact depends on a tool's output (hashed class names, `_ngcontent` attributes, Tailwind's layers) I wrote that output by hand, followed what the cited documentation says it emits, and say so. The playground in section 7 is one page with a **self-checking console script**: it passes 12/12, and I verified that seven deliberate edits (reordered BEM rules, a weakened state selector, an unlayered utility order, removed `:where()`, an attribute selector moved into `:where()`, a missing modifier class and a missing `part` attribute) each make a check fail. Comparisons of maintainability, team scaling and performance are **engineering judgment**, labelled as such; I did not benchmark them.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L03)* Specificity of `.a .b:hover`? And of `#x`?
2. *(L03)* Normal declarations: layered or unlayered wins? What changes with `!important`?
3. *(L07)* What does `:where(.a) .b` contribute to specificity?
4. *(L02)* Two rules of equal specificity and origin: which wins?
5. *(L31)* Why can a container not match its own `@container` rule?
6. *(L29)* How much specificity does an `@media` wrapper add?

(Answers: 1. (0,3,0); (1,0,0) · 2. unlayered wins over layered; with `!important` the order reverses, so a layered `!important` beats an unlayered `!important` (measured again in this lesson) · 3. (0,1,0), because `:where()` contributes zero · 4. the later one in source order · 5. a query styles descendants of the container, never the container · 6. none.)

---

## 1. Learning objectives

After this lesson you can:

1. Name the three problems every CSS architecture is trying to manage: **global names**, **specificity**, and **source order**.
2. Describe BEM, OOCSS, SMACSS, utility-first/atomic CSS and CSS Modules by their actual rules, and say which problem each one addresses and which it leaves alone.
3. Predict, for the CSS each approach produces, which rule wins (BEM modifiers, nested selectors, SMACSS states, utilities with and without layers, emulated encapsulation, `:where()`).
4. Explain the "unlayered beats layered" trap that affects utility frameworks that use `@layer`.
5. Compare Angular's three `ViewEncapsulation` modes with the behaviour of a CSS Modules build and a real shadow root.
6. Choose and combine approaches for an Angular, React or Next.js codebase, with the trade-offs stated objectively.
7. Audit a stylesheet's specificity, layers, `!important` and duplicated selectors with `archReport()`.

---

## 2. Context and motivation

CSS has three properties that cause trouble in large codebases:

| Property | Consequence |
|---|---|
| Class names live in **one global namespace** | two files that both define `.title` collide; the later one wins |
| Priority is decided by **specificity, then source order** | a stronger selector can only be beaten by an even stronger one (the "specificity arms race") |
| Source order depends on **how files are bundled** | the same CSS behaves differently if two imports swap places |

Every methodology in this lesson is a *discipline* or a *tool* that limits one or more of these. None of them changes the browser: the page is always styled by ordinary selectors, and the cascade is the same one from L02 and L03. The useful question is therefore not "which is best?" but "which problem does this approach remove, which does it leave, and what does it cost?"

For a senior engineer the stakes are practical: you inherit codebases that mix BEM, Tailwind, component-scoped styles and legacy globals, and you need to predict who wins when they meet. That is what the measurements below are for.

---

## 3. Conceptual explanation (mental model)

**Mental model: an architecture is a set of rules that keep any two pieces of CSS from competing on accident.**

There are four levers, and each methodology pulls a different one:

1. **Naming** (BEM, SMACSS prefixes): make collisions unlikely by convention.
2. **Flattening** (BEM, OOCSS, utilities): keep selectors at one class so specificity is equal and *only order* matters.
3. **Isolation** (CSS Modules, emulated or native encapsulation): make collisions impossible by changing the names or the tree.
4. **Ordering** (SMACSS categories, `@layer`): make the order between *groups* explicit.

Two sentences to remember:

1. **Flat selectors make order the only variable; isolation removes the variable; layers make it explicit.**
2. **A methodology is only as strong as its enforcement:** a convention that is not linted or generated will erode.

---

## 4. Technical explanation

### 4.1 What I measured about the cascade (the facts all approaches rely on)

Each row is a scenario run in Chrome 153 (the playground runs each in its own shadow root so rules cannot leak between scenarios).

| # | Scenario | Result |
|---|---|---|
| 1 | `.card__title--big { red }` written **before** `.card__title { blue }`; element has both | **blue**: the later equal-specificity rule wins |
| 2 | Same rules in the opposite order | **red** |
| 3 | `.a { red }` then `.b { blue }`; element `class="b a"` | **blue**: the order inside the `class` attribute is irrelevant |
| 4 | `.card .title { blue }` then a later `.title--big { red }` | **blue**: (0,2,0) beats (0,1,0) even when later |
| 5 | Two files both define `.title` | the **last** one wins (global collision) |
| 6 | `.card.is-open { red }` then `.card { blue }` | **red**: (0,2,0) beats (0,1,0) |
| 7 | Plain `.text-red` before `.btn`; element has both | **blue** (later wins); swapped order → **red** |
| 8 | `@layer components, utilities` with the utility in the later layer | **red** whatever the source order |
| 9 | A layered utility vs an **unlayered** `.btn` | **blue**: the unlayered rule wins |
| 10 | Layered `#t { red }` vs unlayered `.x { blue }` | **blue**: an unlayered class beats a layered id |
| 11 | `.text-red { red !important }` vs normal `.btn { blue }` | **red** |
| 12 | Layered `!important` vs unlayered `!important` | **red**: the layered one wins (importance reverses layer order) |
| 13 | `.btn[_ngcontent-a] { blue }` vs global `.m-0 { red }` | **blue**: attribute selector adds a class-level weight, (0,2,0) |
| 14 | The same attribute-selector rule vs a **layered** utility | **blue** |
| 15 | `:where(.card) .title { blue }` vs a later `.title { red }` | **red**: (0,1,0), order decides; an earlier `.title` → **blue** |
| 16 | `#t { blue }` vs ten classes | **blue**: (1,0,0) beats (0,10,0) |

Rows 9, 10 and 14 are the ones that surprise people: **layers beat specificity, but only among layered rules; unlayered rules sit above all layers** (L03).

### 4.2 BEM (Block, Element, Modifier)

BEM is a **naming convention**. The block is a standalone component, an element is a part of it, and a modifier is a variant:

```css
.card { }                  /* block */
.card__title { }           /* element */
.card--featured { }        /* modifier (two-dash style) */
```

Two dialects exist, and the project must pick one. The BEM project's own convention separates an element with a double underscore and a modifier with a single underscore (`block__elem_mod`), and also documents a "Two Dashes" style (`block-name__elem-name--mod-name`); the form widely used with `--` modifiers is the second one.

What it does to the cascade: every rule is a **single class**, so specificity is uniformly (0,1,0) and only source order decides (rows 1–3). The most common BEM failure follows from that: **a modifier placed before its element rule loses** (row 1), and nesting (`.card .card__title`) raises specificity unevenly (row 4).

What it does not do: BEM prevents *accidental* collisions by convention, but nothing stops two teams from defining `.card`. It also says nothing about layout ordering or theming.

### 4.3 OOCSS (Object-Oriented CSS)

OOCSS was proposed by Nicole Sullivan in 2008–2009 and rests on two principles: **separate structure from skin** (layout/box rules apart from colours, borders and so on) and **separate container from content** (an object looks the same wherever it is put; avoid styling by location, such as `.sidebar h2`). Its signature example is the *media object*.

Effect on the cascade: it pushes you to reusable single-class "objects" plus skin classes, which is the ancestor of both BEM-style components and utility classes. In today's component model, its second principle is what container queries (L31) and intrinsic layouts deliver: location-independent components.

### 4.4 SMACSS (Scalable and Modular Architecture for CSS)

SMACSS, written by Jonathan Snook in 2011 (the site is kept for archival and educational purposes), sorts rules into **five categories**: base, layout, module, state and theme. Naming guidance from the book: a prefix such as `l-` for layout, a module's name as the prefix for its parts, and state classes such as `is-collapsed`.

Effect on the cascade: SMACSS is an **ordering discipline**. Row 6 shows why its state rules (`.card.is-open`) work: the compound selector outranks the module rule (0,2,0 vs 0,1,0) regardless of order. The categories map neatly to today's layer order (base, layout, module, state, theme → `@layer base, layout, modules, state, theme`), which is an interpretation of mine, not part of SMACSS.

### 4.5 Utility-first / atomic CSS (for example Tailwind)

Instead of naming components you compose single-purpose classes in the markup: `px-3 rounded-md bg-red text-white`. Tailwind's documentation states the main maintainability concern as managing repeated combinations and answers it by extracting components (template partials or JS components). A vendor claim in the same documentation is that your CSS stops growing linearly with every feature, because utilities are reused. That is a **claim by the tool's authors; I did not measure it**.

What Tailwind v4 emits (reported): an explicit layer order `@layer theme, base, components, utilities;` with utilities inside `@layer utilities`. Consequences measured with equivalent hand-written CSS:

- Utilities are single-class (0,1,0), so inside one layer **source order decides, not the order in `class`** (row 3).
- Because utilities sit in the last layer, a utility beats any component rule that is in an earlier **layer**, whatever the order (row 8).
- **But** any **unlayered** CSS (your own stylesheet, an imported library without `layer()`, or a framework's component styles) beats every layered utility (rows 9, 10, 14). The fix is to put your own CSS in a layer, or to import third-party CSS with `layer(name)`.
- `!important` on a utility (the `!` modifier in Tailwind) beats normal declarations (row 11), and a layered `!important` beats an unlayered one (row 12): the importance reversal.

### 4.6 CSS Modules

A CSS Module is a CSS file where **class names and animation names are scoped locally by default**. Importing it from JavaScript gives an object that maps local names to generated global names; `:global(.x)` opts out; `composes` assembles classes (including from other files).

I simulated the output with hashed names (`.A_title_1x`, `.B_title_2y`): two components that both write `.title` no longer collide (row 5 vs the simulation in the playground, check 3). What does **not** change: specificity (still (0,1,0) per class) and the **bundle order**: if two modules style the same element with equal specificity, the one emitted later wins, and bundlers can reorder imports. `composes` exports **several** class names for one local class, so the order of rules across files still matters.

CSS Modules are not part of React itself; they are supported by many build tools (the W3Schools description says so for React).

### 4.7 Framework scoping: Angular and the shadow root

Angular has `ViewEncapsulation` modes (reported): **Emulated** (default) rewrites selectors with generated `_ngcontent-*` / `_nghost-*` attributes; **ShadowDom** uses the browser's Shadow DOM; **None** adds the styles globally. Newer Angular documentation lists additional modes; I used the three that every documentation version has.

Measured consequences (the Emulated rewrite was written by hand as `.btn[_ngcontent-a]`):

- An emulated rule is **(0,2,0)** where you wrote (0,1,0): it beats a global single-class utility (row 13) and a layered utility (row 14). In an Angular + Tailwind setup, component styles can therefore **beat** utilities that you expected to win. This is a deduction from the measured cascade rows, not something I observed in a running Angular app.
- In a **real shadow root** (measured): an outside `p { … }` rule does not select shadow content, but **inherited properties still flow in** (a host `color: green` was inherited), **custom properties cross** the boundary (`--c: red` → red), `::part(x)` is the supported door (red), and even an outside `!important` rule did not beat an inner normal rule (they are different trees).

### 4.8 Objective comparison

The "Measured" column is the part supported by this lesson's measurements; everything else is judgment.

| Dimension | BEM | OOCSS | SMACSS | Utility-first | CSS Modules | Shadow / emulated scoping |
|---|---|---|---|---|---|---|
| Fixes global names | by convention | by convention | by convention | not needed (shared vocabulary) | **yes** (generated names) | **yes** (attribute / tree) |
| Specificity profile | flat (0,1,0), nesting breaks it | flat objects | mixed (state compounds) | flat (0,1,0) | unchanged (flat if you write flat) | emulated: +1 class level; shadow: separate tree |
| Order sensitivity | high (modifier after element) | high | medium (categories) | high unless layered | high across files (bundle order) | low inside, matters at the boundary |
| Needs a build tool | no | no | no | yes (generator) | yes | emulated: framework; shadow: no |
| Naming effort | high | medium | medium | low (names come from the framework) | low (local names) | low |
| Theming / tokens | by modifier | by skin classes | `theme` category | by config / custom properties | by custom properties | custom properties cross the root |
| Markup noise | low | medium | low | **high** | low | low |
| Dead-code removal | manual | manual | manual | tool scans markup (reported) | tool removes unused exports, not guaranteed | per component |
| Interop with third-party CSS | collisions possible | same | same | layer order needed (row 9) | needs `:global` | shadow isolates; `::part` for access |
| Measured | rows 1–6 | – | row 6 | rows 3, 7–12 | check 3 (simulation) | rows 13–14; check 11 |

### 4.9 Choosing and combining

There is no single winner. What teams commonly do (judgment, not measured) is combine:

| Layer of the system | Typical choice |
|---|---|
| Reset, tokens, base elements | global CSS in explicit **layers** (L33) |
| Component styles | CSS Modules / Angular emulated encapsulation / BEM-lite for plain HTML |
| One-off spacing and alignment | a small utility set, in a **later layer** |
| Third-party CSS | imported into a **low layer** |
| Variants and themes | custom properties (L34–L35), container queries (L31) |

The decision rules I would use, each labelled as judgment:

1. **Component framework + build step available** → scoped component styles (Modules or Angular emulation) as the default; add utilities only if the team commits to a design-token vocabulary.
2. **Server-rendered or CMS pages with no build** → BEM, with a linter and `@layer` to order groups.
3. **A design system consumed by many frameworks** → custom properties for theming and Shadow DOM or layers for isolation; do not rely on a naming convention alone.
4. **Legacy global CSS** → do not rewrite; wrap it in a low layer and migrate by component (L33).

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Rows 1–16 (cascade behaviour of the CSS each approach emits) | Standard | measured in Chrome 153 |
| Shadow root: outer selectors do not reach in; inheritance, custom properties and `::part` do | Standard | measured |
| BEM entities and naming styles (two-dash vs canonical underscore) | Reported | getbem.com / bem.info, fetched today |
| OOCSS two principles; created by Nicole Sullivan, 2008–2009 | Reported | multiple articles, fetched today |
| SMACSS five categories; written in 2011, archival site | Reported | smacss.com, fetched today |
| Tailwind v4 emits `@layer theme, base, components, utilities` | Reported | Tailwind v4 blog / docs, fetched today; output not generated here |
| "Your CSS stops growing" | **Vendor claim** | Tailwind docs; not measured |
| CSS Modules: local scope by default, exported map, `:global`, `composes` | Reported | css-modules project, fetched today; hashed names simulated |
| Angular `Emulated` / `ShadowDom` / `None` and `_ngcontent` attributes | Reported | Angular docs, fetched today; rewrite simulated, no Angular run |
| Emulated component styles can beat Tailwind utilities | **Deduction from measured rows** | not observed in a running app |
| Combined strategy table, decision rules, comparison dimensions marked judgment | **Engineering judgment** | not measured |
| Performance of selectors / bundle size per approach | **Not measured** | |

---

## 5. Syntax and examples

**BEM with the correct order**

```css
.card { padding: 1rem; }
.card__title { font-size: 1.25rem; }
.card--featured { border: 2px solid; }          /* after the rules it modifies */
.card--featured .card__title { color: crimson; } /* only if needed: (0,2,0) */
```

**SMACSS-style state and layout**

```css
.l-sidebar { width: 16rem; }
.menu { }
.menu.is-open { display: block; }      /* (0,2,0): beats the module without a fight */
```

**Layers that mirror the categories (interpretation)**

```css
@layer reset, base, layout, modules, state, utilities;
```

**Utilities that always beat components (and your own CSS must be layered too)**

```css
@layer theme, base, components, utilities;
@layer components { .btn { color: blue; } }
@layer utilities  { .text-red { color: red; } }   /* wins whatever the order */
/* an unlayered .btn here would beat .text-red: row 9 */
```

**CSS Modules (usage)**

```css
/* Button.module.css */
.root { padding: .5rem 1rem; }
.danger { composes: root; background: #a22; }
:global(.dark) .root { background: #222; }
```

**Component scoping with zero specificity, no tool needed**

```css
:where(.card) .title { font-weight: 600; }   /* (0,1,0); any later .title overrides it */
```

**Shadow root: styling through the door**

```css
x-card::part(title) { color: crimson; }      /* needs part="title" inside the shadow tree */
```

---

## 6. Step-by-step behavior: who wins when approaches meet

For one element carrying a BEM class, a utility, an emulated attribute and a legacy global rule, the browser decides in this order (L02/L03 recap; steps 1–3 measured above):

1. **Origin and importance.** `!important` flips the rest (row 12).
2. **Layer.** Unlayered rules beat layered ones; among layers the later wins for normal declarations (rows 8–10).
3. **Specificity**, compared as (id, class-level, type) (rows 4, 6, 13, 15, 16).
4. **Source order**, which includes your bundler's import order (rows 1–3, 7).

Practical reading: if a utility "does nothing", ask in this order: is the other rule `!important`? Is it unlayered while the utility is layered? Is its selector heavier ((0,2,0) from nesting or an emulated attribute)? Does it simply come later?

---

## 7. Visual demonstration: the playground and the architecture audit

Save as `architecture-playground.html` and open it. It renders **one button four ways** (BEM, utility classes in a layer, hashed module names, a shadow root), prints PASS/FAIL per check and `12 / 12` at the end. Run `archReport()` in the console on this or any page: it lists the five highest-specificity selectors and a summary (rules, layered vs unlayered, `!important`, id selectors, high-specificity selectors, duplicated selectors, class names that do not look like BEM). Its specificity is **approximate** (a regular-expression estimate, not a parser).

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L32 CSS architecture playground</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: ui-monospace, monospace; font-size: 12px; }
  .pass { color: #070; } .fail { color: #b00; font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }

  /* The same button, written four ways. They should look identical. */
  .row { display: flex; gap: 12px; align-items: center; margin: 4px 0; }
  .row code { font-size: 11px; color: #555; }
  /* 1. BEM */
  .btn { padding: 6px 12px; border: 0; border-radius: 6px; background: #357; color: #fff; font: inherit; }
  .btn--danger { background: #a22; }
  /* 3. "Module" style: hashed names, as a CSS Modules build would emit them */
  .Button_root_x7k2 { padding: 6px 12px; border: 0; border-radius: 6px; background: #357; color: #fff; font: inherit; }
  .Button_danger_p91 { background: #a22; }
  /* 2. Utility classes, in a layer, as Tailwind v4 emits them */
  @layer utilities {
    .px-3 { padding-inline: 12px; } .py-1\.5 { padding-block: 6px; } .rounded-md { border-radius: 6px; }
    .bg-slate { background: #357; } .bg-red { background: #a22; } .text-white { color: #fff; } .border-0 { border: 0; }
  }
</style>

<h3>One button, four architectures (identical rendering, different class strategies)</h3>
<div class="row"><button class="btn btn--danger">BEM</button> <code>btn btn--danger</code></div>
<div class="row"><button class="px-3 py-1.5 rounded-md bg-red text-white border-0" style="font: inherit">Utility</button> <code>px-3 py-1.5 rounded-md bg-red text-white border-0</code></div>
<div class="row"><button class="Button_root_x7k2 Button_danger_p91">Module</button> <code>Button_root_x7k2 Button_danger_p91</code></div>
<div class="row"><span id="shadow-host"></span> <code>Shadow DOM: styles live inside the root</code></div>

<div id="lab" style="position: absolute; left: -9999px; top: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  // Shadow DOM button
  (() => { const r = document.getElementById('shadow-host').attachShadow({ mode: 'open' });
    r.innerHTML = '<style>button{padding:6px 12px;border:0;border-radius:6px;background:#a22;color:#fff;font:inherit}</style><button>Shadow</button>'; })();

  const lab = document.getElementById('lab');
  const RED = 'rgb(255, 0, 0)', BLUE = 'rgb(0, 0, 255)', GREEN = 'rgb(0, 128, 0)';
  // Each scenario runs in its own shadow root, so its rules cannot leak into any other scenario.
  const run = (css, html, sel = '#t', prop = 'color') => {
    const host = document.createElement('div'); lab.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${css}</style>${html}`;
    return getComputedStyle(root.querySelector(sel))[prop];
  };
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok);
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };

  // 1. Same specificity: order decides, and the class ATTRIBUTE order is irrelevant
  const a1 = run('.card__title--big{color:red}.card__title{color:blue}', '<h1 id=t class="card__title card__title--big">x</h1>');
  const a2 = run('.card__title{color:blue}.card__title--big{color:red}', '<h1 id=t class="card__title card__title--big">x</h1>');
  const a3 = run('.a{color:red}.b{color:blue}', '<p id=t class="b a">x</p>');
  check('1 BEM modifier works only if it comes AFTER its element rule; class attribute order is irrelevant', a1 === BLUE && a2 === RED && a3 === BLUE, `${a1 === BLUE} ${a2 === RED} ${a3 === BLUE}`);

  // 2. Nesting raises specificity: .card .title beats a later single-class modifier
  const b1 = run('.card .title{color:blue}.title--big{color:red}', '<div class=card><h1 id=t class="title title--big">x</h1></div>');
  check('2 .card .title (0,2,0) beats a later .title--big (0,1,0)', b1 === BLUE);

  // 3. Global scope collides; hashed names do not
  const c1 = run('.title{color:red}.title{color:blue}', '<h1 id=t class=title>x</h1>');
  const c2 = run('.A_title_1x{color:red}.B_title_2y{color:blue}', '<h1 id=t class=A_title_1x>x</h1>');
  check('3 two global .title rules collide (last wins); hashed module names stay independent', c1 === BLUE && c2 === RED, `${c1 === BLUE} ${c2 === RED}`);

  // 4. SMACSS state: compound selector beats the later module rule
  const d1 = run('.card.is-open{color:red}.card{color:blue}', '<div id=t class="card is-open">x</div>');
  check('4 SMACSS .card.is-open (0,2,0) beats a later .card', d1 === RED);

  // 5. Utilities: unlayered order decides; layered utilities beat an earlier-or-later components layer
  const e1 = run('.text-red{color:red}.btn{color:blue}', '<button id=t class="btn text-red">x</button>');
  const e2 = run('@layer components,utilities;@layer utilities{.text-red{color:red}}@layer components{.btn{color:blue}}', '<button id=t class="btn text-red">x</button>');
  check('5 plain utilities lose to a later component rule; layer order makes utilities win regardless of source order', e1 === BLUE && e2 === RED, `${e1 === BLUE} ${e2 === RED}`);

  // 6. The trap: any UNLAYERED rule beats every layered utility
  const f1 = run('@layer utilities{.text-red{color:red}}.btn{color:blue}', '<button id=t class="btn text-red">x</button>');
  const f2 = run('@layer base{#t{color:red}}.x{color:blue}', '<p id=t class=x>x</p>');
  check('6 an unlayered rule beats layered ones, even a layered #id rule', f1 === BLUE && f2 === BLUE, `${f1 === BLUE} ${f2 === BLUE}`);

  // 7. !important and layers reverse
  const g1 = run('@layer utilities{.text-red{color:red!important}}.btn{color:blue!important}', '<button id=t class="btn text-red">x</button>');
  const g2 = run('.text-red{color:red!important}.btn{color:blue}', '<button id=t class="btn text-red">x</button>');
  check('7 !important utility beats a normal rule; layered !important beats unlayered !important', g1 === RED && g2 === RED, `${g1 === RED} ${g2 === RED}`);

  // 8. Emulated encapsulation (attribute selector): +1 class-level specificity
  const h1 = run('.btn[_ngcontent-a]{color:blue}.m-0{color:red}', '<button id=t _ngcontent-a class="btn m-0">x</button>');
  const h2 = run('@layer utilities{.text-red{color:red}}.btn[_ngcontent-a]{color:blue}', '<button id=t _ngcontent-a class="btn text-red">x</button>');
  check('8 emulated [_ngcontent] selector (0,2,0) beats a global utility, and unlayered component CSS beats a layered utility', h1 === BLUE && h2 === BLUE, `${h1 === BLUE} ${h2 === BLUE}`);

  // 9. :where() scoping adds zero specificity: order decides
  const i1 = run(':where(.card) .title{color:blue}.title{color:red}', '<div class=card><h1 id=t class=title>x</h1></div>');
  const i2 = run('.title{color:red}:where(.card) .title{color:blue}', '<div class=card><h1 id=t class=title>x</h1></div>');
  check('9 :where(.card) .title is (0,1,0): loses to a later .title, wins over an earlier one', i1 === RED && i2 === BLUE, `${i1 === RED} ${i2 === BLUE}`);

  // 10. One id beats ten classes
  const j1 = run('#t{color:blue}.a.b.c.d.e.f.g.h.i.j{color:red}', '<p id=t class="a b c d e f g h i j">x</p>');
  check('10 #id (1,0,0) beats ten classes (0,10,0)', j1 === BLUE);

  // 11. Shadow DOM: outside selectors do not reach in; inherited and custom properties do; ::part is the door
  const shadow = (outer, inner, sel = '#in') => {
    const host = document.createElement('div'); host.className = 'h11'; lab.append(host);
    const st = document.createElement('style'); st.textContent = outer; lab.append(st);
    host.attachShadow({ mode: 'open' }).innerHTML = inner;
    return getComputedStyle(host.shadowRoot.querySelector(sel)).color;
  };
  const k1 = shadow('.h11 p{color:red}.h11{color:green}', '<p id=in>x</p>');
  const k2 = shadow('.h11{--c:red}', '<style>p{color:var(--c)}</style><p id=in>x</p>');
  const k3 = shadow('.h11::part(x){color:red}', '<p id=in part=x>x</p>');
  const k4 = shadow('.h11 p{color:red!important}', '<style>p{color:blue}</style><p id=in>x</p>');
  check('11 shadow root: outer p-rule not applied (inherits green); custom property crosses; ::part reaches; outer !important loses to inner rule',
    k1 === GREEN && k2 === RED && k3 === RED && k4 === BLUE, [k1 === GREEN, k2 === RED, k3 === RED, k4 === BLUE].join(' '));

  // 12. The four buttons render identically (same box and colours): architecture changes the CSS, not the pixels
  const btns = [...document.querySelectorAll('.row > button, .row > #shadow-host')].map(el => {
    const b = el.shadowRoot ? el.shadowRoot.querySelector('button') : el;
    const cs = getComputedStyle(b); return [cs.paddingLeft, cs.borderRadius, cs.backgroundColor].join('|');
  });
  check('12 BEM, utility, module and shadow buttons compute the same padding, radius and background', new Set(btns).size === 1, btns[0]);

  const n = results.filter(Boolean).length;
  document.getElementById('sum').textContent = `${n} / ${results.length}`;
  console.log(`L32 checks: ${n} / ${results.length}`);

  // Console helper: approximate architecture audit of the document's stylesheets.
  window.archReport = () => {
    const spec = sel => {                       // approximate (a,b,c); not a full parser
      let s = sel.replace(/:where\([^)]*\)/g, '').replace(/\\./g, 'x');
      const ids = (s.match(/#[\w-]+/g) || []).length;
      const pseudoEl = (s.match(/::[\w-]+(\([^)]*\))?/g) || []).length;
      s = s.replace(/::[\w-]+(\([^)]*\))?/g, ' ');
      const cls = (s.match(/\.[\w-]+|\[[^\]]*\]|:[\w-]+(\([^)]*\))?/g) || []).length;
      const typ = (s.replace(/\[[^\]]*\]|[#.:][\w-]+(\([^)]*\))?/g, ' ').match(/(^|[\s>+~(])[a-z][\w-]*/gi) || []).length + pseudoEl;
      return [ids, cls, typ];
    };
    const flat = [];
    const walk = (list, layer) => { for (const r of list) {
      if (r.constructor.name === 'CSSLayerBlockRule') walk(r.cssRules, r.name || 'anon');
      else if (r.cssRules && r.selectorText === undefined) walk(r.cssRules, layer);
      else if (r.selectorText) flat.push({ sel: r.selectorText, layer, important: /!important/.test(r.cssText) });
    } };
    for (const ss of document.styleSheets) { try { walk(ss.cssRules, null); } catch (e) {} }
    const parts = flat.flatMap(r => r.sel.split(',').map(s => ({ ...r, one: s.trim(), spec: spec(s) })));
    const key = x => x.spec[0] * 10000 + x.spec[1] * 100 + x.spec[2];
    const top = [...parts].sort((a, b) => key(b) - key(a)).slice(0, 5).map(x => ({ selector: x.one.slice(0, 50), spec: `(${x.spec})`, layer: x.layer ?? 'unlayered' }));
    const dup = {}; parts.forEach(x => dup[x.one] = (dup[x.one] || 0) + 1);
    const summary = {
      rules: flat.length, layered: flat.filter(r => r.layer).length, unlayered: flat.filter(r => !r.layer).length,
      important: flat.filter(r => r.important).length, idSelectors: parts.filter(x => x.spec[0] > 0).length,
      highSpecificity: parts.filter(x => x.spec[1] >= 3 || x.spec[0] > 0).length,
      duplicatedSelectors: Object.keys(dup).filter(k => dup[k] > 1).length,
    };
    const classes = new Set([...document.querySelectorAll('[class]')].flatMap(e => typeof e.className === 'string' ? e.className.split(/\s+/).filter(Boolean) : []));
    const bem = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(__[a-z0-9]+(-[a-z0-9]+)*)?(--[a-z0-9]+(-[a-z0-9]+)*)?$/;
    summary.classNamesNotBEMShaped = [...classes].filter(c => !bem.test(c)).length;
    summary.note = 'specificity is approximate; classNamesNotBEMShaped is informational (utilities and hashes will not match)';
    console.table(top); console.table([summary]); return { top, summary };
  };
</script>
```

How to use it: open DevTools, inspect each button and compare the class strings with the computed result (they look identical). Reorder two rules in the `run(...)` calls to see which check fails. Run `archReport()` on your own application's page to find the selectors that make overrides hard.

---

## 8. Real-world applications

- **Angular apps**: default Emulated encapsulation plus a utility or token layer; know that component selectors carry an extra attribute weight.
- **React / Next.js apps**: CSS Modules per component for structure, a layered global stylesheet for tokens and resets, and a small number of utilities.
- **Design systems**: custom properties for theming, `::part` or documented slots as the public styling API.
- **Legacy sites**: wrap old global CSS in a low layer, then migrate one component at a time (L33).
- **Marketing / CMS pages**: BEM with a linter, because there is no build to generate names.

---

## 9. Alternatives and trade-offs

| Alternative | Strength | Cost |
|---|---|---|
| No convention | zero setup | collisions and specificity wars grow with size |
| CSS-in-JS | collocated, dynamic styling | runtime or build cost depends on the library; not measured here |
| Native `@scope` and nesting | no tool, proximity-based scoping | covered in L33 |
| Web Components with shadow roots | strongest isolation | styling API must be designed (`::part`, custom properties) |
| Mixed (section 4.9) | each layer uses the right tool | needs explicit layer order and a written rule |

---

## 10. Common mistakes and misconceptions

1. **BEM modifier before its element rule** (row 1).
2. **Believing class order in the attribute matters** (row 3).
3. **Nesting inside BEM blocks** (`.card .card__title`) and then needing heavier selectors to override.
4. **Utility "not working" because a component rule is unlayered** (rows 9, 10, 14).
5. **Importing third-party CSS without a layer** and losing every fight with it.
6. **Assuming CSS Modules fix specificity**; they fix names only.
7. **Assuming bundle order is stable** across route-level code splitting.
8. **Expecting outside CSS to reach a shadow root**; only inheritance, custom properties and `::part` do.
9. **Treating a methodology as a rule without a linter.**
10. **Reaching for `!important` utilities everywhere**, which only moves the arms race to the importance level.

---

## 11. Debugging techniques

1. DevTools Styles pane: struck-through declarations show who lost; the winning selector's specificity tells which row above applies.
2. DevTools shows which **layer** a rule belongs to; check unlayered vs layered first (rows 9–10).
3. `archReport()`: high-specificity selectors, `!important` count, duplicated selectors.
4. Reduce: copy the element's classes into a blank page with the minimal CSS to see the order effect.
5. For Angular, inspect the element for `_ngcontent-*` attributes and compare the rewritten selector's weight.
6. For CSS Modules, log `styles.x` to see what `composes` exports (several class names).
7. For shadow roots, check whether the property inherits or is a custom property before reaching for `::part`.

---

## 12. Best practices

- Decide the **layer order** once and write it at the top of the entry stylesheet.
- Keep selectors flat (one class) and put modifiers **after** the rules they modify.
- Put your own CSS, resets and third-party CSS in layers, so utilities and overrides behave.
- Scope components by a mechanism, not a convention alone (Modules, emulation, shadow roots).
- Use `:where()` for zero-specificity scoping and defaults.
- Reserve `!important` for utilities that are explicitly meant to win, and keep them in a layer.
- Lint naming and specificity (the lint rules are a tool choice; I did not test any).
- Write down which approach owns which job (section 4.9).

---

## 13. Exercises

Predict first, then check. E1–E10 were measured in Chrome 153.

**E1.** `.card__title--big { color: red }` then `.card__title { color: blue }`, and an element with both classes: what colour? And with the two rules swapped?
<details markdown="1"><summary>Answer</summary>Blue; red.</details>

**E2.** `.a { color: red }` then `.b { color: blue }`; the element has `class="b a"`. Colour?
<details markdown="1"><summary>Answer</summary>Blue: the order of the classes in the attribute does not matter.</details>

**E3.** `.card .title { color: blue }` then a later `.title--big { color: red }`; element `class="title title--big"` inside `.card`. Colour?
<details markdown="1"><summary>Answer</summary>Blue: (0,2,0) beats (0,1,0).</details>

**E4.** `.card.is-open { color: red }` then `.card { color: blue }`. Colour for `class="card is-open"`?
<details markdown="1"><summary>Answer</summary>Red.</details>

**E5.** `.text-red { red }` then `.btn { blue }` (no layers); then with the order swapped; then with `@layer components, utilities` and `.text-red` in `utilities`, in either source order?
<details markdown="1"><summary>Answer</summary>Blue; red; red.</details>

**E6.** `@layer utilities { .text-red { red } }` and an unlayered `.btn { blue }`. Colour? And layered `#t { red }` vs unlayered `.x { blue }`?
<details markdown="1"><summary>Answer</summary>Blue; blue. Unlayered rules win over layered ones, even over a layered id.</details>

**E7.** `.text-red { red !important }` vs `.btn { blue }`; then a layered `!important` vs an unlayered `!important`?
<details markdown="1"><summary>Answer</summary>Red; red (the layered `!important` wins).</details>

**E8.** An emulated rule `.btn[_ngcontent-a] { blue }` against a global `.m-0 { red }`, and against a layered `.text-red { red }`?
<details markdown="1"><summary>Answer</summary>Blue; blue.</details>

**E9.** `:where(.card) .title { blue }` then a later `.title { red }`; then the order swapped?
<details markdown="1"><summary>Answer</summary>Red; blue.</details>

**E10.** A shadow root contains `<p id=in>`. Outside: `.h11 p { color: red }` and `.h11 { color: green }`. What colour is the `p`? What if the host sets `--c: red` and the shadow style says `p { color: var(--c) }`? What if outside CSS says `.h11::part(x) { color: red }` and the `p` has `part="x"`? What if an outside `!important` rule competes with an inner normal rule?
<details markdown="1"><summary>Answer</summary>Green (inherited; the outside `p` rule does not reach); red; red; the inner rule wins (blue in my test).</details>

---

## 14. Active recall (without looking)

1. Name the three CSS properties that make large codebases hard to style.
2. What does BEM guarantee, and what does it leave to discipline?
3. What are the two OOCSS principles?
4. What are the five SMACSS categories?
5. Why can a utility lose to an unlayered component rule?
6. What does a CSS Module change, and what does it not change?
7. How does Angular's Emulated encapsulation affect specificity?
8. What crosses a shadow root and what does not?
9. How would you combine approaches in a Next.js app?

---

## 15. Interview preparation

1. **What problem does CSS architecture solve?** Global names, specificity wars and source-order fragility; each methodology addresses some of them.
2. **BEM vs CSS Modules?** BEM is a naming convention that keeps selectors flat; Modules generate unique names so collisions cannot happen; neither changes the cascade.
3. **Why do Tailwind utilities sometimes lose?** An unlayered or heavier rule beats a layered utility; put your CSS in layers or import third-party CSS into a lower layer.
4. **How does Angular scope styles?** Emulated adds generated attributes and rewrites selectors (so they weigh more); ShadowDom uses a real shadow root; None is global.
5. **What gets through a shadow root?** Inherited properties and custom properties, plus `::part` and slots by design; selectors do not.
6. **Is utility-first better than BEM?** Different trade-offs: utilities remove naming and add markup noise and a build dependency; BEM needs discipline and has no tooling requirement. I would not claim one wins in general.
7. **How do you migrate a legacy codebase?** Wrap it in a low layer, scope new components, remove overrides as they migrate (L33).
8. **What do you lint?** Naming pattern, maximum specificity, no ids, no `!important` outside utilities, layer usage (tool choice is yours).

---

## 16. Key takeaways

- The browser does not know about methodologies: it applies origin and importance, layer, specificity, then order.
- BEM and utilities keep selectors flat so **order** decides; BEM modifiers must follow their element rules.
- SMACSS and `@layer` make **group order** explicit; unlayered CSS beats every layer.
- CSS Modules and shadow roots **isolate**; they do not change specificity rules or bundle order.
- Angular's emulated attribute adds a class-level weight, so scoped component styles can beat global utilities.
- Combine: tokens and resets in layers, scoped components, a few utilities in a later layer, third-party CSS in a low layer.
- Claims about team scaling, size and speed are judgments unless you measure them in your own codebase.

---

## 17. References

- BEM: [getbem.com naming](https://getbem.com/naming/), [BEM naming convention (bem.info)](https://en.bem.info/methodology/naming-convention/).
- OOCSS: [OOCSS wiki](https://github.com/stubbornella/oocss/wiki), [Smashing Magazine: An Introduction To OOCSS](https://www.smashingmagazine.com/2011/12/an-introduction-to-object-oriented-css-oocss).
- SMACSS: [Categorizing CSS Rules](https://smacss.com/book/categorizing).
- Utility-first: [Tailwind CSS: Utility-first fundamentals](https://tailwindcss.com/docs/utility-first), [Tailwind CSS v4.0](https://tailwindcss.com/blog/tailwindcss-v4).
- CSS Modules: [css-modules/css-modules](https://github.com/css-modules/css-modules), [Lightning CSS: CSS modules](https://lightningcss.dev/css-modules.html).
- Angular: [Component styling and view encapsulation](https://angular.dev/guide/components/styling), [`ViewEncapsulation` API](https://angular.dev/api/core/ViewEncapsulation).
- Specifications and MDN: [CSS Cascading and Inheritance Level 5](https://www.w3.org/TR/css-cascade-5/), [MDN: Cascade layers](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics/Handling_conflicts#cascade_layers), [CSS Shadow Parts](https://www.w3.org/TR/css-shadow-parts-1/).

*Say `next` for Lesson 33 — `@layer`, Nesting, `@scope`, Managing Specificity.*
