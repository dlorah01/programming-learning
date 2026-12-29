---
layout: default
title: "Capstone P6 — Light/Dark Design System"
---
# Capstone P6 — Light/Dark Design System

> Module 26 — Capstone projects · Project 6 of 6 (the last)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Capstone P5](P5_form_system.md) · Next: none — every lesson, review and capstone in the roadmap has been delivered

**Prerequisites:** all modules; this project uses most of them. The closest lessons: [Lesson 31](31_container_queries.md) (containers), [Lesson 33](33_layers_nesting_scope.md) (layers), [Lesson 34](34_custom_properties.md) and [Lesson 35](35_property_tokens_theming.md) (tokens), [Lesson 43](43_logical_writing_multicol.md) (logical properties), [Lesson 45](45_a11y_visual.md) and [Lesson 46](46_a11y_structure_audits.md) (accessibility), [Lesson 51](51_rendering_performance.md) (`content-visibility`), [Lesson 61](61_theming_and_primitives.md) (theming), [Lesson 64](64_interview_senior_architecture.md) (layer contracts), and [Capstone P2](P2_component_library.md) (the smaller version of this project).

> **How this project was checked.** Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless, 15px scrollbars), 2026-11-28. The starter page (markup, no CSS, a harness) passes **0 / 12** of its own checks. The reference in section 9 passes **12 / 12**. I broke the reference **84 ways**: **84** fail at least one check and **0** fail none (section 9.1 lists the equivalent ones I removed and what the checks do not see). System mode and print cannot be switched from inside the page, so they were measured with a separate script (section 5.1). **Not measured:** other engines, real devices, screen readers, real forced-colours themes, real printing, performance on real pages. No web sources were used.
>
> **What went wrong, kept in view.** (1) My first harness read the computed value of `--surface` and would have compared the token text `light-dark(…)` with itself; it now resolves each token through a probe element in each theme. (2) My first run failed three checks on the reference for reasons that were mine: only three rules used `color-mix()` (four were required), the contrast list had 19 pairs not 22, and the cards did not transition (only the page did). (3) The first mutation run had survivors: an alert tone colour that never reached a measured pair (the harness now also measures the alert icons at 3:1), a placeholder faded with `opacity` (the harness now applies the opacity), a literal-colour semantic token (the harness now requires `var()` in semantic tokens), and an `h1` in `px` (the harness now measures it at a 200% root font). (4) Four mutations were equivalent at the widths I test (section 9.1).

---

## 1. The brief

You are building the style layer of "Atlas", a small design system with a documentation page. The page shows buttons, alerts, cards in two container widths, a form, code, a right-to-left block and long filler sections. Visitors can pick **Light**, **Dark** or **System**; the buttons that would do it are given (without script). **You write only CSS.** A harness (do not edit it) renders your page at 1200, 600 and 360px wide in hidden frames, switches `data-theme` on `<html>` itself, measures twelve properties and prints `N / 12 checks pass` in the console and in the tab title.

This is the last project: it asks you to combine layers, tokens, `light-dark()`, container queries, logical properties, accessibility, motion, performance and print in one system and to defend the choices.

**Time:** about 5 to 6 hours for a first pass, plus review.

## 2. What you practise

- A layer contract with a print layer last, and two token tiers (primitives, semantics).
- Three theme modes: light, dark and system, plus theme islands (`data-theme` on any element), with `color-scheme` so native controls and scrollbars follow.
- `light-dark()` with `var()` inside tokens, and `color-mix()` for hover and tint states.
- Components that adapt to their container, not to the viewport.
- Logical properties and right-to-left mirroring.
- Fluid type and space with `clamp()`, rem text, a prose measure.
- Contrast in both themes (text 4.5:1, borders, icons and focus 3:1), focus rings, targets, forced colours.
- A theme-change transition that respects reduced motion; `content-visibility`; a print stylesheet that is always light.

## 3. Rules

1. Edit the `<style id="ds-css">` only. Do not edit the markup or the harness.
2. One `@layer` order statement of at least six layers, every rule layered, no `!important`, no id selectors, 40 to 220 rules.
3. No JavaScript of your own and no external files.
4. Components use semantic tokens only (colour literals live in the token layer).
5. Make the checks pass **for the right reason**, then do the manual checks of section 7.

## 4. Requirements and the check that measures each

| # | Requirement | Check | Measured how |
|---|---|---|---|
| R1 | Layer statement of six layers or more, 40–220 rules, none unlayered, none `!important`, no ids | 1 | walks `cssRules` |
| R2 | Twelve semantic tokens (`--surface`, `--surface-2`, `--ink`, `--muted`, `--line`, `--accent`, `--on-accent`, `--danger`, `--on-danger`, `--success`, `--warning`, `--focus`) defined from primitives with `var()`, ten or more resolving differently in light and dark; 20 or more other custom properties on `:root`; no colour literal outside the token layer; four `color-mix()` rules including a `:hover` rule | 2 | probe elements, rule text |
| R3 | `data-theme` on `<html>` or any element re-themes the subtree and paints its own surface and ink; `color-scheme` follows (`light dark` by default); a dark island in the light page and a light island inside it keep their colours, and their buttons take the theme colours | 3 | luminance, computed colours |
| R4 | With no `data-theme` the page follows `prefers-color-scheme` (`light-dark()` on `:root`, or a media rule on `:root:not([data-theme])`) | 4 | static scan, computed `color-scheme` |
| R5 | Light and dark: 19 text pairs at 4.5:1; the four alert icons (glyph on disc, disc on alert) and field and secondary-button borders and the focus ring at 3:1 | 5 | contrast of computed colours |
| R6 | A card is a row when its own slot is 480px wide or more and stacked below, at every viewport; the same card in a 700px and a 260px slot differs; `@container` on a slot or card | 6 | rectangles, rule scan |
| R7 | No physical `left`/`right` properties; in `dir="rtl"` the current-page marker and the alert icon mirror the left-to-right layout | 7 | computed style, rectangles |
| R8 | A theme switch transitions the page and the cards (mid-transition colour 60ms in, final colour after), 300ms or less, never `all`; a reduced-motion rule turns transitions off | 8 | samples colours over time |
| R9 | Buttons, fields and nav links show a 2px or thicker, 3:1 outline in both themes; buttons and fields are 44px high; the skip link is off screen until focused; a forced-colours rule targets components | 9 | `focus()`, rectangles |
| R10 | The `h1` grows between 360 and 1200 with `clamp()` (28px up to under 49px); text, buttons and `h1` follow the root font (28, 28 and 40px at 200%); the intro is 75 characters wide or less with line height 1.5 or more; section padding differs between 360 and 1200 | 10 | computed style, canvas text metrics |
| R11 | The later sections use `content-visibility: auto` with a 100px or larger placeholder; a 90-character token and a long code line never widen the page at 360px (the code scrolls in its own box); no `will-change`, no `transition: all` | 11 | computed style, `scrollWidth` |
| R12 | The pressed theme button differs from the others with 4.5:1 text in both themes; a print rule hides the toolbar and sets `color-scheme: light` | 12 | computed style, rule scan |

The 44px targets and the 480px container threshold are values of this brief; the contrast ratios are WCAG 1.4.3 (text 4.5:1) and 1.4.11 (non-text 3:1).

## 5. Measured reference numbers (Chrome 153, reference solution)

| Measure | Light | Dark |
|---|---|---|
| Ink on surface | 17.81 | 16.33 |
| Muted text on surface | 7.52 | 9.13 |
| Accent on surface (links, ghost buttons) | 6.07 | 8.45 |
| Primary button text on accent | 6.07 | 9.05 |
| Danger button text on danger | 6.54 | 8.89 |
| Control border (`--line`, one primitive) on surface | 4.85 | 3.67 |

(The contrast values are computed from the reference's token colours with the WCAG luminance formula; the harness measures the real computed pairs.) The tightest pair is the dark-theme control border at 3.67:1, against a 3:1 requirement: a slightly darker grey would fail it.

- **Heading sizes:** the `h1` was 28px at 360, about 33.6px at 600 and 48px at 1200 (its `clamp()` maximum).
- **A transition at 60ms:** the page and the card were between their light and dark luminance when sampled 60ms after the switch; after 450ms both were at the dark values.

### 5.1 System mode, islands and print, measured outside the page

The harness cannot change `prefers-color-scheme` or the print media type, so I measured them with Playwright (`color_scheme` and `emulate_media`), on the reference:

| Situation | `color-scheme` | Page background | Notes |
|---|---|---|---|
| System light, no `data-theme` | `light dark` | rgb(255, 255, 255) | the primary button was rgb(26, 95, 194) |
| System dark, no `data-theme` | `light dark` | rgb(20, 24, 30) | the primary button was rgb(138, 180, 248) |
| `data-theme="light"` on a dark system | `light` | white | the attribute wins over the system |
| `data-theme="dark"` on a light system | `dark` | rgb(20, 24, 30) | |
| `data-theme="dark"` and **print** (either system) | `light` | rgb(255, 255, 255) | the toolbar was `display: none`, text rgb(20, 24, 30) |

- **`light-dark()` with `var()` inside tokens works in nested themes (resolves an open item of Lesson 61).** The tokens are `--accent: light-dark(var(--blue-600), var(--blue-300))`; the island sets only `color-scheme`. The button in the dark island was rgb(138, 180, 248) and in the light island inside it rgb(26, 95, 194), on a page whose own theme was light and on one whose system was dark (the same two values). The custom property keeps its `light-dark()` text and each element resolves it with its own `color-scheme`. One engine, one fixture.
- **The print layer wins by order, not by specificity.** The print rule is `:root, [data-theme] { color-scheme: light }` in the last layer; it beats `:root[data-theme="dark"]` in an earlier layer even though that selector is more specific.

The script (it takes the HTML file path as an argument):

<details markdown="1"><summary>x6.py (Playwright)</summary>

```python
import sys
from playwright.sync_api import sync_playwright
f=sys.argv[1] if len(sys.argv)>1 else '/tmp/p6/ref.html'
JS="""()=>{const g=(s,p)=>getComputedStyle(document.querySelector(s))[p];const d=document.documentElement;
return {scheme:g('html','colorScheme'),bg:g('body','backgroundColor'),ink:g('body','color'),primary:g('#buttons [data-variant=primary]','backgroundColor'),
 islandDark:[g('#island-dark','backgroundColor'),g('#island-dark .btn','backgroundColor')],islandLight:[g('#island-light','backgroundColor'),g('#island-light .btn','backgroundColor')],
 topbar:g('.topbar','display')}}"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'],ignore_default_args=['--hide-scrollbars'])
    for scheme in ['light','dark']:
        pg=b.new_context(viewport={'width':1200,'height':800},color_scheme=scheme).new_page(); pg.goto('file://'+f); pg.wait_for_timeout(800)
        print('system',scheme,'no attribute',pg.evaluate(JS))
        pg.evaluate("document.documentElement.dataset.theme='light'"); pg.wait_for_timeout(500)
        print('system',scheme,'data-theme=light',{k:v for k,v in pg.evaluate(JS).items() if k in('scheme','bg')})
        pg.evaluate("document.documentElement.dataset.theme='dark'"); pg.wait_for_timeout(500)
        print('system',scheme,'data-theme=dark',{k:v for k,v in pg.evaluate(JS).items() if k in('scheme','bg')})
        pg.emulate_media(media='print'); pg.wait_for_timeout(500)
        print('system',scheme,'data-theme=dark, print',{k:v for k,v in pg.evaluate(JS).items() if k in('scheme','bg','ink','topbar')})
    b.close()
```
</details>

## 6. The starter file

Save as `atlas.html`, open it in Chrome and open the console. It scores 0 / 12.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>P6 — Light/dark design system</title>
<style id="ds-css">
/* TODO: your CSS, and only CSS (the markup is given). Requirements:
   - one @layer order statement of at least six layers, every rule layered, no !important, no id selectors, 40 to 220 rules;
   - tokens in two tiers: 20+ primitive custom properties, and twelve semantic tokens (--surface, --surface-2, --ink, --muted, --line, --accent, --on-accent,
     --danger, --on-danger, --success, --warning, --focus) that differ between light and dark (use light-dark() or theme overrides); no colour literal in components;
   - themes: data-theme="light|dark" on <html> or any element re-themes its subtree and paints its own surface and ink; color-scheme follows it ("light dark" by default);
     with no data-theme the page follows prefers-color-scheme (light-dark() or a media rule on :root:not([data-theme]));
   - contrast 4.5:1 for text pairs and 3:1 for control borders and focus rings in both themes; buttons (4 variants), alerts (4 tones), cards, fields, code;
   - cards react to their own container (a row from 480px of container width, stacked below);
   - logical properties only (no left/right/margin-left/...); the nav marker and the alert icon mirror in dir="rtl";
   - a theme change transitions (200ms or less) on the page and cards; no transition: all; a reduced-motion rule; a forced-colors rule on components;
   - fluid type and spacing with clamp(), rem text, a prose measure of 75ch or less; long strings and code do not widen the page;
   - content-visibility: auto with a placeholder on the later sections; a print rule that hides the toolbar and forces a light scheme. */
</style>
<a class="skip" href="#main">Skip to content</a>
<header class="topbar">
  <strong class="brand">Atlas</strong>
  <nav aria-label="Docs">
    <ul class="nav">
      <li><a href="#buttons" aria-current="page">Buttons</a></li>
      <li><a href="#alerts">Alerts</a></li>
      <li><a href="#cards">Cards</a></li>
      <li><a href="#forms">Forms</a></li>
    </ul>
  </nav>
  <div class="theme-switch" role="group" aria-label="Theme">
    <button type="button" aria-pressed="false">Light</button>
    <button type="button" aria-pressed="false">Dark</button>
    <button type="button" aria-pressed="true">System</button>
  </div>
</header>
<main id="main">
  <h1>Atlas design system</h1>
  <p class="lede">Atlas is a small set of tokens and components that work in a light theme, a dark theme and the visitor's system setting. Every colour in a component comes from a semantic token; every size from a scale; every state has a cue that does not depend on colour alone. This paragraph is prose, so its line length is part of the design: it should stay readable on a wide screen without stretching across the page.</p>

  <section id="buttons" class="docs-section">
    <h2>Buttons</h2>
    <div class="stack">
      <button type="button" class="btn" data-variant="primary">Primary</button>
      <button type="button" class="btn" data-variant="secondary">Secondary</button>
      <button type="button" class="btn" data-variant="ghost">Ghost</button>
      <button type="button" class="btn" data-variant="danger">Delete</button>
      <button type="button" class="btn" data-variant="primary" disabled>Disabled</button>
    </div>
  </section>

  <section id="alerts" class="docs-section">
    <h2>Alerts</h2>
    <div class="alert" data-tone="info"><span class="icon" aria-hidden="true">i</span><p>Your changes are saved automatically.</p></div>
    <div class="alert" data-tone="success"><span class="icon" aria-hidden="true">✓</span><p>The deployment finished without errors.</p></div>
    <div class="alert" data-tone="warning"><span class="icon" aria-hidden="true">!</span><p>Your plan renews in three days.</p></div>
    <div class="alert" data-tone="danger"><span class="icon" aria-hidden="true">✕</span><p>The payment was declined.</p></div>
  </section>

  <section id="cards" class="docs-section">
    <h2>Cards</h2>
    <div class="slot" id="wide" style="width: 700px; max-width: 100%">
      <article class="card"><div class="card-media" role="img" aria-label="Sample image"></div><div class="card-body"><h3>Wide slot</h3><p>The card lays out in a row when its own container is wide enough.</p><a class="btn" data-variant="secondary" href="#cards">Read more</a></div></article>
    </div>
    <div class="slot" id="narrow" style="width: 260px; max-width: 100%">
      <article class="card"><div class="card-media" role="img" aria-label="Sample image"></div><div class="card-body"><h3>Narrow slot</h3><p>The same card stacks in a narrow container.</p><a class="btn" data-variant="secondary" href="#cards">Read more</a></div></article>
    </div>
    <div class="slot" data-theme="dark" id="island-dark"><article class="card"><div class="card-body"><h3>Dark island</h3><p>A subtree that is always dark.</p><button type="button" class="btn" data-variant="primary">Action</button>
      <div class="slot" data-theme="light" id="island-light"><article class="card"><div class="card-body"><h3>Light inside dark</h3><button type="button" class="btn" data-variant="primary">Action</button></div></article></div></div></article></div>
  </section>

  <section id="forms" class="docs-section">
    <h2>Forms</h2>
    <div class="field"><label for="email">Email</label><input id="email" type="email" placeholder="you@example.com"></div>
    <div class="field"><label for="role">Role</label><select id="role"><option>Admin</option><option>Member</option></select></div>
    <pre><code>const theme = localStorage.getItem('theme') ?? 'system'; document.documentElement.dataset.theme = theme === 'system' ? '' : theme; // a deliberately long line of sample code that must scroll inside its own box</code></pre>
    <p>Token: <code id="long-code">--color-surface-elevated-overlay-background-hover_state_with_a_really_long_unbroken_name_0123456789</code></p>
  </section>

  <div id="rtl" dir="rtl">
    <ul class="nav"><li><a href="#buttons" aria-current="page">Buttons</a></li><li><a href="#alerts">Alerts</a></li></ul>
    <div class="alert" data-tone="info"><span class="icon" aria-hidden="true">i</span><p>Right to left reading order.</p></div>
  </div>
  <div id="ltr">
    <ul class="nav"><li><a href="#buttons" aria-current="page">Buttons</a></li><li><a href="#alerts">Alerts</a></li></ul>
    <div class="alert" data-tone="info"><span class="icon" aria-hidden="true">i</span><p>Left to right reading order.</p></div>
  </div>

    <section class="docs-section later" aria-labelledby="l1"><h2 id="l1">Guideline 1</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
    <section class="docs-section later" aria-labelledby="l2"><h2 id="l2">Guideline 2</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
    <section class="docs-section later" aria-labelledby="l3"><h2 id="l3">Guideline 3</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
    <section class="docs-section later" aria-labelledby="l4"><h2 id="l4">Guideline 4</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
    <section class="docs-section later" aria-labelledby="l5"><h2 id="l5">Guideline 5</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
    <section class="docs-section later" aria-labelledby="l6"><h2 id="l6">Guideline 6</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
    <section class="docs-section later" aria-labelledby="l7"><h2 id="l7">Guideline 7</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
    <section class="docs-section later" aria-labelledby="l8"><h2 id="l8">Guideline 8</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
    <section class="docs-section later" aria-labelledby="l9"><h2 id="l9">Guideline 9</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
    <section class="docs-section later" aria-labelledby="l10"><h2 id="l10">Guideline 10</h2>
      <p>Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. Use tokens, not literals, so a theme change reaches every component. </p>
      <p>Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. Test each component in both themes, at two widths, with the keyboard. </p><p>Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. Record the decision and the measured result next to the rule. </p></section>
</main>
<script id="harness">
  /* given: self-checking harness. It clones this page into iframes of three widths and runs twelve checks. Do not edit. */
  const W = [1200, 600, 360], H = 800;
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; let a = 1; const m4 = /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/.exec(c), ms = /\/\s*([\d.]+)(%?)\s*\)$/.exec(c); if (m4) a = parseFloat(m4[1]); else if (ms) a = parseFloat(ms[1]) / (ms[2] ? 100 : 1); else if (c === 'transparent') a = 0; return [d[0], d[1], d[2], a]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const F = {};
  const q = (w, s) => F[w].d.querySelector(s), qa = (w, s) => [...F[w].d.querySelectorAll(s)];
  const S = (w, el, pe) => F[w].win.getComputedStyle(el, pe);
  const eff = (w, el) => { const c = rgb(S(w, el).backgroundColor); if (c[3] >= 1 || !el.parentElement) return c; const p = eff(w, el.parentElement), a = c[3]; return [0, 1, 2].map((i) => Math.round(c[i] * a + p[i] * (1 - a))).concat([1]); };
  const de = (w) => F[w].d.documentElement;
  const theme = async (w, v) => { if (v) de(w).dataset.theme = v; else delete de(w).dataset.theme; await settle(380); };
  const walk = (w, fn) => { const go = (rs, layer, media) => { for (const r of rs) { fn(r, layer, media); if (r.cssRules) go(r.cssRules, r instanceof F[w].win.CSSLayerBlockRule ? (r.name || layer) : layer, media || (r instanceof F[w].win.CSSMediaRule ? r.conditionText : '')); } }; for (const s of F[w].d.styleSheets) go(s.cssRules, '', ''); };
  const rules = (w) => { const out = []; walk(w, (r, layer, media) => { if (r.selectorText !== undefined) out.push({ r, layer, media }); }); return out; };
  const stmts = (w) => { const out = []; walk(w, (r) => { if (r instanceof F[w].win.CSSLayerStatementRule) out.push(r); }); return out; };
  const probe = (w, prop, val) => { const e = F[w].d.createElement('div'); e.style.cssText = `position:absolute;${prop}:${val}`; F[w].d.body.append(e); const v = S(w, e)[prop === 'color' ? 'color' : prop]; e.remove(); return v; };
  const SEM = ['surface', 'surface-2', 'ink', 'muted', 'line', 'accent', 'on-accent', 'danger', 'on-danger', 'success', 'warning', 'focus'];
  const pairs = (w) => {
    const t = (sel, which) => { const e = q(w, sel), bgc = eff(w, e), s = S(w, e, which === 'ph' ? '::placeholder' : undefined), c = rgb(s.color), o = which === 'ph' ? parseFloat(s.opacity) : 1, a = c[3] * o, m = [0, 1, 2].map((i) => Math.round(c[i] * a + bgc[i] * (1 - a))); return ratio(m, bgc); };
    return [t('.lede'), t('h1'), t('.nav a'), t('#buttons [data-variant="primary"]'), t('#buttons [data-variant="secondary"]'), t('#buttons [data-variant="ghost"]'), t('#buttons [data-variant="danger"]'),
      ...qa(w, '#alerts .alert p').map((p) => ratio(rgb(S(w, p).color), eff(w, p.parentElement))), t('#email'), t('#email', 'ph'), t('pre code'), t('#long-code'), t('#wide .card p'), t('#wide .card h3'), t('#wide .card .btn'), t('.theme-switch button')];
  };
  const checks = [
    ['1 governance: a layer order statement of at least six layers, 40 to 220 rules, none unlayered, none with !important, no id selectors', async () => {
      const w = 1200, rs = rules(w);
      return stmts(w).some((r) => r.nameList.length >= 6) && rs.length >= 40 && rs.length <= 220 && rs.every((x) => x.layer) && rs.every((x) => !/!important/.test(x.r.cssText)) && rs.every((x) => !/#/.test(x.r.selectorText));
    }],
    ['2 tokens: twelve semantic tokens (each defined from primitives with var()) of which ten or more resolve to different colours in light and dark, 20 or more other custom properties on :root, no colour literal outside the token layer, and four or more color-mix() rules including a :hover rule', async () => {
      const w = 1200; await theme(w, 'light'); const L = SEM.map((n) => probe(w, 'color', `var(--${n})`)); await theme(w, 'dark'); const D = SEM.map((n) => probe(w, 'color', `var(--${n})`)); await theme(w, 'light');
      const diff = L.filter((v, i) => v !== D[i]).length, valid = L.every((v) => /^rgb/.test(v) && v !== 'rgb(0, 0, 0)');
      const rs = rules(w), declared = new Set(); rs.filter((x) => /(^|,\s*):root\b/.test(x.r.selectorText)).forEach((x) => { for (const p of x.r.style) if (p.startsWith('--') && !SEM.includes(p.slice(2))) declared.add(p); });
      const lit = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/i, outside = rs.filter((x) => !/token/i.test(x.layer) && !/token/i.test(x.layer)).every((x) => !lit.test(x.r.cssText));
      const mix = rs.filter((x) => !/token/i.test(x.layer) && /color-mix\(/.test(x.r.cssText));
      const viaVar = rs.filter((x) => /(^|,\s*):root\b/.test(x.r.selectorText)).flatMap((x) => SEM.filter((n) => x.r.style.getPropertyValue('--' + n))).length > 0 && rs.filter((x) => /(^|,\s*):root\b/.test(x.r.selectorText)).every((x) => SEM.every((n) => !x.r.style.getPropertyValue('--' + n) || /var\(--/.test(x.r.style.getPropertyValue('--' + n))));
      return diff >= 10 && valid && viaVar && declared.size >= 20 && outside && mix.length >= 4 && mix.some((x) => /:hover/.test(x.r.selectorText));
    }],
    ['3 themes: data-theme on <html> or any element re-themes its subtree and paints its own surface and ink; color-scheme follows it ("light dark" with no attribute); a dark island inside the light page and a light island inside it keep their own colours and their buttons take the theme colours', async () => {
      const w = 1200, d = de(w); await theme(w, undefined); const none = S(w, d).colorScheme;
      await theme(w, 'light'); const L = [lum(eff(w, d)), lum(rgb(S(w, d).color)), S(w, d).colorScheme, S(w, q(w, '#buttons [data-variant="primary"]')).backgroundColor];
      const isl = (s) => [lum(eff(w, q(w, s))), lum(rgb(S(w, q(w, s)).color))]; const idk = isl('#island-dark'), ilt = isl('#island-light'), ib = S(w, q(w, '#island-dark > .card .btn')).backgroundColor, il = S(w, q(w, '#island-light .btn')).backgroundColor;
      await theme(w, 'dark'); const D = [lum(eff(w, d)), lum(rgb(S(w, d).color)), S(w, d).colorScheme, S(w, q(w, '#buttons [data-variant="primary"]')).backgroundColor];
      await theme(w, 'light');
      return /light/.test(none) && /dark/.test(none) && L[0] > 0.8 && L[1] < 0.1 && L[2] === 'light' && D[0] < 0.05 && D[1] > 0.7 && D[2] === 'dark' && L[3] !== D[3]
        && idk[0] < 0.05 && idk[1] > 0.7 && ilt[0] > 0.8 && ilt[1] < 0.1 && ib === D[3] && il === L[3];
    }],
    ['4 system mode: with no data-theme the page follows prefers-color-scheme: the root declares color-scheme: light dark with light-dark() tokens, or a (prefers-color-scheme: dark) rule on :root:not([data-theme]) overrides the semantic tokens', async () => {
      const w = 1200, rs = rules(w), cs0 = (() => { const c = F[w].d.createElement('div'); return ''; })();
      const ld = rs.some((x) => /light-dark\(/.test(x.r.cssText) && /:root/.test(x.r.selectorText)) && rs.some((x) => /:root/.test(x.r.selectorText) && /light dark/.test(x.r.style.getPropertyValue('color-scheme')));
      const mq = rs.some((x) => /prefers-color-scheme:\s*dark/.test(x.media) && /:not\(\[data-theme/.test(x.r.selectorText) && x.r.style.length >= 6);
      await theme(w, undefined); const none = S(w, de(w)).colorScheme;
      return (ld || mq) && /light/.test(none) && /dark/.test(none);
    }],
    ['5 contrast: in light and in dark, 19 text pairs (body, headings, links, four buttons, four alerts, fields, placeholder, code, card, theme switch) are 4.5:1; the four alert icons (glyph on disc, disc on the alert), field and secondary-button borders and the focus ring are 3:1 against the surface', async () => {
      const w = 1200; let ok = true;
      for (const t of ['light', 'dark']) {
        await theme(w, t); const p = pairs(w); ok = ok && p.length >= 19 && p.every((x) => x >= 4.5);
        const surf = eff(w, F[w].d.body), ib = rgb(S(w, q(w, '#email')).borderTopColor), sb = rgb(S(w, q(w, '#buttons [data-variant="secondary"]')).borderTopColor);
        const f = q(w, '#email'); f.focus({ focusVisible: true }); const fo = rgb(S(w, f).outlineColor); f.blur();
        ok = ok && qa(w, '#alerts .icon').every((i) => ratio(rgb(S(w, i).color), eff(w, i)) >= 3 && ratio(eff(w, i), eff(w, i.parentElement)) >= 3) && ratio(ib, eff(w, q(w, '.field'))) >= 3 && ratio(sb, eff(w, q(w, '.stack'))) >= 3 && ratio(fo, eff(w, q(w, '.field'))) >= 3 && parseFloat(S(w, q(w, '#email')).borderTopWidth) >= 1;
      }
      await theme(w, 'light'); return ok;
    }],
    ['6 containers: a card lays out in a row when its own slot is at least 480px wide and stacked below, at every viewport (the same card in a 700px and a 260px slot differs), with the container query declared on the slot or the card', async () => {
      const kinds = new Set(); const ok = W.every((w) => ['#wide', '#narrow'].every((s) => { const slot = q(w, s), card = slot.querySelector('.card'), m = card.querySelector('.card-media').getBoundingClientRect(), b = card.querySelector('.card-body').getBoundingClientRect(), cw = card.getBoundingClientRect().width;
        const row = Math.abs(m.top - b.top) < 4 && b.left >= m.right - 1; const stacked = b.top >= m.bottom - 1; kinds.add(row ? 'row' : 'stack'); return cw >= 480 ? row : stacked; }));
      const cq = (() => { let n = 0; walk(1200, (r) => { if (r instanceof F[1200].win.CSSContainerRule) n++; }); return n; })();
      return ok && kinds.size === 2 && cq >= 1 && ['#wide', '#narrow'].every((s) => /inline-size|size/.test(S(1200, q(1200, s)).containerType) || /inline-size|size/.test(S(1200, q(1200, s + ' .card')).containerType));
    }],
    ['7 logical properties: no physical left/right properties in the sheet; in dir="rtl" the current-page marker and the alert icon mirror the left-to-right layout', async () => {
      const w = 1200, phys = /(^|[^-])\b(margin-left|margin-right|padding-left|padding-right|border-left|border-right|text-align:\s*(left|right)|float|left\s*:|right\s*:)/;
      const none = rules(w).every((x) => !phys.test(x.r.cssText.replace(/inset-inline-(start|end)/g, '')));
      const g = (root) => { const a = q(w, root + ' .nav a[aria-current="page"]'), s = S(w, a), ic = q(w, root + ' .alert .icon').getBoundingClientRect(), tx = q(w, root + ' .alert p').getBoundingClientRect(), al = q(w, root + ' .alert').getBoundingClientRect(), ar = a.getBoundingClientRect();
        return { bl: parseFloat(s.borderLeftWidth), br: parseFloat(s.borderRightWidth), pl: parseFloat(s.paddingLeft), pr: parseFloat(s.paddingRight), icon: ic.left - al.left, iconR: al.right - ic.right, iconBeforeText: ic.left < tx.left, iconAfterText: ic.left > tx.left, aw: ar.width, al: S(w, q(w, root + ' .alert')).borderLeftWidth, ar: S(w, q(w, root + ' .alert')).borderRightWidth }; };
      const l = g('#ltr'), r = g('#rtl');
      return none && l.bl >= 3 && l.br === 0 && r.br >= 3 && r.bl === 0 && l.iconBeforeText && r.iconAfterText && Math.abs(l.icon - r.iconR) < 1.5 && parseFloat(l.al) >= 6 && parseFloat(r.ar) >= 6 && parseFloat(r.al) < 6;
    }],
    ['8 theme change: switching data-theme transitions the page and the cards (a mid-transition colour strictly between the two ends 60ms in, the final colour after), each 300ms or less, never transition: all; and a prefers-reduced-motion rule turns the transitions off', async () => {
      const w = 1200, d = de(w); await theme(w, 'light'); const b = F[w].d.body, card = q(w, '#wide .card');
      const L = [lum(eff(w, b)), lum(eff(w, card))]; d.dataset.theme = 'dark'; await settle(60); const M = [lum(eff(w, b)), lum(eff(w, card))]; await settle(450); const D = [lum(eff(w, b)), lum(eff(w, card))];
      const between = (m, a, z) => m > Math.min(a, z) + 0.01 && m < Math.max(a, z) - 0.01;
      const dur = [b, card, q(w, '.btn')].every((e) => { const s = S(w, e); return Math.max(...s.transitionDuration.split(',').map(parseFloat)) <= 0.3 && !(s.transitionProperty === 'all' && parseFloat(s.transitionDuration) > 0); });
      await theme(w, 'light');
      const rm = rules(w).some((x) => /prefers-reduced-motion:\s*reduce/.test(x.media) && /transition/.test(x.r.cssText) && /none|0s/.test(x.r.cssText));
      return between(M[0], L[0], D[0]) && between(M[1], L[1], D[1]) && D[0] < 0.05 && D[1] < 0.1 && dur && rm;
    }],
    ['9 interaction: buttons, fields and the nav links show a 2px or thicker, 3:1 outline in both themes; buttons and fields are 44px high; the skip link is off screen until focused; a forced-colors rule targets the components', async () => {
      const w = 1200; let ok = true;
      for (const t of ['light', 'dark']) { await theme(w, t); for (const s of ['#buttons .btn', '#email', '#role', '.nav a', '.theme-switch button']) { const e = q(w, s); e.focus({ focusVisible: true }); const st = S(w, e); ok = ok && st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) >= 2 && rgb(st.outlineColor)[3] > 0 && ratio(rgb(st.outlineColor), eff(w, e.parentElement)) >= 3; e.blur(); } }
      await theme(w, 'light');
      const sizes = qa(w, '#buttons .btn, #email, #role, .card .btn').every((e) => e.getBoundingClientRect().height >= 43.5) && qa(w, '.theme-switch button').every((e) => e.getBoundingClientRect().height >= 32);
      const sk = q(w, '.skip'), r0 = sk.getBoundingClientRect(), hidden = r0.bottom <= 0 || r0.right <= 0 || r0.left >= 1200; sk.focus(); const r1 = sk.getBoundingClientRect(), shown = r1.top >= 0 && r1.bottom <= H && r1.width >= 24 && r1.left >= 0; sk.blur();
      const fc = rules(w).some((x) => /forced-colors:\s*active/.test(x.media) && x.r.style.length > 0 && /btn|input|alert|card|select/.test(x.r.selectorText));
      return ok && sizes && hidden && shown && fc;
    }],
    ['10 type and space: the h1 grows with the viewport inside a range (28px at 360, under 49px at 1200) with clamp(); text is in rem (body, buttons and the h1 reach 28px, 28px and 40px with the root font at 200%); the intro paragraph is at most 75 characters wide with a line height of 1.5 or more; section padding differs between 360 and 1200', async () => {
      const sz = W.map((w) => parseFloat(S(w, q(w, 'h1')).fontSize)), pad = W.map((w) => parseFloat(S(w, q(w, '#buttons')).paddingTop));
      const w = 1200, l = q(w, '.lede'), s = S(w, l), c = F[w].d.createElement('canvas').getContext('2d'); c.font = `${s.fontSize} ${s.fontFamily}`; const ch = c.measureText('0').width, wd = l.getBoundingClientRect().width;
      const d = de(360); d.style.fontSize = '200%'; await settle(60); const big = parseFloat(S(360, q(360, '.lede')).fontSize) >= 28 && parseFloat(S(360, q(360, '.btn')).fontSize) >= 28 && parseFloat(S(360, q(360, 'h1')).fontSize) >= 40; d.style.fontSize = '';
      const cl = rules(1200).some((x) => /clamp\(/.test(x.r.cssText));
      return sz[2] >= 27.5 && sz[2] < sz[1] - 1 && sz[1] < sz[0] - 1 && sz[0] < 49 && cl && big && wd / ch <= 75.5 && parseFloat(s.lineHeight) / parseFloat(s.fontSize) >= 1.5 && pad[2] < pad[0] - 3;
    }],
    ['11 robustness: below the fold the sections use content-visibility: auto with a placeholder of 100px or more; a 90-character token and a long code line never widen the page at 360px (the code scrolls inside its own box); no transition or will-change on layout or on everything', async () => {
      const w = 360, later = S(1200, q(1200, '.later')), px = parseFloat((later.containIntrinsicBlockSize.match(/(\d+(\.\d+)?)px/) || [0, 0])[1]);
      const pre = q(w, 'pre'), code = q(w, '#long-code'), d = de(w);
      const fits = d.scrollWidth <= w && ['auto', 'scroll'].includes(S(w, pre).overflowX) && pre.scrollWidth > pre.clientWidth + 20 && code.getBoundingClientRect().right <= w + 0.5;
      const bad = ['.later', '.card', '.btn', '.alert', 'main'].some((s) => { const t = S(1200, q(1200, s)); return t.willChange !== 'auto' || (t.transitionProperty === 'all' && parseFloat(t.transitionDuration) > 0); });
      return later.contentVisibility === 'auto' && px >= 100 && fits && !bad;
    }],
    ['12 theme switch and print: the pressed theme button differs from the others with 4.5:1 text in both themes; a (print) rule hides the toolbar and sets color-scheme: light so a dark page prints light', async () => {
      const w = 1200; let ok = true;
      for (const t of ['light', 'dark']) { await theme(w, t); const bs = qa(w, '.theme-switch button'), on = bs.find((b) => b.getAttribute('aria-pressed') === 'true'), off = bs.find((b) => b.getAttribute('aria-pressed') === 'false'); ok = ok && S(w, on).backgroundColor !== S(w, off).backgroundColor && ratio(rgb(S(w, on).color), eff(w, on)) >= 4.5 && ratio(rgb(S(w, off).color), eff(w, off)) >= 4.5; }
      await theme(w, 'light'); const rs = rules(w);
      const hide = rs.some((x) => /print/.test(x.media) && /topbar|theme-switch|header/.test(x.r.selectorText) && /display:\s*none/.test(x.r.cssText));
      const light = rs.some((x) => /print/.test(x.media) && /color-scheme:\s*light/.test(x.r.cssText));
      return ok && hide && light;
    }],
  ];
  addEventListener('load', async () => {
    const clone = document.documentElement.cloneNode(true); clone.querySelectorAll('script').forEach((s) => s.remove());
    const html = '<!doctype html>' + clone.outerHTML;
    for (const w of W) {
      const f = document.createElement('iframe'); f.style.cssText = `position:absolute;left:-20000px;top:0;border:0;width:${w}px;height:${H}px`; f.srcdoc = html; document.body.append(f);
      await new Promise((r) => (f.onload = r)); F[w] = { f, d: f.contentDocument, win: f.contentWindow };
    }
    await settle(300);
    let ok = 0;
    for (const [n, fn] of checks) { let v = false; try { v = await fn(); } catch (e) { console.log(e.message); } ok += v ? 1 : 0; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass');
    document.title = ok + ' / ' + checks.length;
  });
</script>
</html>
```

## 7. How to work, and the manual checks the harness cannot do

Suggested order (judgment): layer statement and reset → primitives → semantic tokens with `light-dark()` → `color-scheme` and the theme attributes → base (paint, focus, type) → layout (topbar, slots, sections) → components (button, alert, card, field, code, nav, theme switch) → container query → logical properties → transitions → media rules and print.

After the harness reports 12 / 12, do these by hand:

1. **System mode:** in the DevTools Rendering panel emulate `prefers-color-scheme: dark`, remove `data-theme` and watch the page; then set `data-theme="light"` and confirm the attribute wins.
2. **Print preview** in a dark theme: is the output light, without the toolbar?
3. **Forced colours and reduced motion:** emulate both. Is the current page still marked in the nav? Does the theme change still animate?
4. **Right to left:** set `dir="rtl"` on `<html>` and look at the whole page, not only the demo block.
5. **Zoom to 200% and 400%**, and enlarge the browser's default font size; look at the `h1` and the topbar.
6. **Swap the brand:** change four primitives (the blue and the grays) and see whether anything needs editing outside the token layer. If it does, a component was reading a primitive or a literal.
7. **Read your CSS as a reviewer** ([Lesson 63](63_interview_2.md)): a colour literal in a component, a `px` font size, `transition: all`, a physical property, an id.

## 8. Hints (open one at a time)

<details markdown="1"><summary>Hint 1 — three modes with one set of tokens</summary>

Declare `color-scheme: light dark` on `:root` and write each semantic token as `light-dark(var(--primitive-a), var(--primitive-b))`. `[data-theme="light"]` and `[data-theme="dark"]` only set `color-scheme`; the tokens then resolve for each element. (Alternative: override the tokens under `:root:not([data-theme])` inside a `prefers-color-scheme: dark` media rule.)
</details>

<details markdown="1"><summary>Hint 2 — islands paint themselves</summary>

A subtree with `data-theme` needs `background: var(--surface); color: var(--ink)`; otherwise it keeps the page's paint and only the tokens change.
</details>

<details markdown="1"><summary>Hint 3 — containers</summary>

Put `container-type: inline-size` on the slot (the parent of the card), not on the card: a container's own size cannot be queried by itself.
</details>

<details markdown="1"><summary>Hint 4 — logical properties</summary>

`border-inline-start`, `padding-inline`, `margin-inline-start: auto`, `inset-inline-start`, `inline-size`. The flex row mirrors by itself in `dir="rtl"`, so the icon needs no rule.
</details>

<details markdown="1"><summary>Hint 5 — print</summary>

Put the print rules in the last layer. Setting `color-scheme: light` on `:root, [data-theme]` there makes every token resolve light; hide the toolbar with `display: none`.
</details>

## 9. Reference solution (open after you have tried)

<details markdown="1"><summary markdown="span">CSS that passes 12 / 12 (replace the contents of `<style id="ds-css">` in the starter)</summary>

```css
@layer reset, tokens, base, layout, components, utilities, print;

@layer reset {
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; }
  h1, h2, h3, p, ul, pre { margin: 0; }
  ul { list-style: none; padding: 0; }
  button, input, select { font: inherit; }
}

@layer tokens {
  :root {
    color-scheme: light dark;
    --white: #ffffff; --gray-50: #f4f5f7; --gray-100: #e6e8ec; --gray-300: #b4bac5; --gray-500: #6a7280; --gray-600: #4d5562;
    --gray-800: #1f242c; --gray-900: #14181e; --gray-950: #0d1014;
    --blue-300: #8ab4f8; --blue-600: #1a5fc2; --red-300: #f19a94; --red-600: #b3261e;
    --green-300: #7bd88f; --green-700: #1b6b3a; --amber-300: #f4c95d; --amber-700: #8a5a00;
    --surface: light-dark(var(--white), var(--gray-900));
    --surface-2: light-dark(var(--gray-50), var(--gray-800));
    --ink: light-dark(var(--gray-900), var(--gray-50));
    --muted: light-dark(var(--gray-600), var(--gray-300));
    --line: var(--gray-500);
    --accent: light-dark(var(--blue-600), var(--blue-300));
    --on-accent: light-dark(var(--white), var(--gray-950));
    --danger: light-dark(var(--red-600), var(--red-300));
    --on-danger: light-dark(var(--white), var(--gray-950));
    --success: light-dark(var(--green-700), var(--green-300));
    --warning: light-dark(var(--amber-700), var(--amber-300));
    --focus: light-dark(var(--blue-600), var(--blue-300));
    --space-2: clamp(0.5rem, 0.35rem + 0.6vw, 0.75rem);
    --space-4: clamp(1rem, 0.6rem + 1.4vw, 1.75rem);
    --space-6: clamp(1.5rem, 0.8rem + 2.6vw, 3rem);
    --step-1: 1.125rem; --step-5: clamp(1.75rem, 1.2rem + 2.4vw, 3rem);
    --measure: 68ch; --radius: 10px; --tap: 44px;
  }
  :root[data-theme="light"], [data-theme="light"] { color-scheme: light; }
  :root[data-theme="dark"], [data-theme="dark"] { color-scheme: dark; }
}

@layer base {
  body { background: var(--surface); color: var(--ink); font: 1rem/1.6 system-ui, sans-serif; transition: background-color 200ms, color 200ms; }
  [data-theme] { background: var(--surface); color: var(--ink); }
  a { color: var(--accent); }
  :focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  h1 { font-size: var(--step-5); line-height: 1.15; }
  h2 { font-size: 1.4rem; line-height: 1.3; margin-block-end: var(--space-2); }
  h3 { font-size: 1.1rem; }
  code, pre { font-family: ui-monospace, monospace; font-size: 0.9em; }
}

@layer layout {
  .topbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); padding: var(--space-2) var(--space-4); border-block-end: 1px solid var(--line); background: var(--surface-2); }
  .topbar .nav { display: flex; gap: var(--space-2); }
  .theme-switch { margin-inline-start: auto; display: flex; gap: 4px; }
  main { max-inline-size: 60rem; margin-inline: auto; padding: var(--space-4); }
  .lede { max-inline-size: var(--measure); margin-block: var(--space-2) var(--space-4); }
  .docs-section { padding-block: var(--space-4); }
  .stack { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .slot { container-type: inline-size; margin-block-end: var(--space-2); padding: 8px; border-radius: var(--radius); }
  .field { display: grid; gap: 4px; max-inline-size: 24rem; margin-block-end: var(--space-2); }
  .later { content-visibility: auto; contain-intrinsic-size: auto 220px; }
}

@layer components {
  .nav a { display: block; padding-block: 6px; padding-inline: 12px; border-inline-start: 3px solid transparent; color: var(--ink); text-decoration: none; }
  .nav a[aria-current="page"] { border-inline-start-color: var(--accent); font-weight: 600; }
  .btn { display: inline-flex; align-items: center; justify-content: center; min-block-size: var(--tap); padding-inline: 16px; border: 2px solid var(--_b); border-radius: 8px; background: var(--_bg); color: var(--_fg); font-weight: 600; text-decoration: none; cursor: pointer; transition: background-color 150ms; --_bg: var(--accent); --_fg: var(--on-accent); --_b: var(--_bg); }
  .btn[data-variant="secondary"] { --_bg: var(--surface); --_fg: var(--ink); --_b: var(--line); }
  .btn[data-variant="ghost"] { --_bg: transparent; --_fg: var(--accent); --_b: transparent; }
  .btn[data-variant="danger"] { --_bg: var(--danger); --_fg: var(--on-danger); }
  .btn:hover:not(:disabled) { background: color-mix(in oklab, var(--_bg), var(--ink) 14%); }
  .btn:disabled { --_bg: var(--surface-2); --_fg: var(--muted); --_b: var(--line); border-style: dashed; cursor: not-allowed; }
  .theme-switch button { min-block-size: 36px; padding-inline: 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--ink); cursor: pointer; }
  .theme-switch button:hover:not([aria-pressed="true"]) { background: color-mix(in oklab, var(--surface), var(--ink) 10%); }
  .theme-switch [aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .alert { display: flex; gap: 12px; align-items: flex-start; margin-block-end: var(--space-2); padding: 12px 16px; border: 1px solid var(--_t); border-inline-start-width: 6px; border-radius: var(--radius); background: color-mix(in oklab, var(--_t), var(--surface) 88%); color: var(--ink); --_t: var(--accent); }
  .alert[data-tone="success"] { --_t: var(--success); }
  .alert[data-tone="warning"] { --_t: var(--warning); }
  .alert[data-tone="danger"] { --_t: var(--danger); }
  .alert .icon { flex: none; inline-size: 1.5rem; block-size: 1.5rem; display: grid; place-content: center; border-radius: 50%; background: var(--_t); color: var(--surface); font-weight: 700; }
  .card { display: grid; gap: 12px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface-2); color: var(--ink); overflow: hidden; transition: background-color 200ms, color 200ms, border-color 200ms; }
  .card-media { aspect-ratio: 16 / 9; background: linear-gradient(135deg, var(--accent), color-mix(in oklab, var(--accent), var(--surface) 60%)); }
  .card-body { padding: 12px 16px 16px; display: grid; gap: 8px; justify-items: start; }
  @container (min-width: 480px) { .card { grid-template-columns: 10rem 1fr; } .card-media { aspect-ratio: auto; block-size: 100%; } }
  label { font-weight: 600; }
  input, select { min-block-size: var(--tap); padding-inline: 12px; border: 2px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--ink); }
  ::placeholder { color: var(--muted); opacity: 1; }
  pre { overflow-x: auto; padding: 12px; border-radius: var(--radius); background: var(--surface-2); color: var(--ink); margin-block: var(--space-2); }
  code { overflow-wrap: anywhere; }
  pre code { overflow-wrap: normal; white-space: pre; }
}

@layer utilities {
  .skip { position: absolute; inset-inline-start: 8px; top: -100px; z-index: 20; padding: 8px 12px; background: var(--surface); color: var(--ink); border-radius: 6px; }
  .skip:focus { top: 8px; }
  @media (prefers-reduced-motion: reduce) { body, .btn, .card { transition: none; } }
  @media (forced-colors: active) {
    .btn, .alert, .card, input, select, .theme-switch button { border: 2px solid ButtonText; }
    .nav a[aria-current="page"] { border-inline-start-color: Highlight; }
  }
}

@layer print {
  @media print {
    .topbar, .skip { display: none; }
    :root, [data-theme] { color-scheme: light; }
  }
}
```

Design notes: primitives are raw values and appear only in the semantic tokens; semantic tokens use `light-dark()` so a theme change is a `color-scheme` change; the print layer is declared last so it wins by order; the alert, hover and card-media colours are derived with `color-mix()` from the same tokens; the container query sits on `.slot`; `--tap` is a minimum size for targets, and text is in `rem` or `clamp()` with `rem`.
</details>

### 9.1 How the harness was tested

| Test | Result |
|---|---|
| Starter (no CSS) | 0 / 12 |
| Reference | 12 / 12 |
| 84 breakages of the reference | **84 caught**, 0 survivors |

Every mutation changes one thing in the reference and runs through the same harness; the final run had **no survivors**. Groups: layer contract (4), token tiers and derived colours (14), themes and system mode (8), contrast (11), containers (4), logical properties and RTL (7), transitions (7), interaction and targets (10), type and space (8), robustness and performance (6), theme switch and print (5). The failing check numbers match the intent (for example a literal colour in a semantic token fails 2, `border-left` instead of `border-inline-start` fails 7, a `px` body font fails 10, a card without its own transition fails 8, the print rule in a `screen` media query fails 12).

**Equivalent mutations I removed** (explanations, not defects): (a) deleting one primitive (`--gray-100`), because 24 other custom properties remain and the check asks for 20; (b) a media column of `20rem` instead of `10rem`, because the checks assert row against stacked, not the proportions; (c) a larger `clamp()` maximum on the `h1` (5rem), because the preferred value is already capped at 48px at 1200px and no test is wider; (d) a smaller `clamp()` minimum (1rem), because the preferred value is above it at 360px. **What this shows about the harness:** (c) and (d) are real differences below 360px and above 1200px that the harness cannot see (section 10). **Not measured:** wrong implementations that are correct in Chrome and wrong elsewhere.

## 10. What the checks do not cover

- System mode and print are asserted by static scans in the harness; section 5.1 measures them once, outside the page, on the reference only. A student's solution is not run through that script.
- Real screen readers, real forced-colours and high-contrast themes, real printing.
- Other engines: `light-dark()`, `@container`, `color-mix()`, `:has()` and `content-visibility` were measured in Chrome 153 only.
- Whether the card's media column is a good width, the visual quality of the palette and the type scale, and any viewport wider than 1200px (the `h1` maximum and the `main` width cap are not reached by a test).
- The theme choice itself (storing it, switching it): there is no script in this brief.

## 11. Self-assessment rubric (judgment; you score yourself)

| Area | 0 | 1 | 2 |
|---|---|---|---|
| Harness | under 8 / 12 | 8–11 / 12 | 12 / 12 |
| Manual checks of section 7 | none done | some done | all seven done and written down |
| Token tiers | colours in components | semantic tokens used | only semantic tokens in components; a brand swap needs no component change |
| Theming | light and dark only | plus system mode | plus islands, `color-scheme`, print, all measured |
| Adaptation | viewport media queries | container queries | container queries and logical properties, tested in RTL |
| Accessibility | passes the harness only | keyboard pass | keyboard, forced colours, zoom and reduced motion checked |
| Explanation | cannot say why | says what | says why, the cost and what would change the design |

Scoring: under 7 points, repeat the weak areas; 7–10, polish; 11–14, you have finished the course's practice. This project is **not marked complete** until you confirm.

## 12. Extensions (optional)

1. Register the semantic colours with `@property` and animate the theme change on the tokens themselves; measure whether it differs from the transitions on the elements.
2. Add a `prefers-contrast: more` layer that raises the border and focus contrast; check it with the harness' `ratio` function.
3. Add a fourth brand theme by overriding only primitives, and prove the contrast pairs again.
4. Add `@scope` around the card so a widget stylesheet cannot reach it ([Lesson 64](64_interview_senior_architecture.md)).
5. Build the theme switch with a few lines of JavaScript that stores the choice, and decide what happens before the script runs (a flash of the wrong theme; measure it).

## 13. Explaining it in an interview

Prepare a two-minute answer: the constraint ("one page, three theme modes, islands, RTL, print, and third parties that can add CSS"), the mechanism (layers with print last, primitives and semantic tokens, `light-dark()` and `color-scheme`, containers, logical properties), the cost (a convention that every rule is layered and colour-free; a transition on every themed surface), the check ("a literal colour in a semantic token passes the contrast checks but fails the token-tier check") and what you did not test (other engines, screen readers, real printing).

## 14. Reflection questions

1. Which semantic token would you rename to rebrand, and did any component need to change?
2. Why does the print layer win over a more specific selector in an earlier layer?
3. What does `light-dark()` do when the island sets only `color-scheme`? What would break if the tokens were resolved on `:root` only?
4. Which checks could you have satisfied with a wrong implementation?
5. What would you add to the harness, and what could it never see?

## 15. Key takeaways

- A design system is a contract: layers for order, primitives and semantic tokens for values, attributes for state, containers for adaptation.
- `light-dark()` inside tokens resolves per element from its `color-scheme`; themes become one property (measured, including nested islands).
- A theme island must set `color-scheme` and paint its own surface and ink.
- Print and forced-colours rules belong in late layers or media rules; layer order beats specificity.
- Logical properties make right-to-left a non-event; container queries make components portable.
- Contrast is a pair measured in each theme; non-text elements (borders, icons, focus rings) need 3:1.
- Text in `rem`, targets as minimum sizes, `content-visibility` with a placeholder, no `transition: all`.
- A passing harness is evidence, not proof: system mode, print, assistive technology and other engines still need a person.

## 16. References

- In this course: [Lesson 31](31_container_queries.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 34](34_custom_properties.md), [Lesson 35](35_property_tokens_theming.md), [Lesson 43](43_logical_writing_multicol.md), [Lesson 45](45_a11y_visual.md), [Lesson 46](46_a11y_structure_audits.md), [Lesson 51](51_rendering_performance.md), [Lesson 61](61_theming_and_primitives.md), [Lesson 63](63_interview_2.md), [Lesson 64](64_interview_senior_architecture.md), [Capstone P1](P1_saas_dashboard.md) to [Capstone P5](P5_form_system.md), [Review R08](R08_review_patterns.md).
- MDN (starting points, not opened this session): [`light-dark()`](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/light-dark), [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme), [`color-mix()`](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/color-mix), [`@container`](https://developer.mozilla.org/en-US/docs/Web/CSS/@container), [CSS logical properties](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values), [`@media print`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media), [`clamp()`](https://developer.mozilla.org/en-US/docs/Web/CSS/clamp).

---

*This was the last item in the roadmap. If you want to continue, ask a question about any lesson, or tell me which exercises, reviews or projects you have done so they can be marked.*
