---
layout: default
title: "Capstone P2 — Component Library with Tokens and Theming"
---
# Capstone P2 — Component Library with Tokens and Theming

> Module 26 — Capstone projects · Project 2 of 6
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Capstone P1](P1_saas_dashboard.md) · Next: Capstone P3 — Responsive e-commerce interface *(say `next`)*

**Prerequisites:** Modules 11–12 (required): [Lesson 32](32_architecture_methodologies.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 34](34_custom_properties.md), [Lesson 35](35_property_tokens_theming.md). Useful: [Lesson 45](45_a11y_visual.md) and [Lesson 46](46_a11y_structure_audits.md) (accessibility), [Lesson 55](55_css_in_angular_and_libraries.md) (design systems and third-party CSS), [Lesson 61](61_theming_and_primitives.md) (theming and primitives), [Review R08](R08_review_patterns.md) (Part G is the small version of this project), [Lesson 64](64_interview_senior_architecture.md) (layer contracts).

> **How this project was checked.** Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. The starter page (markup, a third-party sheet and a harness, no CSS) passes **0 / 12** of its own checks. The reference solution in section 9 passes **12 / 12**. I broke the reference **46 ways**: **46** fail at least one check and **0** fail none (section 9.1 explains each). **Not measured:** other engines, real devices, screen readers, real operating-system high-contrast themes, real performance and visual quality. No web sources were used.
>
> **What went wrong, kept in view.** (1) My first harness gave the empty starter **1 / 12**: the contrast check passed because the browser's own button colours already have enough contrast in both "themes" when nothing changes. It now also requires the page background to change between themes by a large luminance difference. (2) My first run of the focus check failed on the reference because a disabled button cannot take focus; disabled controls are now excluded. (3) The first density bound (6 to 12px shorter) let a density of 0.5 pass, because the button's content keeps it from shrinking below 28px, a difference of exactly 12; the bound is now 6 to 10px. (4) Removing the text colour from the theme islands, and replacing the warning tint with a flat colour, survived my first mutation run; the harness now measures island text contrast and requires four `color-mix()` rules. (5) A fixed-height input survived until the harness measured the input height (40px).

---

## 1. The brief

You are building the first release of "Prism", a small component library for a company with a light theme, a dark theme, a compact mode and a third-party widget stylesheet that arrives after yours. **You write only CSS.** The markup is a gallery of the components in their states; the harness (a script you must not edit) measures twelve properties of the result and prints `N / 12 checks pass` in the console and in the tab title.

The point of the project is the **contract**: a layer order that survives the vendor sheet, two tiers of tokens, components that read only semantic tokens, a public hook and a private variable per component, density and themes switched by one attribute each.

**Time:** about 3 to 4 hours for a first pass, plus review.

## 2. What you practise

- A layer contract with a vendor layer below your components (Lesson 33, Lesson 64).
- Primitive and semantic tokens, and theme islands that re-theme a subtree (Lessons 35 and 61).
- Variants and sizes through attributes, private variables and a public hook.
- Derived states with `color-mix()`; density through one unitless token.
- Accessible colour pairs, focus outlines, targets, error states that do not rely on colour alone, reduced motion and forced colours.

## 3. Rules

1. Edit the `<style id="lib-css">` only. Do not edit the markup, the vendor sheet or the harness.
2. One `@layer` order statement of at least five layers, with `vendor` **below** your components; every rule inside a layer; no `!important`; no id selectors; 30 to 200 rules.
3. No JavaScript of your own and no external files.
4. Components may use semantic tokens only; colour literals live in the tokens layer.
5. Make the checks pass **for the right reason**, then do the manual checks of section 7.

## 4. Requirements and the check that measures each

| # | Requirement | Check | Measured how |
|---|---|---|---|
| R1 | Layer statement (5+ layers), 30–200 rules, none unlayered, none with `!important`, no ids | 1 | walks the parsed `cssRules` |
| R2 | Primitive tokens (20+ custom properties in the tokens layer); ten semantic tokens (`--surface`, `--ink`, `--muted`, `--line`, `--accent`, `--on-accent`, `--danger`, `--on-danger`, `--success`, `--warning`) of which at least eight differ between light and dark; no colour literal in the components layer | 2 | computed custom properties, rule text |
| R3 | The vendor sheet loads after yours and still loses (primary button not hot pink, not square, text not black; badge not orange) | 3 | computed styles |
| R4 | Any element with `data-theme` re-themes its subtree and paints its own surface and ink; a dark island is dark, a light island inside it is light, the page is unchanged | 4 | luminance of backgrounds, contrast of island text |
| R5 | Thirteen text pairs at 4.5:1 or more in both themes (buttons, badges, alert, input, label, placeholder, error); the page background really changes | 5 | contrast ratio from computed colours |
| R6 | Button variants (primary, secondary, ghost, danger) read the tokens; a public `--btn-bg` hook from an ancestor wins; a disabled look with `cursor: not-allowed` | 6 | computed colours and cursor |
| R7 | Sizes 32, 40 and 48px; font sizes grow; compact density makes the medium button 6 to 10px shorter; a comfortable island inside it restores 40; the input is 40px | 7 | rectangles |
| R8 | Every enabled button and input has a focus outline of 2px or more and is at least 24×24 | 8 | `focus()`, computed outline, rectangle |
| R9 | The field error is hidden until `aria-invalid="true"`; then the border takes the danger colour and the error text has a symbol (not colour alone) | 9 | computed display, border colour, `::before` content |
| R10 | A `data-size="lg"` card does not pass its padding to a nested card (16 inside, 24 outside); a plain card is 16; an ancestor's `--card-pad: 4px` still applies | 10 | computed padding |
| R11 | A button transition exists; `prefers-reduced-motion: reduce` and `forced-colors: active` rules each hold a declaration | 11 | computed style and a static rule scan (it proves the rule exists, not that it works) |
| R12 | A `:hover` rule in the components layer derives its colour with `color-mix()`; the badge and alert tints are derived too (four `color-mix()` rules in all) | 12 | static rule scan |

## 5. Measured reference numbers (Chrome 153, reference solution)

| Measure | Result |
|---|---|
| Contrast, light theme (primary, secondary, danger button, neutral, success, warning and danger badge, alert, input, ghost, label, placeholder, error) | 6.7, 14.8, 6.57, 14.8, **4.64**, 5.98, 5.31, 5.31, 16.88, 6.7, 16.88, 7.56, 6.57 |
| Contrast, dark theme, same order | 8.96, 12.28, 9.04, 12.28, 8.59, 8.49, 6.75, 6.75, 14.32, 8.26, 14.32, 7.52, 8.5 |
| Heights of small, medium, large, compact medium, comfortable-again medium, input | 32, 40, 48, **32**, 40, 40 px |
| Padding of large card, nested card, wrapped card (hook 4px), plain card | 24, 16, 4, 16 px |

The tightest pair is the light-theme success badge at 4.64:1 (a tint of the success colour with text in the success colour). A slightly lighter green fails; the failing mutation in section 9.1 shows it.

## 6. The starter file

Save as `library.html`, open it in Chrome and open the console. It scores 0 / 12.

```html
<!doctype html>
<html lang="en" data-theme="light">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>P2 — Component library</title>
<style id="lib-css">
/* TODO: your CSS, and only CSS (the markup and the vendor sheet are given). Requirements:
   - one @layer order statement of at least five layers that puts the third-party layer "vendor" BELOW your components; every rule inside a layer;
     no !important, no id selectors, 30 to 200 rules;
   - tokens in two tiers: primitive colours, and ten semantic tokens (--surface, --ink, --muted, --line, --accent, --on-accent, --danger, --on-danger, --success, --warning)
     that change with data-theme; components use semantic tokens and contain no colour literal; any [data-theme] element paints its own surface and ink;
   - .btn with data-variant primary (default look), secondary, ghost, danger; data-size sm, md, lg (32, 40, 48px); a public hook --btn-bg; a disabled look;
     a hover derived with color-mix(); a transition;
   - data-density="compact" on an ancestor makes controls 6 to 12px shorter, data-density="comfortable" restores them, with no per-component density rules;
   - .badge and .alert with data-tone neutral, success, warning, danger, tints derived with color-mix();
   - .field with a label, an input and an error that appears only when the input has aria-invalid="true" (border in the danger colour and a symbol before the text);
   - .card with a public hook --card-pad and a data-size="lg" variant that does not leak into a nested card;
   - focus outlines of 2px or more, targets of 24 by 24 or more, all text pairs at 4.5:1 in light and dark;
   - media rules for prefers-reduced-motion: reduce and forced-colors: active. */
</style>
<style id="vendor">
  /* given: a third-party widget stylesheet that arrives AFTER yours; do not edit */
  @layer vendor { .btn { background: hotpink; color: #000; border-radius: 0; } .badge { background: orange; } }
</style>
<main class="lib" id="lib">
  <section id="buttons">
    <button class="btn" data-variant="primary" id="b-primary">Primary</button>
    <button class="btn" data-variant="secondary" id="b-secondary">Secondary</button>
    <button class="btn" data-variant="ghost" id="b-ghost">Ghost</button>
    <button class="btn" data-variant="danger" id="b-danger">Danger</button>
    <button class="btn" data-variant="primary" disabled id="b-dis">Disabled</button>
    <button class="btn" data-variant="primary" data-size="sm" id="b-sm">Small</button>
    <button class="btn" data-variant="primary" id="b-md">Medium</button>
    <button class="btn" data-variant="primary" data-size="lg" id="b-lg">Large</button>
    <span id="hook" style="--btn-bg: rgb(0, 128, 0)"><button class="btn" data-variant="primary" id="b-hook">Hooked</button></span>
  </section>
  <section id="density-box" data-density="compact">
    <button class="btn" data-variant="primary" id="b-compact">Compact</button>
    <div id="comfy" data-density="comfortable"><button class="btn" data-variant="primary" id="b-comfy">Comfortable again</button></div>
  </section>
  <section id="badges">
    <span class="badge" data-tone="neutral" id="bd-neutral">Neutral</span>
    <span class="badge" data-tone="success" id="bd-success">Paid</span>
    <span class="badge" data-tone="warning" id="bd-warning">Pending</span>
    <span class="badge" data-tone="danger" id="bd-danger">Failed</span>
    <div class="alert" role="alert" data-tone="danger" id="alert">Payment failed. Try another card.</div>
  </section>
  <section id="fields">
    <div class="field" id="field"><label for="email">Email</label><input id="email" type="email" aria-describedby="email-err" placeholder="you@example.com"><p class="field-error" id="email-err">Enter a valid email address.</p></div>
  </section>
  <section id="cards">
    <div class="card" data-size="lg" id="card-lg"><div class="card" id="card-in">Nested card</div></div>
    <div id="card-wrap" style="--card-pad: 4px"><div class="card" id="card-w">Wrapped card</div></div>
    <div class="card" id="card-plain">Plain card</div>
  </section>
  <section id="dark" data-theme="dark">
    <div class="card" id="card-d"><button class="btn" data-variant="primary" id="b-dark">Dark primary</button> <span class="badge" data-tone="success" id="bd-dark">Paid</span></div>
    <div id="lit" data-theme="light"><div class="card" id="card-l"><button class="btn" data-variant="primary" id="b-lit">Light again</button></div></div>
  </section>
</main>
<script id="harness">
  /* given: self-checking harness. Do not edit. */
  const $ = (s) => document.querySelector(s), cs = (e, p) => getComputedStyle(typeof e === 'string' ? $(e) : e)[p];
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  const bgOf = (e) => { for (let n = typeof e === 'string' ? $(e) : e; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c[3] > 250) return c; } return [255, 255, 255, 255]; };
  const fg = (e) => rgb(cs(e, 'color'));
  const layerRules = () => { const out = []; const walk = (rs, path) => { for (const r of rs) { if (r instanceof CSSLayerBlockRule) walk(r.cssRules, path ? path + '.' + r.name : r.name); else if (r.cssRules && r.selectorText === undefined) walk(r.cssRules, path + (r.conditionText ? '@' + r.conditionText : '')); else if (r.selectorText !== undefined) out.push({ r, layer: path }); } }; const s = document.getElementById('lib-css').sheet; walk(s.cssRules, ''); return out; };
  const statement = () => [...document.getElementById('lib-css').sheet.cssRules].find((r) => r instanceof CSSLayerStatementRule);
  const inLayer = (x, name) => x.layer === name || x.layer.startsWith(name + '.') || x.layer.startsWith(name + '@');
  const LITERAL = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(|\boklab\(|\b(white|black|red|blue|green|gray|grey|orange|pink|hotpink|yellow)\b/i;
  const setTheme = async (t) => { document.documentElement.dataset.theme = t; await settle(350); };
  const pairs = () => { const out = []; for (const [id] of [['#b-primary'], ['#b-secondary'], ['#b-danger'], ['#bd-neutral'], ['#bd-success'], ['#bd-warning'], ['#bd-danger'], ['#alert'], ['#email']]) out.push(ratio(fg(id), bgOf(id))); out.push(ratio(fg('#b-ghost'), bgOf(document.getElementById('b-ghost').parentElement))); out.push(ratio(fg('.field label'), bgOf('.field label'))); out.push(ratio(rgb(getComputedStyle($('#email'), '::placeholder').color), bgOf('#email'))); out.push(ratio(fg('#email-err'), bgOf('#email-err'))); return out; };
  const checks = [
    ['1 governance: a layer statement of at least five layers, 30 to 200 rules, none unlayered, none with !important, no id selectors', async () => {
      const st = statement(), rs = layerRules(); return !!st && st.nameList.length >= 5 && rs.length >= 30 && rs.length <= 200 && rs.every((x) => x.layer !== '') && rs.every((x) => !/!important/.test(x.r.cssText)) && rs.every((x) => !/#/.test(x.r.selectorText));
    }],
    ['2 token tiers: primitives in the tokens layer, ten semantic tokens that change with the theme, and no colour literal in the components layer', async () => {
      const rs = layerRules(), names = ['--surface', '--ink', '--muted', '--line', '--accent', '--on-accent', '--danger', '--on-danger', '--success', '--warning'];
      const light = names.map((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()); const darkEl = $('#card-d'); const dark = names.map((n) => getComputedStyle(darkEl).getPropertyValue(n).trim());
      const prim = rs.filter((x) => inLayer(x, 'tokens')).flatMap((x) => [...x.r.style].filter((p) => p.startsWith('--'))); const lit = rs.filter((x) => inLayer(x, 'components')).filter((x) => LITERAL.test(x.r.cssText.replace(/color-mix\(in oklab/g, 'color-mix(in o')));
      return light.every(Boolean) && dark.every(Boolean) && names.filter((n, i) => light[i] !== dark[i]).length >= 8 && prim.length >= 20 && lit.length === 0;
    }],
    ['3 vendor containment: the library beats an unlayered-looking third-party sheet that loads after it (not hotpink, not square, badge not orange)', async () => {
      const b = rgb(cs('#b-primary', 'backgroundColor')), bd = rgb(cs('#bd-success', 'backgroundColor')); return !same(b, [255, 105, 180]) && !same(bd, [255, 165, 0]) && parseFloat(cs('#b-primary', 'borderTopLeftRadius')) >= 4 && !same(fg('#b-primary'), [0, 0, 0]);
    }],
    ['4 theming: one attribute re-themes a subtree; a dark island is dark, a light island inside it is light, and the page is unchanged', async () => {
      await setTheme('light'); const page = lum(bgOf('#b-primary'.replace('#b-primary', '#buttons'))); const d = lum(bgOf('#card-d')), l = lum(bgOf('#card-l'));
      const bd = rgb(cs('#b-dark', 'backgroundColor')), bl = rgb(cs('#b-lit', 'backgroundColor')), bp = rgb(cs('#b-primary', 'backgroundColor'));
      return page > 0.8 && d < 0.1 && l > 0.7 && ratio(fg('#card-d'), bgOf('#card-d')) >= 4.5 && ratio(fg('#card-l'), bgOf('#card-l')) >= 4.5 && same(bl, bp) && !same(bd, bp) && lum(bgOf('#dark')) < 0.1 && lum(bgOf('#lit')) > 0.8;
    }],
    ['5 contrast: thirteen text pairs reach 4.5:1 in the light and the dark theme', async () => {
      const inp = $('#email'); inp.setAttribute('aria-invalid', 'true'); const out = [];
      const pg = []; for (const t of ['light', 'dark']) { await setTheme(t); out.push(...pairs()); pg.push(lum(bgOf('#buttons'))); } inp.removeAttribute('aria-invalid'); await setTheme('light'); return out.length === 26 && out.every((r) => r >= 4.5) && Math.abs(pg[0] - pg[1]) > 0.5;
    }],
    ['6 buttons: variants from tokens, a public hook from an ancestor, a disabled state', async () => {
      await setTheme('light'); const acc = rgb(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), dan = rgb(getComputedStyle(document.documentElement).getPropertyValue('--danger').trim());
      const g = (s) => rgb(cs(s, 'backgroundColor'));
      return same(g('#b-primary'), acc) && same(g('#b-danger'), dan) && !same(g('#b-secondary'), acc) && g('#b-ghost')[3] === 0 && same(g('#b-hook'), [0, 128, 0, 255]) && same(g('#b-primary'), acc) && cs('#b-dis', 'cursor') === 'not-allowed' && !same(g('#b-dis'), acc);
    }],
    ['7 sizes and density: small, medium and large are 32, 40 and 48px high; a compact ancestor makes medium 6 to 10px shorter, the input is 40px high and a comfortable island inside it restores 40', async () => {
      const h = (s) => Math.round($(s).getBoundingClientRect().height * 10) / 10; const sm = h('#b-sm'), md = h('#b-md'), lg = h('#b-lg'), cp = h('#b-compact'), cf = h('#b-comfy');
      return Math.abs(sm - 32) < 1 && Math.abs(md - 40) < 1 && Math.abs(lg - 48) < 1 && md - cp >= 6 && md - cp <= 10 && Math.abs(h('#email') - 40) < 1 && Math.abs(cf - 40) < 1 && parseFloat(cs('#b-sm', 'fontSize')) < parseFloat(cs('#b-md', 'fontSize')) && parseFloat(cs('#b-md', 'fontSize')) < parseFloat(cs('#b-lg', 'fontSize'));
    }],
    ['8 focus and targets: every button and input shows an outline of at least 2px on focus and is at least 24 by 24', async () => {
      return [...document.querySelectorAll('.lib button:not(:disabled), .lib input')].every((e) => { e.focus(); const r = e.getBoundingClientRect(), s = getComputedStyle(e); return document.activeElement === e && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && r.width >= 24 && r.height >= 24; });
    }],
    ['9 field: the error is hidden until aria-invalid, then shown with the danger colour on the border and a symbol, not by colour alone', async () => {
      const inp = $('#email'), err = $('#email-err'); inp.removeAttribute('aria-invalid'); await settle(30); const hidden = cs(err, 'display') === 'none', b0 = rgb(cs(inp, 'borderTopColor'));
      inp.setAttribute('aria-invalid', 'true'); await settle(30); const shown = cs(err, 'display') !== 'none', b1 = rgb(cs(inp, 'borderTopColor')), sym = getComputedStyle(err, '::before').content; inp.removeAttribute('aria-invalid');
      const dan = rgb(getComputedStyle(document.documentElement).getPropertyValue('--danger').trim()); return hidden && shown && !same(b0, b1) && same(b1, dan) && sym !== 'none' && sym !== 'normal' && sym.length > 2;
    }],
    ['10 cards: a large card does not pass its padding to a nested card, a plain card is 16px, an ancestor can still set the hook', async () => {
      const p = (s) => cs(s, 'paddingTop'); return p('#card-lg') === '24px' && p('#card-in') === '16px' && p('#card-w') === '4px' && p('#card-plain') === '16px';
    }],
    ['11 motion and forced colours: a button transition exists, and reduced-motion and forced-colors media rules each hold a declaration', async () => {
      const rs = layerRules(); const has = (re) => rs.some((x) => re.test(x.layer) && x.r.style.length > 0);
      return parseFloat(cs('#b-primary', 'transitionDuration')) > 0 && has(/prefers-reduced-motion:\s*reduce/) && has(/forced-colors:\s*active/);
    }],
    ['12 derived states: a :hover rule in the components layer derives its colour with color-mix, and the badge tints are derived too', async () => {
      const rs = layerRules().filter((x) => inLayer(x, 'components')); return rs.some((x) => /:hover/.test(x.r.selectorText) && /color-mix\(/.test(x.r.cssText)) && rs.filter((x) => /color-mix\(/.test(x.r.cssText)).length >= 4;
    }],
  ];
  addEventListener('load', async () => {
    await settle(200); let ok = 0;
    for (const [n, f] of checks) { let v = false; try { v = await f(); } catch (e) { console.log(e.message); } ok += v ? 1 : 0; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass'); document.title = ok + ' / ' + checks.length;
  });
</script>
```

## 7. How to work, and the manual checks the harness cannot do

Suggested order (judgment): the layer statement → primitives → semantic tokens in light and dark → the base layer (island paint, focus) → button → badge and alert → field → card → density → motion and forced colours.

After the harness reports 12 / 12, do these by hand:

1. **Break the contract on purpose:** move `vendor` to the end of the layer statement and watch checks 3, 4, 5 and 6 fail. Then restore it.
2. **Keyboard only:** Tab through the gallery; every stop has a visible ring that is not clipped by a neighbour; the disabled button is skipped.
3. **DevTools rendering panel:** emulate `prefers-reduced-motion: reduce` and forced colours. Does every control keep a visible edge in forced colours? Does the error still say "invalid" without colour?
4. **Zoom to 200%** and enlarge the font in the browser settings; nothing overlaps.
5. **Theme the library from outside:** write a third theme (a brand) as a page-level override that sets only semantic tokens, and check whether any component needs changing. If one does, the component was reading a primitive.
6. **Read your CSS as a reviewer** (Lesson 63): any `transition: all`, `outline: none`, colour literal in a component, or id selector?

## 8. Hints (open one at a time)

<details markdown="1"><summary>Hint 1 — layers</summary>

The statement must come first and list `vendor` before `components`: a layer first mentioned later is ordered later, and the vendor sheet is loaded after yours (Lesson 33, check S1 and S5 of Lesson 64).
</details>

<details markdown="1"><summary>Hint 2 — tokens</summary>

Put primitives on `:root`. Put the semantic tokens on `:root, [data-theme]` (so every island re-resolves them) and the dark values on `[data-theme="dark"]`. A theme island also needs `background` and `color` on `[data-theme]`, or text inside it keeps the page's ink.
</details>

<details markdown="1"><summary>Hint 3 — the button</summary>

Give `.btn` private variables (`--_bg`, `--_fg`, `--_h`) that read the public hook (`var(--btn-bg, var(--accent))`), and let the variants re-declare only the private ones. Derive hover from the private background with `color-mix()`.
</details>

<details markdown="1"><summary>Hint 4 — density</summary>

One unitless custom property (`--density`) multiplied into the control heights; the compact and comfortable attributes only change that property. The inherited property flows into nested islands, so the nested `comfortable` island must set it back to 1.
</details>

<details markdown="1"><summary>Hint 5 — the card</summary>

A public custom property that a variant sets is inherited by nested cards. Let the variant set the **private** variable instead, and have each `.card` derive its private variable from the public hook again (Lesson 61).
</details>

## 9. Reference solution (open after you have tried)

<details markdown="1"><summary markdown="span">CSS that passes 12 / 12 (replace the contents of `<style id="lib-css">` in the starter)</summary>

```css
@layer vendor, reset, tokens, base, components, utilities;

@layer reset {
  *, ::before, ::after { box-sizing: border-box; }
  body, p { margin: 0; }
}

@layer tokens {
  :root {
    --blue-600: #1d4ed8; --blue-300: #8ab4ff; --blue-950: #0b1220;
    --gray-0: #ffffff; --gray-100: #eef0f4; --gray-300: #d0d5dd; --gray-600: #4b5563; --gray-900: #1a1d23;
    --gray-d1: #181b21; --gray-d2: #232831; --gray-d-line: #3b424e; --gray-d-muted: #a3acb9; --gray-d-ink: #e8eaee;
    --red-700: #b42318; --red-300: #ff9b91; --red-950: #2a0a07;
    --green-700: #067647; --green-300: #6ce9a6; --amber-800: #93370d; --amber-300: #fec84b;
    --density: 1; --radius: 6px;
  }
  :root, [data-theme] {
    color-scheme: light;
    --surface: var(--gray-0); --surface-2: var(--gray-100); --ink: var(--gray-900); --muted: var(--gray-600); --line: var(--gray-300);
    --accent: var(--blue-600); --on-accent: var(--gray-0); --danger: var(--red-700); --on-danger: var(--gray-0);
    --success: var(--green-700); --warning: var(--amber-800);
  }
  [data-theme="dark"] {
    color-scheme: dark;
    --surface: var(--gray-d1); --surface-2: var(--gray-d2); --ink: var(--gray-d-ink); --muted: var(--gray-d-muted); --line: var(--gray-d-line);
    --accent: var(--blue-300); --on-accent: var(--blue-950); --danger: var(--red-300); --on-danger: var(--red-950);
    --success: var(--green-300); --warning: var(--amber-300);
  }
  [data-density="compact"] { --density: 0.8; }
  [data-density="comfortable"] { --density: 1; }
}

@layer base {
  html, [data-theme] { background: var(--surface); color: var(--ink); }
  body { font: 16px/1.5 system-ui, sans-serif; }
  .lib { display: grid; gap: 16px; padding: 16px; }
  .lib > section { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
}

@layer components {
  .btn {
    --_bg: var(--btn-bg, var(--accent)); --_fg: var(--btn-fg, var(--on-accent)); --_h: calc(var(--control-h, 40px) * var(--density, 1));
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    min-height: var(--_h); padding-inline: 16px; font: inherit; font-size: var(--control-fs, 1rem); font-weight: 600;
    background-color: var(--_bg); color: var(--_fg); border: 1px solid transparent; border-radius: var(--radius); cursor: pointer;
    transition: background-color 0.15s;
  }
  .btn[data-variant="secondary"] { --_bg: var(--btn-bg, var(--surface-2)); --_fg: var(--ink); border-color: var(--line); }
  .btn[data-variant="ghost"] { --_bg: var(--btn-bg, transparent); --_fg: var(--accent); }
  .btn[data-variant="danger"] { --_bg: var(--btn-bg, var(--danger)); --_fg: var(--on-danger); }
  .btn[data-size="sm"] { --control-h: 32px; --control-fs: 0.875rem; }
  .btn[data-size="lg"] { --control-h: 48px; --control-fs: 1.125rem; }
  .btn:hover:not(:disabled) { background-color: color-mix(in oklab, var(--_bg), var(--ink) 12%); }
  .btn:disabled { --_bg: var(--surface-2); --_fg: var(--muted); cursor: not-allowed; }

  .badge {
    --_f: var(--ink); --_b: var(--surface-2);
    display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 0.8125rem; font-weight: 600; background: var(--_b); color: var(--_f);
  }
  .badge[data-tone="success"], .alert[data-tone="success"] { --_f: var(--success); --_b: color-mix(in oklab, var(--success) 14%, var(--surface)); }
  .badge[data-tone="warning"] { --_f: var(--warning); --_b: color-mix(in oklab, var(--warning) 14%, var(--surface)); }
  .badge[data-tone="danger"], .alert[data-tone="danger"] { --_f: var(--danger); --_b: color-mix(in oklab, var(--danger) 14%, var(--surface)); }

  .alert { padding: 12px 16px; border-left: 4px solid var(--_f, var(--line)); border-radius: var(--radius); background: var(--_b, var(--surface-2)); color: var(--_f, var(--ink)); }

  .field { display: grid; gap: 4px; min-width: 240px; }
  .field label { font-weight: 600; color: var(--ink); }
  .field input { min-height: calc(40px * var(--density, 1)); padding-inline: 12px; font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); }
  .field input::placeholder { color: var(--muted); }
  .field input[aria-invalid="true"] { border-color: var(--danger); }
  .field-error { display: none; color: var(--danger); font-size: 0.875rem; }
  .field-error::before { content: "⚠ "; }
  .field:has([aria-invalid="true"]) .field-error { display: block; }

  .card { --_pad: var(--card-pad, 16px); padding: var(--_pad); background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--radius); }
  .card[data-size="lg"] { --_pad: 24px; }
}

@layer utilities {
  @media (prefers-reduced-motion: reduce) { *, ::before, ::after { transition-duration: 0s; animation-duration: 0s; } }
  @media (forced-colors: active) { .btn, .badge, .card, .alert, .field input { border: 1px solid ButtonText; } }
}
```

Design notes: the statement lists `vendor` first so the third-party sheet, which arrives last, still ranks lowest. The semantic tokens sit on `:root, [data-theme]` so a light island inside a dark one resolves its own values; `[data-theme]` also paints surface and ink. Components use private variables and read the public hooks. Reduced motion lives in the last layer so it needs no `!important`.
</details>

### 9.1 How the harness was tested

| Test | Result |
|---|---|
| Starter (no CSS) | 0 / 12 |
| Reference | 12 / 12 |
| 46 breakages of the reference | **46 caught**, 0 survivors |

Every mutation changes one thing in the reference and is run through the same harness. The groups were: layer contract (6), tokens and themes (7), button (5), sizes and density (8), focus (2), field (4), card (2), motion (3), derived colours (2), and single-colour contrast edits (7). Every one failed at least one check, and the check numbers agree with the intent (for example, moving `vendor` last fails 3, 4, 5 and 6). **No survivors in the final run.** Four mutations survived an earlier run of a weaker harness (island text colour, density 0.5, flat tints, a short input); the harness was tightened and they are now caught. A mutation that fails only the contrast check (such as lightening the success colour) shows that check 5 is sensitive to a single pair. **Not measured:** mutations that are correct in Chrome but wrong in other engines.

## 10. What the checks do not cover

- Visual quality, spacing rhythm, type scale and brand fit.
- Other engines (`color-mix()`, `:has()`, layers and `@layer` statements are used as Chrome 153 behaves; their support elsewhere is not re-checked in this project).
- Real hover and active states: the harness cannot hover, so check 12 is a static scan of the rule text.
- Components beyond the gallery (menus, dialogs, tables; see Lessons 59–60).
- Real screen readers and real forced-colours themes.

## 11. Self-assessment rubric (judgment; you score yourself)

| Area | 0 | 1 | 2 |
|---|---|---|---|
| Harness | under 8 / 12 | 8–11 / 12 | 12 / 12 |
| Manual checks of section 7 | none done | some done | all six done and written down |
| Token tiers | colours in components | semantic tokens used | only semantic tokens in components; a brand theme needs no component change |
| Component API | variants by classes | attributes and private variables | attributes, private variables, a documented public hook |
| Cascade contract | rules scattered | layers used | layers used, vendor below, order explained in a comment |
| Accessibility | passes the harness only | keyboard pass | keyboard, zoom and forced colours checked |
| Explanation | cannot say why | says what | says why, the cost and what would change the design |

Scoring: under 7 points, repeat the weak areas (Lessons 33–35, 61 and R08); 7–10, polish; 11–14, move on to P3. This project is **not marked complete** until you confirm.

## 12. Extensions (optional)

1. Add a `data-density="spacious"` level and a size `xl`; keep the checks green.
2. Add a brand theme with `oklch()` primitives and prove the contrast pairs again with the harness' function.
3. Register the semantic colour tokens with `@property` and animate the theme change (Lesson 61 measured the effect on a subtree).
4. Add a `Switch` and a `Tabs` component using native controls and `:has()`.
5. Publish the library as two files (tokens, components) and check that the layer statement still wins in either load order (Lesson 64, check S5).

## 13. Explaining it in an interview

Prepare a two-minute answer: the constraint ("a vendor sheet we do not control, two themes, a compact mode"), the mechanism (a layer order with vendor below, two token tiers, private variables and one density property), the cost (a convention that every rule is layered; theme islands repaint), the check ("moving `vendor` to the end fails four checks") and what you did not test (other engines, real hover, assistive technology).

## 14. Reflection questions

1. Which token would you have to rename to rebrand, and did any component need to change?
2. Where did you reach for a primitive in a component, and why?
3. Which check could you have satisfied with a wrong implementation?
4. How would the library behave if the vendor sheet were **unlayered**? What would you change?
5. What would you add to the harness?

## 15. Key takeaways

- A layer contract is the only defence against a sheet you do not control, and unlayered CSS beats every layer.
- Primitives and semantics are two tiers; components read the semantic tier only.
- Semantic tokens belong on `:root, [data-theme]` so nested themes re-resolve; the island also paints its own surface and ink.
- A public hook plus a private variable gives both an override point and leak safety.
- Density is one unitless property; nested islands must reset it.
- Contrast is a property of pairs in each theme; measure it from computed colours.
- Do not rely on colour alone: the error has a symbol.
- A passing harness is evidence, not proof; do the manual checks.

## 16. References

- In this course: [Lesson 32](32_architecture_methodologies.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 34](34_custom_properties.md), [Lesson 35](35_property_tokens_theming.md), [Lesson 45](45_a11y_visual.md), [Lesson 46](46_a11y_structure_audits.md), [Lesson 55](55_css_in_angular_and_libraries.md), [Lesson 61](61_theming_and_primitives.md), [Lesson 63](63_interview_2.md), [Lesson 64](64_interview_senior_architecture.md), [Review R08](R08_review_patterns.md), [Capstone P1](P1_saas_dashboard.md).
- MDN (starting points, not opened this session): [`@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [`color-mix()`](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/color-mix), [CSS custom properties](https://developer.mozilla.org/en-US/docs/Web/CSS/Using_CSS_custom_properties), [`:has()`](https://developer.mozilla.org/en-US/docs/Web/CSS/:has), [`forced-colors`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors).

---

*Say `next` for Capstone P3 — Responsive e-commerce interface (see the roadmap).*
