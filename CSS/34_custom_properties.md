---
layout: default
title: "Lesson 34 — Custom Properties"
---
# Lesson 34 — Custom Properties

> Module 12 — Custom properties and theming · Lesson 1 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 33 — `@layer`, Nesting, `@scope`](33_layers_nesting_scope.md) · Next: Lesson 35 — `@property`, Tokens, Theming, Dark Mode *(say `next`)*

**Prerequisites:** [Lesson 04](04_value_processing.md) (computed values, `var()` and IACVT in section 4.6, CSS-wide keywords).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getComputedStyle()` and the CSSOM. The playground in section 7 is one page with a **self-checking console script**: it passes 13/13, and I verified that nine deliberate edits (a removed bad value, swapped layer order, `unset` turned into `initial`, a declaration moved to a different element, a removed empty value, a changed inherited colour, a changed media-query rule, and two removed `var()` uses) each make a check fail. A tenth edit (removing `all:unset` from check 7) did **not** fail the check, correctly: the inherited value is the same either way, so the check only detects a browser that *would* reset the variable. Only Chrome was measured. Registered properties (`@property`) belong to Lesson 35 and are not measured here.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L04)* At which stage is `var()` substituted: parse time or computed-value time?
2. *(L04)* `padding: 10px` is overridden by `padding: var(--pad)` with `--pad: banana`. What is the padding, and does `var(--pad, 4px)` change it?
3. *(L33)* Who wins when a layered and an unlayered declaration compete, and does that apply to custom properties?
4. *(L32)* What crosses a shadow-root boundary besides `::part()`?
5. *(L04)* Does `all: unset` reset custom properties?
6. *(L33)* In `@scope`, what comes first: specificity or proximity?

(Answers: 1. computed-value time; the declaration is only checked for syntax at parse time · 2. 0px, and no, the fallback only covers a *missing* variable (measured again below) · 3. unlayered wins; yes, because custom properties go through the same cascade (measured below) · 4. inheritance and custom properties · 5. no (measured below) · 6. specificity.)

---

## 1. Learning objectives

After this lesson you can:

1. Declare custom properties and predict where each one is visible (inheritance, overriding, siblings).
2. Predict which declaration of a variable wins (specificity, layers, `!important`).
3. Use `var()` with fallbacks correctly, including commas, nested fallbacks and the empty value.
4. Predict "invalid at computed-value time" (IACVT) results and distinguish them from a missing variable.
5. Explain where a `var()` inside another custom property is resolved, and why an unregistered `2em` stays text until it is used.
6. List where `var()` cannot be used.
7. Read, write and remove custom properties from JavaScript.
8. Audit a stylesheet's variables with `tokenReport()`.

---

## 2. Context and motivation

Custom properties are the one CSS feature that carries **values through the DOM tree at runtime**: a design token, a component parameter, a theme switch. They are what makes L33's layers and scopes useful for theming, and they are the bridge between CSS and JavaScript (set a variable, restyle a subtree). They are also the main source of silent failures: a typo gives a fallback or an invalid declaration, not an error.

For an Angular, React or Next.js codebase, a variable set on a component's host element is the standard way to give a component a styling API that works through emulated encapsulation and through shadow roots (L32).

---

## 3. Conceptual explanation (mental model)

**Mental model: a custom property is a named string that inherits down the tree, and `var()` pastes that string into a declaration at computed-value time.**

Three consequences:

1. **It is an ordinary property for the cascade and inheritance.** It wins by importance, layer, specificity and order, and it inherits by default.
2. **It has no type** (unless registered, L35). The browser stores a token stream. Whether it is valid is decided only *where it is pasted*.
3. **Pasting happens per element, after the cascade has picked the declaration.** If the pasted text is invalid for that property, the property is IACVT (L04), and no fallback declaration is tried.

---

## 4. Technical explanation

### 4.1 Declaring and scope

```css
:root   { --space: 8px; --accent: #357; }      /* visible to the whole document */
.card   { --accent: crimson; padding: var(--space); }   /* override for this subtree */
```

Measured (all in separate shadow roots):

| Case | Result |
|---|---|
| `.p { --c: red }`, a child uses `var(--c)` | **red** (inherited) |
| `.p { --c: red }`, `.q { --c: blue }` inside `.p` | the child of `.q` gets **blue** |
| `.p { --c: red }` and a *sibling* of `.p` uses `var(--c, green)` | **green**: siblings do not see it |
| `--Foo: blue` and `var(--foo, red)` | **red**: names are case-sensitive |
| `--c: unset` on an element whose parent has `--c: blue` | **blue**: unset = inherit |
| `all: unset` on the element | the inherited `--c` **survives** (`all` does not touch custom properties) |

### 4.2 They go through the cascade

| Case | Winner |
|---|---|
| `p { --c: blue }` vs `#t { --c: red }` | **red** (specificity) |
| layer `b { --c: blue }` vs earlier layer `a { --c: red }` | **blue** (later layer) |
| `p { --c: red !important }` vs `#t { --c: blue }` | **red** |

So a layer can own your tokens (`@layer tokens { :root { … } }`), and theme scopes (L33) can override them.

### 4.3 `var()` and fallbacks

```css
color: var(--accent, #357);                         /* fallback if --accent is missing */
padding: var(--pad, 1px 2px);                       /* everything after the first comma is the fallback */
color: var(--a, var(--b, red));                     /* fallbacks nest */
```

Measured:

| Case | Result |
|---|---|
| `var(--no, red)` | red |
| `var(--no, 1px 2px)` as `padding` | `1px 2px` (the commas and spaces after the first comma are all the fallback) |
| `var(--no, serif, monospace)` as `font-family` | `serif, monospace` |
| `--c: blue` defined, `var(--c, red)` | blue (fallback unused) |
| `--pad: banana`, `padding: var(--pad, 4px)` | **0px**: the variable exists, so the fallback is not used |

**"Missing" means "guaranteed-invalid".** A variable that was never declared, or was set to `initial` (measured: `--c: initial` made `var(--c, red)` use red, although the parent had `--c: blue`), or sits in a cycle, is guaranteed-invalid, and the fallback applies.

### 4.4 IACVT (recap from L04, measured here)

| Case | Result |
|---|---|
| `padding: 10px` then `padding: var(--pad)` with `--pad: banana` | **0px** (initial); not 10px |
| `color: blue` then `color: var(--c)` with `--c: banana`, parent colour green | **green** (inherited property → inherits) |
| `--c: ;` (empty) and `color: var(--c, red)` | **black**: an empty value is a valid value, so no fallback, and `color:` with nothing is IACVT (color inherits; the root default is black) |
| `--c: ;` and `padding: var(--c) 5px` | **5px**: the empty value pastes as nothing |
| `--a: var(--b); --b: var(--a)`, `color: var(--a, red)` | **red**: both are invalid in a cycle |
| `--a: var(--a)`, `color: var(--a, red)` | **red** |

### 4.5 Where a `var()` inside a custom property is resolved

A custom property that contains `var()` is resolved **on the element that declares it**, using that element's variables, and the *result* is inherited.

| Case | Result |
|---|---|
| `div { --b: red; --a: var(--b) }` and `p { --b: blue; color: var(--a) }` | **red**: `--a` was resolved on the `div` |
| `div { font-size: 10px; --s: 2em }`, `p { font-size: 20px; width: var(--s) }` | **40px**: `2em` stayed text and was resolved on the `p` |
| the same with `--w: var(--s)` on the `p`, then reading `--w` | `2em`: still text |

So an unregistered `--s: 2em` is not a length. Registering it as `<length>` (L35) changes this.

### 4.6 Text details

| Case | Result |
|---|---|
| `--x:   a   b  ` | stored as `a   b`: ends trimmed, inner whitespace kept |
| `--x: a/*c*/b` | `a/*c*/b`: comments are kept |
| `--n: 3` and `calc(var(--n) * 10px)` | `30px` (unitless numbers are fine in `calc()`) |
| `--b: 2px; --k: red; border: var(--b) solid var(--k)` | works in a shorthand |
| `--u: url(x.png)` and `background-image: var(--u)` | works |
| `--u: 'x.png'` and `url(var(--u))` | `none`: `var()` does not go inside `url()` |

### 4.7 Where `var()` does not work

Measured; each of these left the element black (or the rule unapplied):

| Attempt | Result |
|---|---|
| `@media (min-width: var(--bp))` | the rule never applies |
| `#var(--s) { … }` | invalid selector |
| `var(--n): red` (as a property name) | invalid |
| `var(--d);` where `--d: color:red` (a whole declaration) | invalid |

### 4.8 JavaScript

```js
el.style.setProperty('--x', ' 12px ');       // trims to "12px"
el.style.getPropertyValue('--x');            // "12px"
getComputedStyle(el).getPropertyValue('--x') // "12px"
el.style.removeProperty('--x');
```

Measured: `setProperty` trims; `el.style['--x']` is `undefined` (use `getPropertyValue`); `getPropertyValue('--X')` is `""` (case-sensitive); `CSS.supports('padding', 'var(--nope)')` is `true` (any `var()` is accepted at parse time); setting `--live` on an ancestor restyles a descendant whose inline style is `color: var(--live)`; removing it makes the descendant fall back to black (IACVT).

Animating variables is not measured here: whether and how a variable interpolates depends on registration (L35).

### 4.9 Support status

| Feature | Status (reported) |
|---|---|
| Custom properties | Baseline Widely available since 2019-10-05 (web-features explorer); MDN: available across browsers since April 2017 |
| Registered custom properties (`@property`) | Baseline Newly available since 2024-07-09 (explorer); covered in L35 |

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Scope, inheritance, case-sensitivity, `unset`, `all` | Standard | measured |
| Cascade of custom properties | Standard | measured |
| Fallback forms, guaranteed-invalid, empty value, cycles | Standard | measured |
| IACVT results | Standard | measured |
| Resolution on the declaring element; `2em` stays text | Standard | measured |
| Where `var()` is not allowed | Standard | measured |
| JavaScript API results | Standard | measured |
| Support dates | Reported | web-features explorer, MDN, fetched today |
| Animation of variables | **Not measured** | deferred to L35 |
| Performance cost of many variables or deep inheritance | **Not measured** | |
| Naming and organisation of variables | **Engineering judgment** | |

---

## 5. Syntax and examples

**Tokens at the root, overrides in a subtree**

```css
:root { --space-1: .25rem; --space-2: .5rem; --accent: #357; }
.alert { --accent: crimson; border-left: 4px solid var(--accent); padding: var(--space-2); }
```

**A component API with defaults**

```css
.btn { background: var(--btn-bg, var(--accent)); color: var(--btn-fg, white); }
/* the consumer sets --btn-bg on the host or any ancestor */
```

**Layered tokens**

```css
@layer tokens, base, components;
@layer tokens { :root { --accent: #357; } }
```

**Resetting to "missing"**

```css
.reset { --btn-bg: initial; }   /* var(--btn-bg, fallback) uses the fallback again */
```

**Setting from JavaScript**

```js
document.documentElement.style.setProperty('--accent', 'crimson');
```

---

## 6. Step-by-step behavior: how `var(--c, red)` is computed on `<p>`

1. The cascade picks the winning declaration for every property, including `--c`, using L33's ladder.
2. `--c` inherits from the parent unless the element itself has a winning declaration.
3. If the winning `--c` declaration contains `var()`, it was resolved on the element that declared it.
4. For `color: var(--c, red)`: if `--c` is guaranteed-invalid (undeclared, `initial`, cycle), the fallback is used; otherwise `--c`'s text is pasted.
5. The resulting value is parsed for `color`. If it is invalid, `color` is IACVT: inherited property → inherits, non-inherited → initial.

---

## 7. Visual demonstration: the playground and the variable audit

Save as `custom-properties-playground.html` and open it. It prints PASS/FAIL per check and `13 / 13` at the end. The page itself uses four variables, and `tokenReport()` in the console lists declared, used, undeclared and unused variables from the stylesheets (not those set only from JavaScript or inline styles, which it states).

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L34 custom properties playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --gap: 8px; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; margin-block: calc(var(--gap) / 4); }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: var(--gap); }
</style>
<div id="lab" style="position: absolute; left: -9999px; top: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const RED = 'rgb(255, 0, 0)', BLUE = 'rgb(0, 0, 255)', GREEN = 'rgb(0, 128, 0)', BLACK = 'rgb(0, 0, 0)';
  // Every scenario runs in its own shadow root so rules cannot leak between scenarios.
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
  const P = '<p id=t>x</p>', nest = (inner) => `<div class=p>${inner}</div>`;

  // 1. Scope and inheritance
  const s1 = run('.p{--c:red}#t{color:var(--c)}', nest(P));
  const s2 = run('.p{--c:red}.q{--c:blue}#t{color:var(--c)}', nest('<div class=q><p id=t>x</p></div>'));
  const s3 = run('.p{--c:red}#t{color:var(--c,green)}', '<div class=p></div>' + P);
  check('1 a custom property inherits; a nearer declaration overrides; siblings do not see it', s1 === RED && s2 === BLUE && s3 === GREEN, [s1 === RED, s2 === BLUE, s3 === GREEN]);

  // 2. They take part in the cascade like any property
  const c1 = run('p{--c:blue}#t{--c:red}p{color:var(--c)}', P);
  const c2 = run('@layer a,b;@layer b{p{--c:blue}}@layer a{p{--c:red}}@layer a{p{color:var(--c)}}', P);
  const c3 = run('p{--c:red!important}#t{--c:blue}p{color:var(--c)}', P);
  check('2 specificity, layers and !important decide which declaration of --c wins', c1 === RED && c2 === BLUE && c3 === RED, [c1 === RED, c2 === BLUE, c3 === RED]);

  // 3. Fallbacks
  const f1 = run('p{color:var(--no,red)}', P);
  const f2 = run('p{padding:var(--no,1px 2px)}', P, 'padding');
  const f3 = run('p{color:var(--a,var(--b,red))}', P);
  const f4 = run('p{--c:blue;color:var(--c,red)}', P);
  const f5 = run('p{--pad:banana;padding:var(--pad,4px)}', P, 'padding');
  check('3 fallback covers a missing variable only: commas kept, nesting works, a wrong value does not use it', f1 === RED && f2 === '1px 2px' && f3 === RED && f4 === BLUE && f5 === '0px', [f1 === RED, f2, f3 === RED, f4 === BLUE, f5]);

  // 4. Invalid at computed-value time
  const i1 = run('p{--pad:banana;padding:10px}p{padding:var(--pad)}', P, 'padding');
  const i2 = run('div{color:green}p{--c:banana;color:blue}p{color:var(--c)}', '<div>' + P + '</div>');
  check('4 IACVT: padding falls to initial, color inherits; the earlier declaration is not used', i1 === '0px' && i2 === GREEN, [i1, i2 === GREEN]);

  // 5. Guaranteed-invalid, empty and cyclic values
  const g1 = run('div{--c:blue}p{--c:initial;color:var(--c,red)}', '<div>' + P + '</div>');
  const g2 = run('p{--c:;color:var(--c,red)}', P);
  const g3 = run('p{--c:;padding:var(--c)5px}', P, 'padding');
  const g4 = run('p{--a:var(--b);--b:var(--a);color:var(--a,red)}', P);
  const g5 = run('p{--a:var(--a);color:var(--a,red)}', P);
  check('5 initial restores "missing"; an empty value is valid (no fallback); cycles make both invalid', g1 === RED && g2 === BLACK && g3 === '5px' && g4 === RED && g5 === RED, [g1 === RED, g2 === BLACK, g3, g4 === RED, g5 === RED]);

  // 6. Where var() inside a custom property is resolved
  const r1 = run('div{--b:red;--a:var(--b)}p{--b:blue;color:var(--a)}', '<div>' + P + '</div>');
  const r2 = run('div{font-size:10px;--s:2em}p{font-size:20px;width:var(--s)}', '<div>' + P + '</div>', 'width');
  const r3 = run('div{font-size:10px;--s:2em}p{font-size:20px;--w:var(--s)}', '<div>' + P + '</div>', '--w');
  check('6 var() in a custom property resolves where it is declared; an unregistered em stays text until used', r1 === RED && r2 === '40px' && r3 === '2em', [r1 === RED, r2, r3]);

  // 7. Keywords and names
  const k1 = run('div{--c:blue}p{--c:unset;color:var(--c)}', '<div>' + P + '</div>');
  const k2 = run('div{--c:blue}p{all:unset;color:var(--c,red)}', '<div>' + P + '</div>');
  const k3 = run('p{--Foo:blue;color:var(--foo,red)}', P);
  check('7 unset inherits; all does not touch custom properties; names are case-sensitive', k1 === BLUE && k2 === BLUE && k3 === RED, [k1 === BLUE, k2 === BLUE, k3 === RED]);

  // 8. Where var() cannot go
  const w1 = run('p{--bp:100px;color:blue}@media (min-width:var(--bp)){p{color:red}}', P);
  const w2 = run('p{--s:t}#var(--s){color:red}', P);
  const w3 = run('p{--d:color:red;var(--d)}', P);
  const w4 = run('p{--n:color;var(--n):red}', P);
  check('8 var() does not work in a media query, a selector, a property name or as a whole declaration', w1 === BLUE && w2 === BLACK && w3 === BLACK && w4 === BLACK, [w1 === BLUE, w2 === BLACK, w3 === BLACK, w4 === BLACK]);

  // 9. Where it does go
  const u1 = run('p{--n:3;width:calc(var(--n)*10px)}', P, 'width');
  const u2 = run('p{--b:2px;--k:red;border:var(--b) solid var(--k)}', P, 'borderTopColor');
  const u3 = run('p{--u:url(x.png);background-image:var(--u)}', P, 'backgroundImage');
  check('9 unitless numbers in calc(), several var() in a shorthand, a whole url() value', u1 === '30px' && u2 === RED && u3.includes('x.png'), [u1, u2 === RED, u3.includes('x.png')]);

  // 10. Text details of the stored value
  const t1 = run('p{--x:   a   b  }', P, '--x');
  const t2 = run('p{--x:a/*c*/b}', P, '--x');
  check('10 the value is trimmed at the ends; inner spaces and comments stay', t1 === 'a   b' && t2 === 'a/*c*/b', [JSON.stringify(t1), JSON.stringify(t2)]);

  // 11. JavaScript
  const e = document.createElement('p'); lab.append(e);
  e.style.setProperty('--x', ' 12px ');
  const j1 = e.style.getPropertyValue('--x'), j2 = getComputedStyle(e).getPropertyValue('--x');
  e.style.removeProperty('--x');
  const j3 = e.style.getPropertyValue('--x'), j4 = e.style['--x'];
  check('11 setProperty trims; getPropertyValue reads it back; removeProperty clears; dot access does not work', j1 === '12px' && j2 === '12px' && j3 === '' && j4 === undefined, [j1, j2, JSON.stringify(j3), j4]);

  // 12. A change on an ancestor re-resolves every descendant
  const q = document.createElement('p'); lab.append(q); q.style.color = 'var(--live)';
  const before = getComputedStyle(q).color;
  lab.style.setProperty('--live', 'red'); const during = getComputedStyle(q).color;
  lab.style.setProperty('--live', 'blue'); const after = getComputedStyle(q).color;
  lab.style.removeProperty('--live'); const gone = getComputedStyle(q).color;
  const sup = [CSS.supports('color', 'var(--x)'), CSS.supports('padding', 'var(--nope)')];
  check('12 setting a variable on an ancestor restyles descendants; removing it falls to IACVT; CSS.supports accepts any var()', before === BLACK && during === RED && after === BLUE && gone === BLACK && sup[0] && sup[1], [before === BLACK, during === RED, after === BLUE, gone === BLACK, sup]);

  // 13. The page audits its own variables (CSSOM)
  window.tokenReport = () => {
    const declared = new Map(), used = new Map();
    const walk = (rules) => { for (const r of rules) {
      if (r.style) {
        for (const p of r.style) if (p.startsWith('--')) declared.set(p, (declared.get(p) || 0) + 1);
        for (const m of r.cssText.matchAll(/var\(\s*(--[\w-]+)/g)) used.set(m[1], (used.get(m[1]) || 0) + 1);
      }
      if (r.cssRules) walk(r.cssRules);
    } };
    for (const s of document.styleSheets) walk(s.cssRules);
    return { declared: [...declared.keys()], used: [...used.keys()],
      undeclared: [...used.keys()].filter(k => !declared.has(k)), unused: [...declared.keys()].filter(k => !used.has(k)),
      note: 'Only stylesheet rules are seen: values set from JavaScript or inline styles are not.' };
  };
  const rep = window.tokenReport();
  check('13 tokenReport() sees this page: four declared, all four used, none undeclared',
    rep.declared.length === 4 && rep.undeclared.length === 0 && rep.unused.join() === '', [rep.declared.join(' '), rep.undeclared.join(), rep.unused.join()]);

  document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  console.log(rep);
</script>
```

How to use it: remove a `var()` use and check 13 reports an unused variable; change `--pad:banana` and see check 3 fail; paste your own stylesheet and run `tokenReport()` to find typos (undeclared names).

---

## 8. Real-world applications

- **Design tokens** (L35): spacing, colour and type scales at `:root`.
- **Component APIs**: `--btn-bg` and similar on a host element, working through Angular's emulated encapsulation and shadow roots (L32).
- **Theme switching**: set variables on a class or attribute; combine with `@scope` (L33).
- **Dynamic values from JS**: pointer position, scroll progress, a measured height.
- **Reducing repetition** in `calc()` (`calc(var(--n) * 10px)`).

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| Custom properties | runtime, inherited, themable | untyped, silent failures |
| Sass variables | typed by the tool, compile-time errors | no runtime change |
| Registered properties (`@property`, L35) | type, inheritance control, animation | extra declaration |
| JS-set inline styles | direct | bypasses the cascade layers |

---

## 10. Common mistakes and misconceptions

1. **Expecting a fallback to cover a wrong value** (it covers a missing one).
2. **Expecting IACVT to use the earlier declaration.**
3. **Typos in a name** (`--acent`): silent fallback or IACVT.
4. **Case mismatches** (`--Foo` vs `--foo`).
5. **Using `var()` in a media query, selector or property name.**
6. **Putting `var()` inside `url()`.**
7. **Expecting `2em` in an unregistered variable to resolve where it is declared.**
8. **Expecting a child's `--b` to change a parent's `--a: var(--b)`.**
9. **Reading `el.style['--x']`.**
10. **Believing `all: unset` removes variables.**

---

## 11. Debugging techniques

1. DevTools: the Computed pane and the Styles pane show a variable's value and flag IACVT declarations.
2. `getComputedStyle($0).getPropertyValue('--x')`: empty means guaranteed-invalid.
3. A property that is `initial` or unexpectedly inherited: suspect IACVT; print the variable's text.
4. A variable that does not change in a subtree: find which element declares the `var()` in another variable.
5. `tokenReport()`: undeclared names are probable typos.
6. Add a visible fallback while debugging (`var(--x, hotpink)`).

---

## 12. Best practices

- Declare tokens once, at `:root` or in a `tokens` layer, with a consistent naming scheme (judgment).
- Give component variables defaults: `var(--btn-bg, var(--accent))`.
- Keep variables about values, not fragments of declarations.
- Use a fallback only for *missing* variables; never rely on it for validation.
- Register important variables (`@property`, L35) when a wrong type would be costly.
- Audit with `tokenReport()`; lint for undeclared names.

---

## 13. Exercises

Predict first, then check. Answers were measured in Chrome 153.

**E1.** `.p { --c: red }`, `.q { --c: blue }`, and `<div class=p><div class=q><p>` using `color: var(--c)`. Colour? A sibling of `.p` using `var(--c, green)`?
<details markdown="1"><summary>Answer</summary>Blue; green.</details>

**E2.** `p { --c: blue }`, `#t { --c: red }`, `p { color: var(--c) }`, with `<p id=t>`. Colour? With layers where the layer *later* in order sets `--c: blue` and the earlier sets red?
<details markdown="1"><summary>Answer</summary>Red; blue.</details>

**E3.** `--pad: banana; padding: 10px;` then `padding: var(--pad)`. Padding? Replace the second with `var(--pad, 4px)`?
<details markdown="1"><summary>Answer</summary>0px; 0px.</details>

**E4.** Parent `color: green`; `p { --c: banana; color: blue }` then `p { color: var(--c) }`. Colour?
<details markdown="1"><summary>Answer</summary>Green (IACVT on an inherited property inherits).</details>

**E5.** `--c: initial` on an element whose parent has `--c: blue`, and `color: var(--c, red)`. Colour? And with `--c: ;`?
<details markdown="1"><summary>Answer</summary>Red; black (an empty value is valid, so no fallback, then IACVT).</details>

**E6.** `--a: var(--b); --b: var(--a); color: var(--a, red)`. Colour?
<details markdown="1"><summary>Answer</summary>Red.</details>

**E7.** `div { --b: red; --a: var(--b) }`, `p { --b: blue; color: var(--a) }`, with `<div><p>`. Colour?
<details markdown="1"><summary>Answer</summary>Red: `--a` was resolved on the div.</details>

**E8.** `div { font-size: 10px; --s: 2em }`, `p { font-size: 20px; width: var(--s) }`. Width? And what is `getPropertyValue('--s')` on the `p`?
<details markdown="1"><summary>Answer</summary>40px; `2em`.</details>

**E9.** Which of these work: `@media (min-width: var(--bp))`, `url(var(--u))` with a quoted string, `calc(var(--n) * 10px)` with `--n: 3`, `var(--prop): red`?
<details markdown="1"><summary>Answer</summary>Only the `calc()` (30px).</details>

**E10.** What do `el.style.setProperty('--x', ' 12px ')`, then `el.style['--x']`, return? And `getPropertyValue('--X')`?
<details markdown="1"><summary>Answer</summary>The stored value is `12px`; the dot access returns `undefined`; `--X` returns an empty string.</details>

---

## 14. Active recall (without looking)

1. Where is `var()` substituted and what happens when the pasted text is invalid?
2. What does a fallback cover, and what counts as "missing"?
3. Is an empty custom property value valid?
4. On which element is `--a: var(--b)` resolved?
5. Why is an unregistered `--s: 2em` not a length?
6. Where can `var()` not appear?
7. How do you read, set and remove a variable from JavaScript?
8. What does `all: unset` do to custom properties?

---

## 15. Interview preparation

1. **What are custom properties?** Inherited, cascading, untyped properties whose values `var()` pastes into declarations at computed-value time.
2. **How do they differ from Sass variables?** They exist at runtime, follow the cascade and inheritance, and can be changed from JS; Sass variables are compiled away.
3. **What happens when a variable is wrong?** The declaration is IACVT: inherited properties inherit, others are initial; the fallback is not used.
4. **When is the fallback used?** Only when the variable is missing (undeclared, `initial`, or in a cycle).
5. **How do you give a component a styling API?** Read `var(--x, default)` in its styles; consumers set `--x` on the host or an ancestor.
6. **What cannot use `var()`?** Media queries, selectors, property names, whole declarations, and the inside of `url()`.
7. **How do you change one from JS?** `style.setProperty('--x', value)` on any element; descendants restyle.

---

## 16. Key takeaways

- A custom property is an inherited, cascading string; `var()` pastes it at computed-value time.
- It wins like any property: importance, layer, specificity, order.
- A fallback covers only a missing variable; an invalid value gives IACVT, with no earlier declaration used.
- `--a: var(--b)` is resolved where it is declared; unregistered `2em` stays text until used.
- Empty value is valid; `initial` makes a variable missing again.
- `var()` cannot be a media query value, selector, property name or whole declaration, or go inside `url()`.
- From JS use `setProperty` and `getPropertyValue`; `tokenReport()` finds typos.

---

## 17. References

- MDN: [Custom properties (`--*`)](https://developer.mozilla.org/en-US/docs/Web/CSS/--*), [`var()`](https://developer.mozilla.org/en-US/docs/Web/CSS/var), [Using custom properties](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_cascading_variables/Using_CSS_custom_properties).
- Specification: [CSS Custom Properties for Cascading Variables Module Level 1](https://www.w3.org/TR/css-variables-1/).
- Support: [web-features explorer: custom properties](https://web-platform-dx.github.io/web-features-explorer/features/custom-properties), [registered custom properties](https://web-platform-dx.github.io/web-features-explorer/features/registered-custom-properties).

*Say `next` for Lesson 35 — `@property`, Tokens, Theming, Dark Mode.*
