---
layout: default
title: "Lesson 40 — Styling Form Controls"
---
# Lesson 40 — Styling Form Controls

> Module 14 — Interaction · Lesson 2 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 39](39_generated_content_and_states.md) · Next: Lesson 41 — Intrinsic vs Extrinsic Sizing and Percentage Resolution *(say `next`)*

**Prerequisites:** [Lesson 39](39_generated_content_and_states.md) (pseudo-elements, `:focus-visible`), [Lesson 06](06_pseudo_classes_and_elements.md) (pseudo-classes), [Lesson 02](02_cascade_and_inheritance.md) (inheritance), [Lesson 11](11_box_model.md) (`box-sizing`), [Lesson 21](21_overlays_and_top_layer.md) (top layer), [Lesson 29](29_media_queries.md) (colour-scheme and forced-colors queries).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getComputedStyle()`, the Chrome accessibility tree (CDP `Accessibility.getFullAXTree`), screenshot pixel counts (Pillow), real keyboard and mouse events, and the `forced_colors: active` emulation. Two kinds of measurement appear and I keep them apart. The playground in section 7 is one page with a **self-checking console script**: it passes 17/17 and covers what a script can observe (computed defaults, box sizes, behaviour of `appearance: none`, `accent-color` inheritance, `:invalid` against `:user-invalid` for script changes and `requestSubmit()`, placeholder, indeterminate, range and read-only states, `field-sizing`, `base-select` sizing and `<selectedcontent>`, feature detection, and a stylesheet audit). Twenty-six deliberate edits to it (changed sizes and values, removed calls, changed selectors, a removed rule, a removed audit condition and others) each make at least one check fail; one of them fails by a script error that stops the page before the summary line. Two things I found while building it: a first version of check 5 was not testing `focus()` (a label click already focused the box), so I added a `blur()` first; and one audit condition was redundant, so I removed it instead of keeping an edit that could not fail. What a page cannot observe about itself needs trusted input, pixels or the accessibility tree, so I measured it **outside the page**; those results are labelled "(real input)", "(pixels)", "(accessibility tree)" or "(emulated)" and are not self-checked. Only Chrome was measured; other browsers come from the sources cited. I did not test with screen readers.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L02)* Is `color` inherited? Is `border`? What does that predict for `accent-color`?
2. *(L03)* What is the specificity of `input:checked::before`?
3. *(L39)* Which of `:focus` and `:focus-visible` match a button after a mouse click, and after Tab?
4. *(L39)* Does `pointer-events: none` stop a control from taking focus?
5. *(L29)* What does `prefers-color-scheme` ask, and what does `forced-colors` ask?
6. *(L21)* Where is a popover painted, and what does that mean for its stacking?

(Answers: 1. `color` yes, `border` no; so I expect the property to be declared inherited, and section 4.3 measures it · 2. `(0,1,2)` (one type, one pseudo-class, one pseudo-element) · 3. click: `:focus` only; Tab: both · 4. no; it stays focusable and keyboard-operable · 5. whether the user prefers light or dark; whether the browser has replaced author colours with a restricted system palette · 6. in the top layer, above everything in the page regardless of `z-index`.)

---

## 1. Learning objectives

After this lesson you can:

1. Write a short reset that makes form controls follow your typography and box model, and say which defaults it overrides.
2. Explain `appearance: auto` and `none`, predict what `none` does to a checkbox's size, and say what it keeps.
3. Tint native controls with `accent-color`, and say which elements and which states it affects.
4. Style state with `:checked`, `:indeterminate`, `:placeholder-shown`, `:required`, `:in-range` and `:read-only`, and `label:has(:checked)`.
5. Choose between `:invalid` and `:user-invalid`, and predict which interaction triggers each.
6. Build a custom checkbox, radio or switch on the real `<input>` with a focus ring, and say what breaks in forced colours.
7. Use `field-sizing: content` and `appearance: base-select`, with feature detection and a fallback.
8. Audit a stylesheet with `controlsReport()`.

---

## 2. Context and motivation

Form controls are the part of a page where the browser, the operating system and your CSS all have opinions. A text field that ignores your font, a checkbox that disappears when you set `appearance: none`, an error border that shows before anyone has typed, a custom switch that looks the same on and off in high-contrast mode, and a `display: none` checkbox that nobody can reach with the keyboard are the bugs this lesson is about.

For Angular, React and Next.js, the control is almost always a real `<input>` wrapped by a component. The framework gives you state (`ngModel`, `checked`, validity), and CSS gives you the look. Keeping the native element keeps its behaviour for free: label clicks, keyboard operation, form submission, autofill and the accessibility tree. The rule of this lesson is to **style the native element, hide nothing that has to stay reachable, and add only what the browser does not give you.**

---

## 3. Conceptual explanation (mental model)

**Mental model: a form control is a native widget with a CSS skin switch. `appearance` chooses between "the platform's skin" and "a plain box you style"; the state pseudo-classes are read-only views of the control's internal state; and the validation pseudo-classes are views of that state plus a record of whether the user has interacted.**

1. **The UA stylesheet gives controls their own defaults.** Font, `box-sizing`, colours and size are set by the browser, not inherited from your page. Your first job is to decide which of those you take over.
2. **`appearance` is a switch, not a style.** `auto` lets the platform draw the widget; `none` hands you a plain box. The widget's behaviour (label clicks, `:checked`, focus, disabled) stays either way.
3. **Some properties tint rather than replace.** `accent-color` recolours the parts of a native control that use the accent. It keeps the platform widget and its behaviour.
4. **State is exposed as pseudo-classes.** `:checked`, `:indeterminate`, `:placeholder-shown` and others read the control's current state. Some state is a script property (`indeterminate`).
5. **Validity has two views.** `:invalid` is the current validity, true from the first paint. `:user-invalid` also requires that the user interacted. They answer different questions.
6. **Anything you remove, you must rebuild.** If you hide the native control or remove its look, you own the focus ring, the target size, the state styles and the high-contrast behaviour.

---

## 4. Technical explanation

### 4.1 What the browser does to a control before your CSS

Measured in the playground (checks 1–3), with the surrounding text set to `20px Georgia`:

| Property | Value on a control | Value on a `div` |
|---|---|---|
| `appearance` | `auto` on checkbox, radio, text input, textarea, select, button | `none` |
| `font-family` and `font-size` | not the parent's (Chrome here: `Arial` at `13.3333px`; the textarea used `monospace`) | inherited |
| `box-sizing` | `content-box` on text input and textarea; `border-box` on select, button and checkbox | `content-box` |

So a `width: 100%` on a text input adds its padding and border to the width, while the same declaration on a button does not. The classic reset has four lines:

```css
input, button, select, textarea { font: inherit; }          /* takes the page's font */
input, textarea, select { box-sizing: border-box; }         /* one sizing model */
button { color: inherit; }                                  /* decide; do not rely on the UA colour */
textarea { resize: vertical; }                              /* the UA default is `both` for textarea */
```

I measured the first two defaults. I measured the textarea's `resize` default (`both`; `none` on the other controls in the probe). The `button { color: inherit }` line is engineering judgment (the UA colour of a button was black in the probe, not the parent's `#036`).

### 4.2 `appearance`

`auto` renders the widget in the platform's style; `none` removes that styling and leaves "a primitive appearance" you can style (MDN). On an element with no native styling, `auto` behaves as `none`, which is why a `div` computes `none`. What I measured about `none` on a checkbox:

- **It collapses to 0 by 0.** With no explicit size, the computed `width` and `height` were `0px` and the bounding box had width 0. With `width: 20px; height: 20px` it was 20 by 20 (check 4). A custom checkbox needs a size you wrote.
- **It keeps the behaviour.** A `label` click toggled it, `:checked` matched, `blur()` then `focus()` moved focus off and on, and a disabled one did not toggle (check 5). (A scripted label click also focused the box; that is why check 5 calls `blur()` first.)
- **It can draw a `::before`.** A `::before { content: ""; display: block }` on an `appearance: none` checkbox had a used width of `20px` (check 6). In pixels, a 30 by 30 green `::before` painted 900 pixels on a 40px checkbox with `appearance: auto` and also with `none`, so I do not claim that `auto` hides it (pixels, one case).
- **A range thumb needs `appearance: none` on the input too.** With only `input::-webkit-slider-thumb { appearance: none; ...red }` there were 0 red pixels; with `input { appearance: none }` added there were 281 (pixels). The standard `::slider-thumb` did not parse in Chrome 153 (check 14), so cross-browser range styling still needs the vendor-prefixed pseudo-elements.

### 4.3 `accent-color`

`accent-color` tints the parts of a native control that use the accent: MDN and web.dev list checkbox, radio, range and progress. It does not recolour every state. What I measured:

- It is **inherited** and defaults to `auto`: a checkbox inside a div with `accent-color: rgb(200, 0, 0)` computed that colour; one outside computed `auto`; a bogus value does not parse (check 7).
- In pixels, a checked checkbox, a checked radio, a range at 60% and a progress at 60%, scaled 3×, had 15 129 pixels within ±60 per channel of `rgb(200, 0, 0)` and 0 near the default blue with `accent-color` set. With `auto` they had 0 near that red and 12 167 near `rgb(0, 117, 255)` (pixels, the four together).
- Browsers keep contrast: web.dev says browsers pick a contrasting colour alongside the accent. I did not measure the contrast algorithm.

Because it inherits, `:root { accent-color: var(--brand) }` brands every native control at once.

### 4.4 `color-scheme` and `light-dark()`

Native controls take their default colours from the used colour scheme. With `color-scheme: dark` an `<input>` computed `background-color: rgb(59, 59, 59)` and `color: rgb(255, 255, 255)`; with `light` it computed white and black (measured outside the page). `light-dark(white, black)` under `color-scheme: light dark` computed white in the (light) default context. If your page switches themes, set `color-scheme` on the same element as your theme class, or the native parts will not follow.

### 4.5 State pseudo-classes

Measured in checks 9–11 and 13:

| Selector | Matches when | Notes from the measurement |
|---|---|---|
| `:checked` | checked checkbox, radio, selected option | with `checked = true` **and** `indeterminate = true`, a checkbox matched `:indeterminate` and **not** `:checked`, while its `checked` property stayed true (Chrome 153) |
| `:indeterminate` | a checkbox whose `indeterminate` property is true; a `<progress>` with no `value` | false at load for a checkbox; only script sets it; a user click cleared it |
| `:placeholder-shown` | a field with a placeholder and no value | false as soon as a value is set; `::placeholder` takes its own `color` |
| `:required` / `:optional` | the `required` attribute | |
| `:in-range` / `:out-of-range` | a number with `min`/`max` | `value=9` with `max=5` matched `:out-of-range` and `:invalid`; after `value = 3` it matched `:in-range` and not `:invalid` |
| `:read-only` | readonly inputs **and** non-form elements | it matched a readonly input and a `div`; `:read-write` matched a plain input |
| `label:has(:checked)` | the label contains a checked input | false before the click, true after (check 13) |

`label:has(:checked)` is the way to style a whole card or row from the state of the control inside it.

### 4.6 Validation feedback: `:invalid` or `:user-invalid`

`:invalid` is the current validity; it matches from the first paint. `:user-invalid` matches an invalid control only after the user has interacted with it; `:user-valid` is the counterpart (web.dev, Chrome guidance). What I measured:

**In the page (check 8):** at load `:invalid` matched a required empty email and an out-of-range number, and `:user-invalid` matched neither. Setting `value` from script, dispatching `input` and `change`, and calling `blur()` did **not** make `:user-invalid` match. A `form.requestSubmit()` made it match on both controls.

**With real input, outside the page (real input):**

| Interaction | `:user-invalid` on the required email |
|---|---|
| Click, type `bad`, still focused | no (`:invalid` yes) |
| Press Tab (blur) | **yes** |
| Fix to `a@b.co`, blur | no; `:user-valid` yes |
| Click into an empty required text field and Tab away without typing | no |
| Type `x`, Backspace, Tab away | yes |
| Required `<select>`: ArrowDown to `a`, then ArrowUp back to the empty option (still focused) | yes (it matched when the value returned to empty) |

So the rule I can state is: typing alone does not trigger it while the field is focused; leaving a field you changed does; a submit attempt does; and a script change does not. Focus-then-blur without a change does not. The exact internal "interacted" rule is the user agent's, so I report these cases, not a general law.

The practical consequence: style errors with `:user-invalid`, not `:invalid`, unless you want errors on first paint (check 17's audit flags `:invalid` styling).

### 4.7 A custom checkbox, radio and switch on the native input

The recipe keeps the real `<input>` and gives it a look:

```css
.check { appearance: none; width: 1.25rem; height: 1.25rem; border: 2px solid #357; border-radius: 4px; }
.check:checked { background: #357; }
.check:focus-visible { outline: 3px solid #357; outline-offset: 2px; }
```

What I measured about this pattern:

- **Focus.** On an `appearance: none` checkbox, Tab matched `:focus-visible` and a mouse click did not (real input, the same heuristic as L39).
- **Switch semantics.** Adding `role="switch"` to the checkbox changed its accessibility-tree role from `checkbox` to `switch`, with `checked: true` and the label as the name (accessibility tree). The native `<input type="checkbox" switch>` was not a switch in Chrome 153: the box stayed 13px wide and the role stayed `checkbox` (measured; support in other browsers not researched).
- **Do not hide the input.** `display: none` and `visibility: hidden` remove a control from keyboard focus (this is what the audit flags, check 16). I did not measure the focus loss in this lesson; it is the documented behaviour of those values, so I class it as standard, not measured. If you need a visual-only control, keep the input and style it.
- **Forced colours (emulated).** I built a switch whose track used `#ccc` unchecked and `#0a0` checked. Under `forced_colors: active` both states computed `background-color: rgb(255, 255, 255)` and the two element screenshots had **identical colour counts**: the state was invisible. The same switch written with system colours (`Canvas` and `ButtonText` for the unchecked track, `Highlight` and `HighlightText` for the checked track and thumb) produced different pixels per state. So a state that only changes a hex `background-color` disappears in forced colours; changes in a system colour, a border or a thumb position survive (L45 returns to this).

### 4.8 `field-sizing`

`field-sizing: content` makes a field size itself to its content; the default is `fixed`. In check 12: an input and a textarea with `field-sizing: content` grew with their value (the input to more than three times its starting width; the textarea taller after five lines), a `max-width: 100px` clamped the input at 100, and the default fixed fields did not change. MDN notes the same for `select`: a drop-down changes width to fit the displayed option. It is a discrete (non-interpolated) property. Support: section 4.11.

### 4.9 Customizable select: `appearance: base-select`

Opting in takes two declarations, on the select and on its picker:

```css
select, ::picker(select) { appearance: base-select; }
```

It unlocks styling of the button, the picker (which renders in the top layer, L21), and richer option content, with `<selectedcontent>` mirroring the selected option inside the button. Measured in checks 14 and 15:

- `CSS.supports('appearance', 'base-select')`, `::picker(select)`, `::checkmark` and `::picker-icon` parsed; a bogus value did not.
- Computed `appearance` was `base-select` on the select and on `::picker(select)`, and `auto` on the plain select next to it.
- A **plain** select kept one width when the selection changed (it sizes to its widest option); a **base-select** select became wider when a longer option was selected. This matches the Chrome guidance that it stops taking the longest option's width.
- `<selectedcontent>` showed `●Beta much longer text here and more` after selecting that option, i.e. the option's rich content, and the two `<span>`s stayed in the DOM.

What the guidance says you lose (reported, not measured): the select does not render outside the browser pane and does not trigger the operating system's mobile picker. It is progressive enhancement: where it is unsupported, the select falls back to the normal native one (Chrome guidance).

### 4.10 Other parts you can style

- **`::placeholder`**: its `color` computed separately (check 9).
- **`::file-selector-button`**: `color: rgb(1, 2, 3)` computed on the pseudo-element of a file input (measured outside the page). The file input itself computed `appearance: none` in the probe, so I do not claim anything about it beyond that.
- **Range track and thumb**: vendor-prefixed pseudo-elements (4.2).
- **`::picker(select)`, `::checkmark`, `::picker-icon`, `<selectedcontent>`**: customizable select (4.9).
- **Spin buttons, calendar icons and other internal parts**: vendor-prefixed; not measured here.

### 4.11 Support status (reported, retrieved 2026-11-25)

| Feature | Status |
|---|---|
| `appearance` (`auto`, `none`) | MDN: Baseline Widely available, across browsers since March 2022 |
| `appearance: base-select`, `::picker(select)` | An AWS Builder article checked 2026-09-22 lists Chrome and Edge 135+ shipped, Safari 27.0 shipped, Firefox off by default (experimental), and says it is not Baseline. MDN's guide calls the features limited availability. I did not see a Baseline label on a status page |
| `accent-color` | **Conflicting snapshots.** MDN and one explorer page: Limited availability, with the explorer blaming Safari for 38 months; another explorer page: Newly available since 2022-03-14; caniuse's newer feature entry: Safari 26.2 and later supported, with older caniuse data showing Safari 15.4 to 26.3 as partial. Chrome 93, Edge 93 and Firefox 92 are consistent in all of them. I did not resolve the Safari status |
| `:user-valid` / `:user-invalid` | Baseline Newly available since October/November 2023 (web.dev, MDN); Chrome 119, Edge 119, Firefox 88, Safari 16.5 |
| `field-sizing` | web.dev's June 2026 digest and MDN: Baseline Newly available since June 2026. An earlier MDN snapshot in my search results said Limited availability; the newer one wins on date, but I did not see browser versions |
| `:placeholder-shown`, `:indeterminate`, `:checked`, `:in-range`, `:read-only` | not researched |
| `light-dark()`, `color-scheme` | not researched in this lesson |
| `<input type="checkbox" switch>` | Chrome 153: not a switch (measured); other browsers not researched |

### 4.12 Source classification

| Claim | Class | Basis |
|---|---|---|
| UA defaults for `appearance`, font, `box-sizing` | Implementation (Chrome's UA stylesheet) | measured; the `Arial` default is the Linux probe, not a rule |
| `appearance: none` collapses a checkbox; keeps behaviour | Implementation | measured in the page |
| `::before` on a checkbox | Implementation | one pixel case |
| `accent-color` inheritance and parsing | Standard | measured in the page |
| `accent-color` pixel colours | Implementation | pixels, four controls together |
| `:user-invalid` for script changes and `requestSubmit()` | Implementation (user-agent defined "interaction") | measured in the page |
| `:user-invalid` for typing, blur and select | **Implementation behaviour (heuristic)** | real input, one run each |
| `:indeterminate` plus `:checked` | Implementation | measured in the page |
| `field-sizing` effects | Standard | measured in the page |
| `base-select` widths, `<selectedcontent>` | Implementation (new feature) | measured in the page |
| `role="switch"` role; native `switch` not supported in Chrome 153 | Standard / Implementation | accessibility tree and one probe |
| Forced-colours loss of hex-coloured states | Implementation (emulated) | pixel comparison, one switch design |
| `display: none` removing focusability | Standard (documented behaviour) | **not measured here** |
| `::slider-thumb` not parsing in Chrome 153 | Implementation | measured by `CSS.supports` |
| Support dates | Reported | web.dev, MDN, caniuse, explorer, AWS Builder |
| Reset recipe, switch design, error-message design | **Engineering judgment** | |
| Screen-reader output, Safari and Firefox behaviour | **Not measured** | |

---

## 5. Syntax and examples

```css
/* 1. The reset */
input, button, select, textarea { font: inherit; }
input, textarea, select { box-sizing: border-box; }

/* 2. Brand the native controls once */
:root { accent-color: var(--brand); color-scheme: light dark; }

/* 3. Errors only after interaction */
input:user-invalid, select:user-invalid, textarea:user-invalid { border-color: var(--error); }
input:user-invalid + .hint { display: block; }

/* 4. A custom switch on the real checkbox (a size, a state, a focus ring) */
.switch { appearance: none; width: 2.5rem; height: 1.5rem; border: 2px solid ButtonText;
  border-radius: 999px; background: Canvas; position: relative; }
.switch::before { content: ""; position: absolute; inset: 2px auto 2px 2px; aspect-ratio: 1;
  border-radius: 50%; background: ButtonText; transition: translate .15s; }
.switch:checked { background: Highlight; }
.switch:checked::before { translate: 1rem 0; background: HighlightText; }
.switch:focus-visible { outline: 3px solid Highlight; outline-offset: 2px; }
/* HTML: <input class="switch" type="checkbox" role="switch" id="dark"> <label for="dark">Dark mode</label> */

/* 5. Cards that follow their control */
label:has(:checked) { border-color: var(--brand); }

/* 6. Fields that fit their text, clamped */
textarea { field-sizing: content; min-height: 3lh; max-height: 12lh; }

/* 7. Customizable select, with the normal select as fallback */
@supports (appearance: base-select) {
  select, ::picker(select) { appearance: base-select; }
  select::picker-icon { transition: rotate .15s; }
}
```

In example 4, the `translate` on the thumb is a transition (L36); under `prefers-reduced-motion` you would shorten it (L37). The colours are system colours so that, in forced colours, both states stay different (section 4.7).

---

## 6. Step-by-step behavior: Tab to a required email, type `bad`, Tab away

1. The email field is empty and required. `:required` and `:invalid` match from the first paint; `:user-invalid` does not.
2. Tab moves focus into the field. Nothing changes in validity; `:focus-visible` matches (text fields always match, L39).
3. You type `b`, `a`, `d`. The value is not a valid email, so `:invalid` still matches, and `:user-invalid` **still does not** (measured, while focused).
4. Tab again. The field loses focus after a change, so `:user-invalid` now matches and your error border and hint show.
5. You return, fix the value to `a@b.co` and Tab away. `:invalid` stops matching, `:user-invalid` stops, and `:user-valid` matches.
6. If you had never typed anything and just tabbed through, `:user-invalid` would not match (measured). If you press submit, the browser blocks the submission, and every invalid control then matches `:user-invalid` (check 8 used `requestSubmit()`).

---

## 7. Visual demonstration: the playground and the audit

Save as `form-controls-playground.html` and open it. It prints PASS/FAIL per check and `17 / 17` at the end. The checkbox and the required field at the top use the page's own styles: Tab to the checkbox to see the `:focus-visible` ring on an `appearance: none` box, click it with the mouse to see that no ring shows, and type in the field and Tab away to see `:user-invalid`. The page cannot script trusted input, so section 4.6 and the focus claims were measured outside it.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L40 form controls playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  /* The page's own control styles, so controlsReport() has something real to report. */
  input, button, select, textarea { font: inherit; }
  .check { appearance: none; width: 1.25rem; height: 1.25rem; border: 2px solid #357; border-radius: 4px; }
  .check:checked { background: #357; }
  .check:focus-visible { outline: 3px solid #357; outline-offset: 2px; }
  .field:user-invalid { border-color: #b00; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p><label><input class="check" type="checkbox"> Try Tab, then Space</label> <input class="field" required placeholder="required"></p>
<div id="lab" style="position: fixed; left: 0; top: 0; width: 0; height: 0; opacity: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+[a-z]? /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const cs = (e, p) => getComputedStyle(e, p);
  // One scenario = one shadow root at the viewport origin, removed afterwards.
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;font:20px Georgia'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };

  (async () => {
    // 1. Default appearance
    const c1 = scene('', '<input id=cb type=checkbox><input id=rd type=radio><input id=tx><textarea id=ta></textarea><select id=se><option>a</select><button id=bt>b</button><div id=dv></div>',
      (r, $) => ['cb', 'rd', 'tx', 'ta', 'se', 'bt', 'dv'].map(i => cs($(i)).appearance));
    check('1 appearance is auto on checkbox, radio, text input, textarea, select and button, and none on a div', eq(c1, ['auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'none']), c1);

    // 2. Fonts are not inherited by default
    const c2 = scene('#b *{font:inherit}', '<div id=a><input id=i1><button id=b1>x</button><select id=s1><option>a</select><textarea id=t1></textarea></div><div id=b><input id=i2><button id=b2>x</button><select id=s2><option>a</select><textarea id=t2></textarea></div>',
      (r, $) => [['i1', 'b1', 's1', 't1'].map(i => cs($(i)).fontFamily + '/' + cs($(i)).fontSize), ['i2', 'b2', 's2', 't2'].map(i => cs($(i)).fontFamily + '/' + cs($(i)).fontSize), cs($('a')).fontFamily + '/' + cs($('a')).fontSize]);
    check('2 controls do not inherit font by default (family and size differ from the parent); font: inherit makes all four equal to the parent', c2[0].every(x => x !== c2[2]) && c2[1].every(x => x === c2[2]), c2);

    // 3. Default box-sizing
    const c3 = scene('', '<input id=tx><textarea id=ta></textarea><select id=se><option>a</select><button id=bt>b</button><input id=cb type=checkbox>',
      (r, $) => ['tx', 'ta', 'se', 'bt', 'cb'].map(i => cs($(i)).boxSizing));
    check('3 default box-sizing: content-box on text input and textarea, border-box on select, button and checkbox', eq(c3, ['content-box', 'content-box', 'border-box', 'border-box', 'border-box']), c3);

    // 4. appearance:none collapses a checkbox to 0x0 until you size it
    const c4 = scene('input{appearance:none}.s{width:20px;height:20px}', '<input id=a type=checkbox><input id=b type=checkbox class=s>',
      (r, $) => [cs($('a')).width, cs($('a')).height, $('a').getBoundingClientRect().width, cs($('b')).width, $('b').getBoundingClientRect().height]);
    check('4 a checkbox with appearance: none and no size is 0 by 0; with width and height 20px it is 20 by 20', eq(c4, ['0px', '0px', 0, '20px', 20]), c4);

    // 5. appearance:none keeps the behaviour
    const c5 = scene('input{appearance:none;width:20px;height:20px}', '<label id=l for=a>L</label><input id=a type=checkbox><input id=d type=checkbox disabled><label id=l2 for=d>D</label>',
      (r, $) => { $('l').click(); const checked = [$('a').checked, $('a').matches(':checked')]; $('a').blur(); const blurred = r.activeElement === null; $('a').focus(); const focus = r.activeElement === $('a'); $('l2').click(); return [checked, blurred, focus, $('d').checked]; });
    check('5 appearance: none keeps behaviour: a label click checks the box, :checked matches, blur() then focus() moves focus off and back onto it, and a disabled box does not toggle', eq(c5, [[true, true], true, true, false]), c5);

    // 6. ::before on a checkbox with appearance:none
    const c6 = scene('input{appearance:none;width:20px;height:20px}input::before{content:"";display:block}', '<input id=a type=checkbox>', (r, $) => cs($('a'), '::before').width);
    check('6 a ::before with display: block and auto width on an appearance: none checkbox has a used width (not "auto")', c6 !== 'auto', c6);

    // 7. accent-color
    const c7 = scene('#p{accent-color:rgb(200,0,0)}', '<div id=p><input id=a type=checkbox></div><input id=b type=checkbox><input id=c type=checkbox style="accent-color:auto">',
      (r, $) => [cs($('a')).accentColor, cs($('b')).accentColor, cs($('c')).accentColor, CSS.supports('accent-color', 'red'), CSS.supports('accent-color', 'bogus')]);
    check('7 accent-color is inherited (a checkbox inside the div computes rgb(200, 0, 0)), defaults to auto, and a bogus value does not parse', eq(c7, ['rgb(200, 0, 0)', 'auto', 'auto', true, false]), c7);

    // 8. :invalid vs :user-invalid
    const c8 = scene('', '<form id=f><input id=e type=email required><input id=n type=number min=1 max=5 value=9></form>', (r, $) => {
      const m = (i, s) => $(i).matches(s);
      const load = [m('e', ':invalid'), m('e', ':user-invalid'), m('n', ':invalid'), m('n', ':user-invalid')];
      $('e').value = 'bad'; $('e').dispatchEvent(new Event('input', { bubbles: true })); $('e').dispatchEvent(new Event('change', { bubbles: true })); $('e').blur();
      const scripted = m('e', ':user-invalid');
      $('f').requestSubmit();
      return [load, scripted, [m('e', ':user-invalid'), m('n', ':user-invalid')]]; });
    check('8 at load :invalid matches and :user-invalid does not; setting a value from script does not make :user-invalid match; a requestSubmit() does', eq(c8, [[true, false, true, false], false, [true, true]]), c8);

    // 9. placeholder
    const c9 = scene('#p::placeholder{color:rgb(1,2,3)}', '<input id=p placeholder=x><input id=q placeholder=x>', (r, $) => {
      const a = [$('p').matches(':placeholder-shown'), cs($('p'), '::placeholder').color, cs($('q'), '::placeholder').color === cs($('p'), '::placeholder').color];
      $('p').value = 'typed'; return [a, $('p').matches(':placeholder-shown')]; });
    check('9 :placeholder-shown is true while empty and false once a value is set; ::placeholder takes its own colour', eq(c9, [[true, 'rgb(1, 2, 3)', false], false]), c9);

    // 10. indeterminate
    const c10 = scene('', '<input id=a type=checkbox><progress id=p></progress><progress id=q value=.5></progress>', (r, $) => {
      const s = [$('a').matches(':indeterminate'), $('p').matches(':indeterminate'), $('q').matches(':indeterminate')];
      $('a').indeterminate = true; $('a').checked = true; const t = [$('a').matches(':indeterminate'), $('a').matches(':checked'), $('a').checked];
      $('a').click(); return [s, t, [$('a').indeterminate, $('a').checked]]; });
    check('10 :indeterminate is a script property (false at load); with checked = true and indeterminate = true the checkbox matches :indeterminate but not :checked (the checked property stays true); a click clears indeterminate; a progress without value is :indeterminate', eq(c10, [[false, true, false], [true, false, true], [false, false]]), c10);

    // 11. required, range, read-only
    const c11 = scene('', '<input id=r required><input id=o><input id=n type=number min=1 max=5 value=9><input id=ro readonly><div id=dv></div>', (r, $) => {
      const a = [$('r').matches(':required'), $('o').matches(':optional'), $('n').matches(':out-of-range'), $('n').matches(':invalid')];
      $('n').value = 3; const b = [$('n').matches(':in-range'), $('n').matches(':invalid')];
      return [a, b, [$('ro').matches(':read-only'), $('o').matches(':read-write'), $('dv').matches(':read-only')]]; });
    check('11 :required/:optional, :out-of-range then :in-range after a valid value, :read-only on a readonly input and on a div, :read-write on a plain input', eq(c11, [[true, true, true, true], [true, false], [true, true, true]]), c11);

    // 12. field-sizing
    const c12 = scene('input,textarea{font:16px Georgia;padding:0;border:0}.c{field-sizing:content}.m{max-width:100px}', '<input id=f><input id=c class=c><input id=m class="c m"><textarea id=t class=c></textarea><textarea id=u></textarea>', (r, $) => {
      const w = i => $(i).getBoundingClientRect().width, h = i => $(i).getBoundingClientRect().height;
      const before = [w('f'), w('c'), h('t'), h('u')];
      ['f', 'c', 'm'].forEach(i => { $(i).value = 'a much longer value than the default size attribute allows'; });
      $('t').value = 'a\nb\nc\nd\ne'; $('u').value = 'a\nb\nc\nd\ne';
      const after = [w('f'), w('c'), w('m'), h('t'), h('u')];
      return [after[0] === before[0], after[1] > before[1] * 3, after[2], after[3] > before[2], after[4] === before[3], cs($('c')).fieldSizing]; });
    check('12 field-sizing: content grows an input and a textarea with their value, max-width clamps it (100), the default (fixed) does not grow', eq(c12, [true, true, 100, true, true, 'content']), c12);

    // 13. label:has(input:checked)
    const c13 = scene('', '<label id=l><input id=a type=checkbox> x</label>', (r, $) => { const a = $('l').matches(':has(:checked)'); $('a').click(); return [a, $('l').matches(':has(:checked)')]; });
    check('13 label:has(:checked) matches only after the box is checked', eq(c13, [false, true]), c13);

    // 14. Customizable select: feature detection
    const c14 = [CSS.supports('appearance', 'base-select'), CSS.supports('selector(::picker(select))'), CSS.supports('selector(::checkmark)'), CSS.supports('selector(::picker-icon)'), CSS.supports('appearance', 'bogus-value'), CSS.supports('selector(::slider-thumb)')];
    check('14 [Chrome 153] feature detection: appearance: base-select, ::picker(select), ::checkmark and ::picker-icon parse; a bogus appearance value and ::slider-thumb do not', eq(c14, [true, true, true, true, false, false]), c14);

    // 15. base-select sizing and 16. selectedcontent / rich options
    const c15 = scene('.b,.b::picker(select){appearance:base-select}select{font:16px Georgia}',
      '<select id=p><option selected>Al<option>Beta much longer text here and more</select><select id=b class=b><button><selectedcontent></selectedcontent></button><option selected><span>★</span>Al<option><span>●</span>Beta much longer text here and more</select>',
      (r, $) => { const w = i => $(i).getBoundingClientRect().width; const p1 = w('p'), b1 = w('b'); $('p').selectedIndex = 1; $('b').selectedIndex = 1;
        return [p1 === w('p'), b1 < w('b'), w('p') > p1 / 2, cs($('b')).appearance, cs($('b'), '::picker(select)').appearance, cs($('p')).appearance,
          r.querySelector('selectedcontent').textContent, $('b').querySelectorAll('option span').length]; });
    check('15 plain select keeps one width while the selection changes, a base-select select follows the selected option; its ::picker(select) and select compute base-select; <selectedcontent> mirrors the selected option with its <span>; spans stay in the DOM',
      eq(c15, [true, true, true, 'base-select', 'base-select', 'auto', '●Beta much longer text here and more', 2]), c15);

    // 16. controlsReport
    const controlsReport = (sheets) => {
      const rules = []; const walk = (list) => { for (const r of list) {
        if (r instanceof CSSStyleRule) { rules.push(r); if (r.cssRules) walk(r.cssRules); } else if (r.cssRules) walk(r.cssRules); } };
      for (const s of sheets) { try { walk(s.cssRules); } catch (e) { /* cross-origin sheet */ } }
      const out = { rules: rules.length, hiddenNativeControl: [], appearanceNoneNoFocusRing: [], appearanceNoneNoSize: [], invalidShownAtLoad: [], noFontInherit: false };
      const isChoice = s => /checkbox|radio|switch|\.check|\.radio|\.toggle/.test(s);
      const hasRing = rules.some(r => /:focus-visible/.test(r.selectorText) && (r.style.outlineStyle !== '' || r.style.boxShadow !== ''));
      for (const r of rules) {
        const sel = r.selectorText, st = r.style;
        if (isChoice(sel) && (st.display === 'none' || st.visibility === 'hidden')) out.hiddenNativeControl.push(sel);
        if (isChoice(sel) && (st.appearance === 'none' || st.webkitAppearance === 'none')) {
          if (!hasRing) out.appearanceNoneNoFocusRing.push(sel);
          if (st.width === '' || st.height === '') out.appearanceNoneNoSize.push(sel); }
        if (/:invalid/.test(sel) && (st.borderColor !== '' || st.outlineStyle !== '' || st.backgroundColor !== '' || st.color !== '')) out.invalidShownAtLoad.push(sel); }
      out.noFontInherit = !rules.some(r => /\b(input|button|select|textarea)\b/.test(r.selectorText) && (r.style.font !== '' || r.style.fontFamily !== ''));
      return out; };
    window.controlsReport = controlsReport;
    const bad = new CSSStyleSheet();
    bad.replaceSync('input[type=checkbox]{display:none}.check{appearance:none;width:1em}.radio{appearance:none;height:1em}input:invalid{border-color:red}');
    const r16 = controlsReport([bad]);
    check('16 controlsReport() on a flawed sheet finds a display: none checkbox, two appearance: none boxes with no focus ring and each missing one dimension, :invalid styling and a missing font inherit',
      eq([r16.hiddenNativeControl, r16.appearanceNoneNoFocusRing, r16.appearanceNoneNoSize, r16.invalidShownAtLoad, r16.noFontInherit],
        [['input[type="checkbox"]'], ['.check', '.radio'], ['.check', '.radio'], ['input:invalid'], true]), r16);

    const rep = controlsReport(document.styleSheets);
    check('17 controlsReport() on this page\'s own rules finds nothing: no hidden native control, a focus ring and a size on the appearance: none box, no :invalid styling, font inherited',
      rep.rules >= 6 && rep.hiddenNativeControl.length === 0 && rep.appearanceNoneNoFocusRing.length === 0 && rep.appearanceNoneNoSize.length === 0 && rep.invalidShownAtLoad.length === 0 && rep.noFontInherit === false, rep);

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
    console.log(rep);
  })();
</script>
```

How to use it: delete the `.check:focus-visible` rule and run `controlsReport()` in the console (check 17 fails); change `.field:user-invalid` to `.field:invalid` and reload to see the error border on first paint; remove `width` and `height` from `.check` to see the box collapse; delete the `font: inherit` line to see the fields change font.

---

## 8. Real-world applications

- **Design-system inputs and selects** that follow the product font, size and tokens (L35) from one reset.
- **Brand-tinted native controls** with one `accent-color` on `:root`.
- **Inline validation** that waits for the user: `:user-invalid` plus a message element.
- **Custom checkboxes, radios and switches** on the native element, with a focus ring and system-colour states.
- **Selectable cards and plan pickers** with `label:has(:checked)`.
- **Auto-growing comment boxes** with `field-sizing: content` and clamps instead of a resize script.
- **Branded dropdowns with icons and descriptions** with `base-select`, behind `@supports`.
- **Angular/React/Next.js**: keep the real `<input>` inside the component and map framework state to the native one (`checked`, `indeterminate` as a property, validity) so the pseudo-classes still work; a library that renders a `div` with `role="checkbox"` must re-implement focus, keyboard and form behaviour.

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| Native control, unstyled | free behaviour and accessibility | platform look; font and sizing defaults |
| `accent-color` | one line; keeps behaviour | tints only some parts and states; Safari status unresolved |
| `appearance: none` + CSS | full look; behaviour kept | you own size, state, ring and forced colours |
| Hidden input + styled sibling (`display: none`) | familiar pattern | removes the control from keyboard focus; avoid |
| Visually hidden input + sibling | keeps focus | must re-create the ring on the sibling |
| `div role="checkbox"` + JS | total control | you rebuild keyboard, form and state |
| `:invalid` | immediate | errors on first paint |
| `:user-invalid` | errors after interaction | UA-defined rule; script changes do not trigger it |
| `field-sizing: content` | no JS | newly available (June 2026 per web.dev); clamp it |
| Auto-resize script | works everywhere | JS, layout reads |
| `base-select` | styled native select | Chrome/Edge/Safari only per the AWS article; Firefox off by default |
| A JS combobox library | works everywhere | you own accessibility and behaviour |

---

## 10. Common mistakes and misconceptions

1. **Expecting controls to inherit the page font.** They do not (4.1).
2. **`width: 100%` on a text input overflowing**, because its default `box-sizing` is `content-box`.
3. **`appearance: none` on a checkbox with no size.** It computes 0 by 0.
4. **Removing the native look and not rebuilding the focus ring.**
5. **`display: none` on the native input** and styling a sibling; keyboard users lose the control.
6. **Styling `:invalid` for errors**, so every empty required field is red on load.
7. **Expecting `:user-invalid` to react to script changes.** It did not in the measurement.
8. **A state that is only a hex background change**, invisible in forced colours.
9. **Believing `accent-color` styles everything.** It tints specific controls and states.
10. **Expecting `:checked` on an indeterminate, checked checkbox.** In Chrome 153 it matched `:indeterminate` instead.
11. **Setting `indeterminate` in HTML.** It is a script property.
12. **`field-sizing: content` with no clamp**, letting a field grow without limit.
13. **Using `base-select` without a fallback or feature detection.**
14. **Setting `color-scheme` only on `body`** while the theme class is on another element.

---

## 11. Debugging techniques

1. `getComputedStyle(el).appearance`, `.boxSizing`, `.fontFamily`: does the control have the UA defaults you think?
2. A checkbox that vanished: check `width` and `height` (4.2).
3. `el.matches(':user-invalid')` after a real interaction, and `el.validity` / `el.validationMessage` for the reason.
4. DevTools: force `:focus-visible`, `:hover` and `:checked`-like states; the Accessibility pane shows role (`switch` or `checkbox`) and name.
5. Emulate `forced-colors: active` (DevTools rendering tab, or Playwright `forced_colors`) and compare on/off states.
6. `CSS.supports('appearance', 'base-select')` and `CSS.supports('field-sizing', 'content')` before relying on them.
7. For a range that ignores thumb styles: is `appearance: none` on the input?
8. For `label:has(:checked)` that does nothing: is the input inside the label?
9. Run `controlsReport()`.

---

## 12. Best practices

- Put the reset (font, `box-sizing`) in one base layer (L33).
- Brand native controls with `accent-color` first; reach for `appearance: none` only when you need a different shape.
- Keep the real input. If you must hide it, hide it visually, not with `display: none`.
- Give every custom control a size, a `:focus-visible` ring and states that use system colours, a border or a position change.
- Use `:user-invalid` for error styling and keep an accessible error message in the DOM.
- Use `role="switch"` on a checkbox you present as a switch.
- Clamp `field-sizing: content`.
- Put `base-select` behind `@supports` and keep the plain select working.
- Set `color-scheme` where you set the theme.

---

## 13. Exercises

Predict first, then check. E1–E12 were measured in Chrome 153 (E5–E7, E10 and E11 outside the page with real input, pixels or emulation).

**E1.** Computed `appearance` of a `div` and of a checkbox?
<details markdown="1"><summary>Answer</summary>`none` and `auto`.</details>

**E2.** `input[type=checkbox] { appearance: none }` with no size: computed width and height?
<details markdown="1"><summary>Answer</summary>`0px` and `0px`.</details>

**E3.** Body text is `20px Georgia`. What font does an `<input>` get? How do you fix it?
<details markdown="1"><summary>Answer</summary>Not Georgia (`Arial 13.3333px` in the Linux probe). `font: inherit`.</details>

**E4.** A checkbox has `checked = true` and `indeterminate = true`. Which of `:checked` and `:indeterminate` match?
<details markdown="1"><summary>Answer</summary>`:indeterminate` only; the `checked` property is still true.</details>

**E5.** A required email, you type `bad` and stay in the field. `:invalid`? `:user-invalid`? After Tab?
<details markdown="1"><summary>Answer</summary>`:invalid` yes, `:user-invalid` no; after Tab, `:user-invalid` yes.</details>

**E6.** You click into an empty required text field and Tab away without typing. `:user-invalid`?
<details markdown="1"><summary>Answer</summary>No.</details>

**E7.** `el.value = 'bad'`, dispatch `input` and `change`, call `blur()`. `:user-invalid`? Then `form.requestSubmit()`?
<details markdown="1"><summary>Answer</summary>No; then yes.</details>

**E8.** `input[type=range]::-webkit-slider-thumb { appearance: none; background: red }` and nothing on the input. Red thumb pixels?
<details markdown="1"><summary>Answer</summary>0. With `appearance: none` on the input too: 281 in my measurement.</details>

**E9.** `accent-color: rgb(200,0,0)` on a div. What does a checkbox inside compute? One outside?
<details markdown="1"><summary>Answer</summary>`rgb(200, 0, 0)`; `auto`.</details>

**E10.** A switch changes only `background-color` from `#ccc` to `#0a0` when checked. In forced colours, are the states different?
<details markdown="1"><summary>Answer</summary>No: both computed white and the colour counts were identical. With `Canvas`/`Highlight` and a moving thumb they differed.</details>

**E11.** `role="switch"` on a checkbox: accessibility role? And `<input type="checkbox" switch>` in Chrome 153?
<details markdown="1"><summary>Answer</summary>`switch`; not a switch (role `checkbox`, 13px wide).</details>

**E12.** A `field-sizing: content` input with `max-width: 100px` gets a long value. Width? Without `field-sizing`?
<details markdown="1"><summary>Answer</summary>`100`; unchanged.</details>

---

## 14. Active recall (without looking)

1. Which three defaults does the browser set on a control that you usually override?
2. What does `appearance: none` do to a checkbox's size, and what does it keep?
3. Which controls and states does `accent-color` tint, and does it inherit?
4. How do `:invalid` and `:user-invalid` differ, and what makes the second match?
5. Why can a checked checkbox fail to match `:checked`?
6. Why must a custom control not use `display: none` on the input?
7. Why can a switch lose its state in forced colours, and what survives?
8. What does `field-sizing: content` do, and why clamp it?
9. What does `base-select` unlock, and how do you guard it?
10. What does `controlsReport()` flag?

---

## 15. Interview preparation

1. **Why doesn't my input use my font?** The UA stylesheet sets its own; use `font: inherit`.
2. **How do I colour a native checkbox?** `accent-color`; for a different shape, `appearance: none` and your own styles.
3. **Why did my custom checkbox disappear?** `appearance: none` collapsed it to 0 by 0; give it a size.
4. **`:invalid` or `:user-invalid`?** `:user-invalid` for visible errors; `:invalid` is true from the start.
5. **How do I build an accessible switch?** Keep the checkbox, add `role="switch"`, a label, a size, a focus ring and states that survive forced colours.
6. **How do I style a card by its checkbox?** `label:has(:checked)`.
7. **How do I make a textarea grow?** `field-sizing: content` with min and max, or a script where unsupported.
8. **Can I style a `<select>`?** With `appearance: base-select` where supported, behind `@supports`; otherwise only the basics.

---

## 16. Key takeaways

- Controls have their own UA defaults for `appearance`, font and `box-sizing`; reset what you need.
- `appearance: none` leaves behaviour and removes the look, and a checkbox then has size 0 until you set one.
- `accent-color` is inherited and tints native controls; check Safari support for your target.
- `:invalid` is true on first paint; `:user-invalid` waits for an interaction and ignored script changes in my measurement.
- `indeterminate` is a script property; an indeterminate checked checkbox matched `:indeterminate`, not `:checked`, in Chrome 153.
- Keep the real input; give custom controls a size, a ring and states that survive forced colours; use `role="switch"` for switches.
- `field-sizing: content` removes auto-grow scripts; clamp it.
- `appearance: base-select` customizes the select and its picker; guard it with `@supports`.

---

## 17. References

- MDN: [`appearance`](https://developer.mozilla.org/en-us/docs/Web/CSS/Reference/Properties/appearance), [`accent-color`](https://developer.mozilla.org/docs/Web/CSS/accent-color), [`field-sizing`](https://developer.mozilla.org/docs/Web/CSS/field-sizing), [`:user-invalid`](https://developer.mozilla.org/docs/Web/CSS/:user-invalid), [Customizable select elements](https://developer.mozilla.org/docs/Learn_web_development/Extensions/Forms/Customizable_select).
- Guides: [web.dev: CSS accent-color](https://web.dev/articles/accent-color), [web.dev: `:user-valid` and `:user-invalid`](https://web.dev/articles/user-valid-and-user-invalid-pseudo-classes), [Chrome: validate input after interaction](https://developer.chrome.com/docs/modern-web-guidance/guides/forms/validate-input-after-interaction), [Chrome: the select element can now be customized](https://developer.chrome.com/blog/a-customizable-select), [Chrome: branded select styling](https://developer.chrome.com/docs/modern-web-guidance/guides/forms/branded-select-styling), [Chrome: brand-consistent forms](https://developer.chrome.com/docs/modern-web-guidance/guides/forms/brand-consistent-forms).
- Support: [web.dev June 2026 Baseline digest](https://web.dev/blog/baseline-digest-jun-2026), [explorer: `accent-color`](https://web-platform-dx.github.io/web-features-explorer/features/accent-color), [caniuse: `accent-color`](https://caniuse.com/wf-accent-color), [AWS Builder: customizable select (checked 2026-09-22)](https://builder.aws.com/content/3Jgb2BOBDM0TjxmaPqjsN32Nxry/customizable-select-the-lessselectgreater-dropdown-finally-catches-up-with-css).
- Specifications: [CSS Basic User Interface Level 4](https://www.w3.org/TR/css-ui-4/), [Selectors Level 4](https://www.w3.org/TR/selectors-4/), [HTML: the select element](https://html.spec.whatwg.org/multipage/form-elements.html#the-select-element).

*Say `next` for Lesson 41 — Intrinsic vs Extrinsic Sizing and Percentage Resolution.*
