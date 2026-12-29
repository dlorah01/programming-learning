---
layout: default
title: "Lesson 54 — CSS in React and Next.js"
---
{% raw %}

# Lesson 54 — CSS in React and Next.js

> Module 22 — Frameworks · Lesson 1 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 53](53_compat_and_tooling.md) · Next: Lesson 55 — CSS in Angular, Design Systems, Third-party Components *(say `next`)*

**Prerequisites:** [Lesson 33](33_layers_nesting_scope.md) and [Lesson 35](35_property_tokens_theming.md) (required: layers, custom properties as tokens). Relevant: [Lesson 02](02_cascade_and_inheritance.md) (cascade order), [Lesson 34](34_custom_properties.md), [Lesson 47](47_parsing_dom_cssom_style.md) (what the parser keeps), [Lesson 50](50_loading_performance.md) (render-blocking links), [Lesson 53](53_compat_and_tooling.md) (build tooling).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-26. **In the page:** the playground in section 7 passes 14/14 and was mutation-tested with 21 deliberate breakages, all of which fail at least one check (the first round had five survivors, repaired; see below). **Outside the page:** a small App Router project built with **Next.js 16.4.6 (Turbopack builder), React 19.3.1, react-dom 19.3.1, Node 22.23.5**, served with `next start` (and `next dev` for one message), and measured in Chrome with Playwright, once each. Everything about class-name hashes, chunk files and `data-precedence` is the behaviour of **those versions and that builder**; the webpack builder was **not measured**, and neither were Safari, Firefox, the Pages Router, Tailwind, or any CSS-in-JS library.
>
> **What went wrong, kept in view.** (1) My first browser script printed `null` for every computed colour because I passed the selector and property as a list to a function that expected two arguments; I fixed the call and re-ran everything. (2) A page I had just added returned 404: an old `next start` process was still serving the previous build; I killed it by process name and restarted. (3) My toy CSS Modules scoper first produced `-webkit--line-clamp`; the fix is in the code. (4) The first mutation round left five survivors: a sentinel character that did nothing, a redundant `remove()`, a layer check that would have passed without layers (the unlayered rule came last anyway), a child colour that was never compared, and a reset whose type selector lost on specificity alone. I removed the dead code and rewrote those checks so the layer, not the specificity, decides. (5) Every page logged one 404 in the console; I suspect the favicon request but did not verify it.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L33)* Which wins: a layered rule with an id selector, or an unlayered rule with one class?
2. *(L35)* Why are custom properties a better theming tool than recompiling CSS per theme?
3. *(L53)* Why does `color: red; color: var(--x)` not protect you when `--x` is missing?
4. *(L50)* What is the cost of a render-blocking stylesheet link, and what does `@import` add?
5. *(L02)* With equal specificity, what decides the winner between two sheets?
6. *(L47)* What does the parser keep of a declaration whose value it cannot parse?

(Answers: 1. the unlayered rule; layers lose to unlayered rules regardless of specificity · 2. one value changes at runtime and every dependent declaration follows, no new CSS · 3. the declaration survives parsing and becomes `unset` at computed-value time · 4. first paint waits for it; an import adds a serial request · 5. source order, so the later one in the document · 6. nothing: it is dropped at parse time)

---

## 1. Learning objectives

By the end you can:

- Say what CSS Modules actually do to a class name, and what they leave alone (specificity, order, `:global`).
- Combine global CSS in layers with unlayered module CSS so the result is predictable.
- Explain why the same page can render differently after client-side navigation, and how to design against it.
- Choose between a class, an inline style and a CSS custom property for a dynamic value.
- Predict what hydration does with a class or style mismatch, and avoid creating one.
- Say what changes for CSS-in-JS under Server Components.

---

## 2. Context and motivation

In an Angular project the compiler owns your CSS. In React and Next.js nothing does: any file can import any stylesheet, a bundler turns imports into files, and the framework decides when each file reaches the page. Three classes of bug follow from that: collisions (two components both define `.card`), order (the same page looks different depending on how you got there) and hydration (the server rendered one class, the client another).

This lesson measures what a current Next.js build does instead of repeating folklore, labels what only the documentation says, and gives you checks you can run in a project of your own.

---

## 3. Conceptual explanation (mental model)

Every style in a React app answers three questions:

1. **Who chooses the class name?** You (global CSS, utility classes) or a tool (CSS Modules, CSS-in-JS).
2. **When does the CSS exist?** At build time (a file), at request time (server-rendered `<style>`), or at runtime in the browser (injected by script).
3. **In what order does it reach the cascade?** By import order, by route chunk, by injection time.

```
import './global.css'            -> file, name chosen by you,   order = import order
import s from './x.module.css'   -> file, name chosen by tool,  order = import order
style={{ '--hue': 200 }}         -> no file; inline, highest normal priority, per element
CSS-in-JS                        -> generated at render time on the server or at runtime in the browser
```

Specificity and layers (Lessons 02, 03 and 33) do not change: a framework adds no cascade of its own. What it adds is *where files come from and when*, and a second renderer (the server) whose output the client must agree with.

---

## 4. Technical explanation

### 4.1 What the build does with `import './x.css'`

In the measured project each route's HTML (generated at build time because the pages are static) contained one `<link rel="stylesheet" href="/_next/static/chunks/….css" data-precedence="next">` per CSS file the route needs. The home page linked two files: the global stylesheet (162 bytes after minification) and one 391-byte file holding both CSS Modules. Routes `/a` and `/b` linked the global file plus their own one-rule file. The `data-precedence` attribute is React's stylesheet-ordering hint for hoisted links.

The CSS was **minified and rewritten**: `padding: 8px; color: blue` in the source came out as `color:#00f;padding:8px` (declarations reordered and the colour shortened), and `animation: spin 1s infinite` became `animation:1s infinite YjtzeW_spin`. A rewrite like that is why Lesson 53 told you to read the built output.

Per the Next.js documentation, production builds chunk and merge stylesheets, and **the order of your CSS depends on the order you import styles in your code** (Reported). An experimental `cssChunking` option controls the strategy (Reported; I did not change it).

### 4.2 CSS Modules: scoping by renaming (measured)

A `.module.css` file is ordinary CSS whose class names are rewritten to unique ones; the import gives you a map from your name to the generated name.

Measured in the built output (Turbopack): `.card` became `.YjtzeW_card`; a second module's `.card` became `.bdB6Xq_card`; `.a-b` became `.YjtzeW_a-b`; `@keyframes spin` and its `animation` reference were renamed together; a rule inside `@container` was renamed too; **`:global(.box)` came out as plain `.box`**. In the browser the two `.card` rules did not collide: the first module's card was blue, the other module's was red on yellow (`#other`).

What scoping does **not** change:

- **Specificity.** Renaming leaves selectors the same shape; `.card .title` still beats `.title` (playground check 4).
- **Order.** Two module files are still two stylesheets in a document order (section 4.4).
- **Elements and attributes.** Only class names are renamed; a type selector like `p` or an id in a module is still global in effect.

Access names with dashes by bracket (`styles['a-b']`). Joining dynamic names is plain string work (`cx`), nothing special.

### 4.3 Global CSS, layers and modules

Put global CSS in layers and keep module CSS unlayered. In the measured project `global.css` declared `@layer reset, base;` and put `.box { color: green }` in `base`, while a module gave `.card` `color: blue`. The element with both classes was **blue** (`#c1`), and a plain `<p class="box">` was green: the unlayered module beat the layered global, whatever the order (checks 6 and 7, and the id-selector variant in check 6). A layered reset cannot override an unlayered component rule even with an id selector (check 13).

This is the design that makes the order problem smaller: layered globals are the weakest tier by construction, module and component styles are the strongest normal tier, and the only ordering you still depend on is between unlayered files.

### 4.4 Order, chunks, and the navigation trap (measured)

Per-route chunks are loaded as you navigate. With equal specificity the later sheet in the document wins (check 5). In the project, `/a` and `/b` each had a file defining `.shared` (red in `a`, blue in `b`):

| Path | `.shared` colour |
|---|---|
| load `/a` directly | red |
| load `/b` directly | blue |
| load `/a`, click to `/b` | blue |
| load `/a`, click to `/b`, click back to `/a` | **blue** |

After the last step the `/a` page showed the colour that a direct load of `/a` would not: both files were now in the document (three links, in the order global, a, b) and `b` is later. **The same route rendered differently depending on history.** The fix is not to rely on file order between unlayered files that share a selector: scope with modules (different class names cannot collide), or put one of the two in a layer, or raise specificity deliberately. The Next.js docs also suggest importing a global stylesheet from one place, and preferring modules to global styles (Reported).

### 4.5 Dynamic values: class, inline style or custom property

| Need | Use | Why |
|---|---|---|
| A fixed set of states | a class from a module (`cx(styles.card, big && styles.big)`) | cacheable CSS, selectors, pseudo-classes, media queries |
| One runtime value (a hue, a width, a progress) | inline **custom property**, consumed by a class | one write restyles every dependent declaration (check 8) |
| A computed value used once on one element | `style={{ width }}` | simple; but no pseudo-classes, no media queries |

React turns style objects into a string, and the rule is measurable: numbers become `px` except for unitless properties, custom properties are never touched, and prefixed names are converted. The server HTML for one element read `line-height:1.5;width:100px;opacity:0.5;z-index:3;flex:1;--n:5;--w:10;-webkit-line-clamp:3;-ms-transform:none;border-radius:4px;margin:0`. The playground's `toStyleText()` reproduces that string (check 9). Two consequences: a unitless custom property needs `calc(var(--w) * 1px)` to become a length (check 14), and `lineHeight: 1.5` scales with the font while `width: 100` does not (check 10).

Because a custom property value is a token (Lesson 35), pass tokens, not styles, from JavaScript: `style={{'--hue': hue}}` and let the stylesheet decide what `--hue` means.

### 4.6 Server rendering, hydration and CSS

Client Components are rendered on the server as well; the browser then **hydrates** the HTML, reusing the DOM if React's first client render matches it.

**Measured, production build, a static page whose component chose its class and colour by `typeof window`** (server: class `box`, colour red; client: class `nobox`, colour blue):

| Mismatch | Console | Final DOM |
|---|---|---|
| **Text** differed (`server` vs `client`) | `Minified React error #418` | client render: text `client`, class `nobox`, `color: blue` |
| **Attributes only** differed (same text) | **no error at all** | **server values kept**: class `box`, `color:red`, `data-w="server"`; computed colour red |

In the second case the page silently shows the server's styles while the component believes it rendered the client's. In `next dev`, the same attribute-only mismatch logged: "A tree hydrated but some attributes of the server rendered HTML didn't match the client properties. This won't be patched up." The message exists only in development.

So **a class or style mismatch is the dangerous kind, because it is the quiet one**. Sources of it: branching on `window`, `localStorage`, the current date or a random value during render; reading a theme from `localStorage` in the first render. Ways out, cheapest first:

1. Make the first render depend only on server-known data (a cookie read on the server, passed as a prop).
2. Let CSS do the choosing: `@media (prefers-color-scheme: dark)`, or a `data-theme` attribute set on `<html>` on the server.
3. Render the stable version first and change it in `useEffect` (the hydrated page flashes once).
4. Use `suppressHydrationWarning` only where a difference is unavoidable and harmless; it hides the warning, it does not make the content agree (Reported in the Next.js documentation).

**Ids.** `useId` returns an id that matches on server and client; the one in the project was `_R_4avb_`. An older style of id with colons (`:r1:`) breaks a selector unless escaped; a plain letters-digits-underscore id does not (check 12). Either way, do not use ids for styling.

### 4.7 CSS-in-JS and Server Components (Reported, not measured)

Per the Next.js documentation, using CSS-in-JS with Server Components and streaming requires the library to support current React and a registry that collects styles during render. styled-components documents native support for React Server Components since version 6.3, with `ThemeProvider` becoming a no-op there and **CSS custom properties recommended for theming** instead (Reported; I did not install or run either). The trade-off is stable: runtime libraries create CSS during render (cost, hydration order issues), while build-time ones (modules, vanilla-extract, StyleX, Tailwind) ship files.

### 4.8 What this lesson cannot tell you

- Webpack builds, Pages Router behaviour, `cssChunking` options and other Next.js versions: not measured.
- Dev server ordering and Fast Refresh: not measured.
- Tailwind, Sass in Next.js, vanilla-extract, StyleX, styled-components, Emotion: not measured.
- Safari and Firefox: not measured.
- Large applications: the project had seven small routes.

### 4.9 Source classification

| Claim | Class | Basis |
|---|---|---|
| Playground checks 1 to 14 (scoping model, specificity, layers, sheet order, custom properties, style-text rule, ids) | Standard behaviour confirmed in Chrome 153, with course tooling for the scoper and style-text helper | in the page |
| Class-name format, chunk files, `data-precedence`, minifier rewrites | Implementation behaviour of Next.js 16.4.6 with Turbopack | **outside the page**, one build |
| Per-route link lists; order after client navigation | Implementation behaviour of that build | **outside the page**, one run |
| Hydration outcomes (text vs attribute mismatch) | Framework behaviour of React 19.3.1 in Next.js 16.4.6 | **outside the page**, one run each; dev message from one `next dev` run |
| Doc statements (chunking order, `cssChunking`, import advice, `suppressHydrationWarning`) | **Reported** | Next.js documentation |
| styled-components RSC behaviour | **Reported** | styled-components documentation |
| Webpack builder, other engines, other libraries | **Not measured** | |

---

## 5. Syntax and examples

```tsx
// components/card.module.css
// .card { padding: 8px; }  .big { font-size: 20px; }  :global(.box) { outline: 1px solid; }
import styles from './card.module.css';

export function Card({ big }: { big?: boolean }) {
  return <div className={[styles.card, big && styles.big, 'box'].filter(Boolean).join(' ')}>…</div>;
}
```

```css
/* app/global.css: weakest tier by construction */
@layer reset, base;
@layer reset { *, *::before, *::after { box-sizing: border-box; } body { margin: 0; } }
@layer base { :root { --brand: rebeccapurple; } body { font: 16px/1.4 system-ui, sans-serif; } }
```

```tsx
// one runtime value, many declarations
<div className={styles.tile} style={{ ['--hue' as any]: hue }}>…</div>
/* .tile { background: hsl(var(--hue) 70% 80%); color: hsl(var(--hue) 50% 30%); } */
```

```tsx
// a server-known theme: no mismatch, no flash
import { cookies } from 'next/headers';
export default async function Root({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get('theme')?.value ?? 'light';
  return <html lang="en" data-theme={theme}><body>{children}</body></html>;
}
```

(The last example is a shape to adapt, not code I ran; check the `cookies()` signature in your Next.js version.)

---

## 6. Step-by-step behaviour: "this page looks different after I navigate"

1. You load `/a`. The HTML links the global file and `a`'s file; `.shared` is red.
2. You click through to `/b`. The client fetches `b`'s stylesheet and adds a link after the existing ones.
3. You click back to `/a`. The router does not remove `b`'s link; the document now has global, a, b in that order.
4. Both `.shared` rules have the same specificity; `b` is later, so `/a` is now blue.
5. A fresh load of `/a` has no `b` link, so it is red again. Reload fixes it, which is why the bug is reported as "intermittent".
6. Fix: stop relying on order. Give each page's rule a module class, or move the shared rule to one place, or put the site-wide rule in a layer.
7. Verify: repeat the navigation loop in a browser or a test and compare computed colours.

---

## 7. Visual demonstration: the playground and the outside-the-page probe

### 7.1 Playground

Save as `play.html` and open it in Chrome. It contains a toy CSS Modules scoper (a regular-expression renamer, not a parser: it handles class selectors and `:global()`, and nothing else), a re-implementation of React's style-object rule, and the layer, order and custom-property checks.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L54 CSS in React and Next.js playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: CSS Modules scoping (a toy scoper), global versus module precedence, order dependence of injected sheets, inline custom properties, React's numeric style rule and hydration-safe ids. Next.js build output and hydration are measured outside the page (see the lesson).</p>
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
  // toy CSS-Modules scoper: renames class selectors outside :global(...) to prefix_name. Not a parser: no at-rules, urls or strings.
  const scopeCss = (css, prefix) => css.replace(/([^{}]+)\{([^{}]*)\}/g, (all, sel, decl) => {
    const s = sel.replace(/:global\(([^)]*)\)/g, (m, g) => g.replace(/\./g, '\u0001')).replace(/\.([A-Za-z_][\w-]*)/g, (m, n) => '.' + prefix + '_' + n).replace(/\u0001/g, '.');
    return s + '{' + decl + '}';
  });
  const names = (css, prefix) => Object.fromEntries([...new Set([...css.replace(/:global\([^)]*\)/g, '').matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]))].map((n) => [n, prefix + '_' + n]));
  const cx = (...a) => a.filter(Boolean).join(' ');
  const UNITLESS = new Set(['line-height', 'opacity', 'z-index', 'flex', 'flex-grow', 'flex-shrink', 'order', 'font-weight', 'zoom', '-webkit-line-clamp']);
  // React's rule as measured in the server HTML (section 7.2): numbers get px unless unitless; custom properties are never touched
  const toStyleText = (o) => Object.entries(o).map(([k, v]) => {
    const prop = k.startsWith('--') ? k : k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()).replace(/^ms-/, '-ms-');
    const val = typeof v === 'number' && v !== 0 && !k.startsWith('--') && !UNITLESS.has(prop) ? v + 'px' : String(v);
    return prop + ':' + val;
  }).join(';');
  const mount = (html, css, fn) => scene(html, async (root) => { for (const c of [].concat(css)) { const st = document.createElement('style'); st.textContent = c; root.append(st); } return fn(root); });
  const col = (root, sel, p = 'color') => getComputedStyle(root.querySelector(sel))[p];

  // ================= checks =================
  (async () => { try {
    const MOD = '.card{color:blue;padding:8px}.card .title{font-weight:700}.title{text-decoration:underline}:global(.box){outline:1px solid red}.a-b{color:orange}';
    const scoped = scopeCss(MOD, 'h1');
    check('the scoper renames local classes and leaves :global classes alone', scoped === '.h1_card{color:blue;padding:8px}.h1_card .h1_title{font-weight:700}.h1_title{text-decoration:underline}.box{outline:1px solid red}.h1_a-b{color:orange}', scoped);
    check('the exported map has one name per local class, a dash name needs bracket access, and :global names are not exported', eq(names(MOD, 'h1'), { card: 'h1_card', title: 'h1_title', 'a-b': 'h1_a-b' }));
    const two = await mount('<div class="x" id="a"></div><div class="y" id="b"></div>', [scopeCss('.x{color:red}', 'm1'), scopeCss('.x{color:blue}', 'm2')], (r) => { r.getElementById('a').className = 'm1_x'; r.getElementById('b').className = 'm2_x'; return [col(r, '#a'), col(r, '#b')]; });
    check('two modules that both define .x do not collide after scoping', eq(two, ['rgb(255, 0, 0)', 'rgb(0, 0, 255)']), two);
    const spec = await mount('<div class="h1_card" id="c"><span class="h1_title" id="t">t</span></div>', scopeCss('.card .title{color:red}.title{color:blue}', 'h1'), (r) => col(r, '#t'));
    check('scoping keeps specificity, so a compound selector still beats a lone class even when the lone one comes later', spec === 'rgb(255, 0, 0)', spec);
    // order dependence of sheets
    const order = await scene('<p class="shared" id="p">p</p>', (root) => {
      const mk = (c) => { const s = document.createElement('style'); s.textContent = '.shared{color:' + c + '}'; return s; };
      const A = mk('red'), B = mk('blue'); const res = {};
      root.append(A); res.aOnly = col(root, '#p'); root.append(B); res.aThenB = col(root, '#p');
      root.append(A); res.bThenA = col(root, '#p'); return res;
    });
    check('with equal specificity the sheet later in the document wins, so injection order decides the page', eq(order, { aOnly: 'rgb(255, 0, 0)', aThenB: 'rgb(0, 0, 255)', bThenA: 'rgb(255, 0, 0)' }), order);
    const lay = await mount('<p class="box" id="p">p</p>', ['@layer base{#p{color:green}}', '.box{color:blue}'], (r) => col(r, '#p'));
    check('an unlayered module rule beats a layered global rule even when the layered selector is an id', lay === 'rgb(0, 0, 255)', lay);
    const lay2 = await mount('<p class="box" id="p">p</p>', ['.box{color:blue}', '@layer base{.box{color:green}}'], (r) => col(r, '#p'));
    check('the same holds when the layered rule comes later', lay2 === 'rgb(0, 0, 255)', lay2);
    // inline custom properties
    const cp = await mount('<div id="t" style="background:hsl(var(--hue) 70% 80%)"><span id="s" style="color:hsl(var(--hue) 50% 30%)">s</span></div>', '', (r) => {
      const t = r.getElementById('t'); t.style.setProperty('--hue', 200); const a = [t.style.getPropertyValue('--hue'), col(r, '#t', 'backgroundColor'), col(r, '#s')];
      t.style.setProperty('--hue', 20); return [...a, col(r, '#t', 'backgroundColor'), col(r, '#s')];
    });
    check('a number written to a custom property stays a number, and every dependent declaration follows one write', eq(cp.slice(0, 2), ['200', 'rgb(168, 216, 240)']) && cp[2] !== cp[4] && cp[3] !== 'rgb(168, 216, 240)', cp);
    const text = toStyleText({ lineHeight: 1.5, width: 100, opacity: 0.5, zIndex: 3, flex: 1, '--n': 5, '--w': 10, WebkitLineClamp: 3, msTransform: 'none', borderRadius: '4px', margin: 0 });
    check('the numeric style rule reproduces the string React rendered on the server', text === 'line-height:1.5;width:100px;opacity:0.5;z-index:3;flex:1;--n:5;--w:10;-webkit-line-clamp:3;-ms-transform:none;border-radius:4px;margin:0', text);
    const lone = await mount('<div id="d" style="line-height:1.5;width:100px">d</div>', '', (r) => [col(r, '#d', 'lineHeight'), col(r, '#d', 'width')]);
    check('a unitless line-height scales with the font, a px width does not', eq(lone, ['24px', '100px']), lone);
    // class joining and ids
    check('cx() joins truthy names and drops false, empty and undefined', cx('a', false && 'b', '', undefined, 'c') === 'a c');
    const ids = [':r1:', '_R_4avb_'].map((i) => { try { document.querySelector('#' + i); return 'ok'; } catch (e) { return e.name; } });
    check('an id containing colons breaks a selector unless escaped; an id of letters, digits and underscores does not', eq(ids, ['SyntaxError', 'ok']) && (() => { try { document.querySelector('#' + CSS.escape(':r1:')); return true; } catch (e) { return false; } })(), ids);
    // global reset in a layer, module utilities unlayered
    const reset = await mount('<p class="m_p" id="p">p</p>', ['@layer reset{#p{margin:0}}', '.m_p{margin:7px}'], (r) => col(r, '#p', 'marginTop'));
    check('a layered reset cannot override an unlayered component rule, even with an id selector', reset === '7px', reset);
    const nm = await mount('<p id="p" style="--w:10;width:calc(var(--w) * 1px)">p</p>', '', (r) => col(r, '#p', 'width'));
    check('a unitless custom property needs calc() to become a length', nm === '10px', nm);
  } catch (e) { check('crash ' + e.name + ': ' + e.message, false); }
  document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`; })();
</script>
```

### 7.2 Outside the page: a Next.js project (`/tmp/l54/app`)

Files (abridged): `app/layout.tsx` imports `global.css` (layers); `components/card.module.css` and `other.module.css` both define `.card`; `app/a/page.tsx` and `app/b/page.tsx` import `a.css` and `b.css` (`.shared` red and blue) and link to each other with `next/link`; `app/num/page.tsx` renders a style object; `components/Bad.tsx` and `Attr.tsx` are Client Components that choose class and colour by `typeof window`; `components/Themed.tsx` sets `--hue` inline and uses `useId`. Commands: `npm i next react react-dom`, `npx next build`, `npx next start -p 3054`, then a Playwright script reading computed styles, the list of `link[rel=stylesheet]`, and the DOM after hydration.

Results are in sections 4.1 to 4.6. One run each, on one machine.

---

## 8. Real-world applications

- A design system consumed by several Next.js apps: tokens as custom properties on `:root`, components as modules, one layered global reset.
- A theme switcher that sets `data-theme` on the server from a cookie and lets CSS do the rest.
- A dashboard tile whose colour comes from data: `--hue` inline, one class.
- A migration from a runtime CSS-in-JS library toward modules, done one component at a time.

---

## 9. Alternatives and trade-offs

| Option | Wins | Costs |
|---|---|---|
| CSS Modules | no collisions, plain CSS, build-time files | cross-component selectors need `:global` or a shared class; ordering between files remains |
| Global CSS in layers | predictable weakest tier, tokens, resets | needs discipline; no scoping |
| Inline style with custom properties | one runtime value, no CSS generation | not for pseudo-classes or media queries |
| Utility classes (Tailwind) | no naming, small CSS | not measured here; HTML carries the design |
| CSS-in-JS at runtime | co-location, props-driven styles | render-time work; Server Component and streaming constraints (Reported) |
| Build-time CSS-in-JS | co-location with files shipped | extra build integration |

---

## 10. Common mistakes and misconceptions

- **"Modules isolate everything."** They rename classes only; ids, elements and attributes stay global in effect.
- **"Import order is stable."** It depends on the route and on history; the same route differed after navigation (section 4.4).
- **Branching on `window` or `localStorage` during render.** The attribute-only mismatch is silent in production (section 4.6).
- **`suppressHydrationWarning` as a cure.** It hides the warning only.
- **Inline styles for hover or media queries.** They cannot express them.
- **A number where a length is needed in a custom property.** Use `calc(var(--w) * 1px)`.
- **Ids from `useId` in selectors.** They are not designed for styling.
- **Global CSS imported in many components.** The docs advise against it (Reported).
- **Treating a console 404 as a CSS bug.** Check the request URL first.

---

## 11. Debugging techniques

1. **List what the page loaded:** `[...document.querySelectorAll('link[rel=stylesheet]')].map(l => l.href)` and compare with the route you think you are on.
2. **Reproduce the navigation path** that produced the problem, then compare computed styles with a direct load.
3. **Find the winning rule** with the cascade tracing from Lesson 52; look at which file it came from.
4. **Check for a hydration mismatch** in `next dev` (the message appears there), then reason about the production build, where attribute-only differences are silent.
5. **Compare server HTML and DOM:** `curl` the page or View Source for the first paint, then inspect the live element.
6. **Read the built CSS** for renamed classes and minifier rewrites.
7. **Check a layered global against an unlayered module** when "my global rule is ignored".

---

## 12. Best practices

- Layer global CSS (`reset`, `base`); keep module CSS unlayered.
- One class name per concept; modules for components; avoid cross-file selectors that share a name.
- Pass tokens from JavaScript through custom properties, not whole style objects.
- Make the first client render equal to the server render; move client-only differences to effects or to CSS.
- Do not depend on stylesheet order between unlayered files.
- Test navigation paths, not only direct loads.
- Re-read the built CSS after upgrading the framework or the builder.
- Keep theme and mode in the server-known tier (cookie, attribute) or in CSS media queries.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in the playground or the Next.js project.

**E1.** Two modules both define `.card`. Do they collide?
<details markdown="1"><summary>Answer</summary>No: the output had `.YjtzeW_card` and `.bdB6Xq_card` (check 3 and section 4.2).</details>

**E2.** `.card .title{color:red}` and `.title{color:blue}` in one module: which colour for a title inside a card?
<details markdown="1"><summary>Answer</summary>Red (check 4): scoping keeps specificity.</details>

**E3.** An element has a layered global `.box{color:green}` and an unlayered module `.card{color:blue}`. Colour?
<details markdown="1"><summary>Answer</summary>Blue (section 4.3; check 6).</details>

**E4.** What does `:global(.box)` become in the build output?
<details markdown="1"><summary>Answer</summary>`.box`.</details>

**E5.** Load `/a`, navigate to `/b`, navigate back. Colour of `.shared` on `/a`?
<details markdown="1"><summary>Answer</summary>Blue; a direct load gives red (section 4.4).</details>

**E6.** What does React emit for `{ width: 100, '--w': 10, lineHeight: 1.5 }`?
<details markdown="1"><summary>Answer</summary>`width:100px;--w:10;line-height:1.5` (check 9).</details>

**E7.** Server renders class `box` and `color:red`; the client wants `nobox` and blue but the text is the same. What is in the DOM after hydration, in production?
<details markdown="1"><summary>Answer</summary>The server's: `box`, red, no error (section 4.6).</details>

**E8.** Why does `querySelector('#:r1:')` throw?
<details markdown="1"><summary>Answer</summary>Colons are not valid in an unescaped id selector; `CSS.escape` fixes it (check 12).</details>

**E9 (project; you run it).** In a Next.js or React project of yours, write down the navigation paths between two routes that import stylesheets with overlapping selectors. Run each path in a browser, compare computed styles with a direct load, and fix any difference with a module, a layer, or specificity. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. What does a CSS Module do to a class name, and what does it not change?
2. Why does an unlayered module beat a layered global?
3. Explain the `/a` → `/b` → `/a` colour change.
4. When is a custom property better than a class, or than an inline style?
5. What does React do to numbers in a style object?
6. What happens in production when only attributes differ between server and client?
7. What does `useId` give you, and what should it not be used for?
8. Why do theme choices belong in a cookie or in CSS?
9. What changes for CSS-in-JS under Server Components (Reported)?
10. Why must you read the built CSS?

---

## 15. Interview preparation

1. "How do CSS Modules work?" — Class renaming, a name map, no change to specificity or order.
2. "A style only breaks after navigating. Why?" — Stylesheet accumulation and document order.
3. "Avoid hydration mismatches in a theme switcher." — Server-known theme or CSS-only; effects for the rest.
4. "Inline style or class?" — Custom property for the runtime value, class for the rest.
5. "How would you mix a global reset with component styles?" — Layer the reset, leave components unlayered.
6. "Is CSS-in-JS dead?" — Runtime ones cost more under Server Components (Reported); build-time ones are fine.
7. Practical: given two routes with overlapping rules, list the navigation sequences that change the result.

---

## 16. Key takeaways

- CSS Modules rename classes; they do not change specificity or order.
- Layer the global CSS and keep components unlayered: the strong tier is predictable.
- Document order depends on navigation history; do not rely on it.
- Pass runtime values as custom properties and let CSS consume them.
- A class or style mismatch at hydration is silent in production and keeps the server's values.
- Make the first render server-known, or let CSS choose.
- Read the built CSS and test navigation paths.
- Unmeasured: webpack builds, other libraries and engines.

---

## 17. References

- Next.js: [CSS](https://nextjs.org/docs/app/getting-started/css), [`cssChunking`](https://nextjs.org/docs/app/api-reference/config/next-config-js/cssChunking), [CSS-in-JS](https://nextjs.org/docs/app/guides/css-in-js), [Preventing flash before hydration](https://nextjs.org/docs/app/guides/preventing-flash-before-hydration).
- React: [`hydrateRoot` and hydration mismatches](https://react.dev/reference/react-dom/client/hydrateRoot), [`useId`](https://react.dev/reference/react/useId), [`<link>` and stylesheet precedence](https://react.dev/reference/react-dom/components/link).
- styled-components: [Advanced usage and React Server Components](https://styled-components.com/docs/advanced).
- CSS Modules specification repository: <https://github.com/css-modules/css-modules>.
- In this course: [Lesson 02](02_cascade_and_inheritance.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 34](34_custom_properties.md), [Lesson 35](35_property_tokens_theming.md), [Lesson 50](50_loading_performance.md), [Lesson 52](52_debugging_methodology.md), [Lesson 53](53_compat_and_tooling.md).

*Say `next` for Lesson 55 — CSS in Angular, Design Systems, Third-party Components (see the roadmap).*
{% endraw %}
