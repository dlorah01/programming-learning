---
layout: default
title: "Lesson 61 — Theming Systems and Reusable UI Primitives"
---
# Lesson 61 — Theming Systems and Reusable UI Primitives

> Module 24 — Advanced patterns and real-world interface engineering · Lesson 4 of 4 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 60](60_overlay_components.md) · Next: Review R08 (Module 24) *(say `next`)*

**Prerequisites:** [Lesson 35](35_property_tokens_theming.md) and [Lesson 60](60_overlay_components.md) (required). Relevant: [Lesson 33](33_layers_nesting_scope.md) (layers), [Lesson 34](34_custom_properties.md) (`var()`, fallbacks), [Lesson 55](55_css_in_angular_and_libraries.md) (boundaries, shadow roots), [Lesson 56](56_ecosystem_comparison.md) and [Lesson 57](57_utility_first_and_decisions.md) (token layers in other tools), [Lesson 45](45_a11y_visual.md) (contrast), [Lesson 36](36_transforms_transitions.md) (transitions).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. **In the page:** the playground in section 7 passes 16/16 and was mutation-tested with 60 deliberate breakages; 56 fail at least one check and 4 survive because they are equivalent (listed in section 7.3). The first round had twelve survivors, all repaired by strengthening assertions. **Outside the page** (Playwright with emulated colour scheme, forced colours and contrast preference, once each): dark scheme, forced colours with and without `forced-color-adjust`, and `prefers-contrast: more` with tokens inside and outside a layer. **Reported** (from web pages, with the date of the page): support status of `if()`, `@function`, `color-mix()`, relative colours and style queries. **Not measured:** Safari and Firefox, real operating-system high-contrast themes, theme persistence and the flash of the wrong theme on load, server rendering, the cost of re-theming a large page, screen readers, wide-gamut fallbacks, and `contrast-color()` beyond the fifteen greys sampled. The playground's first check lists the features this browser must support.
>
> **What went wrong, kept in view.** (1) My first variant-leak probe re-declared `--card-pad` on every card, so nothing leaked and I almost reported "no leak". The leak needs a base rule that only **reads** the variable and a variant that **declares** it (4.2). (2) My first `prefers-contrast: more` test did nothing: the tokens were declared outside any layer and the override sat in a layer, so the unlayered tokens won (4.3, check 5, and section 6). (3) My first build of the playground had a check that could never fail: an `|| 'unset'` fallback returned a truthy string. I found it by reading the details of every check, replaced it with exact values, and merged it into check 7. (4) Round one of mutation testing left twelve survivors: channel-only comparisons, a class list read only before the switch, an unasserted element count, a nested scope that was not nested, and a contrast threshold that no sample sat near. (5) One mutation of mine was malformed and crashed the page; I re-ran it correctly and it was caught. (6) I did not test persistence, the flash of the wrong theme or screen readers, so the lesson says nothing about them.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L34)* `--pad: banana` and `padding: var(--pad, 4px)`. What happens?
2. *(L35)* A semantic token `--a: var(--b)` is declared on `:root`, a dark scope overrides `--b`. What colour does an element in the dark scope get, and what is the fix?
3. *(L33)* A layered `.btn` rule sits in a later layer than an unlayered one. Which wins? What about `!important`?
4. *(L35)* Without `color-scheme: light dark` on an ancestor, does `light-dark()` follow the user's dark preference?
5. *(L55)* Which things cross a shadow root from outside?
6. *(L60)* Why does `flip-block` fail on a popover, and what fixes it?

(Answers: 1. the declaration is invalid at computed-value time, so the property becomes unset (padding 0); the fallback only covers a missing variable · 2. blue (the old primitive), because `--a` was resolved on the root; declare the semantic token on the root and on every theme scope so it is re-resolved · 3. the unlayered one; with `!important` the order reverses and the layered one wins · 4. no; the page must opt in with `color-scheme: light dark` · 5. inherited properties, custom properties and `::part()`; selectors do not · 6. the popover's computed `top` is 0, which over-constrains the flipped `bottom`; set `inset: auto`)

---

## 1. Learning objectives

By the end you can:

- Design a component API out of custom properties: a public hook with a semantic default, and private variables that hold the resolved values.
- Predict and prevent the leak of a variant's variable into nested components of the same kind, and say what each fix costs.
- Order a token and theme stack with `@layer`, and explain why tokens declared outside every layer defeat a layered theme override.
- Build a variant by size matrix, derived states and automatic text colours from a handful of tokens, and say which recipes give different colours.
- Switch a theme with one attribute, nest themed islands, animate the switch with registered tokens, and test a palette against a contrast contract.
- Choose between style queries, `if()`, `@function` and plain attribute selectors, and state what is known about their support.

---

## 2. Context and motivation

Lesson 35 gave the mechanics: registered properties, `light-dark()`, the stale-token pitfall. Lessons 56 and 57 showed how other tools express tokens. This lesson is the **system view**: what a team ships as its theme and its component primitives. A button, a card or a field in a design system is mostly a contract about which variables a consumer may set, what the defaults are, in which layer each rule lives, and what the component does when the theme changes.

The risks are quiet. A variant that "works" in isolation leaks into a nested instance. A high-contrast override that "works" in the stylesheet never wins. A theme switch that "works" on the page flashes the wrong theme on load (not measured here). I measured the first two and the pieces that make a switch cheap; for the rest I say what is unknown.

---

## 3. Conceptual explanation (mental model)

Three questions decide a theming system:

1. **Where does a value come from?** Primitive tokens (raw values), semantic tokens (roles), component hooks (public variables), private variables (resolved inside the component).
2. **Who wins when two sources disagree?** Layers first, then specificity and order; custom properties go through the same cascade as any property.
3. **Where is a value resolved?** Unregistered variables are text resolved where they are used; a semantic token is resolved where it is declared (L35).

```
 tokens layer      primitives + semantics      :root, [data-theme]      (re-resolved per theme scope)
      │
 base layer        element defaults, color-scheme
      │
 components layer  .btn { --_bg: var(--btn-bg, var(--color-accent)); background: var(--_bg) }
      │                                    ▲ public hook         ▲ semantic default
 theme layer       [data-theme=dark], @media (prefers-contrast: more)   (later layer beats earlier ones)
      │
 unlayered         the consumer's own rules (beat every layer)
```

| Question | Mechanism | Measured in |
|---|---|---|
| Consumer changes one component | public hook, `--btn-bg` on an ancestor or the element | check 2 |
| Consumer changes the brand | semantic token, `--color-accent` on a scope | check 2 |
| A variant must not leak | private variable declared on every instance | check 3 |
| A theme must beat component defaults | later layer | checks 4, 5 |
| A state must follow the token | `color-mix()` or relative colour | check 7 |
| A theme switch must reach everything | one attribute, tokens re-resolved per scope | checks 9, 10 |

---

## 4. Technical explanation

### 4.1 A component API through custom properties (check 2)

```css
:root { --color-accent: rgb(10, 20, 30); }                  /* semantic token */
.btn  { background: var(--btn-bg, var(--color-accent)); }   /* public hook, then the token */
```

| Setup | Background of the button |
|---|---|
| nothing set | the token, `rgb(10, 20, 30)` |
| `--btn-bg: rgb(200, 0, 0)` on an ancestor | **red**: the hook wins |
| `--color-accent: rgb(0, 100, 0)` on an ancestor | **green**: the whole brand changed |
| both on ancestors (the token changed too) | **red**: the public hook still wins over a changed token |

So the hook is for "this component, here" and the token is for "everything". The computed value of `--color-accent` in the last case was `rgb(0,100,0)` (read to prove the token had changed). Nothing in CSS makes a variable "public" or "private": the underscore in `--_bg` is a convention (Engineering judgment).

### 4.2 The variant leak and three fixes (check 3)

A base rule that **reads** the public hook with a default, and a variant that **declares** it:

```css
.c { padding: var(--card-pad, 16px); }
.c[data-size="lg"] { --card-pad: 24px; }       /* inherited by every descendant */
```

A `.c` nested inside a large `.c` inherits `--card-pad: 24px` and is large too. Measured, with the nested instance in the second column:

| Pattern | Large card | Nested card (no size) | Wrapper sets `--card-pad: 4px` (or `--rp`) on an ancestor |
|---|---|---|---|
| public hook declared by the variant (above) | 24px | **24px (leak)** | 4px |
| private variable re-derived on every instance: `.p { --_pad: var(--card-pad, 16px); padding: var(--_pad) } .p[data-size=lg] { --_pad: 24px }` | 24px | **16px** | **4px** |
| registered, `inherits: false`: `@property --rp { syntax: '<length>'; inherits: false; initial-value: 16px }` | 24px | **16px** | **16px (the wrapper cannot reach it)** |

The private pattern works because every `.p` re-declares `--_pad` from the hook, so the value inherited from a parent card is overwritten on the child before it is used; the variant overrides that declaration only on its own element. The registered non-inheriting property stops the leak, but also stops a consumer setting it on an ancestor, which is the point of a hook (the wrapper's value of `--rp` was irrelevant: changing it to 5px changed nothing). Pick by whether consumers need ancestor-level overrides (Engineering judgment).

### 4.3 Layers decide theme precedence (checks 4, 5; outside the page)

Layer rules (L33) applied to a theme stack:

| Case | Result |
|---|---|
| `@layer components { #a.btn { color: red } }`, `@layer theme { .btn { color: blue } }`, theme declared later | **blue**: the later layer beats an id selector in the earlier one |
| an unlayered `.btn.x { color: orange }` | **orange**: unlayered beats every layer |
| `@layer a, b;` first, then `b` red and `a` blue | **red**: the up-front statement fixes the order |
| the same blocks with no statement (`b` first, then `a`) | **blue**: first mention sets the order |
| `:root { --accent: red }` outside layers, `@layer theme { :root { --accent: blue } }` | **red**: the unlayered token wins; the theme override is dead |
| tokens in `@layer tokens`, theme in a later `@layer theme` | **blue**: as intended |

Outside the page, the same trap with a media query (`prefers-contrast: more` emulated by the test runner): with tokens **outside** any layer the override in `@layer theme` did nothing (accent `rgb(6, 69, 173)` both times); with the tokens moved into `@layer tokens` declared before `theme`, the override applied (`rgb(0, 0, 122)` in light, `rgb(198, 218, 252)` in dark with contrast more). The rule: **put the tokens in a layer too**, earlier than the layer that overrides them.

### 4.4 Variants and sizes from private tokens (check 6)

```css
.btn { --_bg: var(--btn-bg, var(--color-accent)); --_pad: var(--btn-pad, 8px);
       background: var(--_bg); padding: var(--_pad); }
.btn[data-variant="danger"] { --_bg: rgb(200, 0, 0); }
.btn[data-variant="ghost"]  { --_bg: transparent; }
.btn[data-size="sm"] { --_pad: 4px; }
.btn[data-size="lg"] { --_pad: 16px; }
```

Three variants times three sizes gave all nine expected buttons (backgrounds `rgb(10, 20, 30)`, `rgb(200, 0, 0)` and transparent; padding 8, 4 and 16px) from **five** rules, because variants and sizes only set private tokens and the property declarations are written once. Compare one class per combination (L56 compared several ways of writing one button), and note the cost: a variant that overrides `--_bg` also ignores the public `--btn-bg` hook on that element (by construction; a consumer who wants both must pass the hook inside the variant: `--_bg: var(--btn-bg, red)`, which I did not test).

### 4.5 Derived states and automatic text colour (checks 7, 8)

```css
:root { --bg: #3366cc; }
.a { background: color-mix(in oklab, var(--bg), black 12%); }
.b { background: oklch(from var(--bg) calc(l - 0.08) c h); }
```

| Element | Computed colour (RGB, via canvas) |
|---|---|
| token `#3366cc` | 51, 102, 204 |
| `color-mix(in oklab, token, black 12%)` | **41, 85, 172** |
| relative colour, lightness minus 0.08 | **28, 77, 177** (a different colour) |
| mix in a scope where the token is `#cc3333` | 172, 41, 41 (follows the token) |

Both recipes are "darker" and both follow the token, but they are not interchangeable: pick one recipe and apply it everywhere (Engineering judgment). Computed values of these functions serialise as `oklab(…)` or `oklch(…)`, so tests convert through a canvas (check 7).

`contrast-color()` (check 8): over fifteen greys from 0 to 255 it always returned pure black or pure white; white at grey 110 (ratio 5.1), black at grey 119 (4.69), and every sampled pair met 4.5. Greys only: I did not sample other hues. The function picks between two colours, so it cannot make a pair that needs, say, a tinted text colour.

### 4.6 Switching, islands and the stale token (checks 9, 10, 11)

```css
@layer tokens { [data-theme="light"] { --surface: #fff } [data-theme="dark"] { --surface: #000 } }
@layer base   { .c { background: var(--surface) } }
```

| Test | Result |
|---|---|
| set `data-theme="dark"` on the root with 20 components | all 20 changed from `255,255,255` to `0,0,0`; their class lists were unchanged before and after |
| a nested `<div data-theme="light">` inside | stayed `255,255,255` (an island) |
| semantic `--accent: var(--blue)` declared only on `.root`, dark scope overrides `--blue` | **blue** (stale) |
| the same, declared on `.root, [data-theme]` | **red** (re-resolved) |
| `color-scheme: light dark` on the root, tokens `--fg: light-dark(17, 238)`, a `[data-theme=dark] { color-scheme: dark }` scope, a light scope nested inside it | 17 in the page, 238 in the dark scope, **17** again in the nested light scope |

So the stale-token pitfall of L35 survives in a layered system, and two designs work: re-derive semantics per scope, or write tokens with `light-dark()` and let a scope change only `color-scheme`. The second needs one line per theme but covers only the two schemes and only colours (L35).

### 4.7 Animating the switch (check 12)

`#r { transition: --surface .4s linear }` on the theme scope with `--surface` registered as `<color>`: 200 ms after the attribute changed both children read the **same intermediate value** (strictly between 0 and 255) and ended at 0. With the token unregistered, there was no transition: the children were already at the end value. One rule animates the whole subtree; the alternative is a `transition: background-color` on every component (Engineering judgment). I did not measure `prefers-reduced-motion`; a theme that animates should respect it (L36).

### 4.8 Style queries, `if()`, `@function` and typed `attr()` (checks 13, 14)

| Feature | Measured in Chrome 153 |
|---|---|
| `@container style(--tone: danger) { … }` with `.t { --tone: danger }` | styles the **child**; the element that has the property (`#a`) stayed black: a style query matches **descendants** of the container |
| `color: if(style(--v: danger): red; else: blue)` | styles the element that has `--v` itself: red with `--v: danger`, blue without |
| `@function --space(--n <number>: 2) { result: calc(var(--n) * 4px) }` | `--space(3)` is `12px`; `--space()` uses the default and is `8px` |
| `width: attr(data-w px)` with `data-w="40"` | `40px` (a typed length) |

Support is **Reported**, not measured: see 4.11. Judgment: use an attribute selector or a private variable when you need support beyond Chrome; style queries and `if()` express "this variable has this value" without a second attribute.

### 4.9 Shadow roots (check 15)

A custom property set on the host (`--accent: rgb(1,2,3)`) was read inside the shadow root; a `var(--missing, rgb(9,9,9))` fallback applied when nothing was set. This repeats L55's finding in the theming setting: hooks and tokens are the stable API across a shadow boundary; selectors are not.

### 4.10 A contrast contract (check 16)

A theme system should test its palette. The playground renders each theme, reads the computed colours of token pairs through a canvas, and computes the WCAG ratio for four pairs (text on background, muted text on background, text on accent, accent on background) in both themes:

| Palette | Result |
|---|---|
| light muted `#595959`, all other pairs as listed in the code | no failures |
| light muted `#aaaaaa` | exactly `l:muted/bg` fails |
| light muted `#777777` (ratio 4.48) | exactly `l:muted/bg` fails (just under 4.5) |

The test is itself tested: a threshold lowered to 3 let the `#777777` case pass and was caught. It checks ratios, not whether a ratio is the right criterion for your content (Engineering judgment); APCA and large-text thresholds were not used.

### 4.11 Outside the page: dark scheme, forced colours, contrast preference

Tokens: `--bg`, `--fg`, `--accent` with `light-dark()`, a button using `background: var(--accent); color: var(--bg)`, `<meta name="color-scheme" content="light dark">`.

| Emulation | Button background / text | Page background / text |
|---|---|---|
| none | `rgb(6, 69, 173)` / `rgb(255, 255, 255)` | `rgb(255, 255, 255)` / `rgb(17, 17, 17)` |
| dark scheme | `rgb(138, 180, 248)` / `rgb(17, 17, 17)` | `rgb(17, 17, 17)` / `rgb(238, 238, 238)` |
| forced colours | **`rgb(255, 255, 255)` / `rgb(0, 0, 0)`**, border `rgb(0, 0, 0)`: the tokens are ignored | `rgb(255, 255, 255)` / `rgb(0, 0, 0)` |
| forced colours, button with `forced-color-adjust: none` | `rgb(6, 69, 173)` / `rgb(255, 255, 255)`: tokens kept | |
| contrast more, tokens in layers | `rgb(0, 0, 122)` | unchanged |

In forced colours the browser replaced my token colours with its own palette, so a design that carries meaning only in colours (an accent fill with a transparent border) loses it unless the border or an outline is set. These are the emulated palette of the test runner; real operating-system themes differ (Not measured).

### 4.12 Support status (Reported)

| Feature | Status (reported) |
|---|---|
| `color-mix()` | web-features: Baseline newly available since 2023-05-09; MDN: widely available, across browsers since May 2023 |
| Relative colours | web-features: Baseline newly available since 2024-09-16, expected widely available 2027-03-16; Chrome 125 |
| Container style queries (custom properties) | Chrome 111 and Safari 18; the sources disagree on Firefox (web-features: limited availability, blocked by Firefox; Chrome's guide lists Firefox 151; caniuse listed Firefox 2 to 150 as unsupported and Firefox for Android 153 as supported); Chrome's guidance advises against relying on it for core features until Baseline |
| `if()` | web-features: limited availability, Chrome 137 (2025-05-27); MDN: not Baseline, experimental; an InfoQ report (August 2025) said exclusive to Chrome 137 and newer |
| `@function` | shipped in Chrome 139 (Chrome blog, 2025-08-05), after a delay from Chrome 136 |
| `contrast-color()` | specified in CSS Color 5 (W3C working draft); I did not look up its support |

Treat all of these as dated reports. Dates for `light-dark()` and `@property` are in L35.

### 4.13 What this lesson cannot tell you

- Other engines, real operating-system high-contrast themes, touch, assistive technology.
- Persistence of the chosen theme, the flash of the wrong theme on load, server rendering and hydration.
- The cost of switching the theme on a page with thousands of elements, and of `color-mix()` in many rules.
- Wide-gamut fallbacks, `color-gamut`, and exact equality of colours across browsers.
- Whether `contrast-color()` always meets 4.5 for coloured backgrounds (greys only, and I know no counter-example).
- Framework integration beyond L55 and L57.

### 4.14 Source classification

| Claim | Class | Basis |
|---|---|---|
| Feature support in this browser | Implementation behaviour (Chrome 153), measured | Check 1 |
| Public hook over semantic token; precedence | Standard (cascade, `var()`), measured | Check 2 |
| Variant variable leaks into nested instances; private variable and registered non-inheriting property stop it | Standard, measured | Check 3 |
| Later layer beats earlier; unlayered beats layers; first mention sets order; unlayered tokens beat layered theme | Standard (cascade layers), measured | Checks 4, 5; section 4.3 |
| Variant matrix from five rules | Standard, measured | Check 6 |
| `color-mix` and relative-colour values | Standard algorithm, Chrome 153 values measured | Check 7 |
| `contrast-color()` picks black or white; ratios on greys | Implementation behaviour (Chrome 153), measured | Check 8 |
| One attribute re-themes; islands; stale token; `light-dark()` scopes | Standard, measured | Checks 9 to 11 |
| Registered token transition animates the subtree; unregistered does not | Standard, measured | Check 12 |
| Style query matches descendants only; `if()` styles its own element | Standard (drafts) / Chrome 153, measured | Check 13 |
| `@function` and typed `attr()` results | Implementation behaviour (Chrome 153), measured | Check 14 |
| Custom properties cross shadow roots | Standard, measured | Check 15 |
| Contract test and its edge case | Measurement of my own test code | Check 16 |
| Dark, forced colours and contrast emulation | Implementation behaviour (Chrome 153), emulated | Section 4.11 |
| Support dates and status | Reported | Section 4.12 |
| Token tiers, naming (`--_`), layer stack order, preferring private variables | **Engineering judgment** | |
| Persistence, flash on load, performance, screen readers, other engines | **Not measured** | Section 4.13 |

---

## 5. Syntax and examples

```css
@layer reset, tokens, base, components, theme;

@layer tokens {
  :root { color-scheme: light dark;
          --blue-600: #0645ad; --blue-300: #8ab4f8; }                 /* primitives */
  :root, [data-theme] {                                               /* semantics, re-resolved per scope */
    --color-bg:     light-dark(#fff, #111);
    --color-fg:     light-dark(#111, #eee);
    --color-accent: light-dark(var(--blue-600), var(--blue-300));
  }
  [data-theme="light"] { color-scheme: light; }
  [data-theme="dark"]  { color-scheme: dark; }
}

@layer components {
  .btn {
    --_bg:  var(--btn-bg,  var(--color-accent));      /* hook, then token */
    --_pad: var(--btn-pad, 8px);
    background: var(--_bg); color: var(--color-bg); padding: var(--_pad);
    border: 1px solid transparent;
  }
  .btn[data-variant="danger"] { --_bg: rgb(200 0 0); }
  .btn[data-size="lg"]        { --_pad: 16px; }
  .btn:hover { background: color-mix(in oklab, var(--_bg), black 12%); }
  @media (forced-colors: active) { .btn { border-color: ButtonText; } }
}

@layer theme {
  @media (prefers-contrast: more) {
    :root { --color-accent: light-dark(#00007a, #c6dafc); }
  }
}
```

```html
<body data-theme="dark">
  <button class="btn" data-variant="danger">Delete</button>
  <section data-theme="light"><button class="btn">Island</button></section>
</body>
```

Notes: the semantic tokens sit on `:root, [data-theme]` so an island re-resolves them (4.6); the contrast override is in a later layer than the tokens (4.3); the forced-colours rule keeps a visible border (4.11; the rule as written here was not run, only the browser's replacement of colours was measured). Whether `light-dark()` with a `var()` argument behaves like the literal form was **not measured** here; L35 measured literals, and the playground uses literals.

---

## 6. Step-by-step behaviour: "my high-contrast override is ignored"

1. The stylesheet declares `:root { --accent: … }` with no layer, and later `@layer theme { @media (prefers-contrast: more) { :root { --accent: … } } }`.
2. The media query matches, so the layered rule is a valid candidate for `--accent` on the root.
3. Both declarations are normal (not `!important`); the cascade compares layers before specificity and order.
4. An unlayered declaration beats every layered one, so the token declared outside layers wins; the override is dead (check 5, 4.3).
5. Devtools shows the layered rule crossed out in the cascade list; no error is reported.
6. Put the tokens in `@layer tokens`, declare it before `theme`, and the later layer wins (checks 4, 5).
7. Test it with emulation: `contrast: 'more'` in the test runner, or the devtools rendering panel.

---

## 7. Visual demonstration: the playground and the outside-the-page probes

### 7.1 Playground

Save as `play.html` and open it in Chrome. Each check builds its scene in an iframe (or a shadow root), reads computed styles through canvas conversion where colours are `oklab()` or `oklch()`, and prints PASS or FAIL. Check 1 lists the features your browser lacks. The page ends with `16 / 16` in Chrome 153.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L61 Theming systems and UI primitives playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: component APIs through custom properties (public override over semantic token), how a variant token leaks into nested components and three ways to stop it, cascade layers for theme precedence (and the unlayered-token trap), variant and size matrices from a few rules, derived states with <code>color-mix()</code> and relative colour, <code>contrast-color()</code>, theme switching by one attribute, <code>light-dark()</code> islands, animated theme changes with registered tokens, style queries against <code>if()</code>, custom functions, shadow DOM, and a contrast contract test that is itself tested. Forced colours, dark mode and contrast preferences were measured outside the page.</p>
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
  const fr = async (html, css = '', w = 800, h = 600) => {
    const f = document.createElement('iframe'); f.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;border:0`;
    f.srcdoc = `<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;font:16px/1.25 Arial}${css}</style>${html}`;
    document.body.append(f); await new Promise((r) => (f.onload = r)); await frames(2);
    const d = f.contentDocument, w2 = f.contentWindow; const rnd = (n) => Math.round(n * 10) / 10;
    return { d, w: w2, $: (s) => d.querySelector(s), r: (s) => { const b = d.querySelector(s).getBoundingClientRect(); return { x: rnd(b.x), y: rnd(b.y), w: rnd(b.width), h: rnd(b.height) }; }, cs: (s, p) => w2.getComputedStyle(d.querySelector(s))[p], done: () => f.remove() };
  };
  const S = (s) => CSS.supports('selector(' + s + ')');
  const shown = (f, s) => f.$(s).matches(':popover-open');


  // ================= checks =================
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const px = (f, s, p = 'paddingTop') => f.cs(s, p);
  const bg = (f, s) => rgb(f.cs(s, 'backgroundColor'));
  (async () => {
    // ---- 1 support ----
    const sup = { colorMix: CSS.supports('color', 'color-mix(in oklab, red, blue)'), relative: CSS.supports('color', 'oklch(from red calc(l - .1) c h)'), lightDark: CSS.supports('color', 'light-dark(red, blue)'), contrast: CSS.supports('color', 'contrast-color(red)'), ifFn: CSS.supports('width', 'if(style(--x: 1): 1px; else: 2px)'), fnRule: 'CSSFunctionRule' in window, attrTyped: CSS.supports('width', 'attr(data-w px)'), layer: 'CSSLayerBlockRule' in window, property: 'CSSPropertyRule' in window };
    check('this browser supports every feature used below (Chrome 153 does; a failure here in another browser tells you which feature is missing)', Object.values(sup).every(Boolean), Object.keys(sup).filter((k) => !sup[k]));

    // ---- 2 component API: public override over semantic token ----
    {
      const f = await fr('<button class=btn id=a>a</button><div class=x><button class=btn id=b>b</button></div><div class=t><button class=btn id=c>c</button></div><div class=t><div class=x><button class=btn id=d>d</button></div></div>',
        ':root{--color-accent:rgb(10,20,30)} .btn{background:var(--btn-bg,var(--color-accent))} .x{--btn-bg:rgb(200,0,0)} .t{--color-accent:rgb(0,100,0)}');
      const r = ['a', 'b', 'c', 'd'].map((i) => bg(f, '#' + i));
      const tokD = f.w.getComputedStyle(f.$('#d')).getPropertyValue('--color-accent');
      check('a button reads its own public property first, then the semantic token: default token, scoped public override, scoped token change, and the public override still wins over a changed token', eq(r, [[10, 20, 30], [200, 0, 0], [0, 100, 0], [200, 0, 0]]) && tokD === 'rgb(0,100,0)', { r, tokD });
      f.done();
    }

    // ---- 3 variant token leak ----
    {
      const css = `.c{padding:var(--card-pad,16px)} .c[data-size=lg]{--card-pad:24px}
        .p{--_pad:var(--card-pad,16px);padding:var(--_pad)} .p[data-size=lg]{--_pad:24px}
        @property --rp{syntax:'<length>';inherits:false;initial-value:16px}
        .r{padding:var(--rp)} .r[data-size=lg]{--rp:24px}
        .wrap{--card-pad:4px;--rp:4px}`;
      const f = await fr(`<div class=c id=a data-size=lg><div class=c id=b>n</div></div>
        <div class=p id=c data-size=lg><div class=p id=d>n</div></div>
        <div class=r id=e data-size=lg><div class=r id=f>n</div></div>
        <div class=wrap><div class=c id=g>x</div><div class=p id=h>x</div><div class=r id=i>x</div></div>`, css);
      const r = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((i) => px(f, '#' + i));
      check('a variant that sets the public property leaks into the nested component (24px); a private variable re-derived on each element does not (16px); a registered non-inheriting property does not leak but also ignores a wrapper-level override (stays 16px); the private pattern still takes the wrapper override (4px)',
        eq(r, ['24px', '24px', '24px', '16px', '24px', '16px', '4px', '4px', '16px']), r);
      f.done();
    }

    // ---- 4 layers beat specificity ----
    {
      const f = await fr('<button class=btn id=a>a</button><button class="btn x" id=b>b</button>',
        '@layer tokens,components,theme;@layer components{#a.btn{color:red} .btn{color:green}} @layer theme{.btn{color:blue}} .btn.x{color:orange}');
      const r = [f.cs('#a', 'color'), f.cs('#b', 'color')];
      check('a later layer beats an earlier one even against an id selector, and an unlayered rule beats every layer', eq(r, ['rgb(0, 0, 255)', 'rgb(255, 165, 0)']), r);
      f.done();
    }

    // ---- 5 layer order and the unlayered token trap ----
    {
      const a = await fr('<div class=a id=a>x</div>', '@layer a,b;@layer b{.a{color:red}} @layer a{.a{color:blue}}');
      const b = await fr('<div class=a id=a>x</div>', '@layer b{.a{color:red}} @layer a{.a{color:blue}}');
      const t = await fr('<b id=a>x</b>', ':root{--accent:red} @layer theme{:root{--accent:blue}} b{color:var(--accent)}');
      const t2 = await fr('<b id=a>x</b>', '@layer tokens,theme;@layer tokens{:root{--accent:red}} @layer theme{:root{--accent:blue}} b{color:var(--accent)}');
      const r = [a.cs('#a', 'color'), b.cs('#a', 'color'), t.cs('#a', 'color'), t2.cs('#a', 'color')];
      check('layer order is set by the first mention (an up-front statement reverses the winner), and tokens declared outside any layer defeat a layered theme override', eq(r, ['rgb(255, 0, 0)', 'rgb(0, 0, 255)', 'rgb(255, 0, 0)', 'rgb(0, 0, 255)']), r);
      a.done(); b.done(); t.done(); t2.done();
    }

    // ---- 6 variant matrix ----
    {
      const css = ':root{--color-accent:rgb(10,20,30)} .btn{--_bg:var(--btn-bg,var(--color-accent));--_pad:var(--btn-pad,8px);background:var(--_bg);padding:var(--_pad)} .btn[data-variant=danger]{--_bg:rgb(200,0,0)} .btn[data-variant=ghost]{--_bg:transparent} .btn[data-size=sm]{--_pad:4px} .btn[data-size=lg]{--_pad:16px}';
      const combos = []; for (const v of ['default', 'danger', 'ghost']) for (const s of ['md', 'sm', 'lg']) combos.push([v, s]);
      const f = await fr(combos.map(([v, s], i) => `<button class=btn id=b${i}${v === 'default' ? '' : ' data-variant=' + v}${s === 'md' ? '' : ' data-size=' + s}>x</button>`).join(''), css);
      const got = combos.map((_, i) => [f.cs('#b' + i, 'backgroundColor'), px(f, '#b' + i)]);
      const want = []; for (const v of ['rgb(10, 20, 30)', 'rgb(200, 0, 0)', 'rgba(0, 0, 0, 0)']) for (const p of ['8px', '4px', '16px']) want.push([v, p]);
      const rules = [...f.d.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r.selectorText && r.selectorText.includes('.btn')).length;
      check('three variants times three sizes give nine correct buttons from five rules (variants and sizes only set private tokens)', eq(got, want) && rules === 5, { rules, got });
      f.done();
    }

    // ---- 7 derived states ----
    {
      const css = ':root{--bg:#3366cc} #a{background:color-mix(in oklab,var(--bg),black 12%)} #b{background:oklch(from var(--bg) calc(l - .08) c h)} #c{background:var(--bg)} #d{--bg:#cc3333;background:color-mix(in oklab,var(--bg),black 12%)}';
      const f = await fr('<i id=a></i><i id=b></i><i id=c></i><i id=d></i>', css);
      const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((i) => bg(f, '#' + i));
      check('a hover derived with color-mix (12 percent black in oklab) is rgb 41,85,172 against the token 51,102,204, follows a scope that changes the token (172,41,41 for a red one), and the relative-colour recipe (lightness minus 0.08) gives a different colour, 28,77,177', lum(a) < lum(c) && eq([a, b, c, d], [[41, 85, 172], [28, 77, 177], [51, 102, 204], [172, 41, 41]]) && lum(b) < lum(c), { mix: a, relative: b, base: c, otherToken: d });
      f.done();
    }

    // ---- 8 contrast-color ----
    {
      const gs = [0, 40, 80, 100, 110, 119, 120, 127, 128, 136, 150, 170, 200, 230, 255];
      const f = await fr(gs.map((g, i) => `<div id=g${i} style="background:rgb(${g},${g},${g});color:contrast-color(rgb(${g},${g},${g}))">x</div>`).join(''));
      const rows = gs.map((g, i) => { const fg = rgb(f.cs('#g' + i, 'color')); return { g, fg: fg[0], r: +ratio([g, g, g], fg).toFixed(2) }; });
      const ok = rows.every((x) => (x.fg === 0 || x.fg === 255) && x.r >= 4.5) && rows.find((x) => x.g === 110).fg === 255 && rows.find((x) => x.g === 119).fg === 0;
      check('contrast-color picks only black or white, white at grey 110 and black at grey 119, and meets 4.5 on all fifteen greys sampled', ok, rows.map((x) => `${x.g}:${x.fg}:${x.r}`));
      f.done();
    }

    // ---- 9 theme switch by one attribute ----
    {
      const css = '@layer tokens,base;@layer tokens{[data-theme=light]{--surface:rgb(255,255,255)} [data-theme=dark]{--surface:rgb(0,0,0)}} @layer base{.c{background:var(--surface)}}';
      const comps = Array.from({ length: 20 }, (_, i) => `<i class=c id=c${i}></i>`).join('');
      const f = await fr(`<div id=r data-theme=light>${comps}<div data-theme=light id=island><i class=c id=in></i></div></div>`, css);
      const before = Array.from({ length: 20 }, (_, i) => bg(f, '#c' + i).join());
      const classes = Array.from({ length: 20 }, (_, i) => f.$('#c' + i).className).join('');
      f.$('#r').dataset.theme = 'dark'; await frames(2);
      const after = Array.from({ length: 20 }, (_, i) => bg(f, '#c' + i).join());
      const classesAfter = Array.from({ length: 20 }, (_, i) => f.$('#c' + i).className).join('');
      const island = bg(f, '#in').join();
      check('one attribute on the root re-themes twenty components without touching their classes, while a nested island with its own theme attribute keeps light', before.length === 20 && after.length === 20 && before.every((x) => x === '255,255,255') && after.every((x) => x === '0,0,0') && island === '255,255,255' && classes === 'c'.repeat(20) && classes === classesAfter, { before: before[0], after: after[0], island });
      const s = await fr('<div class=root><div data-theme=dark><b id=b>x</b></div></div>', '.root{--blue:blue;--accent:var(--blue)} [data-theme=dark]{--blue:red} b{color:var(--accent)}');
      const s2 = await fr('<div class=root><div data-theme=dark><b id=b>x</b></div></div>', '.root,[data-theme]{--accent:var(--blue)} .root{--blue:blue} [data-theme=dark]{--blue:red} b{color:var(--accent)}');
      const rr = [s.cs('#b', 'color'), s2.cs('#b', 'color')];
      check('the stale-token pitfall of Lesson 35 persists in a theme system: a semantic token declared only on the root keeps the old primitive; declaring it on the root and on every theme scope re-resolves it', eq(rr, ['rgb(0, 0, 255)', 'rgb(255, 0, 0)']), rr);
      f.done(); s.done(); s2.done();
    }

    // ---- 10 light-dark islands ----
    {
      const css = ':root{color-scheme:light dark;--fg:light-dark(rgb(17,17,17),rgb(238,238,238))} [data-theme=dark]{color-scheme:dark} [data-theme=light]{color-scheme:light} b{color:var(--fg)}';
      const f = await fr('<b id=a>x</b><div data-theme=dark><b id=b>x</b><div data-theme=light><b id=c>x</b></div></div>', css);
      const r = ['a', 'b', 'c'].map((i) => rgb(f.cs('#' + i, 'color'))[0]);
      check('tokens written once with light-dark() flip in a scope that only sets color-scheme (17 in the light page, 238 in a dark scope, 17 again in a light scope nested inside the dark one)', eq(r, [17, 238, 17]), r);
      f.done();
    }

    // ---- 11 animated theme change ----
    {
      const mk = async (reg) => {
        const f = await fr('<div id=r data-theme=light><i id=a></i><i id=b></i></div>',
          `${reg ? "@property --surface{syntax:'<color>';inherits:true;initial-value:white}" : ''}[data-theme=light]{--surface:rgb(255,255,255)} [data-theme=dark]{--surface:rgb(0,0,0)} #r{transition:--surface .4s linear} i{display:block;background:var(--surface)}`);
        f.$('#r').dataset.theme = 'dark'; await sleep(200);
        const m = [bg(f, '#a')[0], bg(f, '#b')[0]]; await sleep(500); const end = bg(f, '#a')[0]; f.done(); return { m, end };
      };
      const reg = await mk(true), unreg = await mk(false);
      check('a registered color token animates every descendant from one transition on the theme scope (mid value strictly between 0 and 255 at 200 ms), an unregistered token jumps', reg.m.every((x) => x > 20 && x < 235) && reg.m[0] === reg.m[1] && reg.end === 0 && unreg.m.every((x) => x === 0), { reg, unreg });
    }

    // ---- 12 style query against if() ----
    {
      const f = await fr('<div id=a class=t><span id=b>x</span></div><div id=c style="--v:danger">x</div><div id=d>x</div>',
        '.t{--tone:danger} @container style(--tone:danger){#a{color:red} #b{color:blue}} #c,#d{color:if(style(--v: danger): red; else: blue)}');
      const r = [f.cs('#a', 'color'), f.cs('#b', 'color'), f.cs('#c', 'color'), f.cs('#d', 'color')];
      check('a style query styles descendants of the element that has the custom property, never that element itself; if(style()) styles the element that has it', eq(r, ['rgb(0, 0, 0)', 'rgb(0, 0, 255)', 'rgb(255, 0, 0)', 'rgb(0, 0, 255)']), r);
      f.done();
    }

    // ---- 13 custom functions and typed attr ----
    {
      const f = await fr('<div id=a data-w=40>x</div><div id=b>x</div>',
        '@function --space(--n <number>: 2){result:calc(var(--n) * 4px)} #a{padding:--space(3);width:attr(data-w px)} #b{padding:--space()}');
      const r = [px(f, '#a'), f.cs('#a', 'width'), px(f, '#b')];
      check('a custom function returns calc(3 * 4px) = 12px and its default argument gives 8px, and attr(data-w px) is a typed length (40px)', eq(r, ['12px', '40px', '8px']), r);
      f.done();
    }

    // ---- 14 shadow DOM ----
    {
      const h = document.createElement('div'); h.style.cssText = '--accent:rgb(1,2,3)'; document.body.append(h);
      const r = h.attachShadow({ mode: 'open' }); r.innerHTML = '<style>b{color:var(--accent)} i{color:var(--missing,rgb(9,9,9))}</style><b>x</b><i>y</i>';
      const got = [getComputedStyle(r.querySelector('b')).color, getComputedStyle(r.querySelector('i')).color]; h.remove();
      check('custom properties set on the host cross the shadow boundary, and the component fallback applies when the page sets nothing', eq(got, ['rgb(1, 2, 3)', 'rgb(9, 9, 9)']), got);
    }

    // ---- 15 contract test, and the test is tested ----
    {
      const css = (muted) => `[data-theme=light]{--bg:#fff;--fg:#111;--muted:${muted};--accent:#0645ad;--on:#fff} [data-theme=dark]{--bg:#111;--fg:#eee;--muted:#a0a0a0;--accent:#8ab4f8;--on:#111}`;
      const pairs = [['fg', 'bg'], ['muted', 'bg'], ['on', 'accent'], ['accent', 'bg']];
      const contract = async (muted) => {
        const f = await fr('<div data-theme=light id=l></div><div data-theme=dark id=d></div>', css(muted)); const bad = [];
        for (const t of ['l', 'd']) for (const [a, b] of pairs) {
          const col = (v) => { const e = f.d.createElement('i'); e.style.background = `var(--${v})`; f.$('#' + t).append(e); const c = rgb(getComputedStyle(e).backgroundColor); e.remove(); return c; };
          if (ratio(col(a), col(b)) < 4.5) bad.push(`${t}:${a}/${b}`);
        }
        f.done(); return bad;
      };
      const good = await contract('#595959'), weak = await contract('#aaaaaa'), edge = await contract('#777777');
      check('the contract test passes a palette whose eight pairs all reach 4.5, and reports exactly the pair of a weakened token (light muted on background), including the edge case grey 119 (ratio 4.48, just under 4.5)', eq(good, []) && eq(weak, ['l:muted/bg']) && eq(edge, ['l:muted/bg']), { good, weak, edge });
    }

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })();
</script>
```

### 7.2 Outside the page

Emulated `prefers-color-scheme: dark`, forced colours and `prefers-contrast: more` with Playwright; the numbers are in 4.3 and 4.11. The page used there is the token, button and layer example of section 5 reduced to a few rules (first without layers, then with).

### 7.3 Mutation results

60 mutations, 56 caught. The four equivalent survivors:

- Swapping the nesting order of the token scope and the hook scope in check 2 (both orders give the same computed result; a separate mutation that removes the token scope is caught).
- Changing the wrapper's `--rp` value in check 3 (a non-inheriting property ignores it by design).
- Setting the page `color-scheme` to light only in check 11 (the in-page checks never run under a dark operating-system preference; section 4.11 covers it).
- Deleting the `#a` rule inside the style query of check 13 (a missing rule and a non-matching rule look the same).

---

## 8. Real-world applications

- **Design-system buttons, cards and fields:** public hooks with semantic defaults, private resolved variables, variants as data attributes.
- **Multi-brand products:** a brand attribute re-declares semantic tokens in the theme layer; components do not change.
- **Embedded widgets and web components:** hooks and tokens are the stable API across the shadow boundary (L55).
- **Dark mode and high contrast:** `light-dark()` plus a scope that sets `color-scheme`, with a contrast override in a late layer.
- **Framework apps (Angular, React, Next.js):** put design-system CSS in layers and keep application CSS unlayered or in a later layer so it wins without `!important` (L33, L55, L57).
- **Design-token pipelines:** generate the `tokens` layer from a token file; keep components hand-written.

---

## 9. Alternatives and trade-offs

| Choice | Gain | Cost |
|---|---|---|
| Public hook plus private variable | no leak; consumer overrides from ancestors | convention only; two variables per property |
| Registered `inherits: false` | leak impossible | ancestors cannot set it; needs `@property` |
| Variant classes setting properties | simple, works everywhere | one rule per combination (L56) |
| Data-attribute variants setting private tokens | few rules | an extra indirection to read |
| `color-mix()` derived states | one token drives states | recipes differ; colour space matters |
| Per-state tokens | exact control | more tokens to maintain and test |
| `light-dark()` tokens | one declaration per token | two schemes, colours only |
| Attribute themes re-declaring tokens | any number of themes | more code, stale-token care |
| Style queries or `if()` | variable-driven conditions | limited support (Reported) |
| JavaScript theming (CSS-in-JS runtime) | dynamic values | runtime cost (L56) |

Engineering judgment for which row fits your support policy.

---

## 10. Common mistakes and misconceptions

1. **A variant declares the public variable.** Nested instances inherit it (check 3).
2. **Tokens outside any layer.** They beat every layered theme override (check 5).
3. **Overriding only primitives in a theme.** The root's semantic tokens stay stale (check 10).
4. **Expecting a style query to style its own container.** It styles descendants (check 13).
5. **Assuming derived colours are interchangeable.** The mix and relative recipes gave different colours (check 7).
6. **Trusting `contrast-color()` beyond what you sampled.** Check your palette with a contract test (checks 8, 16).
7. **Animating a theme with an unregistered token.** It jumps (check 12).
8. **Tokens that carry meaning only in colour.** Forced colours ignore them (4.11).
9. **Assuming `[data-theme=dark]` alone makes `light-dark()` flip.** The scope must set `color-scheme` (check 11).
10. **Treating the underscore as privacy.** It is a convention; any consumer can read or set `--_bg`.

---

## 11. Debugging techniques

- **Why did my override lose?** In devtools, read the cascade list for the property; a crossed-out layered rule under an unlayered one is the layer rule.
- **Which value did the variable resolve to?** `getComputedStyle(el).getPropertyValue('--x')`; compare on the element and on its parent.
- **Is a variable leaking?** Read it on the nested instance; if it equals the parent's variant value, the base reads and the variant declares.
- **Is my colour in a different space?** Computed `color-mix()` results print as `oklab(…)`; convert through a canvas to compare RGB.
- **Does the theme survive forced colours?** Emulate `forced-colors: active` and look for borders and focus rings.
- **Does the dark scheme apply?** Emulate `prefers-color-scheme: dark`, and check `color-scheme` on the scope.
- **Is my palette accessible?** Run a contract test over token pairs per theme.

---

## 12. Best practices

- Declare tokens in a layer that precedes the layers that override them.
- Re-declare semantic tokens on `:root, [data-theme]` (or use `light-dark()` and set only `color-scheme` per scope).
- Components read hooks and tokens, never raw primitives.
- Resolve hooks into private variables on every instance; variants override the private variable.
- Pick one derived-state recipe and use it for every component.
- Keep a visible border or outline in forced colours.
- Test token pairs for contrast in every theme, and test the test with a deliberately weak token.
- Feature-detect new functions (`if()`, `@function`) and keep an attribute-selector fallback (L53).
- Respect `prefers-reduced-motion` when animating a theme change.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in the playground or outside the page.

**E1.** `.btn { background: var(--btn-bg, var(--color-accent)) }`, `--color-accent` changed on an ancestor and `--btn-bg` set on a nearer ancestor. Which colour?
<details markdown="1"><summary>Answer</summary>The hook's (check 2).</details>

**E2.** `.c { padding: var(--card-pad, 16px) } .c[data-size=lg] { --card-pad: 24px }`. A plain `.c` inside a large one: padding?
<details markdown="1"><summary>Answer</summary>24px, it inherits the variant's value (check 3).</details>

**E3.** Fix E2 without `@property`.
<details markdown="1"><summary>Answer</summary>`.c { --_pad: var(--card-pad, 16px); padding: var(--_pad) } .c[data-size=lg] { --_pad: 24px }` gives the nested card 16px (check 3).</details>

**E4.** Tokens in `:root` outside layers; a contrast override in `@layer theme`. Which wins?
<details markdown="1"><summary>Answer</summary>The unlayered tokens. Move the tokens into an earlier layer (check 5, section 6).</details>

**E5.** `@layer b { .a { color: red } } @layer a { .a { color: blue } }` with no statement. Colour?
<details markdown="1"><summary>Answer</summary>Blue: `b` was mentioned first, so `a` is later and wins; `@layer a, b;` first would give red (check 5).</details>

**E6.** `--accent: var(--blue)` only on `.root`; a dark scope sets `--blue: red`. Colour of text using `--accent` in the dark scope?
<details markdown="1"><summary>Answer</summary>Blue (check 10); declare it on `.root, [data-theme]`.</details>

**E7.** A style query `@container style(--tone: danger)` and `.t { --tone: danger }`. Which elements are styled?
<details markdown="1"><summary>Answer</summary>Descendants of `.t`, not `.t` itself (check 13).</details>

**E8.** Why does an unregistered `--surface` not animate with `transition: --surface .4s`?
<details markdown="1"><summary>Answer</summary>An unregistered property is text and has no interpolation; registering it as `<color>` makes it animate (check 12).</details>

**E9 (project; you run it).** Take one component of your design system or app, express its props as hooks with semantic defaults and private variables, put its tokens and theme overrides into layers, add a forced-colours rule, and write a contract test for its token pairs in each theme. List what changed in the number of rules and in the overrides consumers needed. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. What is the lookup order of a component's public hook, and what is the semantic token's role?
2. When does a variant's variable leak into a nested component, and what are three ways to prevent it?
3. What is the cost of `inherits: false` for a component hook?
4. Why must tokens live in a layer if a later layer overrides them?
5. How does `@layer a, b;` change the result of two later blocks?
6. Why does one attribute re-theme twenty components, and what keeps an island light?
7. What is the stale-token pitfall and its two fixes?
8. What do `color-mix()` and relative colours give for the same token, and why compare them in RGB?
9. What does a style query style, and what does `if()` style?
10. What does a registered colour token buy you in a theme switch?
11. What happens to token colours in forced colours, and what two things keep them?
12. Which claims here are Reported, and which are Not measured?

---

## 15. Interview preparation

1. "How do you expose a customisation API for a component?" — Public custom properties with semantic defaults, resolved into private variables, documented as the API.
2. "How do you stop a variant leaking to nested components?" — Declare the variant on a private variable re-derived per instance, or register the property with `inherits: false`.
3. "Why does my theme override not apply?" — Layer order and unlayered tokens; read the cascade list.
4. "How do you build dark mode?" — `color-scheme`, `light-dark()` tokens or per-scope semantic tokens, and a contrast media override.
5. "How do you animate a theme change?" — Register the colour tokens and transition them on the theme scope; respect reduced motion.
6. "How do you test a theme?" — Computed-colour contract tests per theme, forced-colours and dark emulation.
7. "Style queries or attributes?" — Attributes work everywhere; style queries and `if()` reduce markup but have limited support.
8. Practical: given a component with nine classes, convert it to hooks plus data-attribute variants and say how many rules remain.

---

## 16. Key takeaways

- A component API is a public hook with a semantic default; resolve it into a private variable on every instance.
- A variant that declares the variable the base only reads leaks into nested instances.
- Layers beat specificity, and unlayered rules beat layers: tokens belong in a layer too.
- One attribute re-themes a tree if semantic tokens are re-resolved per scope.
- Registered colour tokens animate a whole subtree from one transition.
- Style queries style descendants; `if()` styles the element itself; both have limited support (Reported).
- Forced colours ignore token colours; keep borders and outlines.
- Test the palette: a contrast contract per theme, and test the test.
- Not measured: other engines, persistence and flash on load, performance, assistive technology.

---

## 17. References

- Reported sources used in this lesson: [`if()` in web-features](https://web-platform-dx.github.io/web-features-explorer/features/if), [CSS `if()` on MDN](https://developer.mozilla.org/docs/Web/CSS/Reference/Values/if), [CSS conditionals with the new `if()` function (Chrome for Developers)](https://developer.chrome.com/blog/if-article), [Chrome 139 beta: custom functions](https://developer.chrome.com/blog/chrome-139-beta), [New in Chrome 139](https://developer.chrome.com/blog/new-in-chrome-139), [`color-mix()` in web-features](https://web-platform-dx.github.io/web-features-explorer/features/color-mix), [Relative colors in web-features](https://web-platform-dx.github.io/web-features-explorer/features/relative-color), [Container style queries in web-features](https://web-platform-dx.github.io/web-features-explorer/features/container-style-queries), [Style queries on Chrome for Developers](https://developer.chrome.com/docs/css-ui/style-queries), [Design token reactivity (Chrome guidance)](https://developer.chrome.com/docs/modern-web-guidance/guides/css/design-token-reactivity), [CSS Color Module Level 5 (W3C)](https://www.w3.org/tr/css-color-5/), [`color-mix()` on MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/color%5Fvalue/color-mix), [style queries for custom properties on caniuse](https://caniuse.com/mdn-css_at-rules_container_style_queries_for_custom_properties), [Chrome adds `if()` (InfoQ)](https://www.infoq.com/news/2025/08/chrome-css-if-function).
- MDN (starting points, not opened this session): [`@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [`@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/@property), [`light-dark()`](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/light-dark), [`forced-color-adjust`](https://developer.mozilla.org/en-US/docs/Web/CSS/forced-color-adjust), [`prefers-contrast`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-contrast).
- In this course: [Lesson 33](33_layers_nesting_scope.md), [Lesson 34](34_custom_properties.md), [Lesson 35](35_property_tokens_theming.md), [Lesson 36](36_transforms_transitions.md), [Lesson 45](45_a11y_visual.md), [Lesson 55](55_css_in_angular_and_libraries.md), [Lesson 56](56_ecosystem_comparison.md), [Lesson 57](57_utility_first_and_decisions.md), [Lesson 60](60_overlay_components.md).

*Say `next` for Review R08 (Module 24) (see the roadmap).*
