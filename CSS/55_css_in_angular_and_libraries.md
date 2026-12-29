---
layout: default
title: "Lesson 55 — CSS in Angular, Design Systems and Third-party Components"
---
# Lesson 55 — CSS in Angular, Design Systems and Third-party Components

> Module 22 — Frameworks · Lesson 2 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 54](54_css_in_react_nextjs.md) · Next: Lesson 56 — Comparing Styling Approaches *(say `next`)*

**Prerequisites:** [Lesson 54](54_css_in_react_nextjs.md) (required). Relevant: [Lesson 33](33_layers_nesting_scope.md) (layers, nesting), [Lesson 34](34_custom_properties.md) and [Lesson 35](35_property_tokens_theming.md) (tokens), [Lesson 02](02_cascade_and_inheritance.md) (specificity), [Lesson 47](47_parsing_dom_cssom_style.md), [Lesson 53](53_compat_and_tooling.md).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. **In the page:** the playground in section 7 passes 16/16 and was mutation-tested with 26 deliberate breakages; all 26 fail at least one check (the first round had two survivors, repaired). **Outside the page:** a small standalone-component application built with **Angular 22.3.0, `@angular/build` 22.3.0 (application builder), `@angular/cdk` 22.3.0, TypeScript 6.0.3, Node 22.23.5**, in a development and a production build, served statically and measured in Chrome with Playwright, once each. Attribute names, generated style text and the production loading trick are behaviour of **those versions**. **Not measured:** Angular Material components, Sass in Angular, `ComponentPortal` overlays, other Angular versions, Safari and Firefox.
>
> **What went wrong, kept in view.** (1) The first build failed with Angular's diagnostic NG8001 because `<fancy-button>` is a web component, not an Angular one; the template needs `schemas: [CUSTOM_ELEMENTS_SCHEMA]`, so the lesson keeps that error as a finding. (2) The first playground run passed 14/16: one expected string had a space the toy does not produce, and one check was framed wrongly. I had written that "the outer context wins normal declarations and the inner wins `!important`" as one assertion, but the measured outcome for the *second* half was green in both of my cases, so the check now says exactly what was measured (an inner `!important` beats the outer one, important or not), and the outer-wins-normal half is checked separately (check 10). (3) The first mutation round left two survivors: a reversed-order mutation that re-created the check's own second sheet order, and a "moved node" fixture where nothing competed, so even an unscoped rule passed; both were rewritten so the mutation changes the result. (4) The `404` in the console of the served pages is unverified; I suspect the favicon. (5) Where Angular's documentation and my measurement seem to differ (section 4.5, `::part`), I report both and did not resolve it.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L54)* What does a CSS Module change about a class name, and what does it leave alone?
2. *(L54)* Why can a route look different after client-side navigation?
3. *(L35)* What are the three tiers of a token system?
4. *(L33)* Which wins, a layered rule or an unlayered one, and does specificity matter?
5. *(L02)* What are the specificity weights of `p`, `.leaf` and `p[data-x]`?
6. *(L34)* Do custom properties inherit?

(Answers: 1. renames classes; leaves specificity, order, ids and elements alone · 2. stylesheets accumulate in the document and the later one wins at equal specificity · 3. primitive, semantic, component · 4. unlayered wins; specificity only matters inside the same layer · 5. (0,0,1), (0,1,0), (0,1,1) · 6. yes, by default)

---

## 1. Learning objectives

By the end you can:

- Describe what Angular's default (emulated) encapsulation does to your selectors and what it costs in specificity.
- Explain which styles can reach projected content, child components and overlay content, and why.
- Choose between `::ng-deep`, `ViewEncapsulation.None`, `::part` and custom properties for restyling a component you do not own.
- Predict how a rule inside a shadow root meets a rule outside it.
- Build a design-system layer (tokens, layered library CSS, per-instance overrides) that applications can override without `!important`.
- Read Angular's generated style text in DevTools to find out why a rule did or did not apply.

---

## 2. Context and motivation

You know Angular, so this lesson is less "how do I style a component" than "why did my style stop at that boundary". The framework implements its own scoping on top of the cascade, which means the specificity and the reach of every component rule differ from the CSS you wrote. At the same time, most real applications mix three sources: their own components, a design system (internal or a library such as Angular Material) and third-party widgets, some of which are web components with a shadow root.

The skill is knowing the *mechanism* of each boundary (an attribute, a shadow root, a layer, a custom property) so that you pick the right lever instead of the strongest one.

---

## 3. Conceptual explanation (mental model)

There are four kinds of boundary in an Angular page, and each has a different lever:

| Boundary | Made by | What crosses it | Lever from outside |
|---|---|---|---|
| Attribute scope | Angular, `Emulated` (default) | inherited properties, custom properties | `::ng-deep`, `ViewEncapsulation.None`, a global stylesheet |
| Shadow root | `ViewEncapsulation.ShadowDom` or a web component | inherited properties, custom properties, parts | custom properties, `::part()` |
| Cascade layer | a library that ships `@layer` | nothing is blocked; it just loses | any unlayered rule |
| DOM position | a portal or overlay | the attribute travels with the node; DOM ancestry does not | classes on the panel, global CSS |

```
    app stylesheet (global)        ----->   competes by specificity and layers
    component A  [_ngcontent-a]    ----->   +1 class-level specificity on every compound
        child B  [_ngcontent-b]    ----->   cannot be reached by A's rules without ::ng-deep
        projected node [_ngcontent-a]      owned by A, not by B
    <web-component> #shadow-root   ----->   only custom properties and ::part() get in
    overlay under <body>           ----->   still carries its owner's attribute
```

The safest lever, in this order: **custom properties** (cross every boundary and are designed for it), **parts** (an explicit API), **layers** (so that your override wins without a specificity war), and only then **piercing**.

---

## 4. Technical explanation

### 4.1 Where Angular puts component styles (measured)

Component styles in `styles` or `styleUrl` are compiled into the JavaScript bundle. The served `index.html` contained only a link to the global `styles.css`; after bootstrap the head held one `<style>` per component, plus one injected by the CDK overlay code. In development the global file loaded with a plain `<link rel="stylesheet">`. In **production** the HTML contained `<style>:root{--brand:teal}</style>` (the critical part) and `<link rel="stylesheet" href="styles.css" media="print" data-beasties-media="all">` with a `<noscript>` fallback and a small script that flips the `media` to `all`: the stylesheet loads without blocking first paint, and the build inlines only what it judged critical for the *static* shell. Everything is the behaviour of this builder version.

### 4.2 Emulated encapsulation: the attribute scheme (measured)

Every element rendered from a component's template gets an attribute such as `_ngcontent-ng-c452786960`; the component's **host** element gets `_nghost-ng-c…` (and, because it sits in its parent's template, also the parent's `_ngcontent-…`). Each selector in the component's CSS is rewritten to include those attributes. Measured rewrites in the built style text:

| Component CSS | Rewritten to (attribute abbreviated `[c]` content, `[h]` host) |
|---|---|
| `.leaf` | `.leaf[c]` |
| `.wrap .inner` | `.wrap[c] .inner[c]` |
| `:host` | `[h]` |
| `:host(.active) p` | `.active[h] p[c]` |
| `p:hover`, `p::before` | `p[c]:hover`, `p[c]::before` |
| `:is(.a, .b) > .c` | `:is(.a[c], .b[c]) > .c[c]` |
| `:host-context(.dark) p#x` | `.dark[h] p#x[c], .dark [h] p#x[c]` |
| `fancy-button::part(label)` | `fancy-button[c]::part(label)` |
| `@keyframes spin` and `animation: spin 1s` | `@keyframes _ngcontent-…_spin` and `animation: _ngcontent-…_spin 1s` |
| `.n { &:hover {…} .m {…} }` (native nesting) | flattened: `.n[c]:hover`, `.n[c] .m[c]` |
| `@media (min-width: 1px) { p {…} }`, `@layer comp { p {…} }` | the at-rule is kept, `p` becomes `p[c]` inside |

Playground check 1 reproduces these strings with a toy emulator, so you can experiment, but the **truth is the generated style text in your own build**.

**The specificity cost.** Every compound selector gains an attribute, i.e. one class-level. So `p { color: red }` in a component is `(0,1,1)`, and it beat a *global* `.leaf { color: gray }` `(0,1,0)` on the same element (measured: `#parent-leaf` was red; check 3). Component rules also beat a later global rule of the same selector (check 4). Plan for it: global rules meant as defaults will lose to any component rule that touches the same property.

### 4.3 Child components and projected content (measured)

Ownership decides reach:

- The child's own elements carry the **child's** attribute, so the child's rules apply to them and the parent's do not (the child's `.leaf` was blue; the parent's `p` rule did not touch it).
- A node the parent writes inside `<app-child>…</app-child>` and which the child projects (`<ng-content>`) keeps the **parent's** attribute only (`#proj` had `_ngcontent` of the parent and nothing else). So the **parent** styles it (green), and the child's rules cannot reach it (check 5).
- The child's host element carries the parent's `_ngcontent` and its own `_nghost`, so the parent can style the host (`app-child { display: block }`) but not its internals.

### 4.4 `::ng-deep`

`::ng-deep` makes the rest of a selector stop being scoped: `.deepwrap ::ng-deep .leaf` compiled to `.deepwrap[c] .leaf`, which reached a `.leaf` inside the child (magenta; check 6, and check 7 shows the plain rule does not). Per the Angular documentation, everything after `::ng-deep` can match elements outside the component's template, and the team **strongly discourages new use**; it is kept for backwards compatibility (Reported; angular.dev). Two practical rules: always put a scoped wrapper or `:host` before it so it cannot become global, and prefer a custom property or a class API if you control the child.

### 4.5 `ViewEncapsulation.None` and `ShadowDom` (measured)

- **None.** The component's CSS was emitted as written: `.nonemarker { color: purple } p { text-decoration: underline }`. The `p` rule underlined **every** paragraph on the page, including the parent's and the child's (check 8). `None` turns a component stylesheet into a global one with the component's name on the file.
- **ShadowDom.** The component's `<style>` lived inside its shadow root. Its `p { color: orange }` applied, a **global** `.leaf { color: gray }` did not reach a `class="leaf"` inside, and `color: var(--brand)` resolved to the teal defined on `:root` (custom properties inherit through the boundary; check 9).

A note where documentation and measurement seem to differ: the Angular v20 documentation says emulated mode does not support Shadow DOM pseudo-classes such as `::part` (Reported). In my build, a component with emulated encapsulation styled a **third-party custom element's** parts with `fancy-button::part(label)` and it worked in Chrome 153 (bold, underlined; check 10). The documentation sentence may be about Angular's own components; I did not investigate it.

### 4.6 Restyling a third-party component: the three levers

Using a small custom element with a shadow root (`<fancy-button>`), measured:

1. **Custom properties.** `fancy-button { --fb-bg: gold }` set the inner button's background. This is the intended API, and it works across both Angular boundaries and the shadow boundary.
2. **`::part()`.** `fancy-button::part(btn) { background: red }` beat the inner normal rule (check 10). A part is styled **by name**, and you cannot continue into the shadow tree: `::part(label) em` did not match (check 12).
3. **Overriding the host.** An outer `fancy-x { display: block }` beat the component's own `:host { display: inline-block }` (check 10), so `:host` is a default, not a lock.

Cascade across the boundary (standard behaviour, measured in checks 10 and 11): for normal declarations the **outer** context wins; for `!important` the **inner** wins, whether the outer one is important or not. So a library that writes `!important` inside its shadow root cannot be overridden from outside except through its own variables.

For a **non-shadow** library (Angular Material, for example) the levers are its documented tokens first, global CSS second, `::ng-deep` or `None` last (Reported, section 4.8).

### 4.7 Portals and overlays (measured)

The CDK overlay renders its panel under `.cdk-overlay-container` at the end of `<body>`, so the node is **outside** the component's host in the DOM. For a node created from the component's own `TemplateRef`, **the attribute travelled with it**: `#overlay-p[_ngcontent-…]` (the component's own rule) still applied and won over a global `.my-panel` (check 16 shows the mechanism). What does *not* travel is DOM ancestry: `:host-context(.dark)` and any rule that starts at the host cannot match, because the panel is not inside it. The CDK also injected its own `<style>` at runtime, and that style declared its z-index inside `@layer cdk-overlay` (read from the head). I did not measure `ComponentPortal` overlays, whose component would carry its own attribute.

### 4.8 Design systems, tokens and layers (checks 13 to 15; documentation Reported)

A design system that can be overridden has three properties, all visible in CSS you already know:

- **Tokens as custom properties** in tiers (primitive, semantic, component, Lesson 35). Re-theming one instance means overriding one property on it: `style="--ds-accent: crimson"` changed only that instance (check 15).
- **Library CSS in a cascade layer.** A rule in `@layer lib` lost to an unlayered application rule even when the library's selector was far more specific, and the order of the sheets did not matter (checks 13 and 14). Ship defaults in a layer so the application never needs `!important` or a longer selector.
- **A documented override API** rather than "inspect and pierce".

Angular Material is the example in the Angular world: its theme mixin emits **CSS variables named `--mat-sys-*`**, applications read them in their own components (`color: var(--mat-sys-on-surface)`), and a `theme-overrides` mixin changes their values (Reported from Angular Material's documentation; I did not install or build Material). The direction matches what the playground shows: tokens first.

### 4.9 What this lesson cannot tell you

- Angular Material components and their DOM, Sass-based theming, `ComponentPortal`, other Angular versions: not measured.
- Whether attribute hashes are stable between builds: both of my builds printed the same value, but I do not claim stability.
- Performance of emulated versus shadow encapsulation: not measured.
- Browsers other than Chrome 153: not measured.

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Playground checks 1 to 16 | Standard behaviour confirmed in Chrome 153, with a toy emulator checked against real Angular output | in the page |
| `_ngcontent` / `_nghost` scheme, selector rewrites, keyframe renaming, nesting flattened | Implementation behaviour of Angular 22.3.0 | **outside the page**, one build |
| Child, projection, `::ng-deep`, `None`, `ShadowDom`, `::part`, overlay results | Framework behaviour of Angular 22.3.0 in Chrome 153 | **outside the page**, one run (dev and prod builds gave the same computed values) |
| Production critical-CSS inlining and `media="print"` swap | Implementation behaviour of `@angular/build` 22.3.0 | **outside the page**, one build |
| `::ng-deep` "strongly discourages new use", `:host-context` support, emulated mode and `::part` wording | **Reported** | angular.dev |
| Angular Material `--mat-sys-*` variables and `theme-overrides` | **Reported** | Angular Material docs |
| Material components, Sass, `ComponentPortal`, other engines | **Not measured** | |

---

## 5. Syntax and examples

```ts
@Component({
  selector: 'app-card',
  styleUrl: './card.css',            // scoped by default (Emulated)
  encapsulation: ViewEncapsulation.Emulated,
  template: `<h2 class="title"><ng-content select="[slot=title]"/></h2><ng-content/>`,
})
export class Card {}
```

```css
/* card.css */
:host { display: block; border: 1px solid var(--ds-border, #ccc); }
:host(.compact) .title { font-size: .875rem; }
.title { color: var(--ds-card-title, inherit); }       /* the API: a token, not a selector */
```

```css
/* a global stylesheet that the application owns */
@layer ds-reset, ds-base, ds-components;                /* library layers first */
:root { --ds-accent: teal; --ds-card-title: var(--ds-accent); }
.promo { --ds-accent: crimson; }                        /* re-theme a region, no piercing */
```

```css
/* restyling a web component you do not own */
fancy-button { --fb-bg: gold; display: block; }          /* token and host */
fancy-button::part(label) { font-weight: 700; }          /* named part, no descendants */
```

```ts
// custom element in a component template: allow the unknown tag
@Component({ selector: 'app-x', schemas: [CUSTOM_ELEMENTS_SCHEMA], template: `<fancy-button>go</fancy-button>` })
export class X {}
```

(These are shapes to adapt, not a project I ran, except that the custom-element template with `CUSTOM_ELEMENTS_SCHEMA` and the `:host`, `::part` and token patterns appear in the measured project.)

---

## 6. Step-by-step behaviour: "my override of a library component does nothing"

1. You write `.mat-button { color: red }` in your component's CSS. Angular compiles it to `.mat-button[_ngcontent-you]`.
2. The library's button carries **the library's** attribute, not yours, so the compiled rule can never match it.
3. You move the rule to the global stylesheet. Now it can match, but the library's rule may be more specific, or later, or in your bundle order.
4. You add `::ng-deep .mat-button` before the rule: it matches, but it is now global to everything under your component.
5. The better route: find the library's token or variable and set that on a wrapper or `:root`.
6. If the library ships in a layer, your unlayered rule wins without extra specificity; if it does not, raise the specificity once, deliberately, and comment why.
7. Verify in DevTools: select the element, read the winning rule and its attribute, and confirm which stylesheet it came from.

---

## 7. Visual demonstration: the playground and the outside-the-page probe

### 7.1 Playground

Save as `play.html` and open it in Chrome. It contains a toy emulator (regular-expression based, not a CSS parser; it handles flat style rules and `@keyframes`, not nesting or other at-rules) that is checked against real Angular output in check 1, plus checks for specificity, projection, `::ng-deep`, `None`, Shadow DOM and layers.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L55 CSS in Angular and libraries playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: a toy emulator of Angular's emulated view encapsulation (checked against selector strings measured in a real Angular build), the specificity it adds, <code>::ng-deep</code> and <code>ViewEncapsulation.None</code> leakage, Shadow DOM cascade rules, <code>::part</code>, custom-property theming and layered library CSS. Angular build behaviour is measured outside the page (see the lesson).</p>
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
  const N = (s) => s.replace(/\s+/g, ' ').trim();
  // split at top level (outside (), [] ) on any char in `seps`; returns [text, sep] pairs
  const splitTop = (s, seps) => { const out = []; let d = 0, cur = ''; for (const ch of s) { if ('([' .includes(ch)) d++; if (')]'.includes(ch)) d--; if (d === 0 && seps.includes(ch)) { out.push([cur, ch]); cur = ''; } else cur += ch; } out.push([cur, '']); return out; };
  const attrOf = (id) => `[_ngcontent-${id}]`, hostOf = (id) => `[_nghost-${id}]`;
  const scopeCompound = (c, id) => {
    const m = c.match(/^:(is|where)\((.*)\)$/);
    if (m) return ':' + m[1] + '(' + splitTop(m[2], ',').map(([x]) => scopeList(x.trim(), id)).join(', ') + ')';
    let d = 0, at = c.length; for (let i = 0; i < c.length; i++) { const ch = c[i]; if ('(['.includes(ch)) d++; else if (')]'.includes(ch)) d--; else if (ch === ':' && d === 0) { at = i; break; } }
    return c.slice(0, at) + attrOf(id) + c.slice(at);
  };
  const scopeComplex = (sel, id) => {
    let hostPrefix = '', rest = sel.trim(), ctx = null;
    let m = rest.match(/^:host-context\(([^)]*)\)\s*(.*)$/); if (m) { ctx = m[1]; rest = m[2]; hostPrefix = ctx + hostOf(id); }
    else if ((m = rest.match(/^:host\(([^)]*)\)\s*(.*)$/))) { hostPrefix = m[1] + hostOf(id); rest = m[2]; }
    else if ((m = rest.match(/^:host\s*(.*)$/))) { hostPrefix = hostOf(id); rest = m[1]; }
    const parts = []; let deep = false;
    for (const [tok, sep] of splitTop(rest.replace(/\s*([>+~])\s*/g, ' $1 '), ' ')) { if (!tok) continue;
      if (tok === '::ng-deep') { deep = true; continue; }
      if ('>+~'.includes(tok) && tok.length === 1) { parts.push(tok); continue; }
      parts.push(deep ? tok : scopeCompound(tok, id)); }
    const tail = parts.join(' ');
    const a = hostPrefix ? hostPrefix + (tail ? ' ' + tail : '') : tail;
    return ctx ? a + ', ' + ctx + ' ' + hostOf(id) + (tail ? ' ' + tail : '') : a;
  };
  const scopeList = (list, id) => splitTop(list, ',').map(([s]) => scopeComplex(s, id)).join(', ');
  // emulate a flat sheet of style rules and @keyframes; at-rules other than @keyframes are not handled
  const emulate = (css, id) => {
    const kf = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
    let out = css.replace(/@keyframes\s+([\w-]+)/g, (m, n) => `@keyframes _ngcontent-${id}_${n}`);
    out = out.replace(/(^|\})\s*([^{}@][^{}]*)\{/g, (m, pre, sel) => pre + scopeList(sel.trim(), id) + '{');
    for (const n of kf) out = out.replace(new RegExp('(animation(?:-name)?\\s*:[^;}]*?)\\b' + n + '\\b', 'g'), `$1_ngcontent-${id}_${n}`);
    return out;
  };
  const mount = (html, css, fn) => scene(html, async (root) => { for (const c of [].concat(css)) { const st = document.createElement('style'); st.textContent = c; root.append(st); } return fn(root); });
  const col = (root, sel, p = 'color') => getComputedStyle(root.querySelector(sel))[p];

  // ================= checks =================
  (async () => { try {
    const MEASURED = [ // [input selector, selector Angular 22.3.0 produced in the measured build], whitespace-normalised
      ['.leaf', '.leaf[_ngcontent-x]'], ['.wrap .inner', '.wrap[_ngcontent-x] .inner[_ngcontent-x]'], [':host', '[_nghost-x]'],
      [':host(.active) p', '.active[_nghost-x] p[_ngcontent-x]'], ['p:hover', 'p[_ngcontent-x]:hover'], ['p::before', 'p[_ngcontent-x]::before'],
      [':is(.a, .b) > .c', ':is(.a[_ngcontent-x], .b[_ngcontent-x]) > .c[_ngcontent-x]'], ['.deepwrap ::ng-deep .leaf', '.deepwrap[_ngcontent-x] .leaf'],
      [':host-context(.dark) p#parent-p', '.dark[_nghost-x] p#parent-p[_ngcontent-x], .dark [_nghost-x] p#parent-p[_ngcontent-x]'],
      ['fancy-button::part(label)', 'fancy-button[_ngcontent-x]::part(label)'] ];
    const got = MEASURED.map(([s]) => N(scopeList(s, 'x')));
    check('the toy emulator reproduces the selectors a real Angular build produced', eq(got, MEASURED.map((m) => m[1])), got.filter((g, i) => g !== MEASURED[i][1]));
    const kf = N(emulate('@keyframes spin{to{rotate:1turn}} .spin{animation:spin 1s}', 'x'));
    check('keyframes are renamed together with the animation that uses them', kf === '@keyframes _ngcontent-x_spin{to{rotate:1turn}}.spin[_ngcontent-x]{animation:_ngcontent-x_spin 1s}', kf);
    // specificity added by the attribute
    const spec = await mount('<p class="leaf" id="p" _ngcontent-x>p</p>', ['.leaf{color:gray}', emulate('p{color:red}', 'x')], (r) => col(r, '#p'));
    check('a scoped type selector beats a global class selector, because the attribute adds one class-level', spec === 'rgb(255, 0, 0)', spec);
    const spec2 = await mount('<p id="p" _ngcontent-x>p</p>', [emulate('p{color:red}', 'x'), 'p{color:black}'], (r) => col(r, '#p'));
    check('a scoped rule beats a later global rule of the same selector', spec2 === 'rgb(255, 0, 0)', spec2);
    // projection: the child's attribute is not on projected nodes
    const proj = await mount('<div _ngcontent-x _nghost-y><p id="own" _ngcontent-y>own</p><div id="slot"><span id="s" _ngcontent-x>projected</span></div></div>', [emulate('p{color:blue} span{color:cyan}', 'y'), emulate('span{color:green}', 'x')], (r) => [col(r, '#own'), col(r, '#s')]);
    check('a child cannot style projected content, the parent that wrote it can', eq(proj, ['rgb(0, 0, 255)', 'rgb(0, 128, 0)']), proj);
    // ng-deep
    const deep = await mount('<div class="wrap" _ngcontent-x><section _nghost-y><p class="leaf" id="d" _ngcontent-y>d</p></section></div>', [emulate('.wrap .leaf{color:red}', 'x'), emulate('.wrap ::ng-deep .leaf{color:magenta}', 'x')], (r) => col(r, '#d'));
    check('::ng-deep lets a parent rule reach into a child component; the plain rule cannot', deep === 'rgb(255, 0, 255)', deep);
    const deepOff = await mount('<div class="wrap" _ngcontent-x><section _nghost-y><p class="leaf" id="d" _ngcontent-y>d</p></section></div>', [emulate('.wrap .leaf{color:red}', 'x')], (r) => col(r, '#d'));
    check('without ::ng-deep the same rule does not reach the child element', deepOff === 'rgb(0, 0, 0)', deepOff);
    // ViewEncapsulation.None leak
    const leak = await mount('<p id="a">a</p><p id="b" _ngcontent-x>b</p>', ['p{text-decoration:underline}'], (r) => [col(r, '#a', 'textDecorationLine'), col(r, '#b', 'textDecorationLine')]);
    check('an unscoped component style (ViewEncapsulation.None) applies to every matching element on the page', eq(leak, ['underline', 'underline']), leak);
    // shadow DOM
    const sh = await scene('<div id="host"></div>', (root) => {
      const gs = document.createElement('style'); gs.textContent = 'p{color:black} #host{--brand:teal}'; root.append(gs);
      const h = root.getElementById('host'); const sr = h.attachShadow({ mode: 'open' }); sr.innerHTML = '<style>p{color:orange} span{color:var(--brand)}</style><p id="p">p</p><span id="v">v</span>';
      return [getComputedStyle(sr.getElementById('p')).color, getComputedStyle(sr.getElementById('v')).color];
    });
    check('inside a shadow root the inner rule applies, and a custom property inherits through the boundary', eq(sh, ['rgb(255, 165, 0)', 'rgb(0, 128, 128)']), sh);
    const outer = await scene('<fancy-x id="f"></fancy-x>', (root) => {
      const f = root.getElementById('f'); const sr = f.attachShadow({ mode: 'open' }); sr.innerHTML = '<style>button{background:var(--bg, lightgray);color:blue} :host{display:inline-block}</style><button part="btn" id="b"><span part="label" id="l">x</span></button>';
      const st = document.createElement('style'); st.textContent = 'fancy-x::part(btn){background:red} fancy-x{display:block;--bg:gold} fancy-x::part(label){font-weight:700} fancy-x::part(label) em{color:red}'; root.append(st);
      return [getComputedStyle(sr.getElementById('b')).backgroundColor, getComputedStyle(f).display, getComputedStyle(sr.getElementById('l')).fontWeight];
    });
    check('::part beats the inner normal rule, an outer rule beats :host, and a part is styled by name', eq(outer, ['rgb(255, 0, 0)', 'block', '700']), outer);
    const imp = await scene('<fancy-y id="f"></fancy-y>', (root) => {
      const f = root.getElementById('f'); const sr = f.attachShadow({ mode: 'open' }); sr.innerHTML = '<style>button{background:green !important}</style><button part="btn" id="b">x</button>';
      const st = document.createElement('style'); st.textContent = 'fancy-y::part(btn){background:red !important}'; root.append(st); const a = getComputedStyle(sr.getElementById('b')).backgroundColor;
      const st2 = document.createElement('style'); st2.textContent = 'fancy-y::part(btn){background:red}'; st.replaceWith(st2); return [a, getComputedStyle(sr.getElementById('b')).backgroundColor];
    });
    check('an !important declaration inside the shadow root beats the outer one, whether the outer one is important or not', eq(imp, ['rgb(0, 128, 0)', 'rgb(0, 128, 0)']), imp);
    const desc = await scene('<fancy-z id="f"></fancy-z>', (root) => {
      const f = root.getElementById('f'); const sr = f.attachShadow({ mode: 'open' }); sr.innerHTML = '<span part="label" id="l"><em id="e">e</em></span>';
      const st = document.createElement('style'); st.textContent = 'fancy-z::part(label) em{color:red}'; root.append(st); return getComputedStyle(sr.getElementById('e')).color; });
    check('::part cannot be followed by a descendant selector into the shadow tree', desc === 'rgb(0, 0, 0)', desc);
    // layers for library CSS
    const lib = await mount('<button class="ds" id="b">b</button>', ['@layer lib{button.ds.ds.ds{color:red}}', 'button{color:blue}'], (r) => col(r, '#b'));
    check('library CSS in a layer loses to an app rule with far lower specificity', lib === 'rgb(0, 0, 255)', lib);
    const libOrder = await mount('<button class="ds" id="b">b</button>', ['@layer lib{button.ds{color:red}}', 'button{color:blue}'].reverse(), (r) => col(r, '#b'));
    check('and the order of the two sheets makes no difference', libOrder === 'rgb(0, 0, 255)', libOrder);
    // token theming
    const tok = await mount('<div id="a" class="card"><b id="x">x</b></div><div id="b" class="card" style="--ds-accent:crimson"><b id="y">y</b></div>', ['.card{--ds-accent:teal} .card b{color:var(--ds-accent)}'], (r) => [col(r, '#x'), col(r, '#y')]);
    check('overriding one custom property on an instance re-themes it without touching the library rule', eq(tok, ['rgb(0, 128, 128)', 'rgb(220, 20, 60)']), tok);
    const ovr = await mount('<div id="o" _ngcontent-x style="display:contents"><p id="p" _ngcontent-x>in overlay, outside host</p></div>', [emulate('#p{color:red}', 'x'), 'p#p{color:crimson}'], (r) => col(r, '#p'));
    check('a scoped rule still applies to a node that moved elsewhere in the DOM, because the attribute travels with it', ovr === 'rgb(255, 0, 0)', ovr);
  } catch (e) { check('crash ' + e.name + ': ' + e.message, false); }
  document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`; })();
</script>
```

### 7.2 Outside the page: an Angular project (`/tmp/l55/app`)

Files (abridged): `src/main.ts` defines a custom element `<fancy-button>` with a shadow root and parts; components `Child` (emulated, with a projection slot and many selector forms), `NoneEnc` (`ViewEncapsulation.None`), `ShadowEnc` (`ViewEncapsulation.ShadowDom`), `Parent` (emulated; uses `:host`, `:host-context`, `::ng-deep`, `::part`, a CDK overlay with a `TemplatePortal`) and `Root`; `src/styles.css` holds global rules and `--brand`; `angular.json` uses `@angular/build:application` with the CDK `overlay-prebuilt.css`. Commands: `npx ng build --configuration development` and `npx ng build`, then a static server and a Playwright script reading attributes, computed styles, and the head's `<style>` text. Results are in sections 4.1 to 4.7.

---

## 8. Real-world applications

- A design-system package that ships layered CSS plus tokens, consumed by several Angular applications.
- A white-label product: one `[data-brand]` attribute on `<html>` re-points the tokens.
- Wrapping a third-party widget in an Angular component and exposing only a few inputs mapped to its custom properties.
- A migration away from `::ng-deep`, replacing each use with a token, a part, or a documented class.

---

## 9. Alternatives and trade-offs

| Option | Wins | Costs |
|---|---|---|
| `Emulated` (default) | no collisions, no Shadow DOM quirks | +1 specificity per compound; piercing needs `::ng-deep` |
| `None` | one global stylesheet per component, easy overrides | leaks globally (underline example) |
| `ShadowDom` | real boundary, parts and variables as the API | global styles do not reach inside; tooling and fonts need care |
| Custom properties as the API | work everywhere, no piercing | every customisable aspect must be designed in |
| Layered library CSS | consumers win without `!important` | the library must adopt layers |
| `::ng-deep` | works today | strongly discouraged (Reported); global if unscoped |

---

## 10. Common mistakes and misconceptions

- **"Component CSS has the specificity I wrote."** Each compound gains an attribute.
- **Restyling a child's internals from the parent's CSS.** Different attribute: it never matches.
- **A child styling projected content.** The projecting parent owns the node.
- **`::ng-deep` without a scoping prefix.** It becomes global.
- **`ViewEncapsulation.None` for convenience.** Its rules apply to the whole page.
- **Expecting `:host-context` or host-based selectors to match overlay content.** The panel is outside the host.
- **Fighting `!important` inside a shadow root from outside.** Inner `!important` wins; use the library's variables.
- **Writing `.x::part(label) em`.** A part cannot be followed by a descendant selector.
- **Forgetting `CUSTOM_ELEMENTS_SCHEMA`.** The compiler reports NG8001 for an unknown tag.
- **Believing attribute hashes are stable.** Never select on them.

---

## 11. Debugging techniques

1. **Read the attributes** on the element and its ancestors: which `_ngcontent` does it carry, and which component does that belong to?
2. **Find the generated rule.** In DevTools Styles, the selector includes the attribute; if your rule is missing, it was scoped to another component.
3. **Check the specificity** with the attribute included, not as you wrote it.
4. **Is it projected?** The node's owner is the component whose template wrote it.
5. **Is it in a shadow root?** Inspect for `#shadow-root`; use custom properties or `::part`.
6. **Is it an overlay?** Look under `.cdk-overlay-container`; global classes or the panel class are the levers.
7. **Dev versus prod:** compare computed values (they agreed in my builds); check the `<link>` and the critical-CSS `<style>` in production HTML.

---

## 12. Best practices

- Style a component only from inside it, and expose variation through inputs, classes on the host and custom properties.
- Document each component's custom properties as its styling API.
- Put application defaults in layers and design-system CSS in a lower layer.
- Never select on `_ngcontent`/`_nghost` attributes; they are an implementation detail.
- Prefer a wrapper component to `::ng-deep`; if you must use it, prefix it with `:host` or a scoped wrapper.
- Use `ShadowDom` where the component is a library boundary and you are prepared to document its parts and variables.
- Keep a visual regression or computed-style test for each overridden third-party component.
- Review `ViewEncapsulation.None` components for leaks (a quick check: does a bare element selector appear?).

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in the playground or the Angular project.

**E1.** A component writes `p { color: red }` and a global sheet has `.leaf { color: gray }`; the element is `<p class="leaf">` in that component. Colour?
<details markdown="1"><summary>Answer</summary>Red: the scoped rule is `(0,1,1)` and the global one `(0,1,0)` (check 3).</details>

**E2.** Can the child component's CSS style a `<span>` the parent projected into it?
<details markdown="1"><summary>Answer</summary>No: the span carries the parent's attribute (check 5).</details>

**E3.** `.wrap .leaf { color: red }` in the parent, and `.leaf` lives inside a child component. Does it apply? And `.wrap ::ng-deep .leaf`?
<details markdown="1"><summary>Answer</summary>No; yes (checks 6 and 7).</details>

**E4.** A `ViewEncapsulation.None` component declares `p { text-decoration: underline }`. Which paragraphs are underlined?
<details markdown="1"><summary>Answer</summary>All of them, anywhere on the page (check 8).</details>

**E5.** A global `.leaf` rule and a `ShadowDom` component with `<p class="leaf">`. Does the global rule apply?
<details markdown="1"><summary>Answer</summary>No; the inner style applies, and `var(--brand)` still resolves (check 9).</details>

**E6.** `::part(btn)` outside versus a normal rule inside: who wins? And with `!important` inside?
<details markdown="1"><summary>Answer</summary>Outside; the inside (checks 10 and 11).</details>

**E7.** Library rule `@layer lib { button.ds.ds.ds { color: red } }`, app rule `button { color: blue }`. Colour?
<details markdown="1"><summary>Answer</summary>Blue (check 13).</details>

**E8.** Does a template portal's content, rendered under `<body>`, still get its component's scoped rule?
<details markdown="1"><summary>Answer</summary>Yes, the attribute travels with the node; host-based selectors do not match (section 4.7).</details>

**E9 (project; you run it).** In an Angular project of yours, list every `::ng-deep`, every `ViewEncapsulation.None` and every override of a third-party component. For each, find a custom property, a part, a class on the host or a layer that replaces it, and test one replacement in the browser. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. What does Emulated encapsulation add to every selector, and what does that do to specificity?
2. Who owns a projected node, and what does that mean for styling?
3. What does `::ng-deep` compile to, and why is it discouraged?
4. What does `ViewEncapsulation.None` change?
5. What crosses a shadow boundary?
6. Who wins across a shadow boundary for normal and for `!important` declarations?
7. What can `::part` not do?
8. Why does an overlay panel still get its component's scoped styles, and what does it not get?
9. Why should a library ship its CSS in a layer?
10. What is the preferred order of levers for restyling a component you do not own?

---

## 15. Interview preparation

1. "How does Angular scope component styles?" — Attributes on elements and on rewritten selectors; no Shadow DOM by default.
2. "Why does my override not apply?" — Wrong attribute owner; move to a token, a global rule or a layer.
3. "Is `::ng-deep` deprecated?" — Discouraged for new use and kept for compatibility (Reported); explain alternatives.
4. "How do you theme an Angular app and a library together?" — Tokens as custom properties, layered library CSS.
5. "Shadow DOM and global styles?" — Only custom properties, inheritance and parts get in.
6. "Why do overlays escape my component's CSS?" — They sit under `body`; the attribute travels with the node but ancestry does not.
7. Practical: given a component and a failing override, say which of the four boundaries is involved and name the lever.

---

## 16. Key takeaways

- Emulated encapsulation is an attribute on elements plus attributes on every compound selector: +1 specificity.
- Ownership decides reach: own nodes, projected nodes, child internals and host elements differ.
- `::ng-deep` and `None` make styles global; prefer tokens, parts and layers.
- A shadow root lets in custom properties, inheritance and named parts; outer wins normal, inner wins `!important`.
- Overlays carry the attribute, not the ancestry.
- Ship design-system CSS in a layer and expose tokens.
- Read the generated style text; never select on Angular's attributes.
- Unmeasured: Material components, Sass, `ComponentPortal`, other engines.

---

## 17. References

- Angular: [Component styling](https://angular.dev/guide/components/styling), [Angular CDK Overlay](https://material.angular.dev/cdk/overlay/overview).
- Angular Material: [Theming](https://material.angular.dev/guide/theming), [System variables](https://material.angular.dev/guide/system-variables).
- MDN: [`::part()`](https://developer.mozilla.org/en-US/docs/Web/CSS/::part), [Using shadow DOM](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM), [`@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer).
- In this course: [Lesson 02](02_cascade_and_inheritance.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 34](34_custom_properties.md), [Lesson 35](35_property_tokens_theming.md), [Lesson 47](47_parsing_dom_cssom_style.md), [Lesson 54](54_css_in_react_nextjs.md).

*Say `next` for Lesson 56 — Comparing Styling Approaches (see the roadmap).*
