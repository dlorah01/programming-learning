---
layout: default
title: "Lesson 35 — `@property`, Tokens, Theming, Dark Mode"
---
# Lesson 35 — `@property`, Tokens, Theming, Dark Mode

> Module 12 — Custom properties and theming · Lesson 2 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 34 — Custom Properties](34_custom_properties.md) · Next: Review R05 *(say `next`)*

**Prerequisites:** [Lesson 34](34_custom_properties.md) (inheritance, `var()`, IACVT, resolution place), [Lesson 33](33_layers_nesting_scope.md) (layers and `@scope` for theme scopes).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getComputedStyle()`, the Web Animations API and the CSSOM. The playground in section 7 is one page with a **self-checking console script**: it passes 14/14, both with the browser's colour scheme set to light and to dark (the checks force schemes on elements, so they do not depend on the OS setting). Nine deliberate edits (an unregistered property, a flipped `inherits`, reordered duplicates, a repaired invalid rule, removed registrations, a changed scheme, an appended valid declaration and a removed scope) each make a check fail. Only Chrome was measured; support for other browsers comes from the sources cited. The system-colour values in check 10 (for example `rgb(18, 18, 18)`) are what Chrome returns, not a standard.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L34)* `--s: 2em` is declared on a 10px parent; a 20px child uses `width: var(--s)`. What width?
2. *(L34)* `--pad: banana`, `padding: var(--pad, 4px)`. What happens?
3. *(L34)* Where is `--a: var(--b)` resolved?
4. *(L33)* In which order do specificity, scope proximity and source order apply?
5. *(L04)* What does IACVT do to a non-inherited property?
6. *(L32)* What crosses a shadow-root boundary?

(Answers: 1. 40px, because unregistered `2em` stays text · 2. IACVT: padding is 0px, the fallback is not used · 3. on the element that declares it · 4. specificity, then proximity, then order · 5. it becomes `initial` · 6. inheritance, custom properties, `::part()`.)

---

## 1. Learning objectives

After this lesson you can:

1. Register a custom property with `@property` and predict its computed value, inheritance and behaviour when the value is invalid.
2. List which registrations are ignored (no initial value, relative initial value, no syntax, inside a shadow root) and what the JavaScript API does with them.
3. Animate and transition a custom property, and say why an unregistered one does not.
4. Use `color-scheme`, `prefers-color-scheme` and `light-dark()` and predict the result for nested scopes.
5. Explain what a scheme changes besides your own colours (system colours, default text colour).
6. Build a three-tier token system (primitive, semantic, component) and avoid the stale-token pitfall.
7. Choose between a media query, `light-dark()`, and a class or attribute for a theme switch.
8. Audit registrations with `propertyReport()`.

---

## 2. Context and motivation

L34 left three gaps: custom properties have no type, they cannot be animated, and a token chain behaves surprisingly across scopes. `@property` fills the first two. Theming then comes down to *who sets which variable on which element*, and dark mode adds one more input: the used colour scheme.

For Angular, React and Next.js applications, this is the whole mechanism of a design system's theme: tokens at the root, overrides on a theme element, components that only read semantic tokens. It works through emulated encapsulation and shadow roots (L32) because variables inherit.

---

## 3. Conceptual explanation (mental model)

**Mental model: registration gives a variable a type and a place to resolve; a theme is a set of values overridden on a scope; dark mode is one more scope input, the used colour scheme.**

1. **Registered = typed.** The browser parses the value when it is declared, stores the computed result (`2em` becomes `20px`), and can interpolate it.
2. **Unregistered = text**, resolved where it is used (L34).
3. **A theme is a scope**: a class, attribute or `@scope` root that overrides values. Anything that read the *overridden* variable follows; anything that was already resolved above does not (section 4.8).
4. **The colour scheme is inherited state**: `color-scheme` marks an element light or dark; `light-dark()` and the system colours read the scheme of the element that uses them.

---

## 4. Technical explanation

### 4.1 Registering a property

```css
@property --size {
  syntax: '<length>';       /* what is accepted */
  inherits: true;           /* whether children inherit it */
  initial-value: 0px;       /* required unless syntax is '*' */
}
```

JavaScript equivalent: `CSS.registerProperty({ name: '--size', syntax: '<length>', inherits: true, initialValue: '0px' })`.

Measured (registered properties use names from the playground):

| Case | Result |
|---|---|
| `--s: 2em` on a 10px element, child at 20px, **registered** `<length>` | width **20px**; computed `--s` is `20px` (resolved where declared) |
| the same, **unregistered** | **40px** (text resolved where used; L34) |
| `<number>` and `calc(1 + 2)` | `3` |
| `<length>` and `calc(1px + 2px)` | `3px` |
| `<color>` and `red` | `rgb(255, 0, 0)` (unregistered stays `red`) |
| `<length>` and `10%` | invalid, so `0px` (the initial value) |
| `<length>+` and `1px 2px 3px` | accepted as written |
| `<length> \| auto` and `5px` | accepted |

### 4.2 Invalid values, inheritance and initial values

| Case | Result |
|---|---|
| `inherits: true`, parent `--n: 3`, child `--n: banana` | **3**: the invalid value behaves like `unset`, so the child inherits the parent's value |
| `inherits: false`, parent `--n: 3`, child `--n: banana` | **7** (the initial value) |
| `inherits: false`, parent `--n: 3`, child declares nothing | **7**: the parent's value is not passed on |
| `inherits: true`, parent `--n: 3`, child declares nothing | 3 |
| unregistered, parent `--n: 3`, child declares nothing | 3 |
| registered `--n: var(--m)` where `--m: banana` | the initial value (7) |

Compare with L34: an unregistered variable stores `banana` happily and the failure appears later, where it is used. A registered one fails **at declaration**, so the bad value never travels down the tree.

### 4.3 Which registrations are ignored

All measured by trying to set `banana` on the property afterwards; an ignored rule leaves the property unregistered, so `banana` is stored as text:

| Rule | Result |
|---|---|
| `syntax: '<length>'`, no `initial-value` | **ignored** |
| `syntax: '<length>'`, `initial-value: 2em` (relative) | **ignored** |
| no `syntax` descriptor | **ignored** |
| `@property` inside a **shadow root** `<style>` | **ignored**: registration is document-level |
| two `@property --x` rules | the **last** one wins (initial value 2 beat 1) |
| `syntax: '*'` with no `initial-value` | accepted (stores `banana`) |

`CSS.registerProperty` is stricter, with errors: a duplicate name throws `InvalidModificationError`; a missing initial value (non-universal syntax), a relative initial value (`1em`) and a name without `--` throw `SyntaxError`.

CSSOM: a valid rule is a `CSSPropertyRule` with `name`, `syntax`, `inherits`, `initialValue`; the invalid rules above were absent from `document.styleSheets[…].cssRules`, and both rules of a duplicate pair were present.

### 4.4 Animating and transitioning

Measured with the Web Animations API (0 → 10 over 1000 ms) and with a CSS transition:

| Time | Registered `<number>` | Unregistered |
|---|---|---|
| 250 ms | **2.5** | 0 |
| 400 ms | **4** | 0 |
| 500 ms | 5 | **10** (flipped at the midpoint) |

| Transition | Result |
|---|---|
| `transition: --ang 1s linear` on a registered `<angle>`, 0deg to 100deg | 1 transition; **50deg** at 500 ms |
| the same on an unregistered property | **no transition** was created |

This is how gradients are animated: register `--angle` as `<angle>`, use it in `conic-gradient(from var(--angle), …)` and animate it. I did not measure the gradient painting, only the variable's values.

### 4.5 `color-scheme`, `prefers-color-scheme`, `light-dark()`

```css
:root { color-scheme: light dark; }                /* this page can render in both */
body  { color: light-dark(#222, #eee); background: light-dark(#fff, #121212); }
```

Measured for `color: light-dark(red, blue)` (first = light, second = dark), with the browser's colour scheme set both to light and to dark:

| `color-scheme` | Browser light | Browser dark |
|---|---|---|
| not set (`normal`) | red | **red** |
| `light dark` | red | **blue** |
| `light` | red | red |
| `dark` | blue | blue |
| `only light` | red | red |
| root `light dark`, inner `.d { color-scheme: dark }` | blue | blue |
| `normal`, inner `.d { color-scheme: dark }` | blue | blue |

So without `color-scheme: light dark` on an ancestor, `light-dark()` never returns the dark value from the user's preference alone; the page must opt in. A scope can force its own scheme regardless of the user's preference.

`@media (prefers-color-scheme: dark)` matched only when the browser's scheme was dark (`matchMedia` reported `false` and `true`), independent of `color-scheme`.

What else the scheme changes (Chrome values):

| Test | Result |
|---|---|
| `color-scheme: dark`, default text colour | `rgb(255, 255, 255)` |
| `color-scheme: normal`, default text colour | `rgb(0, 0, 0)` |
| `background: Canvas` in dark / light | `rgb(18, 18, 18)` / `rgb(255, 255, 255)` |
| `color: CanvasText` in dark | `rgb(255, 255, 255)` |
| `color-scheme` is inherited | yes (`dark` on a child of a dark root) |

`light-dark(1px, 2px)` as a `width` was an **invalid declaration**: the earlier `width: 50px` stayed. In this measurement `light-dark()` accepted colours only. (MDN's page says the function also accepts two images; I did not measure that.)

### 4.6 `light-dark()` inside a custom property

`--c: light-dark(red, blue)` declared in a light scope, used by an element in a nested dark scope:

| Variable | Result |
|---|---|
| unregistered | **blue**: resolved with the scheme of the element that uses it |
| registered `<color>` | **red**: resolved where declared, in the light scope |

Same rule as `2em` in section 4.1: unregistered means "resolved where used", registered means "resolved where declared".

### 4.7 Theming approaches

| Approach | How | Notes (measured or judgment) |
|---|---|---|
| Media query | `@media (prefers-color-scheme: dark) { :root { --bg: #121212 } }` | follows the OS only; cannot be forced per scope |
| `light-dark()` | `--bg: light-dark(#fff, #121212)` + `color-scheme: light dark` | follows the OS, and a scope can force its scheme; colours only |
| Class or attribute | `[data-theme="dark"] { color-scheme: dark; --bg: … }` | explicit user choice; combine with the two above |
| `@scope` (L33) | `@scope ([data-theme=dark]) { :scope { … } }` | nearest root wins; measured in L33 |
| JS | set `data-theme` or a variable | persistence (storage) is not measured |

A common structure (judgment): `<meta name="color-scheme" content="light dark">` plus `:root { color-scheme: light dark }`, tokens defined with `light-dark()`, and `[data-theme="light"]` / `[data-theme="dark"]` that set `color-scheme` to force a scheme.

### 4.8 Token architecture and the stale-token pitfall

Three tiers (a convention, not a standard):

```css
:root       { --blue-500: #357; }                      /* primitive: a raw value */
:root       { --color-accent: var(--blue-500); }       /* semantic: a role */
.btn        { background: var(--btn-bg, var(--color-accent)); }   /* component API */
```

Measured pitfall (a theme element `.dark` inside `.root`):

| Setup | Colour of an element in `.dark` using `--a` |
|---|---|
| `.root { --b: blue; --a: var(--b) }`, `.dark { --b: red }` | **blue**: `--a` was resolved on `.root`, so it still holds blue |
| the same, but `.root, .dark { --a: var(--b) }` | **red**: `--a` is resolved again inside `.dark` |
| a registered `<color>` token overridden directly in `.dark` | red |

Rules that follow (judgment): override the **semantic** tokens in the theme scope, not only the primitives; or declare the semantic tokens on `:root, [data-theme]` so they are re-resolved wherever a theme is set; components read only semantic tokens.

### 4.9 Support status

| Feature | Status (reported) |
|---|---|
| Custom properties | Baseline Widely available since 2019-10-05 (L34) |
| `@property` / registered custom properties | Baseline Newly available since 2024-07-09 (web-features explorer) |
| `color-scheme` | Baseline Widely available since 2024-08-03 (explorer); MDN: across browsers since January 2022 |
| `prefers-color-scheme` | Baseline Widely available since 2022-07-15 (explorer) |
| `light-dark()` | Baseline Newly available since 2024-05-13 (explorer); Chrome 123 released 2024-03-19; one third-party site expects Widely available around November 2026, which I did not confirm |

Baseline's Widely-available label comes 30 months after the Newly-available date (web.dev). By that rule `light-dark()` (2024-05-13) reached it around mid-November 2026, but I did not find a page showing the updated label, so treat it as "probably Widely available now, unconfirmed"; `@property` (2024-07-09) would reach it in January 2027.

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Registered values computed where declared; invalid behaves like unset; `inherits`; initial value | Standard | measured |
| Which `@property` rules are ignored; duplicates; shadow-root registration; JS API errors | Standard | measured |
| Interpolation and transitions of registered properties; no transition when unregistered | Standard | measured |
| `light-dark()` results by `color-scheme` and browser scheme; nested scopes | Standard | measured |
| System-colour and default text-colour values | Implementation behaviour | Chrome-specific values, measured |
| `light-dark()` in a custom property: unregistered vs registered | Standard | measured |
| Stale-token pitfall and the fix | Standard | measured |
| Support dates | Reported | web-features explorer, MDN, web.dev; fetched today |
| `light-dark()` accepts images; gradient painting of an animated angle | **Not measured** | MDN statement; not tested |
| Token tiers, naming, `data-theme` structure, `<meta name=color-scheme>` recipe | **Engineering judgment** | |
| Persisting the theme, flash of wrong theme on load, performance | **Not measured** | |

---

## 5. Syntax and examples

**Typed, animatable variable**

```css
@property --angle { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
.spinner { background: conic-gradient(from var(--angle), #357, transparent); transition: --angle 1s; }
.spinner:hover { --angle: 180deg; }
```

**Dark mode with tokens and a forced override**

```css
:root { color-scheme: light dark;
  --bg: light-dark(#fff, #121212); --fg: light-dark(#222, #eee); }
[data-theme="light"] { color-scheme: light; }
[data-theme="dark"]  { color-scheme: dark; }
body { background: var(--bg); color: var(--fg); }
```

Caution (measured in section 4.6): `--bg` above is unregistered, so it resolves where it is **used**; with `[data-theme]` set on an inner element, descendants use that element's scheme. If you want the value fixed where declared, register `--bg` as `<color>`.

**Token tiers that survive a theme**

```css
:root, [data-theme] { --color-accent: var(--blue-500); }   /* re-resolved in every theme scope */
[data-theme="dark"] { --blue-500: #8ab4ff; }
```

**Registering from JavaScript**

```js
CSS.registerProperty({ name: '--size', syntax: '<length>', inherits: true, initialValue: '0px' });
```

---

## 6. Step-by-step behavior: a theme switch

For `<html data-theme="dark">` with `color-scheme: dark`, `--bg: light-dark(#fff, #121212)` on `:root` (unregistered) and `body { background: var(--bg) }`:

1. The cascade picks `--bg` and `color-scheme` for each element; `color-scheme: dark` inherits to all descendants.
2. `--bg` is stored as text (`light-dark(#fff, #121212)`), because it is unregistered.
3. For `body`, `background: var(--bg)` pastes the text; `light-dark()` is evaluated with **body's** used scheme, which is dark, so `#121212`.
4. If a descendant sets `color-scheme: light`, it evaluates the same text to `#fff`.
5. System colours and the default text colour follow the same used scheme.
6. If `--bg` were registered as `<color>`, step 3 would instead be evaluated once on `:root`.

---

## 7. Visual demonstration: the playground and the registration audit

Save as `registered-properties-playground.html` and open it. It prints PASS/FAIL per check and `14 / 14` at the end. The page itself registers seven valid properties (including a duplicate) and three invalid ones. Run `propertyReport()` in the console: it lists each `CSSPropertyRule` with name, syntax, `inherits` and initial value, plus duplicates. In my run it listed seven rules and none of the three invalid ones. Tip: switch your OS between light and dark and reload; the result must stay 14/14.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L35 registered properties and color-scheme playground</title>
<style>
  /* Registrations are global to the document, so the scenarios below (each in a shadow root) can use them. */
  @property --pg-len { syntax: '<length>'; inherits: true;  initial-value: 0px; }
  @property --pg-num { syntax: '<number>'; inherits: true;  initial-value: 7; }
  @property --pg-col { syntax: '<color>';  inherits: true;  initial-value: black; }
  @property --pg-ang { syntax: '<angle>';  inherits: false; initial-value: 0deg; }
  @property --pg-nin { syntax: '<number>'; inherits: false; initial-value: 7; }
  @property --pg-dup { syntax: '<number>'; inherits: false; initial-value: 1; }
  @property --pg-dup { syntax: '<number>'; inherits: false; initial-value: 2; }
  /* Invalid registrations: no initial-value with a non-universal syntax; a relative initial value; no syntax. */
  @property --bad-noinit { syntax: '<length>'; inherits: false; }
  @property --bad-rel    { syntax: '<length>'; inherits: false; initial-value: 2em; }
  @property --bad-nosyn  { inherits: false; initial-value: 0px; }

  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<div id="lab" style="position: absolute; left: -9999px; top: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const RED = 'rgb(255, 0, 0)', BLUE = 'rgb(0, 0, 255)', BLACK = 'rgb(0, 0, 0)';
  // Every scenario runs in its own shadow root; custom property registrations still apply (they are global).
  const run = (css, html, prop = 'color', sel = '#t') => {
    const host = document.createElement('div'); lab.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${css}</style>${html}`;
    const cs = getComputedStyle(root.querySelector(sel));
    return prop.startsWith('--') ? cs.getPropertyValue(prop) : cs[prop];
  };
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok);
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  const P = '<p id=t>x</p>', two = (inner) => `<div>${inner}</div>`;

  // 1. A registered <length> is computed where it is declared; an unregistered one stays text until used
  const a1 = run('div{font-size:10px;--pg-len:2em}p{font-size:20px;width:var(--pg-len)}', two(P), 'width');
  const a2 = run('div{font-size:10px;--u:2em}p{font-size:20px;width:var(--u)}', two(P), 'width');
  const a3 = run('div{font-size:10px;--pg-len:2em}p{font-size:20px}', two(P), '--pg-len');
  check('1 registered 2em is 20px (declaring element); unregistered 2em is 40px (using element)', a1 === '20px' && a2 === '40px' && a3 === '20px', [a1, a2, a3]);

  // 2. Invalid values on a registered property fall to initial-value, not to the parent
  const b1 = run('div{--pg-num:3}p{--pg-num:banana}', two(P), '--pg-num');
  const b5 = run('div{--pg-nin:3}p{--pg-nin:banana}', two(P), '--pg-nin');
  const b2 = run('div{--pg-nin:3}', two(P), '--pg-nin');
  const b3 = run('div{--pg-num:3}', two(P), '--pg-num');
  const b4 = run('div{--n:3}', two(P), '--n');
  check('2 an invalid value acts like unset: inherits:true takes the parent (3), inherits:false takes initial-value (7); inherits:false hides the parent value', b1 === '3' && b5 === '7' && b2 === '7' && b3 === '3' && b4 === '3', [b1, b5, b2, b3, b4]);

  // 3. The type decides what is accepted and how it is stored
  const c1 = run('p{--pg-num:calc(1 + 2)}', P, '--pg-num');
  const c2 = run('p{--pg-len:calc(1px + 2px)}', P, '--pg-len');
  const c3 = run('p{--pg-col:red}', P, '--pg-col');
  const c4 = run('p{--c:red}', P, '--c');
  const c5 = run('p{--pg-len:10%}', P, '--pg-len');
  check('3 calc() is folded, <color> becomes rgb(), unregistered stays text, 10% is not a <length>', c1 === '3' && c2 === '3px' && c3 === RED && c4 === 'red' && c5 === '0px', [c1, c2, c3, c4, c5]);

  // 4. Invalid registrations are ignored: the property stays unregistered and keeps any text
  const d1 = run('p{--bad-noinit:banana}', P, '--bad-noinit');
  const d2 = run('p{--bad-rel:banana}', P, '--bad-rel');
  const d3 = run('p{--bad-nosyn:banana}', P, '--bad-nosyn');
  const d4 = run('p{--pg-dup:banana}', P, '--pg-dup');
  const d5 = run('p{--pg-dup:5}', P, '--pg-dup');
  const d6 = run('p{--pg-dup:banana}', P, '--pg-dup');
  check('4 invalid @property rules are ignored (banana is stored); a duplicate rule: the last one wins', d1 === 'banana' && d2 === 'banana' && d3 === 'banana' && d5 === '5' && d6 === '2', [d1, d2, d3, d5, d6]);

  // 5. @property inside a shadow root is ignored
  const e1 = run("@property --in-shadow{syntax:'<number>';inherits:false;initial-value:9}p{--in-shadow:banana}", P, '--in-shadow');
  check('5 an @property rule inside a shadow root does not register anything', e1 === 'banana', [e1]);

  // 6. The JavaScript API validates the same rules
  const err = (def) => { try { CSS.registerProperty(def); return 'ok'; } catch (x) { return x.name; } };
  const g1 = err({ name: '--js-a', syntax: '<number>', inherits: false, initialValue: '1' });
  const g2 = err({ name: '--js-a', syntax: '<number>', inherits: false, initialValue: '1' });
  const g3 = err({ name: '--js-b', syntax: '<number>', inherits: false });
  const g4 = err({ name: '--js-c', syntax: '<length>', inherits: false, initialValue: '1em' });
  const g5 = err({ name: 'js-d', syntax: '*', inherits: false });
  check('6 CSS.registerProperty: first ok; duplicate InvalidModificationError; missing/relative initial and bad name SyntaxError',
    g1 === 'ok' && g2 === 'InvalidModificationError' && g3 === 'SyntaxError' && g4 === 'SyntaxError' && g5 === 'SyntaxError', [g1, g2, g3, g4, g5]);

  // 7. Animation: a registered number interpolates; an unregistered one flips at the midpoint
  const m = document.createElement('p'); lab.append(m); m.style.cssText = '--pg-nin:0;--u:0';
  const an = m.animate([{ '--pg-nin': '0', '--u': '0' }, { '--pg-nin': '10', '--u': '10' }], { duration: 1000, fill: 'both' }); an.pause();
  const cs = getComputedStyle(m), at = (ms) => { an.currentTime = ms; return [cs.getPropertyValue('--pg-nin'), cs.getPropertyValue('--u')]; };
  const h1 = at(250), h2 = at(400), h3 = at(500);
  check('7 registered number: 2.5 at 250 ms, 4 at 400 ms; unregistered: 0 until 500 ms, then 10', h1[0] === '2.5' && h1[1] === '0' && h2[0] === '4' && h2[1] === '0' && h3[0] === '5' && h3[1] === '10', [h1, h2, h3]);

  // 8. Transitions: only a registered property transitions
  const t1 = document.createElement('p'), t2 = document.createElement('p'); lab.append(t1, t2);
  t1.style.cssText = '--pg-ang:0deg;transition:--pg-ang 1s linear'; t2.style.cssText = '--u2:0deg;transition:--u2 1s linear';
  getComputedStyle(t1).getPropertyValue('--pg-ang'); getComputedStyle(t2).getPropertyValue('--u2');
  t1.style.setProperty('--pg-ang', '100deg'); t2.style.setProperty('--u2', '100deg');
  const x1 = t1.getAnimations(), x2 = t2.getAnimations(); let mid = '';
  if (x1[0]) { x1[0].pause(); x1[0].currentTime = 500; mid = getComputedStyle(t1).getPropertyValue('--pg-ang'); }
  check('8 a transition on a registered <angle> runs (50deg at 500 ms); on an unregistered property it does not', x1.length === 1 && mid === '50deg' && x2.length === 0, [x1.length, mid, x2.length]);

  // 9. color-scheme and light-dark(): the used scheme of the element that uses it
  const S = (wrap) => run('p{color:light-dark(red,blue)}', `<div style="${wrap}">${P}</div>`);
  const i1 = S(''), i2 = S('color-scheme:light'), i3 = S('color-scheme:dark'), i4 = S('color-scheme:light dark;color-scheme:dark');
  const i5 = run('.d{color-scheme:dark}p{color:light-dark(red,blue)}', '<div style="color-scheme:light"><div class=d><p id=t>x</p></div></div>');
  check('9 light-dark() picks the first colour for normal/light, the second for dark; a nested dark scope wins', i1 === RED && i2 === RED && i3 === BLUE && i4 === BLUE && i5 === BLUE, [i1 === RED, i2 === RED, i3 === BLUE, i4 === BLUE, i5 === BLUE]);

  // 10. The scheme changes the UA's system colours and default text colour (values are Chrome's)
  const j1 = run('p{background:Canvas}', `<div style="color-scheme:dark">${P}</div>`, 'backgroundColor');
  const j2 = run('p{background:Canvas}', `<div style="color-scheme:light">${P}</div>`, 'backgroundColor');
  const j3 = run('p{color:CanvasText}', `<div style="color-scheme:dark">${P}</div>`);
  check('10 Canvas is rgb(18,18,18) in dark and white in light; CanvasText is white in dark (Chrome values)', j1 === 'rgb(18, 18, 18)' && j2 === 'rgb(255, 255, 255)' && j3 === 'rgb(255, 255, 255)', [j1, j2, j3]);

  // 11. light-dark() inside a custom property: unregistered resolves where used, registered where declared
  const k1 = run('.l{color-scheme:light;--c:light-dark(red,blue)}.d{color-scheme:dark}p{color:var(--c)}', '<div class=l><div class=d><p id=t>x</p></div></div>');
  const k2 = run('.l{color-scheme:light;--pg-col:light-dark(red,blue)}.d{color-scheme:dark}p{color:var(--pg-col)}', '<div class=l><div class=d><p id=t>x</p></div></div>');
  check('11 --c: light-dark(red,blue) declared in a light scope, used in a dark one: unregistered blue, registered red', k1 === BLUE && k2 === RED, [k1 === BLUE, k2 === RED]);

  // 12. light-dark() takes colours only here
  const l1 = run('p{width:50px;width:light-dark(1px,2px)}', P, 'width');
  check('12 light-dark(1px, 2px) is an invalid declaration, so the earlier width (50px) stays', l1 === '50px', [l1]);

  // 13. The token-chain pitfall: a semantic token is resolved where it is declared
  const W = '<div class=root><div class=dark><p id=t>x</p></div></div>';
  const n1 = run('.root{--b:blue;--a:var(--b)}.dark{--b:red}p{color:var(--a)}', W);
  const n2 = run('.root,.dark{--a:var(--b)}.root{--b:blue}.dark{--b:red}p{color:var(--a)}', W);
  const n3 = run('.root{--pg-col:blue}.dark{--pg-col:red}p{color:var(--pg-col)}', W);
  check('13 overriding only the primitive leaves the semantic token stale (blue); redeclaring it in the scope fixes it (red)', n1 === BLUE && n2 === RED && n3 === RED, [n1 === BLUE, n2 === RED, n3 === RED]);

  // 14. The page audits its own registrations (CSSOM)
  window.propertyReport = () => {
    const rules = [];
    for (const s of document.styleSheets) for (const r of s.cssRules) if (r instanceof CSSPropertyRule)
      rules.push({ name: r.name, syntax: r.syntax, inherits: r.inherits, initial: r.initialValue });
    const names = rules.map(r => r.name);
    return { rules, duplicates: names.filter((n, i) => names.indexOf(n) !== i),
      noInitial: rules.filter(r => r.syntax !== '*' && r.initial == null).map(r => r.name) };
  };
  const rep = window.propertyReport();
  check('14 propertyReport(): the CSSOM lists the valid rules (7 including the duplicate), none of the three invalid ones',
    rep.rules.length === 7 && rep.duplicates.join() === '--pg-dup' && !rep.rules.some(r => r.name.startsWith('--bad')), [rep.rules.length, rep.duplicates.join(), rep.noInitial.join()]);

  document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  console.table(rep.rules);
</script>
```

How to use it: change `inherits` and watch check 2 fail; remove an initial value and see the rule disappear from the report; make a scenario use `color-scheme: dark` and change the expected colour.

---

## 8. Real-world applications

- **Design systems**: three-tier tokens with theme scopes; components expose `--btn-*` variables.
- **Dark mode**: `color-scheme` plus `light-dark()` tokens, with a manual override attribute.
- **Animated gradients and counters**: register the variable, animate it.
- **Safer APIs**: registered variables reject bad values at declaration instead of at use.
- **Angular/React/Next.js**: put `@property` rules in a global stylesheet (they are ignored inside shadow roots); component styles then read the tokens.

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| Unregistered variables | no setup; resolved where used | no type, no animation, late failure |
| `@property` | type, validation, animation, defined inheritance | resolved where declared; global; needs an initial value |
| Media query for dark mode | simple, wide support | OS only |
| `light-dark()` | one declaration, scope-forceable | colours only (measured), Newly available |
| Class/attribute theme | user choice | needs JS or markup, and the semantic-token fix |
| Sass maps/mixins | compile-time | no runtime switching |

---

## 10. Common mistakes and misconceptions

1. **Registering without an initial value** (rule ignored).
2. **Using `1em` as an initial value** (ignored; needs an absolute length).
3. **Putting `@property` in a component's shadow root** (ignored).
4. **Expecting `light-dark()` to follow the OS without `color-scheme: light dark`.**
5. **Overriding only primitive tokens in a theme scope** (stale semantic tokens).
6. **Expecting a registered colour and an unregistered one to resolve `light-dark()` in the same place.**
7. **Expecting an unregistered variable to animate.**
8. **Using `light-dark()` for lengths** (invalid in my measurement).
9. **Forgetting that `color-scheme` changes the default text and system colours.**
10. **Assuming `prefers-color-scheme` follows a page's `color-scheme`** (it follows the browser's preference).

---

## 11. Debugging techniques

1. `propertyReport()`: is the property registered at all? Duplicates? Missing initial values?
2. `getComputedStyle(el).getPropertyValue('--x')`: a registered value shows its computed form (`20px`, `rgb(...)`).
3. If `light-dark()` always gives the first colour: check `color-scheme` on an ancestor.
4. If a theme does not change a component: find the element that declares the semantic token and the one that declares the primitive.
5. DevTools can emulate `prefers-color-scheme`; check both.
6. To see whether an animation of a variable runs: `el.getAnimations()`.

---

## 12. Best practices

- Register the variables that need a type, validation or animation; keep the rest unregistered.
- Always give an absolute initial value; put registrations in a global stylesheet.
- Set `color-scheme: light dark` on `:root` and use `light-dark()` for colour tokens (check support requirements first).
- Declare semantic tokens on `:root, [data-theme]` or override them in the theme scope.
- Components read semantic tokens and expose their own `--component-*` hooks with defaults.
- Test both browser colour schemes and any manual override.

---

## 13. Exercises

Predict first, then check. Answers were measured in Chrome 153.

**E1.** Registered `<length>` `--s: 2em` on a 10px parent; a 20px child uses `width: var(--s)`. Width? Unregistered?
<details markdown="1"><summary>Answer</summary>20px; 40px.</details>

**E2.** `@property --n { syntax: '<number>'; inherits: true; initial-value: 7 }`, parent `--n: 3`, child `--n: banana`. Child's `--n`? With `inherits: false`?
<details markdown="1"><summary>Answer</summary>3 (like unset: inherits); 7.</details>

**E3.** `@property --w { syntax: '<length>'; inherits: false }` and `p { --w: banana }`. What does `getPropertyValue('--w')` return, and why?
<details markdown="1"><summary>Answer</summary>`banana`: the rule has no initial value, so it is ignored and the property is unregistered.</details>

**E4.** Two `@property --x` rules with initial values 1 then 2, and no `--x` set. Value?
<details markdown="1"><summary>Answer</summary>2 (the last wins).</details>

**E5.** `@property` placed inside a shadow root's `<style>`, then `--x: banana` in that tree. What is stored?
<details markdown="1"><summary>Answer</summary>`banana`: the registration is ignored.</details>

**E6.** `CSS.registerProperty` twice with the same name; once with no initial value for `<number>`; once with initial value `1em` for `<length>`. Errors?
<details markdown="1"><summary>Answer</summary>`InvalidModificationError`; `SyntaxError`; `SyntaxError`.</details>

**E7.** Animate `--n` from 0 to 10 over 1000 ms, registered and not. Values at 400 ms and at 500 ms?
<details markdown="1"><summary>Answer</summary>Registered: 4 and 5. Unregistered: 0 and 10.</details>

**E8.** `color: light-dark(red, blue)` with the browser in dark mode. Colour with no `color-scheme`? With `color-scheme: light dark`? With `only light`?
<details markdown="1"><summary>Answer</summary>Red; blue; red.</details>

**E9.** `--c: light-dark(red, blue)` is declared in a `color-scheme: light` element; a child with `color-scheme: dark` uses `color: var(--c)`. Colour when `--c` is unregistered? When registered as `<color>`?
<details markdown="1"><summary>Answer</summary>Blue; red.</details>

**E10.** `.root { --b: blue; --a: var(--b) }`, `.dark { --b: red }`, an element in `.dark` uses `color: var(--a)`. Colour? How do you fix it?
<details markdown="1"><summary>Answer</summary>Blue (`--a` was resolved on `.root`). Declare `--a` again where `--b` changes, for example `.root, .dark { --a: var(--b) }`.</details>

---

## 14. Active recall (without looking)

1. What three descriptors does `@property` need, and which can be omitted?
2. What happens when a registered property receives an invalid value?
3. Name four reasons a registration is ignored.
4. Why can a registered variable be animated and an unregistered one not?
5. What must be set for `light-dark()` to follow the user's preference?
6. Where is `light-dark()` evaluated for an unregistered variable? For a registered one?
7. What else does `color-scheme` change?
8. Why does overriding only a primitive token leave a semantic token stale, and how do you fix it?

---

## 15. Interview preparation

1. **What does `@property` add?** A syntax, an inheritance flag and an initial value: validation at declaration, computed values, animation and transitions.
2. **When would you not register a variable?** When it is a plain string or fragment with no type needs, or when you want it resolved where used.
3. **How do you implement dark mode?** `color-scheme: light dark`, colour tokens with `light-dark()` (or a media query), plus an attribute that forces `color-scheme` for a manual choice.
4. **Why does my theme not update a component?** A semantic token was resolved above the theme scope; re-declare it in the scope or declare it on `:root, [data-theme]`.
5. **How do you animate a gradient?** Register the angle or colour variable, use it in the gradient, transition or animate it.
6. **What is the difference between `prefers-color-scheme` and `color-scheme`?** The first reads the user's preference; the second declares which schemes an element supports and sets its used scheme.
7. **What are the support levels?** `@property` and `light-dark()` Baseline Newly available (2024); `color-scheme` and `prefers-color-scheme` Widely available.

---

## 16. Key takeaways

- A registered property is typed, validated at declaration, resolved where declared, and animatable; an unregistered one is text resolved where used.
- Invalid registered values act like `unset`; `inherits: false` hides the parent's value.
- A rule without an absolute initial value (non-universal syntax), without syntax, or inside a shadow root is ignored; the last duplicate wins.
- `light-dark()` follows the user only when an ancestor has `color-scheme: light dark`; scopes can force a scheme.
- The scheme also changes system colours and default text colour.
- Re-declare semantic tokens in theme scopes (or on `:root, [data-theme]`), or the old value sticks.
- `propertyReport()` audits registrations.

---

## 17. References

- MDN: [`@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/@property), [`CSS.registerProperty()`](https://developer.mozilla.org/en-US/docs/Web/API/CSS/registerProperty_static), [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme), [`light-dark()`](https://developer.mozilla.org/Web/CSS/color_value/light-dark), [`prefers-color-scheme`](https://developer.mozilla.org/docs/Web/CSS/@media/prefers-color-scheme).
- Specifications: [CSS Properties and Values API](https://www.w3.org/TR/css-properties-values-api-1/), [CSS Color Adjustment Module Level 1](https://w3.org/TR/css-color-adjust-1/).
- Support: [explorer: registered custom properties](https://web-platform-dx.github.io/web-features-explorer/features/registered-custom-properties), [color-scheme](https://web-platform-dx.github.io/web-features-explorer/features/color-scheme), [prefers-color-scheme](https://web-platform-dx.github.io/web-features-explorer/features/prefers-color-scheme), [light-dark()](https://web-platform-dx.github.io/web-features-explorer/features/light-dark), [web.dev: Baseline](https://web.dev/baseline).

*Say `next` for Review R05 — Responsive, Architecture, Variables (Lessons 29–35).*
