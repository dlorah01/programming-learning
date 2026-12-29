---
layout: default
title: "Lesson 64 — Senior Interviews: CSS Architecture and System Design"
---
# Lesson 64 — Senior Interviews: CSS Architecture and System Design

> Module 25 — Problem solving and interview preparation · Lesson 3 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 63](63_interview_2.md) · Next: Capstone P1 *(say `next`; see the roadmap)*

**Prerequisites:** [Review R08](R08_review_patterns.md) (required). Relevant: [Lesson 33](33_layers_nesting_scope.md) (layers, `@scope`), [Lesson 35](35_property_tokens_theming.md) and [Lesson 61](61_theming_and_primitives.md) (tokens, theming), [Lesson 53](53_compat_and_tooling.md) (tooling), [Lesson 54](54_css_in_react_nextjs.md) and [Lesson 55](55_css_in_angular_and_libraries.md) (frameworks), [Lesson 56](56_ecosystem_comparison.md) and [Lesson 57](57_utility_first_and_decisions.md) (approaches and decisions), [Lesson 63](63_interview_2.md) (review and debugging).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. **In the page:** the playground in section 7 passes 9/9 and was mutation-tested with 47 deliberate breakages (section 7.2). Each check measures the behaviour that an architecture argument rests on: layers against vendor CSS, specificity ladders, `@scope`, container queries, chunk order, shadow boundaries, name collisions, a governance audit and stacking isolation. **Not measured:** other engines, build tools (Lessons 53–57 measured them), real codebases, team behaviour, and every organisational claim. The architecture advice, the system-design outline and the scoring rubric are **Engineering judgment**. No web sources were used in this lesson.
>
> **What went wrong, kept in view.** (1) My first audit counted `!important` per longhand declaration: one `padding: 0 !important` is four longhands in the parsed rule, so the audit reported five important declarations for two rules; it now counts rules that contain `!important`. (2) My first specificity ladder used a class (`.x`) that the element did not have, so the "escalation" case matched nothing and proved nothing; the element now carries both classes. (3) My first mutation script contained quoting errors and ran no mutations; it was repaired and re-run from the start. (4) The architecture claims that no browser can measure (team size, review cost, migration risk) are labelled as judgment, not as findings.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L33)* Give the ladder for normal declarations from inline style down to source order, and say what `!important` reverses.
2. *(L33)* In `@scope`, which comes first: specificity, proximity or order?
3. *(L55)* What does Angular's default (emulated) encapsulation do to specificity, and what crosses a shadow boundary?
4. *(L56)* Name two things that all nine styling builds had in common in the measured comparison.
5. *(L57)* Where does Tailwind v4 put utilities, and what does an unlayered component rule do to them?
6. *(L61)* What is the difference between a public hook and a private variable on a component?

(Answers: 1. inline → unlayered beats layered → later layer → specificity → scope proximity (only for `@scope` rules) → source order; `!important` reverses the layer steps (the earliest layer wins, and layered beats unlayered) · 2. specificity first, then proximity, then order · 3. each compound selector gains an attribute selector, one class-level of specificity; inherited properties, custom properties and `::part()` cross · 4. the same computed styles at 500 and 800px; a specificity ceiling of (0,2,0) · 5. in `@layer utilities`; an unlayered rule beats any utility · 6. a public hook is a custom property that consumers may set; a private variable (`--_pad`) is re-derived inside the component so outer values cannot leak in)

---

## 1. Learning objectives

By the end you can:

- Present a CSS architecture for a team or an organisation in a fixed shape: constraints, layers and ownership, scoping, tokens, delivery, governance, migration, and what would change your mind.
- Defend each decision with a trade-off table and, where a browser can answer, a measured number.
- Explain how vendor and legacy CSS, chunk order, name collisions and `z-index` escalation break architectures, and what contains each.
- Choose between layers, `@scope`, shadow DOM, naming conventions and container queries by the failure they prevent.
- Write a governance audit and say what it cannot see.
- Say, for every claim, whether it is a standard, a Chrome 153 measurement, a report or your judgment.

---

## 2. Context and motivation

A senior CSS interview asks you to reason at the level of a codebase: "how would you structure CSS for forty engineers?", "how do we migrate off a global stylesheet?", "why did a vendor widget restyle our buttons?". There is no single right answer; the signal is whether you name the constraint, pick a mechanism that addresses it, state the cost, and know which part you are guessing.

The earlier lessons measured the mechanisms (layers in 33, tokens in 35 and 61, frameworks in 54 and 55, approaches in 56 and 57). This lesson turns them into answers and measures the few claims an architecture discussion leans on hardest.

---

## 3. Conceptual explanation (mental model)

```
 constraints (team, framework, SSR, brand count, legacy, a11y, performance budget)
        │
 failure to prevent        →  mechanism                      →  cost
   order dependence            @layer + one order statement      learning cost, unlayered CSS wins
   specificity escalation      :where() defaults, one class      discipline, lint rules
   name collisions             @scope, Modules, shadow DOM       tooling, theming reach
   viewport-coupled layout     container queries                 containment on ancestors
   z-index escalation          isolation: isolate, a scale       a convention to keep
   unowned legacy / vendor     layer("legacy") and layer("vendor")  second system during migration
        │
 governance: audits, budgets, review checklists   →   what the audit cannot see
```

Four ideas carry the lesson:

1. **Architecture is failure prevention.** Start from what goes wrong at scale, not from a favourite tool.
2. **Every mechanism has a boundary.** Layers do not scope names; `@scope` does not order chunks; shadow DOM blocks selectors but not inheritance.
3. **Measure what you can, label the rest.** A cascade claim can be run; "this scales to forty engineers" cannot.
4. **Name the exit.** A good answer says what evidence would make you change the decision.

---

## 4. Technical explanation

### 4.1 An outline for a system-design answer (Engineering judgment)

1. **Constraints.** Team size and ownership, frameworks (React, Angular, Next.js), rendering (SSR, streaming), number of brands or themes, legacy CSS, third-party widgets, accessibility requirements, browser targets, performance budget.
2. **Cascade contract.** One `@layer` order statement; where tokens, reset, base, components, utilities, vendor and legacy sit (checks S1, S5).
3. **Scoping and naming.** Choose by failure: collisions (S7), leakage across teams (S3, S6), framework encapsulation (Lesson 55).
4. **Tokens and theming.** Semantic tokens, public hooks, private variables (Lesson 61).
5. **Responsive model.** Container queries for components, media queries for page layout (S4).
6. **Stacking and overlays.** Isolation, a z-index scale, the top layer (S9, Lesson 60).
7. **Delivery.** Per-route chunks, critical CSS, order stability (S5, Lesson 50).
8. **Governance and migration.** Audits, budgets, review checklist, a migration path that never has two competing cascades without a layer order (S1, S8).
9. **Risks and the exit.** What you did not test, and what would make you reverse a decision.

Interviewers usually listen for steps 1, 2 and 9 more than for the tool names (judgment; no data).

### 4.2 S1 — Layers against vendor and legacy CSS (check S1)

| Case | Winner |
|---|---|
| unlayered `.btn { color: red }` against `@layer components { .btn { color: green } }` | **red** (unlayered beats every layer) |
| the same red rule wrapped in `@layer vendor`, declared before `components` | **green** |
| `#a` selectors in two layers, no order statement (components first, then vendor) | **red** (the later layer wins) |
| with `@layer vendor, components;` first, an `#a` rule in vendor against a `.btn` rule in components | **green** (a layer beats a more specific selector in an earlier layer) |

Model answer: an unlayered stylesheet from a vendor or a legacy bundle beats everything you put in layers, so the first architectural act is to put the old CSS in a layer (`@import url(vendor.css) layer(vendor)` or a wrapper) declared before your own, and to declare the whole order in one statement that loads first. Trade-off: a layer order statement is a contract that every chunk must respect; an unlayered rule anywhere breaks it. **One-off probe (outside the playground, a `data:` URL import in a `<style>`):** `@layer legacy, components; @import url(…) layer(legacy);` loaded the import (its 5px border applied) and the component rule won (green); the same import with no `layer()` beat the component rule (red). An `@import` after other rules is ignored, which my first probe tripped on: the test helper put a rule before it. Related: Lesson 33 measured `@import … layer()`.

### 4.3 S2 — A specificity budget (check S2)

| Rules | Colour of `<p class="t x">` inside `.card` |
|---|---|
| `.card .t { red }` then `.t { green }` | **red**: the later one-class override loses |
| `:where(.card) .t { red }` then `.t { green }` | **green** |
| `:where(.t) { red }` then `.t { green }` | **green** |
| `:where(.t) { red }` then `p { green }` | **green** (zero beats nothing: a type selector outranks `:where()`) |
| `.card .t { red }` then `.card .t.x { green }` | **green** (the escalation ladder) |

Model answer: if components use `.card .t`, every override must be at least as specific, and the ladder grows (`.card .t.x`, then an id, then `!important`). A budget keeps rules at one class (or `:where()` for defaults), puts ordering in layers and treats a rule that needs a second class as a review flag. Lesson 56 measured a (0,2,0) ceiling in all nine builds.

### 4.4 S3 — Scoping with `@scope` (check S3)

| Case | Result |
|---|---|
| `@scope (.card) to (.slot) { p { color: red } }` | card paragraph **red**; paragraph inside `.slot` **black**; outside **black** |
| nested scopes `.l1` and `.l2`, either source order | the nearer root, `.l2`, wins: **green** in both orders |
| `@scope (.l1) { p.x { red } }` against a nearer `@scope (.l2) { p { green } }` | **red**: specificity is compared before proximity |
| an outside rule `.l2 p { blue }` against a scoped `p` rule | **blue** (the outside rule has the higher specificity) |

Model answer: `@scope` limits where a rule applies (the donut keeps a slot out of reach), keeps scoped selectors cheap in specificity and resolves nested themes by proximity. It does not stop an outside rule from styling the inside, and it is not an encapsulation boundary. Support: Lesson 33 recorded Baseline Newly available; Chrome 153 here.

### 4.5 S4 — Container queries and media queries (check S4)

A card in a 600px column and in a 200px column of an 800px viewport:

| Query | 600px column | 200px column |
|---|---|---|
| `@container (min-width: 400px)` | **green** | **red** |
| `@media (min-width: 400px)` | **green** | **green** |

Model answer: a media query sees the viewport, so a component reused in a sidebar must know the page layout; a container query makes the component depend on the space it is given. Cost: the ancestor needs `container-type`, which applies containment, and `@container` cannot style the container itself. Use media queries for page-level structure, container queries for components (judgment).

### 4.6 S5 — Chunk order (check S5)

Two equal-specificity rules arriving as separate `<style>` chunks:

| Arrival | Winner |
|---|---|
| A (red) then B (green) | **green** |
| B then A | **red** |
| both in layers with `@layer base, comp;` repeated in each chunk, either order | **green** |
| layers without a statement: `comp` appears first, then `base` | **red** (the later layer wins) |
| layers without a statement: `base` first, then `comp` | **green** |

Model answer: with per-route or per-component CSS, the winner depends on which chunk the browser sees last, which varies with navigation. A layer order statement repeated in every chunk (or an early shared sheet) makes the result independent of arrival order. I did not measure how any bundler orders chunks.

### 4.7 S6 — The shadow boundary (check S6)

| Probe | Result |
|---|---|
| global `p { color: red; font-size: 30px }` against a `<p>` inside a shadow root | **not applied**: colour `rgb(1, 2, 3)`, size `14px` |
| `font-family` and `color` set on the host | **inherited** (`Georgia`, `rgb(1, 2, 3)`) |
| custom property `--k: 7` on the host | **visible** inside (`7`) |
| `#host::part(lbl)` | **blue** |

Model answer: shadow DOM stops selectors, not inheritance; the public API is custom properties, `::part()` and slots. Good for third-party widgets and micro-frontends; costs: theming reach, global resets must be re-applied inside, and server rendering of declarative shadow roots needs support (not measured). Lesson 55 measured the specificity rules across the boundary.

### 4.8 S7 — Name collisions (check S7)

| Setup | `.title` in card A, `.title` in card B |
|---|---|
| two global rules (green, then red) | **red, red** (the later wins for both) |
| `@scope (.cardA)` and `@scope (.cardB)` blocks | **green, red** |

Model answer: global class names are a shared namespace. Fixes: a naming convention (BEM-like prefixes), generated names (CSS Modules, Lesson 56), `@scope`, or shadow DOM. The choice depends on tooling and on whether third parties must override (generated names are hard to target) — judgment.

### 4.9 S8 — A governance audit (check S8)

A small function over the parsed sheet (`new CSSStyleSheet().replaceSync(text)` and the `cssRules` tree) counts rules, layered and unlayered rules (recursing into `@media` and `@layer`), rules that contain `!important`, id selectors and the deepest combinator chain. On the fixture of the playground: **6 rules, 2 layered, 4 unlayered, 2 rules with `!important`, 1 id, depth 3**; on a clean layered sheet all the counts of unlayered, important, ids and depth are 0.

Model answer: put numbers in review (a budget per package), fail the build on ids and unlayered rules in component code, and track `!important` rules. The audit cannot see computed outcomes, dynamic class names, styles injected at run time, or whether the ordering is correct. A pitfall measured while building it: shorthands expand to longhands in the CSSOM, so counting declarations (instead of rules) inflated `!important` from 2 to 5.

### 4.10 S9 — Stacking isolation (check S9)

A component with an inner `z-index: 9999` overlapping a `z-index: 10` app header:

| Component root | On top |
|---|---|
| no stacking context | **d** (the inner element, over the header) |
| `isolation: isolate` | **h** (the header) |
| `z-index: 0` | **h** |
| `z-index: 11` | **d** (the whole component is above) |

Model answer: without isolation a component's internal numbers compete with the application's; `isolation: isolate` (or a root `z-index`) makes them local, and a documented scale (or the top layer for overlays) decides the rest. Related: Lesson 20 (stacking), Lesson 21 (top layer), Lesson 62 (P6).

### 4.11 Trade-offs to be able to articulate (Engineering judgment, informed by Lessons 53–57 and 61)

| Question | Option A | Option B | What decides |
|---|---|---|---|
| Scoping | generated names (Modules) | `@scope` or shadow DOM | need for third-party overrides, SSR, tooling |
| Styling approach | utility-first | component CSS | team skill, design-system rules, markup size (Lessons 56–57) |
| Theming | custom properties and layers | per-theme builds | number of brands, run-time switching (Lesson 61) |
| Responsive | container queries | media queries | whether components move between layouts |
| Legacy | big-bang rewrite | layered migration | risk, team size, visual regression coverage |
| Delivery | one global sheet | per-route chunks | cacheability against order stability (S5) |
| Governance | lint rules | audits and review | speed of feedback, false positives |

### 4.12 A decision record that survives questions

```
Decision:    Component CSS lives in @layer components; vendor CSS is imported into @layer vendor.
Context:     Forty engineers, three frameworks, a legacy global sheet, two third-party widgets.
Constraint:  An unlayered rule beats all layers (S1), so nothing may be unlayered except the order statement.
Options:     (a) names and discipline, (b) layers, (c) shadow DOM everywhere.
Choice:      (b) plus @scope for slots; shadow DOM for third-party widgets only.
Cost:        Learning cost, a lint rule for unlayered CSS, an order statement in every chunk (S5).
Evidence:    Checks S1, S3, S5 (Chrome 153); not measured: SSR, bundler order, other engines.
Revisit if:  A required browser lacks layers, or layer count exceeds what reviewers can hold in their head.
```

### 4.13 What this lesson cannot tell you

- Organisational outcomes: nothing here measures team speed, review cost or migration risk.
- Other engines, other bundlers, and real codebases.
- Accessibility, performance and theming trade-offs beyond what Lessons 45–61 measured.
- What a particular interviewer expects; the outline and rubric are judgment.

### 4.14 Source classification

| Claim | Class | Basis |
|---|---|---|
| Layers against vendor and legacy CSS | Standard (Cascade 5), measured | Check S1 |
| Specificity ladder and `:where()` | Standard (Selectors 4), measured | Check S2 |
| `@scope` donut, proximity, specificity first | Standard (Cascade 6), measured | Check S3 |
| Container queries against media queries | Standard (CSS Containment 3), measured | Check S4 |
| Chunk-order dependence and the layer statement | Standard, measured | Check S5 |
| Shadow boundary behaviour | Standard (CSS Scoping, DOM), measured | Check S6 |
| Name collisions and `@scope` | Standard, measured | Check S7 |
| Audit counts; shorthand expansion pitfall | Implementation behaviour (CSSOM, Chrome 153), measured | Check S8 |
| Stacking isolation | Standard, measured | Check S9 |
| Support for layers and `@scope` | **Reported** in Lesson 33 (not re-checked today); container-query support not re-checked | Earlier lessons |
| `@layer` statement before `@import … layer()` | Standard, measured once in a probe outside the playground (a `data:` URL import) | Section 4.2 |
| Outline, trade-off tables, decision record, rubric | **Engineering judgment** | Sections 4.1, 4.11, 4.12 |
| Team, migration and organisational effects, other engines, bundlers | **Not measured** | Section 4.13 |

---

## 5. Syntax and examples

The cascade contract in one place:

```css
/* one early sheet, loaded first; a layer statement may precede @import */
@layer legacy, reset, tokens, base, vendor, components, utilities;
@import url("legacy.css") layer(legacy);
@import url("widget.css") layer(vendor);

@layer components {
  .card { padding: var(--card-pad, 1rem); }            /* one class; no .card .title chains */
  @scope (.card) to (.slot) { .title { font-weight: 600; } }
}
```

The statement fixes the order whatever order the later chunks arrive in (check S5); the `legacy` and `vendor` layers sit below `components` (check S1). The decision-record template is in section 4.12 and a governance audit is in the playground (check S8).

---

## 6. Step-by-step behaviour: "a vendor widget restyled our buttons"

1. Restate: after adding the widget, the primary buttons changed colour on pages that load it.
2. Predict: the widget's stylesheet is unlayered and global, so it beats the layered component rules (check S1), and it arrives in a chunk whose order varies (check S5).
3. Probe: the matched-rules list on a button shows the widget's rule above ours; its layer column is empty.
4. Fix: import the widget CSS into `@layer vendor`, declared before `components` in one early statement.
5. Verify: reload with the chunk order swapped; the result is the same (check S5).
6. Say what could still break it: `!important` inside the widget (the layer order reverses for important declarations, Lesson 33), inline styles, the widget's shadow DOM if any.
7. Say what you did not test: the bundler's real output order, other engines.

---

## 7. Visual demonstration: the playground

### 7.1 Playground

Save as `play.html` and open it in Chrome. Each check builds its scenario in an iframe (or a shadow root), measures it and compares with the answers in section 4. The page ends with `9 / 9` in Chrome 153.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L64 Senior architecture playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: architecture and system-design scenarios: layers and vendor CSS, specificity budgets, scoping, container queries, chunk order, shadow boundaries, collisions, audits and stacking isolation. Each check states the answer an interviewer expects and measures it in this browser.</p>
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
  (async () => {
    const col = async (html, css, id = '#a') => { const f = await fr(html, css); const c = f.cs(id, 'color'); f.done(); return c; };
    const RED = 'rgb(255, 0, 0)', GREEN = 'rgb(0, 128, 0)', BLUE = 'rgb(0, 0, 255)', BLACK = 'rgb(0, 0, 0)';
    const P = '<p id=a class=btn>a</p>';
    // ---- S1 layers and vendor CSS ----
    {
      const r = [
        await col(P, '@layer reset, base, components, utilities; @layer components{.btn{color:green}} .btn{color:red}'),
        await col(P, '@layer vendor, components; @layer vendor{.btn{color:red}} @layer components{.btn{color:green}}'),
        await col(P, '@layer components{#a{color:green}} @layer vendor{#a{color:red}}'),
        await col(P, '@layer vendor, components; @layer components{.btn{color:green}} @layer vendor{#a{color:red}}'),
      ];
      check('S1 unlayered vendor CSS beats every layer (red); the same rule wrapped in a layer declared before components loses (green); without an order statement the later layer wins even with a lower-priority rule (red); with the statement a layer beats a more specific id selector in an earlier layer (green)',
        eq(r, [RED, GREEN, RED, GREEN]), r);
    }
    // ---- S2 specificity budget ----
    {
      const H = '<div class=card><p id=a class="t x">a</p></div>';
      const r = [
        await col(H, '.card .t{color:red} .t{color:green}'),
        await col(H, ':where(.card) .t{color:red} .t{color:green}'),
        await col(H, ':where(.t){color:red} .t{color:green}'),
        await col(H, ':where(.t){color:red} p{color:green}'),
        await col(H, '.card .t{color:red} .card .t.x{color:green}'),
      ];
      check('S2 a two-class selector (red) beats a later one-class override, so overrides escalate; :where() on the ancestor makes the later class win (green); a :where() default loses to a plain class (green) and even to a type selector (green); the escalation ladder is .card .t then .card .t.x (green)',
        eq(r, [RED, GREEN, GREEN, GREEN, GREEN]), r);
    }
    // ---- S3 @scope ----
    {
      const f = await fr('<div class=card><p id=a>a</p><div class=slot><p id=b>b</p></div></div><p id=c>c</p>', '@scope (.card) to (.slot){p{color:red}}');
      const a = [f.cs('#a', 'color'), f.cs('#b', 'color'), f.cs('#c', 'color')]; f.done();
      const H = '<div class=l1><div class=l2><p id=a class=x>a</p></div></div>';
      const prox = [await col(H, '@scope (.l1){p{color:red}} @scope (.l2){p{color:green}}'), await col(H, '@scope (.l2){p{color:green}} @scope (.l1){p{color:red}}')];
      const spec = [await col(H, '@scope (.l1){p.x{color:red}} @scope (.l2){p{color:green}}'), await col(H, '@scope (.l1){p{color:red}} @scope (.l2){p{color:green}} .l2 p{color:blue}')];
      check('S3 @scope (.card) to (.slot) styles the card (red) but not the slotted subtree (black) or the outside (black); with nested scopes the nearer root wins whatever the order (green, green); specificity is compared first (a scoped p.x rule beats a nearer scoped p rule: red) and an outside .l2 p rule (0,1,1) beats a scoped p (blue)',
        eq(a, [RED, BLACK, BLACK]) && eq(prox, [GREEN, GREEN]) && eq(spec, [RED, BLUE]), { a, prox, spec });
    }
    // ---- S4 container versus media ----
    {
      const html = '<div style="width:600px"><div class=cq><div class=card id=m>m</div></div></div><div style="width:200px"><div class=cq><div class=card id=s>s</div></div></div>';
      const bg = (f, s) => f.cs(s, 'backgroundColor');
      const f = await fr(html, '.cq{container-type:inline-size} .card{background:red} @container (min-width:400px){.card{background:green}}', 800, 300);
      const g = await fr(html, '.card{background:red} @media (min-width:400px){.card{background:green}}', 800, 300);
      const r = [bg(f, '#m'), bg(f, '#s'), bg(g, '#m'), bg(g, '#s')]; f.done(); g.done();
      check('S4 the same card in a 600px and a 200px column in an 800px viewport: a container query gives green and red; a media query gives green and green because it only sees the viewport',
        eq(r, [GREEN, RED, GREEN, GREEN]), r);
    }
    // ---- S5 chunk order ----
    {
      const run = async (sheets) => { const f = await fr(P, ''); for (const t of sheets) { const s = f.d.createElement('style'); s.textContent = t; f.d.head.append(s); } await frames(2); const c = f.cs('#a', 'color'); f.done(); return c; };
      const A = '.btn{color:red}', B = '.btn{color:green}';
      const LA = '@layer base, comp; @layer base{.btn{color:red}}', LB = '@layer base, comp; @layer comp{.btn{color:green}}';
      const r = [await run([A, B]), await run([B, A]), await run([LA, LB]), await run([LB, LA]), await run(['@layer comp{.btn{color:green}}', '@layer base{.btn{color:red}}']), await run(['@layer base{.btn{color:red}}', '@layer comp{.btn{color:green}}'])];
      check('S5 two equal-specificity chunks give a different winner when they arrive in the other order (green, red); the same two rules in layers with the order statement repeated in each chunk give green in either arrival order; without a statement the layer that appears later wins (red when comp is declared first, green when base is)',
        eq(r, [GREEN, RED, GREEN, GREEN, RED, GREEN]), r);
    }
    // ---- S6 shadow boundary ----
    {
      const host = document.createElement('div'); host.style.cssText = 'font-family:Georgia;color:rgb(1,2,3);--k:7'; host.id = 'h6'; document.body.append(host);
      const root = host.attachShadow({ mode: 'open' }); root.innerHTML = '<style>p{margin:0}</style><p id=p>x</p><span part=lbl id=sp>y</span>';
      const st = document.createElement('style'); st.textContent = 'p{color:red;font-size:30px} #h6::part(lbl){color:blue}'; document.head.append(st);
      const cs = getComputedStyle(root.getElementById('p'));
      const r = [cs.color, cs.fontSize, cs.fontFamily.slice(0, 7), cs.getPropertyValue('--k'), getComputedStyle(root.getElementById('sp')).color, cs.marginTop];
      st.remove(); host.remove();
      check('S6 a global p rule does not reach inside a shadow root (the inner p keeps its inherited rgb(1, 2, 3) and the 14px body size); inherited properties (color, font-family) and custom properties (--k: 7) cross the boundary; ::part() styles exposed parts (blue)',
        eq(r, ['rgb(1, 2, 3)', '14px', 'Georgia', '7', BLUE, '0px']), r);
    }
    // ---- S7 name collisions ----
    {
      const g = await fr('<div class=cardA><p id=a class=title>a</p></div><div class=cardB><p id=b class=title>b</p></div>', '@scope (.cardA){.title{color:green}} @scope (.cardB){.title{color:red}}');
      const glob = await fr('<div class=cardA><p id=a class=title>a</p></div><div class=cardB><p id=b class=title>b</p></div>', '.title{color:green} .title{color:red}');
      const r = [glob.cs('#a', 'color'), glob.cs('#b', 'color'), g.cs('#a', 'color'), g.cs('#b', 'color')]; g.done(); glob.done();
      check('S7 two components that both define a global .title collide (the later rule wins for both: red, red); the same two rules inside @scope blocks keep their own results (green, red)',
        eq(r, [RED, RED, GREEN, RED]), r);
    }
    // ---- S8 a governance audit ----
    {
      const audit = (text) => {
        const sh = new CSSStyleSheet(); sh.replaceSync(text); const o = { rules: 0, layered: 0, unlayered: 0, importantRules: 0, ids: 0, maxDepth: 0 };
        const walk = (rules, layered) => { for (const r of rules) {
          if (r.cssRules && !r.selectorText) { walk(r.cssRules, layered || r instanceof CSSLayerBlockRule); continue; }
          if (!r.selectorText) continue;
          o.rules++; layered ? o.layered++ : o.unlayered++;
          if ([...r.style].some((p) => r.style.getPropertyPriority(p) === 'important')) o.importantRules++;
          o.ids += (r.selectorText.match(/#/g) || []).length;
          o.maxDepth = Math.max(o.maxDepth, r.selectorText.split(/\s*[>+~]\s*|\s+/).length - 1);
        } };
        walk(sh.cssRules, false); return o;
      };
      const fixture = '@layer base, components; #app .x .y .z{color:red} .a{color:red !important} @layer components{.b .c{margin:0} .d{padding:0 !important}} @media (min-width:600px){.e{color:blue}} .f > .g ~ .h{margin:0}';
      const o = audit(fixture), clean = audit('@layer components{.b{margin:0} .c{padding:0}}');
      check('S8 a small audit over parsed rules counts rules, layered and unlayered rules (including inside @media), rules that contain !important, id selectors and combinator depth: 6 rules, 2 layered, 4 unlayered, 2 rules with !important, 1 id, depth 3; a clean layered sheet reports 0 unlayered, 0 important rules, 0 ids, depth 0',
        eq(o, { rules: 6, layered: 2, unlayered: 4, importantRules: 2, ids: 1, maxDepth: 3 }) && eq(clean, { rules: 2, layered: 2, unlayered: 0, importantRules: 0, ids: 0, maxDepth: 0 }), { o, clean });
    }
    // ---- S9 z-index isolation ----
    {
      const top = async (extra) => { const f = await fr('<div id=h>h</div><div id=comp><div id=d>d</div></div>', 'body{margin:0} #h{position:relative;z-index:10;height:40px;background:#cde} #comp{position:relative;margin-top:-20px;height:100px;background:#eee} #d{position:absolute;z-index:9999;top:0;left:0;width:100px;height:60px;background:#fcc}' + extra); const id = f.d.elementFromPoint(10, 25).id; f.done(); return id; };
      const r = [await top(''), await top('#comp{isolation:isolate}'), await top('#comp{z-index:0}'), await top('#comp{z-index:11}')];
      check('S9 a component whose inner z-index is 9999 covers a z-index 10 app header (d); isolation: isolate on the component root, or z-index 0, keeps the inner value local (h); a root z-index of 11 puts the whole component above the header (d)',
        eq(r, ['d', 'h', 'h', 'd']), r);
    }
    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })();
</script>
```

### 7.2 Mutation results

**47 mutations were run in two rounds; 41 distinct, behaviour-changing edits were caught.** Round 1 had 41 mutations and 35 were caught. The edits changed layer order and placement (including the vendor wrapper and the order statement), every specificity case, the `@scope` donut, root and proximity cases, the container and media thresholds and widths, chunk arrival order and layer statements, the shadow rules (the global rule, `part`, the inherited properties, the custom property and the inner margin), both collision setups, the audit's fixture lines and walker, and each stacking case. **Six survived, all my own choices:** five edits left the outcome unchanged (a rule moved to a later layer that also wins; a wrapper whose result was already the same; an extra outside rule that was already blue; removing the layer statement from only the first chunk order; swapping two layer names so that the later one still won), and one did not run (a quoting error, reported as `NO OUTPUT`). **Round 2** replaced them with six edits that do change behaviour; all six were caught.

---

## 8. Real-world applications

- **System-design interviews:** the outline of 4.1 and the decision record of 4.12.
- **Design-system and platform teams:** the layer contract, the budgets and the audit are the governance layer.
- **Migrations:** the vendor and legacy placement of check S1.
- **Micro-frontends and widgets:** the shadow boundary and the isolation rules.
- **Code review at scale:** one-class rules, no unlayered component CSS, `isolation: isolate` on overlay owners.

---

## 9. Alternatives and trade-offs

See the table in section 4.11. Two further points of judgment:

- **A rule is only as good as its enforcement.** A layer order that nobody checks degrades into unlayered exceptions; the audit of check S8 is the cheapest enforcement.
- **Do not solve a people problem with a selector.** If two teams fight over the same component, an ownership boundary (a package, a layer, a shadow root) is cheaper than specificity.

---

## 10. Common mistakes and misconceptions

1. **Believing layers protect you from unlayered vendor CSS.** Unlayered wins (S1).
2. **Escalating specificity to win an override** (S2).
3. **Thinking `@scope` is encapsulation.** Outside rules still reach in, and it does not order chunks (S3).
4. **Using media queries for components** (S4).
5. **Ignoring chunk order** (S5).
6. **Expecting global CSS to theme shadow DOM,** or expecting shadow DOM to block inheritance (S6).
7. **Sharing short class names across teams** (S7).
8. **Counting declarations instead of rules in an audit** (S8).
9. **Using `z-index: 9999` inside components** (S9).
10. **Presenting judgment as measurement.** Say "in my experience" for what a browser cannot decide.

---

## 11. Debugging techniques

- **An override fails across packages:** check the layer column and whether the winning rule is unlayered (S1).
- **A bug appears only on some routes:** compare the chunk order on a good and a bad route (S5).
- **Two components share a style:** search for the shared class name (S7).
- **A widget ignores your CSS:** is it in a shadow root? Use parts and variables (S6).
- **A dropdown is under the header:** walk up for stacking contexts, then isolate (S9).
- **A budget fails in CI:** run the audit on the offending file and read the rule, not the declaration count (S8).

---

## 12. Best practices

- One order statement, loaded first and repeated in every chunk.
- Vendor and legacy CSS in named layers below components.
- One class per rule in components; `:where()` for defaults.
- `@scope` or generated names for collision safety; shadow DOM for third parties.
- Container queries for components, media queries for pages.
- `isolation: isolate` on component roots that use `z-index`.
- An audit in CI that counts rules, not declarations.
- Write the decision record and the exit condition.

---

## 13. Exercises

Predict first, then check. E1–E7 are answered by the playground.

**E1.** A legacy sheet with `.btn { color: red }` is loaded unlayered; your component rule `.btn { color: green }` is in `@layer components`. Colour? And if the legacy sheet is imported into a layer declared before `components`?
<details markdown="1"><summary>Answer</summary>Red, then green (check S1).</details>

**E2.** `:where(.card) .t { red }` then `.t { green }`. Colour?
<details markdown="1"><summary>Answer</summary>Green (check S2).</details>

**E3.** A scoped `p.x` rule in `@scope (.l1)` against a `p` rule in the nearer `@scope (.l2)`. Which wins?
<details markdown="1"><summary>Answer</summary>The `p.x` rule: specificity is compared before proximity (check S3).</details>

**E4.** The same card in a 200px sidebar with `@media (min-width: 400px)` in an 800px viewport. Which branch applies?
<details markdown="1"><summary>Answer</summary>The wide one; the media query sees the viewport (check S4).</details>

**E5.** Chunk B (green) loads after chunk A (red), equal specificity. Winner? And with `@layer base, comp;` in both?
<details markdown="1"><summary>Answer</summary>Green, and green again in either arrival order (check S5).</details>

**E6.** Does a global `p { color: red }` reach a paragraph in a shadow root? Does `font-family` set on the host?
<details markdown="1"><summary>Answer</summary>No; yes, it is inherited (check S6).</details>

**E7.** A component root with inner `z-index: 9999` and `isolation: isolate`, against a `z-index: 10` header. Which is on top?
<details markdown="1"><summary>Answer</summary>The header (check S9).</details>

**E8 (project; you run it).** Take one of your own codebases or the course repository and write a one-page decision record in the format of 4.12 for its CSS cascade contract, then run the audit of check S8 on one real stylesheet and list three findings with the evidence for each. Compare your page with the outline of 4.1. *Not marked complete until you confirm.*

**E9 (mock interview; you run it).** In twenty minutes, out loud, answer: "Design the CSS architecture for a product with forty engineers, three frameworks, one legacy stylesheet and two third-party widgets." Use the outline of 4.1; score yourself with the rubric in section 15. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. Why does unlayered vendor CSS beat your layers, and what is the fix?
2. What does a layer order statement buy you in a per-route chunk setup?
3. Why do overrides escalate specificity, and what does `:where()` do about it?
4. What does the donut in `@scope` exclude, and what does `@scope` not stop?
5. In what order does `@scope` resolve specificity, proximity and source order?
6. When do container queries beat media queries, and what do they require?
7. What crosses a shadow boundary and what does not?
8. Name three ways to avoid class-name collisions and one cost of each.
9. What does an audit count, and what can it not see?
10. How do you stop a component's `z-index` from competing with the page?
11. What are the nine parts of a system-design answer?
12. What belongs in a decision record's last line?

---

## 15. Interview preparation

1. "Structure CSS for forty engineers." — The outline of 4.1; layers, one-class rules, scoping, tokens, governance.
2. "How do we migrate a global stylesheet?" — Put it in `layer(legacy)` first, then migrate component by component; measure with the audit (S1, S8).
3. "A vendor widget restyles our UI." — Layer it, check chunk order, consider shadow DOM (S1, S5, S6).
4. "Utility-first or component CSS?" — Lessons 56 and 57; decide by constraints, then measure.
5. "How do you theme for ten brands?" — Tokens and layers (Lesson 61); per-brand builds only if run-time switching is not needed.
6. "How do you keep specificity under control?" — A budget, `:where()`, layers, a lint rule (S2, S8).
7. "Where do container queries fit?" — Components; media queries stay for page structure (S4).
8. "How do you avoid z-index wars?" — Isolation, a scale, the top layer (S9).
9. "What would make you change this design?" — The exit condition of the decision record.
10. Mock: E9, with a timer.

**Scoring rubric for E9 (judgment, 20 points):** constraints stated before tools (3); one cascade contract with an order statement and a place for vendor and legacy (4); a scoping choice tied to a failure (3); tokens and responsive model (2); stacking and overlays (2); delivery and chunk order (2); governance and migration (2); at least two things you did not test and one exit condition (2). Under 12 means practise the outline; 16 or more means practise brevity (judgment; no data).

---

## 16. Key takeaways

- Architecture is failure prevention; start from what breaks at scale.
- Unlayered CSS beats every layer: layer vendor and legacy CSS and declare one order statement first.
- Keep rules at one class; escalate with layers, not specificity.
- `@scope` limits reach and resolves nested themes; it is not encapsulation.
- Container queries make components independent of the page; media queries still own page layout.
- Chunk order changes winners unless the layer order is stated in every chunk.
- Shadow DOM stops selectors, not inheritance; the API is variables, parts and slots.
- Isolate component stacking with `isolation: isolate`.
- Audit rules, not declarations, and know what the audit cannot see.
- Label what is measured, reported, judged and not tested.

---

## 17. References

- In this course: [Lesson 20](20_stacking_contexts.md), [Lesson 21](21_overlays_and_top_layer.md), [Lesson 33](33_layers_nesting_scope.md), [Lesson 35](35_property_tokens_theming.md), [Lesson 44](44_emerging_platform.md), [Lesson 50](50_loading_performance.md), [Lesson 53](53_compat_and_tooling.md), [Lesson 54](54_css_in_react_nextjs.md), [Lesson 55](55_css_in_angular_and_libraries.md), [Lesson 56](56_ecosystem_comparison.md), [Lesson 57](57_utility_first_and_decisions.md), [Lesson 60](60_overlay_components.md), [Lesson 61](61_theming_and_primitives.md), [Lesson 62](62_interview_1.md), [Lesson 63](63_interview_2.md), [Review R08](R08_review_patterns.md).
- MDN (starting points, not opened this session): [`@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [`@scope`](https://developer.mozilla.org/en-US/docs/Web/CSS/@scope), [CSS container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries), [`isolation`](https://developer.mozilla.org/en-US/docs/Web/CSS/isolation), [`::part()`](https://developer.mozilla.org/en-US/docs/Web/CSS/::part).

---

*Say `next` for Capstone P1 (see the roadmap).*
