---
layout: default
title: "Lesson 05 — Selectors I: Basic, Attribute, and Combinators"
---
# Lesson 05 — Selectors I: Basic, Attribute, and Combinators

> Module 2 — Selectors and selector logic · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [R01 — Review: Foundations](R01_review_foundations.md) · Next: Lesson 06 — Selectors II: Pseudo-classes and Pseudo-elements *(say `next`)*

**Prerequisites:** [Lesson 01](01_how_css_works.md) (rulesets, error recovery for selector lists), [Lesson 03](03_specificity_and_importance.md) (specificity columns). Both are reinforced below.

---

## 0. Warm-up retrieval (from Module 1, answer before reading on)

1. What happens to a rule if one selector in its comma-separated list is invalid?
2. Give the specificity of `.nav a[aria-current="page"]` and of `#a .b:hover::before`.
3. Which wins for `color`: `#sidebar { color: red }` on an ancestor, or `p { color: blue }` on the paragraph? Why?
4. Which pipeline stage matches selectors to elements?

(Answers: the whole rule is dropped · `(0,2,1)` and `(1,2,1)` · `p`, because it is a declaration on the paragraph itself and inheritance only applies when nothing wins · style calculation.)

---

## 1. Learning objectives

After this lesson you can:

1. Use precise selector terminology: simple, compound, complex selector, selector list, combinator, subject.
2. Write and read type, universal, class, ID and **attribute** selectors, including all six attribute operators and the `i`/`s` flags.
3. Explain exactly what the four combinators do (descendant, child, next-sibling, subsequent-sibling) and what they **cannot** do (no "previous" or "parent" without `:has()`).
4. Describe how the browser matches a selector against an element (conceptually right-to-left) and why that matters for how you read selectors.
5. Escape characters in selectors (Tailwind-style class names, numeric-leading classes).
6. Choose between class, attribute and structural selectors for state, variants and layout relationships.
7. Debug "my selector doesn't match" systematically, including framework cases (CSS Modules, Angular emulated encapsulation, React `data-*`).

---

## 2. Context and motivation

A selector is the **condition** half of every CSS rule: *which elements does this apply to?* Everything in Module 1 (cascade, specificity, layers) assumes you can reliably select the right elements. Poor selectors are the root of most maintainability problems:

- selectors too **broad** (`div p` leaking into a third-party widget),
- selectors too **specific** (`#app .content .row .col .btn`), which create specificity wars (Lesson 03),
- selectors **coupled to markup structure** (`ul > li > a > span`), which break whenever the DOM changes,
- selectors **coupled to generated names** (hashed CSS-Modules classes, Tailwind escapes).

Selectors Level 3 (2011) gave CSS the basic vocabulary used for a decade; Selectors Level 4 added `:is()`, `:where()`, `:not()` lists, `:has()` and more (Lessons 06–07). This lesson covers the **core grammar that never changes**: simple selectors and combinators.

---

## 3. Conceptual explanation (mental model)

### A selector is a *path query over the element tree*

Think of the DOM as a tree. A selector describes a **pattern** that an element must satisfy by looking at itself and at its **ancestors and previous siblings**:

```
          html
           └ body
              └ main.page
                 └ section.stack
                    ├ h2
                    ├ p        ◄── subject of  `.stack > p`  (parent is .stack)
                    ├ p        ◄── also matches
                    └ div
                       └ p     ◄── matches `.stack p` (descendant), not `.stack > p`
```

The **rightmost** compound selector describes the element that gets styled: the **subject**. Everything to the left is **context** the subject must have.

### Reading direction: right to left

Read `nav.main ul > li a` as: *"an `a` … that has an ancestor `li` … whose parent is a `ul` … that has an ancestor `nav.main`."* Browsers also evaluate selectors from the right (the subject first), because for each element they can quickly test the subject and then walk up the tree only when it matches. That's an **implementation strategy** (not mandated by the spec, but used by all major engines), and it explains why the **rightmost** part matters most for cost.

### Three levels of structure

```
 .card > .title:hover , a[href^="https"]        ← selector LIST (comma separated)
 └───────────────────┘   └───────────────┘
   complex selector        complex selector
 .card > .title:hover                           ← complex selector = compounds joined by combinators
 └───┘ └ ┘ └────────┘
 compound  combinator  compound
 .title:hover                                   ← compound selector = simple selectors with no combinator
 └────┘└────┘
 simple  simple
```

- **Simple selector:** type (`div`), universal (`*`), class (`.x`), ID (`#x`), attribute (`[a]`), pseudo-class (`:hover`).
- **Compound selector:** simple selectors "glued" together referring to **the same element**: `button.btn.primary[disabled]:hover`. A type or `*` must come first.
- **Complex selector:** compounds linked by **combinators** (relationships between *different* elements).
- **Selector list:** comma-separated alternatives; each is matched independently (for rule *validity*, one bad item invalidates the whole list, Lesson 01).

---

## 4. Technical explanation

### 4.1 Type and universal selectors

| Selector | Matches | Specificity |
|---|---|---|
| `div` | every `<div>` (HTML element names are case-insensitive in HTML documents) | `(0,0,1)` |
| `*` | any element | `(0,0,0)` |
| `*.card` ≡ `.card` | the `*` is implied when omitted from a compound | `(0,1,0)` |

`*` is cheap to match but can be expensive in context (`.sidebar *` forces checks on every descendant). Its legitimate use is resets (`*, *::before, *::after { box-sizing: border-box }`) and structural patterns like `.stack > * + *` (4.5).

*(Namespaces, `svg|a`, exist but are rarely needed in application CSS. Note that SVG element names inside HTML are case-sensitive in the SVG namespace, e.g. `foreignObject`.)*

### 4.2 Class selectors `.name`

`.btn` matches any element whose `class` attribute, split on ASCII whitespace into a set of tokens, **contains** `btn`.

```html
<button class="btn btn--primary is-loading">…</button>
```
- `.btn`, `.btn--primary`, `.is-loading`, `.btn.is-loading` all match.
- Class matching is **case-sensitive** in standards mode (case-insensitive in quirks mode; Lesson 01).
- Order of classes in the attribute is irrelevant; the order of *rules* matters for the cascade.
- Specificity `(0,1,0)` each; `.a.b` is `(0,2,0)`.

### 4.3 ID selectors `#name`

`#checkout` matches the element with `id="checkout"`. Specificity `(1,0,0)`.
- HTML requires IDs to be unique, but CSS will style **all** matching elements if you duplicate them. Don't.
- IDs are useful as **fragment targets** (`#section:target`) and JS/ARIA hooks (`aria-labelledby`), not as styling hooks (specificity cost, Lesson 03). If you must select by ID without the specificity, use `[id="checkout"]` (`(0,1,0)`).

### 4.4 Escaping and valid identifiers

CSS identifiers can contain letters, digits, `-`, `_`, non-ASCII characters, and escapes; they **cannot start with a digit** (or a hyphen followed by a digit). Anything else must be escaped with a backslash.

| HTML | Selector |
|---|---|
| `class="md:flex"` | `.md\:flex` |
| `class="w-1/2"` | `.w-1\/2` |
| `class="2xl:p-4"` | `.\32 xl\:p-4` (`\32 ` is the hex code of `2`, followed by a space that terminates the escape) |
| `id="123"` | `#\31 23` |

In JavaScript, `CSS.escape('2xl:p-4')` returns the correct string for use with `querySelector`. Utility-first frameworks (Tailwind) and generated class names make this a routine need, which is why the CSS they generate is full of backslashes.

### 4.5 Attribute selectors

Attribute selectors match on the **presence** or **value** of an *attribute* (not a DOM property; see 4.5.2). All have specificity `(0,1,0)`.

| Selector | Meaning | Example match |
|---|---|---|
| `[attr]` | attribute exists (any value, even empty) | `[disabled]` → `<button disabled>` |
| `[attr=val]` | value is **exactly** `val` | `[type="checkbox"]` |
| `[attr~=val]` | whitespace-separated **word list** contains `val` | `[class~="btn"]`, `[rel~="noopener"]` |
| `[attr\|=val]` | value is exactly `val` **or** starts with `val-` | `[lang\|="en"]` matches `en`, `en-US`, not `english` |
| `[attr^=val]` | value **starts with** `val` | `a[href^="https://"]` |
| `[attr$=val]` | value **ends with** `val` | `a[href$=".pdf"]` |
| `[attr*=val]` | value **contains** `val` as substring | `[class*="icon-"]` |

Flags: `[attr=val i]` makes the match ASCII case-**insensitive**; `[attr=val s]` forces case-**sensitive**.

Rules and edge cases:

1. **Quoting.** Quotes are optional only if the value is a valid identifier (`[type=checkbox]` OK; `[href^=https://x]` invalid because of `:` and `/`). Always quote; it never hurts.
2. **Empty value:** `[a^=""]`, `[a$=""]`, `[a*=""]` match **nothing** (per spec); `[a=""]` matches an attribute whose value is empty. `~=` with an empty value or a value containing whitespace never matches.
3. **Case sensitivity of values.** By default value comparison is case-sensitive, **except** for some HTML attributes whose values are defined as case-insensitive in the HTML standard (for example `type` on inputs, `lang`, `dir`, `rel`, `target`, `method`… see the HTML spec's "case-sensitivity of selectors" list). When it matters, use the `i`/`s` flag to be explicit rather than relying on the list. Attribute *names* are case-insensitive for HTML elements in HTML documents.
4. **`~=` vs `=` on `class`:** `[class="btn"]` matches only elements whose *entire* class attribute is exactly `btn`; `<button class="btn btn--primary">` does **not** match. Use `.btn` or `[class~="btn"]`.
5. **`[class*="Button_"]`-style selectors** (to target CSS-Modules/generated names) are a smell: they couple to a build artifact and match unintended classes. Prefer stable hooks (a `data-` attribute or a documented class).

#### 4.5.1 Attribute selectors as a **state and variant API**

The strongest professional use is selecting on **semantic attributes** the DOM already needs for accessibility or behavior:

```css
[aria-current="page"]            { font-weight: 600; }           /* current nav item  */
[aria-expanded="true"]           { /* open disclosure */ }
[aria-invalid="true"]            { border-color: var(--danger); }
[aria-disabled="true"], :disabled { opacity: .5; cursor: not-allowed; }
[data-state="open"]              { /* Radix/Headless UI-style state hooks */ }
[data-variant="primary"]         { background: var(--brand); }
```
Benefits: **a11y and styling stay in sync** (the style *is* the state), no class-toggling code, and specificity stays at `(0,1,0)`.

#### 4.5.2 Attributes ≠ properties

CSS sees **attributes in the DOM**, not JavaScript properties or live form state.

- `<input value="x">`: `input[value="x"]` matches by the **attribute**. After the user types, the *property* `input.value` changes but the *attribute* stays `"x"`; the selector does not follow. (Use `:placeholder-shown`, `:valid`, `:checked` etc. pseudo-classes for live state: Lesson 06.)
- `checked`/`disabled` boolean attributes: presence matters (`[disabled]`), but the `:checked`/`:disabled` pseudo-classes track live state and are almost always better.

### 4.6 Combinators

A combinator relates two compound selectors by their **position in the tree**.

| Combinator | Syntax | Meaning | Example |
|---|---|---|---|
| Descendant | `A B` (whitespace) | `B` anywhere inside `A` (child, grandchild, …) | `.card a` |
| Child | `A > B` | `B` whose **parent** is `A` | `ul > li` |
| Next-sibling (adjacent) | `A + B` | `B` **immediately after** `A`, same parent | `label + input` |
| Subsequent-sibling (general) | `A ~ B` | `B` after `A` at **any distance**, same parent | `h2 ~ p` |
| Column *(Level 4, rarely used)* | `A \|\| B` | cell in a table column | support limited, ignore for now |

Precise rules:

- **Whitespace around `>`, `+`, `~` is optional:** `a>b`, `a > b`, `a >b` are equal. But `.a .b` (descendant) ≠ `.a.b` (same element has both).
- **Sibling combinators only look forward** (to *later* siblings) and only at **element** siblings (text nodes and comments are ignored). CSS **cannot select a previous sibling or a parent** with combinators: that's what `:has()` adds (Lesson 07).
- **Child vs descendant:** `.menu > li` matches only direct children; `.menu li` also matches `<li>` in nested `<ul>`s, a frequent source of "my nested menu got the top-level style".
- Combinators contribute **no specificity**; but they add *structural coupling*, so each one makes the selector more fragile to DOM changes.

### 4.7 How matching works (step by step)

Given the rule `.stack > * + * { margin-block-start: 1rem }` and a DOM, for each element E the engine conceptually asks:

1. Does **E** match the subject compound `*` (rightmost)? Yes (universal matches everything).
2. Combinator `+` → look at E's **previous element sibling** P. Does P match `*`? Yes if E isn't the first child. (Else fail.)
3. Combinator `>` → does **P's parent** (and E's parent, the same one) match `.stack`? If yes → **E matches**.

Engines optimize this heavily (indexing rules by the rightmost class/ID/tag, ancestor "Bloom filters" to reject descendant selectors quickly, and invalidation sets so that changing an attribute only re-checks affected selectors). These are **implementation details**; the observable semantics is only "does the selector match this element **right now**?" Selectors are re-evaluated when the DOM or element state changes: matching is **live**, not a one-time snapshot.

### 4.8 The "stack" pattern and a modern alternative

```css
.stack > * + * { margin-block-start: var(--space, 1rem); }   /* "lobotomized owl" */
```
Spacing between *consecutive* siblings without margin on the first. Today, **`gap`** on flex/grid containers (Lessons 22, 25) is the better default for most cases, since it is declarative, handles wrapping, and doesn't depend on sibling selectors. The owl remains useful in normal flow (block layout) where `gap` doesn't apply. To avoid specificity of `* + *` becoming a trap, write it as `.stack > :where(* + *)` so overrides stay easy (Lesson 07).

---

## 5. Syntax and examples

### Example A: A real navigation using attribute state (React, Next.js, Angular all identical)

```html
<nav class="nav" aria-label="Main">
  <ul>
    <li><a href="/" class="nav__link">Home</a></li>
    <li><a href="/billing" class="nav__link" aria-current="page">Billing</a></li>
    <li><a href="https://docs.example.com/guide.pdf" class="nav__link" target="_blank" rel="noopener">Guide (PDF)</a></li>
  </ul>
</nav>
```
```css
.nav__link                       { color: var(--fg-muted); text-decoration: none; }
.nav__link[aria-current="page"]  { color: var(--fg); font-weight: 600; }       /* state from a11y attribute */
.nav a[target="_blank"]::after   { content: " ↗"; }                             /* external-opening links */
.nav a[href$=".pdf"]::after      { content: " (PDF)"; }                         /* file type hint */
.nav a[href^="https://"]:not([href*="example.com"]) { /* truly external (Lesson 07 for :not) */ }
```

```jsx
// React: aria-current is a real attribute, so the selector works
<a className="nav__link" href={href} aria-current={isActive ? 'page' : undefined} />
// Next.js: usePathname() === href → same prop.
// Angular: use an attribute binding: [attr.aria-current]="active ? 'page' : null"
//          (a plain property binding would not necessarily create the DOM attribute CSS reads).
```
`aria-current={undefined}` removes the attribute; avoid `aria-current={false}` which React renders as `aria-current="false"` (a legal ARIA value, but then `[aria-current]` still matches: select `[aria-current="page"]` instead of the bare presence selector).

### Example B: A form field using sibling combinators

```html
<div class="field">
  <label for="email">Email</label>
  <input id="email" type="email" required aria-invalid="true" aria-describedby="email-error">
  <p class="error" id="email-error">Enter a valid email</p>
  <p class="hint">We never share it</p>
</div>
```
```css
.field > label                              { display: block; font-weight: 500; }
.field input[aria-invalid="true"]           { border-color: var(--danger); }
input[aria-invalid="true"] + .error         { color: var(--danger); }       /* immediately-following error */
.error ~ .hint                              { display: none; }              /* hide hint when an error exists */
input:not([aria-invalid="true"]) + .error   { display: none; }              /* no error shown when valid */
```
No JavaScript class toggling: the markup's ARIA state *is* the style hook. The `+`/`~` combinators only work because the error and hint come **after** the input in the DOM; that's a structural contract your component must preserve.

### Example C: Layout rhythm with a stack

```html
<section class="stack">
  <h2>Title</h2>
  <p>One</p>
  <p>Two</p>
  <div><p>Nested</p></div>
</section>
```
```css
.stack > * + *   { margin-block-start: 1rem; }  /* p, p, div get margin; h2 (first) doesn't; nested <p> is not a direct child */
.stack > h2 + p  { margin-block-start: .5rem; } /* tighter after a heading: (0,1,2) vs (0,1,0): wins by specificity! */
```
Note the second rule is `(0,1,2)` vs the first's `(0,1,0)` so it wins regardless of order. Specificity from *types* can surprise you inside "structural" selectors.

### Example D: Third-party widget isolation using `>`

```css
/* Too broad: leaks into any nested widget, including vendor markup */
.dashboard a { color: var(--link); }

/* Scoped to your own cards' direct links */
.dashboard .card > .card__title > a { color: var(--link); }

/* Best: a class on the element you own */
.card__link { color: var(--link); }
```
Trade-off: each step reduces leakage but adds coupling. A single class is the sweet spot (Lesson 32).

### Example E: Angular emulated encapsulation changes matching

```css
/* parent.component.css */
.panel .title { font-weight: 700; }
```
Angular compiles this to something like `.panel[_ngcontent-c1] .title[_ngcontent-c1]`. A `.title` element rendered by a **child component** has attribute `_ngcontent-c2`, so it **does not match**. That's the point of encapsulation (and a trap when you expect a descendant selector to cross component boundaries). Options: style it from the child component, expose a custom property (`--title-weight`), use a documented class on the host, or as a last resort `::ng-deep` (deprecated but still working; Lesson 55).

### Example F: CSS Modules and the class-name trap (React/Next.js)

```css
/* Button.module.css */
.primary { background: var(--brand); }
```
Output class: something like `Button_primary__a1b2c`. Selecting `[class*="Button_primary"]` from elsewhere couples you to the build output. Instead expose a `data-variant="primary"` attribute or compose classes, and let the module own its names (Lesson 54).

---

## 6. Step-by-step behavior: matching `.field input[aria-invalid="true"] + .error`

```html
<div class="field">
  <label for="e">Email</label>
  <input id="e" aria-invalid="true">
  <p class="error">Bad</p>
</div>
<p class="error">Other</p>
```
Subject: `.error`. For each element:

| Element | Subject `.error`? | `+` previous sibling matches `input[aria-invalid="true"]`? | Ancestor `.field`? | Result |
|---|---|---|---|---|
| `div.field` | no | | | ✗ |
| `label` | no | | | ✗ |
| `input` | no | | | ✗ |
| `p.error` (inside .field) | yes | previous element sibling is `input[aria-invalid="true"]` ✓ | `.field` is an ancestor of the **input** ✓ | **✔** |
| `p.error` ("Other") | yes | previous sibling is `div.field` ✗ | | ✗ |

Notes: `.field input[…]` is a *descendant* relation: `.field` only has to contain the input somewhere above it. The `+` then ties the `.error` to that exact input as its next element sibling. Whitespace text nodes between elements are ignored by `+`.

Specificity: `.field`(B) + `input`(C) + `[aria-invalid]`(B) + `.error`(B) = `(0,3,1)`.

---

## 7. Visual demonstration

```
  A B     descendant        A > B    child            A + B    next sibling         A ~ B    subsequent sibling
  ┌─A──────────┐            ┌─A──────────┐            ┌─parent──────────┐          ┌─parent──────────┐
  │ ┌─X───────┐ │            │ ┌─B ✔────┐ │            │ [A] [B ✔] [C]   │          │ [A] [B ✔] [C ✔] │
  │ │ ┌─B ✔─┐ │ │            │ └────────┘ │            └─────────────────┘          └──────────────────┘
  │ │ └─────┘ │ │            │ ┌─X──────┐ │               only the one right            every later sibling
  │ └─────────┘ │            │ │ ┌─B ✗┐ │ │               after A
  └─────────────┘            │ │ └────┘ │ │
   B at any depth            │ └────────┘ │
                             └────────────┘
                              only direct children
```

Attribute operator cheat-sheet for `data-tags="alpha beta-gamma"`:

```
[data-tags]            ✔ present
[data-tags="alpha"]    ✗ not exactly equal
[data-tags~="alpha"]   ✔ word "alpha"
[data-tags~="beta"]    ✗ the word is "beta-gamma"
[data-tags|="alpha"]   ✗ exact "alpha" or "alpha-…" only (the value starts with "alpha " not "alpha-")
[data-tags^="alpha"]   ✔
[data-tags$="gamma"]   ✔
[data-tags*="beta"]    ✔
[data-tags^=""]        ✗ empty substring never matches
```

---

## 8. Real-world applications

- **Dashboards / admin panels:** row state from `[aria-selected="true"]`, `[data-status="failed"]`; sticky header cells via `table thead th`; zebra rows with structural pseudo-classes (Lesson 06).
- **Design systems:** `[data-variant]`, `[data-size]`, `[data-state]` hooks (as in Radix UI primitives) avoid class-name explosions; `.btn[aria-disabled="true"]` styles both native and ARIA-disabled buttons.
- **Forms:** error/hint relationships with `+`/`~`; label-input proximity; `input[type="…"]` base styles.
- **E-commerce:** badges via `a[href*="sale"]`-style selectors are fragile (don't); use explicit classes/data attributes.
- **Marketing sites/CMS content:** you can't add classes to editor-authored HTML, so you rely on structural selectors under a wrapper: `.prose > h2 + p`, `.prose a[href^="http"]:not([href*="mysite.com"])::after`.
- **Tailwind-heavy codebases:** understand the escaped selectors in the generated CSS and in custom CSS targeting utilities.
- **Framework boundaries:** Angular encapsulation, CSS Modules hashing, and shadow DOM change *which elements can match* (Lessons 54–55).

---

## 9. Alternatives and trade-offs

| Need | Option A | Option B | Trade-off |
|---|---|---|---|
| Styling hook | Class | Attribute (`data-*`/ARIA) | Class: universal, tooling-friendly. Attribute: state-semantic, no JS class juggling; a bit more verbose |
| Style a child by parent state | Descendant selector | Class on the child | Selector keeps markup lean but couples; class is explicit and cheap |
| Spacing between siblings | `.stack > * + *` | `gap` (flex/grid) | `gap` is declarative and wrapping-safe; owl works in block flow |
| Style based on later siblings/children | Not possible with combinators | `:has()` (Lesson 07) | `:has()` is powerful but heavier and needs support checks |
| Match external links | `a[href^="http"]` | JS adds a class | CSS-only is simple but fragile (same-site absolute URLs match too) |
| ID vs `[id]` | `#x` | `[id="x"]` | `[id]` avoids the ID specificity at the price of oddity |
| Selecting generated classes | `[class*=…]` | Stable `data-` hook | Hooks are robust; substring selectors collide and break on renames |

---

## 10. Common mistakes and misconceptions

1. **`.a .b` vs `.a.b` vs `.a > .b`:** descendant, same element, direct child.
2. Using a **descendant** selector when you meant **child**, leaking into nested components.
3. `[class="btn"]` instead of `.btn` or `[class~="btn"]`.
4. Unquoted attribute values containing `:`, `/`, `.`.
5. Expecting `+`/`~` to select **previous** siblings or parents.
6. Forgetting **text nodes/whitespace** are ignored by `+` but **elements** in between are not: `h2 + p` fails if a `<div>` sits between.
7. Expecting `input[value="x"]` to track what the user typed.
8. `data-open={false}` in React rendering `data-open="false"`: `[data-open]` still **matches**; use `[data-open="true"]` or pass `undefined`.
9. Styling by **ID** and then fighting specificity.
10. **Unescaped** special characters (`.md:flex`, `.w-1/2`, `.2xl`) → invalid selector → the rule is dropped (Lesson 01).
11. Believing selectors are "slow" and contorting markup; or the opposite and nesting 7 levels deep. Both are mistakes (see 11, 12).
12. `[lang|="en"]` expecting to match `english`.
13. Using `*` in descendant chains (`.app *`) as a lazy reset.
14. Assuming a selector from one Angular component reaches elements in another.

---

## 11. Debugging techniques

1. **Does it match at all?** In DevTools, select the element and run `$0.matches('.field input[aria-invalid="true"] + .error')`. Or `document.querySelectorAll(sel).length`.
2. **Walk the selector right to left** in the console: `$0.matches('.error')`, then `$0.previousElementSibling.matches('input[aria-invalid="true"]')`, then `$0.closest('.field')`.
3. **Elements panel search (Ctrl/Cmd+F)** accepts CSS selectors and highlights matches (Chrome/Firefox).
4. **Styles pane** lists only rules whose selectors **match** the element; if your rule isn't listed, the selector doesn't match (or it's invalid or in an inactive `@media`/layer). Invalid selectors disappear entirely.
5. **Check attributes, not properties:** in the Elements panel, the HTML attribute list is what CSS sees; use `$0.getAttribute('data-state')`.
6. **Check DOM order/siblings** for `+`/`~`; frameworks may insert wrapper elements, portals, or reorder nodes (e.g. React fragments, Angular `ng-content`).
7. **Escape problems:** test with `CSS.escape()`; `document.querySelector` throws a `SyntaxError` for invalid selectors, a quick validity test.
8. **Specificity conflict vs no match:** if the rule appears struck through in Styles, the selector **does** match and lost the cascade (Lesson 03); if it's absent, it doesn't match.
9. **Performance questions:** measure first (Lesson 51). Chrome's Performance panel can record selector statistics via a setting (availability varies by version); don't guess.

---

## 12. Best practices

- Default hook: **one class per component part** (BEM-like or CSS Modules). Use **attributes** for state/variants (ARIA first, then `data-*`).
- Keep selectors **short** (≤ 3 compounds typically) and **low-specificity**.
- Don't **over-qualify** (`div.card`, `ul.nav`): it adds specificity and couples to element types.
- Use `>` to **limit scope** when a descendant selector might cross component boundaries.
- Prefer `gap` over sibling-margin hacks where the layout mode allows.
- Always **quote** attribute values; use `i` when case-insensitivity is intended.
- Never select on **generated** class names.
- Treat **structure-based** selectors (`ul > li:nth-child(…)`) as a contract with the markup; document it in the component.
- Put **state in ARIA** where a semantic attribute exists (`aria-current`, `aria-expanded`, `aria-selected`, `aria-invalid`), so a11y and styles can't drift apart.

---

## 13. Exercises

*(Use the lab markup below. Write answers first; verify with `document.querySelectorAll(...)` in the console.)*

```html
<nav class="nav" aria-label="Main">
  <ul>
    <li><a href="/" class="nav__link">Home</a></li>
    <li><a href="/billing" class="nav__link" aria-current="page">Billing</a></li>
    <li><a href="https://docs.example.com/guide.pdf" class="nav__link" target="_blank" rel="noopener">Guide (PDF)</a></li>
    <li><a href="mailto:help@example.com" class="nav__link">Help</a></li>
  </ul>
</nav>
<form class="form">
  <div class="field">
    <label for="email">Email</label>
    <input id="email" type="email" required aria-invalid="true">
    <p class="error">Invalid</p>
    <p class="hint">We never share it</p>
  </div>
  <div class="field">
    <label for="name">Name</label>
    <input id="name" type="text" value="Ada">
    <p class="hint">Full name</p>
  </div>
  <div class="field"><label><input type="checkbox" checked> Subscribe</label></div>
  <button class="btn btn--primary" type="submit">Save</button>
</form>
<section class="stack">
  <h2>Title</h2>
  <p>One</p>
  <p>Two</p>
  <div><p>Nested</p></div>
</section>
```

**E1 — Write selectors** (shortest *robust* selector; there may be several valid answers):
a) the link marked as the current page · b) links that open in a new tab · c) links to PDF files · d) links using `https://` · e) `mailto:` links · f) the error message immediately after an invalid input · g) any `.hint` that follows an `.error` sibling · h) every `p` that is a **direct** child of `.stack`, and separately every `p` inside `.stack` at any depth · i) every direct child of `.stack` except the first · j) required inputs, and checkbox inputs.

**E2 — Predict the count** returned by `querySelectorAll`:
1. `.stack p` · 2. `.stack > p` · 3. `.stack > * + *` · 4. `.stack h2 + p` · 5. `.stack h2 ~ p` · 6. `.field input` · 7. `.field > input` · 8. `.nav a[href*="example"]` · 9. `[class~="btn"]` · 10. `[class="btn"]` · 11. `[class^="btn"]` · 12. `[class*="btn--"]`

**E3 — Attribute operators.** For `<p data-tags="alpha beta-gamma" lang="en-US">` decide match/no-match: `[data-tags~="beta"]`, `[data-tags~="alpha"]`, `[data-tags|="alpha"]`, `[lang|="en"]`, `[lang|="e"]`, `[data-tags*="a b"]`, `[data-tags=""]`, `[data-tags^=""]`, `[LANG="en-US"]`, `[lang="EN-us" i]`.

**E4 — Escaping.** Write the CSS selectors for elements with `class="md:flex"`, `class="w-1/2"`, `class="2xl:p-4"`, and `id="7up"`. Then write the JS expression that produces a correct selector for `2xl:p-4`.

**E5 — Specificity interleaving (Lesson 03).** `.nav__link { color: #555 }` and `[aria-current="page"] { color: black }` both apply to the current link. Which wins and why? Now compare with `.nav a[aria-current="page"]`.

**E6 — Debug (Angular).** In `parent.component.css`: `.panel .title { font-weight: 700 }`. The `.title` is inside `<app-card>` (a child component) within `.panel`. Why isn't it bold? Give three fixes ranked by maintainability.

**E7 — Debug (React).** `<div className="menu" data-open={isOpen}>` with CSS `.menu[data-open] { display: block }`. The menu is always visible. Why? Give two fixes.

**E8 — Code review.** Comment on each:
```css
div.card > div.card__body > div.card__title > span.text { color: #333; }
[class*="Button_primary"] { background: blue; }
.form input[type=text], .form input[type=email], .form input[type=password] { border: 1px solid #ccc; }
#header .nav .item a.link { text-decoration: none; }
.app * { margin: 0; }
```

**E9 — Combinator puzzle.** Parse `A > B C + D ~ E` into words (what must be true of the subject `E`), then draw a minimal DOM that matches and a DOM that *almost* matches but fails (explain why).

**E10 — Design task.** For a design-system `<Button>` with variants (`primary | secondary | danger`), sizes (`sm | md | lg`), and states (loading, disabled), choose between classes and `data-*`/ARIA attributes for each. Write the selectors you'd use and justify the choices in terms of specificity, a11y and DX.

<details markdown="1">
<summary><strong>Self-check answers (attempt first)</strong></summary>

- **E1:** a) `[aria-current="page"]` (or `.nav__link[aria-current="page"]`) · b) `a[target="_blank"]` · c) `a[href$=".pdf"]` · d) `a[href^="https://"]` · e) `a[href^="mailto:"]` · f) `input[aria-invalid="true"] + .error` · g) `.error ~ .hint` · h) `.stack > p` and `.stack p` · i) `.stack > * + *` · j) `input[required]`, `input[type="checkbox"]`.
- **E2:** 1 → **3** (One, Two, Nested). 2 → **2**. 3 → **3** (p, p, div). 4 → **1** (One). 5 → **2** (One, Two; the nested `p` is inside the `div`, not a sibling of `h2`). 6 → **3** (email, name, checkbox: the checkbox is a descendant via `label`). 7 → **2** (email, name; the checkbox's parent is `label`). 8 → **2** (docs.example.com, help@example.com). 9 → **1** (button). 10 → **0** (class attribute is `"btn btn--primary"`). 11 → **1** (the attribute value starts with `btn`). 12 → **1**.
- **E3:** `[data-tags~="beta"]` ✗ (the word is `beta-gamma`) · `[data-tags~="alpha"]` ✔ · `[data-tags|="alpha"]` ✗ (the value is neither exactly `alpha` nor starts with `alpha-`; it starts with `alpha ` followed by a space) · `[lang|="en"]` ✔ · `[lang|="e"]` ✗ · `[data-tags*="a b"]` ✔ (substring matching is literal; `alpha beta-gamma` contains `a b`) · `[data-tags=""]` ✗ · `[data-tags^=""]` ✗ (empty substring never matches) · `[LANG="en-US"]` ✔ (attribute *names* are case-insensitive for HTML elements in HTML documents) · `[lang="EN-us" i]` ✔ (the flag makes the value comparison case-insensitive).
- **E4:** `.md\:flex`, `.w-1\/2`, `.\32 xl\:p-4`, `#\37 up` (`7` = hex 37). JS: `` `.${CSS.escape('2xl:p-4')}` ``.
- **E5:** Both `(0,1,0)`; **source order** decides (last wins). `.nav a[aria-current="page"]` is `(0,2,1)` → wins regardless of order.
- **E6:** Emulated encapsulation adds `_ngcontent-c1` to the compiled selector's compounds; the child's `.title` has the child's attribute and is not matched. Fixes (best→worst): style it **inside the child component**; expose a **custom property** (`--title-weight`) the child consumes; put a **documented host class/variant input** on the child; last resort `::ng-deep` (deprecated, leaks).
- **E7:** React renders `data-open="false"` (strings for `data-*`), so `[data-open]` (presence) still matches. Fix: `.menu[data-open="true"]` or pass `data-open={isOpen ? '' : undefined}`/`aria-expanded` on the control.
- **E8:** 1) over-qualified, 4 levels, ties CSS to markup structure; use `.card__title`. 2) targets generated names; use a stable hook (`data-variant="primary"`). 3) repetitive; use `.form input:is([type=text],[type=email],[type=password])` or a class (Lesson 07), quote values. 4) ID + three classes `(1,3,1)` is a specificity trap; use one class. 5) `.app *` universal descendant: expensive in intent and leaks into third-party widgets; use a reset layer on `*`.
- **E9:** "`E` is a later sibling of a `D`; that `D` immediately follows a `C`; that `C` is a descendant of a `B`; that `B` is a direct child of an `A`." Matching DOM: `<A><B><x><C></C><D></D><y></y><E></E></x></B></A>` (`C`, `D`, `E` are siblings under `x`, which is inside `B`). Near-miss 1: put `<z>` between `C` and `D` → `+` fails (`D` isn't immediately after `C`). Near-miss 2: put another wrapper between `A` and `B` → `>` fails.
- **E10 (one defensible answer):** variants/sizes: `data-variant`/`data-size` attributes (keeps specificity at `(0,1,0)`, avoids class-name collisions, maps to typed props); disabled: `:disabled, [aria-disabled="true"]`; loading: `[aria-busy="true"]` (a11y-synced) or `[data-loading]`; all selectors single-attribute, in the `components` layer.
</details>


---

## 14. Active recall (without looking)

1. Define simple, compound, complex selector and selector list. What is the "subject"?
2. Four combinators and what each means; what can combinators **not** do?
3. All six attribute operators with one example each.
4. `[class="btn"]` vs `[class~="btn"]` vs `.btn`?
5. What do `[a^=""]`, `[a$=""]`, `[a*=""]` match?
6. Which attribute-value case rules exist; how do you force them?
7. Why is `.md\:flex` written with a backslash? How do you escape a leading digit?
8. In which direction do engines read a complex selector, and why?
9. Why does `input[value="x"]` not follow what the user types?
10. *(L03)* Specificity of `.field input[aria-invalid="true"] + .error`? Of `:where(.a) > b`?
11. *(L01)* What happens if one selector in a list is invalid?

*(Re-asked in Lesson 06, Lesson 07 and Review R02.)*

---

## 15. Interview preparation

**Q1. Difference between `.a .b`, `.a.b`, `.a > .b`, `.a + .b`, `.a ~ .b`?**
*Model answer:* `.a .b`: `.b` anywhere inside `.a`; `.a.b`: one element with both classes; `.a > .b`: `.b` is a direct child of `.a`; `.a + .b`: `.b` is the next sibling right after `.a`; `.a ~ .b`: `.b` is any later sibling of `.a` under the same parent.

**Q2. How do attribute selectors differ, and when would you use them?**
*Model answer:* They match on presence/value of attributes with six operators (`=`, `~=`, `|=`, `^=`, `$=`, `*=`) and `i`/`s` flags. I use them mainly for **state and variants** (`[aria-expanded="true"]`, `[data-variant]`) and for content-driven styling (`a[href$=".pdf"]`). They match attributes, not live properties.

**Q3. Can CSS select a parent or a previous sibling?**
*Model answer:* Not with combinators. The parent/previous relationship requires `:has()` (relational pseudo-class), which has been available in all major evergreen engines since late 2023; verify your support matrix. (Lesson 07.)

**Q4. How does the browser match selectors and does it affect how I write them?**
*Model answer:* Conceptually right to left: test the rightmost compound on each element, then check the context by walking ancestors/siblings. Engines add indexing and filters. In practice selector performance is rarely the bottleneck; maintainability (low specificity, little structural coupling) should drive the design. Measure before optimizing.

**Q5. How would you style the active nav link in a design system?**
*Model answer:* Rely on `aria-current="page"` set by the router component and style `[aria-current="page"]`. It keeps a11y and style in sync, avoids a toggled class, and keeps specificity low.

**Q6. Why might a selector work in plain HTML but not in an Angular component?**
*Model answer:* Emulated encapsulation rewrites selectors with component-specific attributes; elements from child components carry different attributes, so descendant selectors don't cross component boundaries. Solutions: style in the owning component, use custom properties, or use `::ng-deep` sparingly.

**Q7. (Senior) What are the downsides of structural selectors like `.card > div > div > span`?**
*Model answer:* They couple CSS to markup structure; any wrapper or reorder breaks styles; they raise specificity and make overrides harder; and they obscure intent. Prefer explicit classes/attributes or well-defined structural contracts (documented slots).

---

## 16. Key takeaways

- A selector = **compounds joined by combinators**; the **rightmost compound is the subject**; the rest is context.
- Simple selectors: type `(0,0,1)`, class/attribute `(0,1,0)`, ID `(1,0,0)`, universal `0`.
- Attribute operators: `=`, `~=` (word), `|=` (exact or prefix-hyphen), `^=`, `$=`, `*=`; empty-string substring matches never match; flags `i`/`s`.
- Combinators: descendant (space), child `>`, next-sibling `+`, subsequent-sibling `~`; **forward-only** for siblings; no parent/previous without `:has()`.
- CSS matches **attributes**, not DOM properties; live state needs pseudo-classes.
- Use **classes** for components, **ARIA/`data-*` attributes** for state/variants; keep selectors short and low-specificity; escape special characters.
- Framework boundaries (Angular, CSS Modules, shadow DOM) change what can match.

---

## 17. References

- Selectors Level 4: <https://www.w3.org/TR/selectors-4/>
- Selectors Level 3 (Recommendation baseline): <https://www.w3.org/TR/selectors-3/>
- HTML Standard: case-sensitivity of selectors: <https://html.spec.whatwg.org/multipage/semantics-other.html#case-sensitivity-of-selectors>
- MDN: CSS selectors: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_selectors>
- MDN: Attribute selectors: <https://developer.mozilla.org/en-US/docs/Web/CSS/Attribute_selectors>
- MDN: Selectors and combinators: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_selectors/Selectors_and_combinators>
- MDN: `CSS.escape()`: <https://developer.mozilla.org/en-US/docs/Web/API/CSS/escape_static>
- web.dev: Learn CSS: Selectors: <https://web.dev/learn/css/selectors>
- Chrome for Developers: DevTools CSS reference: <https://developer.chrome.com/docs/devtools/css/reference>

**Source classification:** 4.1–4.6 *Standard* (Selectors 3/4, HTML Standard for case-sensitivity lists); 4.7 matching semantics *standard*, optimizations *implementation detail*; Angular/CSS Modules/React notes *Framework-specific*; sections 9 and 12 *Recommendations*; `:has()` support statement *browser support (verify)*.

---

*Say `next` for Lesson 06: Selectors II: Pseudo-classes and Pseudo-elements.*
