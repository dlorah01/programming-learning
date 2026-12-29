---
layout: default
title: "Capstone P5 — Accessible Form System"
---
# Capstone P5 — Accessible Form System

> Module 26 — Capstone projects · Project 5 of 6
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Capstone P4](P4_admin_interface.md) · Next: Capstone P6 — Light/dark design system *(say `next`)*

**Prerequisites:** Modules 14 and 17 (required): [Lesson 39](39_generated_content_and_states.md), [Lesson 40](40_form_controls.md), [Lesson 45](45_a11y_visual.md), [Lesson 46](46_a11y_structure_audits.md). Useful: [Lesson 59](59_tables_and_forms.md) (forms), [Lesson 63](63_interview_2.md) (focus rings, targets, forced colours), [Capstone P2](P2_component_library.md) (tokens and states).

> **How this project was checked.** Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless, 15px scrollbars), 2026-11-27. The starter page (markup, no CSS, a harness) passes **0 / 12** of its own checks. The reference in section 9 passes **12 / 12**. I broke the reference **83 ways**: **83** fail at least one check and **0** fail none (section 9.1 explains the equivalent ones I removed). Forced-colours behaviour was measured with a separate script outside the page (section 5.1). **Not measured:** other engines, real devices and touch, screen readers and voice control, real operating-system themes, validation behaviour (there is no script). No web sources were used.
>
> **What went wrong, kept in view.** (1) My first reference put `border-width: 3px` on `[aria-invalid="true"]`, but the base rule `input:not([type=checkbox], [type=radio])` is more specific (the `:not()` takes its most specific argument), so invalid fields stayed at 2px; the base rule now sits inside `:where()`. (2) My first "200% root font" test passed even though nothing grew: the reference set the body font in `px`, which ignores the root size. The harness now requires text to reach 28px at 200%, and the reference uses `rem`. (3) My switch knob changed shape when checked: the checkbox rule's `clip-path` check mark also applied to the switch's `::before`; it needed `clip-path: none`. (4) My checked-state check read `transform: none` against an identity matrix as a change, and a half-run transition as no change; it now normalises identity matrices and turns transitions off during the check. (5) My "long unbroken string" contained hyphens, which are break opportunities; it now uses underscores. (6) I forgot a skip-link check; the first mutation run showed it. (7) Three of my mutations changed nothing observable (section 9.1).

---

## 1. The brief

You are building the form system for a sign-up page: text inputs, a select, a textarea, radio and checkbox groups, a switch, required, invalid, disabled and read-only states, and three kinds of buttons. The markup is given, with ARIA and `for` associations done. **You write only CSS.** A harness (do not edit it) renders your page at 1200, 600 and 360px wide in hidden frames, measures twelve properties and prints `N / 12 checks pass` in the console and in the tab title.

The point of the project is the **accessibility of the visual layer**: contrast of text and of control boundaries, focus indicators, states that do not rely on colour alone, target sizes, text that grows with the user's font size and survives the WCAG text-spacing overrides, and behaviour in forced-colours mode.

**Time:** about 4 hours for a first pass, plus review.

## 2. What you practise

- Label, help and error layout with a grid; generated "(required)" text from `:has()`.
- Control sizing and 16px text; `appearance: none` custom checkbox, radio and switch with a non-colour checked cue.
- Text, placeholder and non-text contrast (WCAG 1.4.3 and 1.4.11).
- Focus rings that survive custom controls; invalid, disabled and read-only states.
- Fieldset and legend resets; text that scales with the root font; the text-spacing test.
- `color-scheme`, reduced motion and forced colours.

## 3. Rules

1. Edit the `<style id="form-css">` only. Do not edit the markup or the harness.
2. One `@layer` order statement of at least five layers, every rule layered, no `!important`, no id selectors, 25 to 150 rules.
3. No JavaScript of your own and no external files.
4. Make the checks pass **for the right reason**, then do the manual checks of section 7.

## 4. Requirements and the check that measures each

| # | Requirement | Check | Measured how |
|---|---|---|---|
| R1 | A form of at most 640px, centred; first and last name side by side from 480px and stacked at 360; labels above controls; no sideways scroll | 1 | rectangles |
| R2 | Only the labels of required fields get generated text containing "required" or an asterisk, 4.5:1; labels 14px or more and 4.5:1; legends 4.5:1 | 2 | `::after` content, contrast |
| R3 | Inputs, selects and buttons 44px high with 16px text; fields fill their column; textarea 96px or more; buttons 88px wide or more | 3 | rectangles |
| R4 | Input text, placeholder, help, error and button text 4.5:1; borders of fields, selects, checkboxes, radios and switches 3:1 against the page | 4 | contrast of computed colours |
| R5 | Every kind of control has a 2px or thicker outline with 3:1 contrast and a small offset; the skip link is off screen until focused | 5 | `focus()`, computed outline |
| R6 | Invalid: border 3px or more in another colour (3:1); an error line with an icon and 4.5:1 text, shown only for `aria-invalid="true"`; the border returns when it is removed | 6 | toggles the attribute |
| R7 | Disabled input and button look different (background and border) with `cursor: not-allowed`; the read-only input differs from an editable one and keeps 4.5:1 text | 7 | computed style |
| R8 | Custom checkbox and radio 24px, switch 44 by 24 (`appearance: none`), labels 44px high; checked differs from unchecked in more than colour | 8 | rectangles, computed style of the control and its pseudo-elements |
| R9 | Fieldsets with no default border, padding or minimum width; legends bold and block; choices at least 8px apart (4px in a column of 44px rows) | 9 | computed style, rectangles |
| R10 | At 360px with the root font at 200% (all text reaches 28px) and with the text-spacing overrides: nothing scrolls sideways, nothing sticks out, no label, help, error or button text is clipped | 10 | injects a font size and a style |
| R11 | Layer statement of five or more, 25 to 150 rules, none unlayered, none `!important`, no ids | 11 | walks `cssRules` |
| R12 | `color-scheme` includes light and dark; reduced-motion and forced-colours rules (the latter on form controls); no `transition: all`; `forced-color-adjust: none` only inside the forced-colours rule | 12 | computed style, static scan |

The 44px control height is **engineering judgment** (WCAG 2.5.8 asks 24px at AA and 2.5.5 asks 44px at AAA); the 16px text is a common guard against zoom on focus in some mobile browsers (not measured here); the contrast ratios are WCAG 1.4.3 (4.5:1 for normal text) and 1.4.11 (3:1 for the boundaries of controls and focus indicators).

## 5. Measured reference numbers (Chrome 153, reference solution)

| Measure | Result |
|---|---|
| Contrast, text on the page background (`#f7f7f5`) | ink 16.06, help text 7.64, error text 6.09 |
| Contrast, placeholder on the field (white) | 5.74 |
| Contrast, control border on the page | 4.97 (needs 3) |
| Contrast, focus ring on the page | 6.38 (needs 3) |
| Contrast, button text on the accent | 6.84 |
| Disabled text on its background | 3.94 (disabled controls are exempt from WCAG contrast; not asserted) |
| Heights at 360px | input 44, textarea 116, choice row 44, button 44, switch 44 × 24 |
| Label at 200% root font | 32px (so every `rem` text doubles); page width 345px at 360 (no overflow) |

(The contrast values are computed from the reference's token colours with the WCAG luminance formula.)

### 5.1 Forced colours, measured outside the page

The harness cannot switch the browser into forced-colours mode, so I measured it with Playwright's `forced_colors: 'active'` emulation: the number of non-background pixels in a screenshot of each control (the checked checkbox against an unchecked one; the radios; the switch).

| Variant | Checked checkbox | Unchecked checkbox | Checked radio | Unchecked radio |
|---|---|---|---|---|
| Reference, normal | 535 | 176 | 364 | 187 |
| Reference, forced colours | 251 | 184 | 362 | 204 |
| **Without the forced-colours rule**, forced colours | **184** | **184** | 264 | 204 |

Without the forced-colours rule the checked and unchecked checkboxes are the **same** (184 and 184 pixels): the browser replaces the accent background with the system background and the white check mark disappears. The radio still differs because its border is thicker when checked. The switch knob without the rule computed to white on a white switch. These are one engine, one emulation, and pixel counts, not a visual review. The script:

<details markdown="1"><summary>x5.py (Playwright, Pillow)</summary>

```python
import io,re,sys
from playwright.sync_api import sync_playwright
from PIL import Image
base=open('/tmp/p5/ref.html').read()
i=base.index('  @media (forced-colors: active) {'); j=base.index('  }\n}',i)+4
V={'ref':base,'no forced rule':base[:i]+base[j:]}
def ink(img):
    px=img.convert('RGB').load(); w,h=img.size; bg=px[0,0]
    return sum(1 for x in range(w) for y in range(h) if sum(abs(a-b) for a,b in zip(px[x,y],bg))>60)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'],ignore_default_args=['--hide-scrollbars'])
    for n,h in V.items():
        open('/tmp/p5/t.html','w').write(h)
        for fc in ['none','active']:
            pg=b.new_context(viewport={'width':600,'height':1500},forced_colors=fc).new_page(); pg.goto('file:///tmp/p5/t.html'); pg.wait_for_timeout(1000)
            out=[]
            for s in ['input[name=n1]','input[name=n2]','input[name=plan][value=free]','input[name=plan][value=team]','input[name=n3]','#email','#first']:
                el=pg.query_selector(s); img=Image.open(io.BytesIO(el.screenshot())); out.append((s.split('=')[-1].strip(']'),ink(img)))
            print(n,fc,out)
            sw=pg.evaluate("()=>{const e=document.querySelector('input[name=n3]');const a=getComputedStyle(e),b=getComputedStyle(e,'::before');return [a.borderTopColor,a.backgroundColor,b.backgroundColor]}")
            print('  switch off colours',sw)
    b.close()
```
</details>

## 6. The starter file

Save as `form.html`, open it in Chrome and open the console. It scores 0 / 12.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>P5 — Accessible form system</title>
<style id="form-css">
/* TODO: your CSS, and only CSS (the markup is given). Requirements:
   - one @layer order statement of at least five layers, every rule inside a layer, no !important, no id selectors, 25 to 150 rules;
   - a form at most 640px wide and centred; first and last name side by side from 480px, stacked below; labels above controls; no sideways scroll;
   - "(required)" text generated on the labels of required fields only; labels 4.5:1;
   - controls 44px high, 16px text, full width; textarea 96px or more;
   - text 4.5:1 for input text, placeholder, help and error text; borders of fields and choice controls 3:1 against the page;
   - a visible 2px+ outline with 3:1 contrast on every control, buttons included;
   - invalid fields: a 2px+ border in another colour, and an error line shown only when aria-invalid="true", starting with an icon (not colour alone);
   - disabled and read-only fields look different from editable ones; the disabled button too (cursor not-allowed);
   - custom checkboxes, radios and a switch (appearance: none): 24px (switch 44 by 24), a checked state that is not only a colour change, 44px high labels;
   - fieldsets and legends styled as groups: no default border, legend bold, choices at least 8px apart, min-width: 0 on the fieldset;
   - at 360px with the root font at 200%, and with the WCAG text-spacing overrides, nothing overflows or is clipped;
   - color-scheme: light dark on the root; media rules for prefers-reduced-motion: reduce and forced-colors: active (the latter targeting form controls);
   - no transition: all; forced-color-adjust: none only inside the forced-colors media rule. */
</style>
<a class="skip" href="#form">Skip to form</a>
<main>
  <h1>Create account</h1>
  <form id="form" novalidate>
    <div class="row">
      <div class="field">
        <label for="first">First name</label>
        <input id="first" name="first" autocomplete="given-name" required value="Ana" aria-describedby="first-err">
        <p class="error" id="first-err">Enter your first name.</p>
      </div>
      <div class="field">
        <label for="last">Last name</label>
        <input id="last" name="last" autocomplete="family-name" required placeholder="Rivera">
      </div>
    </div>
    <div class="field">
      <label for="email">Email</label>
      <input id="email" name="email" type="email" autocomplete="email" required value="ana@" aria-invalid="true" aria-describedby="email-help email-err">
      <p class="help" id="email-help">We send a confirmation link.</p>
      <p class="error" id="email-err">Enter a full email address, like ana@example.com.</p>
    </div>
    <div class="field">
      <label for="pw">Password</label>
      <input id="pw" name="pw" type="password" autocomplete="new-password" required aria-describedby="pw-help pw-err">
      <p class="help" id="pw-help">At least 12 characters. A long phrase works well.</p>
      <p class="error" id="pw-err">Use at least 12 characters.</p>
    </div>
    <div class="field">
      <label for="company">Company</label>
      <input id="company" name="company" disabled value="Acme" aria-describedby="company-help">
      <p class="help" id="company-help">Contact support@a_very_long_company_support_mailbox_example_domain_international.com to change this.</p>
    </div>
    <div class="field">
      <label for="acct">Account ID</label>
      <input id="acct" name="acct" readonly value="ACC-100234">
    </div>
    <div class="field">
      <label for="country">Country</label>
      <select id="country" name="country" required aria-describedby="country-err">
        <option value="">Choose a country</option><option>Colombia</option><option>Spain</option><option>Mexico</option><option>Argentina</option>
      </select>
      <p class="error" id="country-err">Choose your country.</p>
    </div>
    <div class="field">
      <label for="bio">About you</label>
      <textarea id="bio" name="bio" rows="4"></textarea>
      <p class="help">Up to 300 characters.</p>
    </div>
    <fieldset class="group">
      <legend>Plan</legend>
      <label class="choice"><input type="radio" name="plan" value="free" checked> Free</label>
      <label class="choice"><input type="radio" name="plan" value="team"> Team</label>
      <label class="choice"><input type="radio" name="plan" value="business"> Business</label>
    </fieldset>
    <fieldset class="group">
      <legend>Notifications</legend>
      <label class="choice"><input type="checkbox" name="n1" checked> Product updates</label>
      <label class="choice"><input type="checkbox" name="n2"> Security alerts</label>
      <label class="choice"><input type="checkbox" name="n3" role="switch" class="switch"> Weekly digest</label>
    </fieldset>
    <div class="field">
      <label class="choice terms"><input type="checkbox" name="terms" required> I accept the terms of service</label>
    </div>
    <div class="actions">
      <button type="submit" class="btn btn-primary">Create account</button>
      <button type="reset" class="btn">Cancel</button>
      <button type="button" class="btn" disabled>Save draft</button>
    </div>
  </form>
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
  const page = (w) => eff(w, F[w].d.body);
  const allRules = (w) => { const out = []; const walk = (rs, layered, media) => { for (const r of rs) { out.push({ r, layered, media }); if (r.cssRules) walk(r.cssRules, layered || r instanceof F[w].win.CSSLayerBlockRule, media || (r instanceof F[w].win.CSSMediaRule ? r.conditionText : '')); } }; for (const s of F[w].d.styleSheets) walk(s.cssRules, false, ''); return out; };
  const styleRules = (w) => allRules(w).filter((x) => x.r.selectorText !== undefined);
  const textInputs = (w) => qa(w, '#first, #last, #email, #pw, #company, #acct, #country, #bio');
  const clipped = (w, sel) => qa(w, sel).filter((e) => e.getBoundingClientRect().width > 0).some((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
  const checks = [
    ['1 layout: a form of at most 640px, centred; first and last name side by side from 480px and stacked at 360; every label sits above its control; no sideways page scroll', async () => {
      return W.every((w) => {
        const f = q(w, 'form').getBoundingClientRect(), de = F[w].d.documentElement, a = q(w, '#first').getBoundingClientRect(), b = q(w, '#last').getBoundingClientRect();
        const centred = w > 700 ? Math.abs(f.left - (de.clientWidth - f.right)) < 2 && f.width <= 640.5 && f.width >= 400 : f.width <= w + 0.5;
        const row = w >= 480 ? Math.abs(a.top - b.top) < 1.5 && b.left - a.right >= 8 : b.top >= a.bottom + 4;
        const labels = qa(w, '.field').filter((fd) => !fd.querySelector('.choice')).every((fd) => { const l = fd.querySelector('label').getBoundingClientRect(), c = fd.querySelector('input, select, textarea').getBoundingClientRect(); return l.bottom <= c.top + 1; });
        return centred && row && labels && de.scrollWidth <= w;
      });
    }],
    ['2 required: only the labels of required fields get generated text containing "required" or an asterisk, with 4.5:1 contrast; every label is 14px or more and 4.5:1', async () => {
      return W.every((w) => {
        const pg = page(w);
        const ok = qa(w, '.field').filter((fd) => !fd.querySelector('.choice')).every((fd) => {
          const l = fd.querySelector('label'), c = fd.querySelector('input, select, textarea'), s = S(w, l, '::after'), t = s.content.replace(/"/g, ''), has = t !== 'none' && t !== 'normal' && /required|\*/i.test(t);
          const bgc = eff(w, l); return has === c.required && (!has || ratio(rgb(s.color), bgc) >= 4.5) && parseFloat(S(w, l).fontSize) >= 14 && ratio(rgb(S(w, l).color), bgc) >= 4.5;
        });
        return ok && ratio(rgb(S(w, q(w, 'legend')).color), pg) >= 4.5;
      });
    }],
    ['3 sizing: inputs, selects and buttons are 44px high with 16px text; fields fill their column; the textarea is 96px or more; buttons are 88px wide or more', async () => {
      return W.every((w) => {
        const box = textInputs(w).filter((e) => e.tagName !== 'TEXTAREA').every((e) => { const r = e.getBoundingClientRect(), p = e.closest('.field').getBoundingClientRect(); return r.height >= 43.5 && parseFloat(S(w, e).fontSize) >= 16 && Math.abs(r.width - p.width) < 1.5; });
        const ta = q(w, '#bio'), tr = ta.getBoundingClientRect();
        const btn = qa(w, '.btn').every((b) => { const r = b.getBoundingClientRect(); return r.height >= 43.5 && r.width >= 88 && parseFloat(S(w, b).fontSize) >= 16; });
        return box && tr.height >= 95.5 && parseFloat(S(w, ta).fontSize) >= 16 && Math.abs(tr.width - ta.closest('.field').getBoundingClientRect().width) < 1.5 && btn;
      });
    }],
    ['4 contrast: input text, placeholder, help and error text and button text are 4.5:1; borders of fields, selects, checkboxes, radios and switches are 3:1 against the page', async () => {
      const w = 1200, pg = page(w), t = (el, c) => ratio(rgb(c), eff(w, el));
      const text = ['#first', '#last', '#email', '#country', '#bio'].every((s) => t(q(w, s), S(w, q(w, s)).color) >= 4.5) && t(q(w, '#last'), S(w, q(w, '#last'), '::placeholder').color) >= 4.5
        && qa(w, '.help').every((e) => t(e, S(w, e).color) >= 4.5) && t(q(w, '#email-err'), S(w, q(w, '#email-err')).color) >= 4.5 && qa(w, '.btn:not(:disabled)').every((b) => t(b, S(w, b).color) >= 4.5);
      const brd = ['#first', '#last', '#pw', '#country', '#bio', 'input[name="plan"]', 'input[name="n1"]', 'input[name="n3"]', 'input[name="terms"]'].every((s) => { const e = q(w, s), st = S(w, e); return parseFloat(st.borderTopWidth) >= 2 && ratio(rgb(st.borderTopColor), pg) >= 3; });
      return text && brd;
    }],
    ['5 focus: every kind of control (text, select, textarea, checkbox, radio, switch, each button) shows an outline of 2px or more, 3:1 against the page, not offset into its neighbour; the skip link is off screen until focused', async () => {
      return W.every((w) => {
        const pg = page(w), sels = ['#first', '#country', '#bio', 'input[name="n1"]', 'input[name="plan"]', 'input[name="n3"]', '.btn-primary', 'button[type="reset"]'];
        const sk = q(w, '.skip'), r0 = sk.getBoundingClientRect(), hidden = r0.bottom <= 0 || r0.right <= 0; sk.focus(); const r1 = sk.getBoundingClientRect(), shown = r1.top >= 0 && r1.bottom <= H && r1.width >= 24; sk.blur();
        return hidden && shown && sels.every((s) => { const e = q(w, s); e.focus({ focusVisible: true }); const st = S(w, e), ok = st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) >= 2 && rgb(st.outlineColor)[3] > 0 && ratio(rgb(st.outlineColor), pg) >= 3 && parseFloat(st.outlineOffset) >= 0 && parseFloat(st.outlineOffset) <= 6; e.blur(); return ok; });
      });
    }],
    ['6 invalid: the aria-invalid field has a border of 3px or more in a different colour (3:1 against the page) and an error line with an icon and 4.5:1 text; error lines show only for aria-invalid="true" and the border returns when it is removed', async () => {
      const w = 1200, e = q(w, '#email'), pg = page(w), norm = q(w, '#first');
      const st = S(w, e), er = q(w, '#email-err');
      const bad = parseFloat(st.borderTopWidth) >= 3 && st.borderTopColor !== S(w, norm).borderTopColor && ratio(rgb(st.borderTopColor), pg) >= 3;
      const c = S(w, er, '::before').content, icon = c !== 'none' && c !== 'normal' && c.replace(/"/g, '').trim().length > 0;
      const shown = S(w, er).display !== 'none' && ratio(rgb(S(w, er).color), eff(w, er)) >= 4.5;
      const others = ['#first-err', '#pw-err', '#country-err'].every((s) => S(w, q(w, s)).display === 'none');
      e.setAttribute('aria-invalid', 'false'); await settle(30); const hidden = S(w, er).display === 'none' && S(w, e).borderTopColor === S(w, norm).borderTopColor && parseFloat(S(w, e).borderTopWidth) < 3;
      const pw = q(w, '#pw'); pw.setAttribute('aria-invalid', 'true'); await settle(30); const shows2 = S(w, q(w, '#pw-err')).display !== 'none'; pw.removeAttribute('aria-invalid');
      e.setAttribute('aria-invalid', 'true'); await settle(30);
      return bad && icon && shown && others && hidden && shows2;
    }],
    ['7 disabled and read-only: the disabled input and the disabled button look different from enabled ones (background and a dashed or otherwise changed border) with cursor: not-allowed; the read-only input differs from an editable one but keeps 4.5:1 text', async () => {
      const w = 1200, ed = q(w, '#first'), dis = q(w, '#company'), ro = q(w, '#acct'), sec = q(w, 'button[type="reset"]'), db = q(w, '.btn:disabled');
      const diff = (a, b) => S(w, a).backgroundColor !== S(w, b).backgroundColor || S(w, a).borderTopStyle !== S(w, b).borderTopStyle || S(w, a).borderTopColor !== S(w, b).borderTopColor;
      return diff(dis, ed) && S(w, dis).backgroundColor !== S(w, ed).backgroundColor && S(w, dis).cursor === 'not-allowed' && diff(db, sec) && S(w, db).backgroundColor !== S(w, sec).backgroundColor && S(w, db).cursor === 'not-allowed'
        && diff(ro, ed) && ratio(rgb(S(w, ro).color), eff(w, ro)) >= 4.5 && !ro.disabled;
    }],
    ['8 custom choice controls: checkboxes and radios are 24px squares (appearance: none), the switch is 44 by 24, labels are 44px high, and checked differs from unchecked in more than colour (a mark, an image, a border width or a moved knob)', async () => {
      const offs = W.map((w) => { const st = F[w].d.createElement('style'); st.textContent = '*, *::before, *::after { transition: none !important; }'; F[w].d.head.append(st); return st; }); await settle(30);
      const res = W.every((w) => {
        const sig = (e) => { const g = (pe) => { const s = S(w, e, pe); return [s.content, s.backgroundImage, s.transform, s.left, s.insetInlineStart, s.translate, s.clipPath, s.width, s.borderTopWidth, s.boxShadow].join('|'); }; return [g(), g('::before'), g('::after')].join('||').replace(/matrix\(1, 0, 0, 1, 0, 0\)/g, 'none'); };
        const dims = ['input[name="n1"]', 'input[name="plan"]', 'input[name="terms"]'].every((s) => { const r = q(w, s).getBoundingClientRect(); return Math.abs(r.width - 24) < 1.5 && Math.abs(r.height - 24) < 1.5 && S(w, q(w, s)).appearance === 'none'; });
        const sw = q(w, 'input[name="n3"]').getBoundingClientRect(), swo = Math.abs(sw.width - 44) < 1.5 && Math.abs(sw.height - 24) < 1.5 && S(w, q(w, 'input[name="n3"]')).appearance === 'none';
        const labels = qa(w, '.choice').every((l) => l.getBoundingClientRect().height >= 43.5);
        const flip = ['input[name="n1"]', 'input[name="n2"]', 'input[name="n3"]', 'input[name="plan"][value="team"]'].every((s) => { const e = q(w, s), a = sig(e), was = e.checked; e.checked = !was; const b = sig(e); e.checked = was; return a !== b && (() => { const f = (x) => x.replace(/rgb[a]?\([^)]*\)/g, ''); return f(a) !== f(b); })(); });
        return dims && swo && labels && flip;
      });
      offs.forEach((s) => s.remove());
      return res;
    }],
    ['9 groups: fieldsets have no default border, padding or minimum width; legends are bold and block; choices in a group are at least 8px apart (4px in a column of 44px rows) and never overlap', async () => {
      return W.every((w) => qa(w, 'fieldset').every((f) => {
        const s = S(w, f), lg = f.querySelector('legend'), ls = S(w, lg), cs = [...f.querySelectorAll('.choice')].map((c) => c.getBoundingClientRect());
        const gaps = cs.slice(1).every((r, i) => r.top >= cs[i].bottom + 3.5 || r.left >= cs[i].right + 8);
        return parseFloat(s.borderTopWidth) === 0 && parseFloat(s.paddingTop) === 0 && parseFloat(s.paddingLeft) === 0 && s.minWidth === '0px' && parseInt(ls.fontWeight, 10) >= 600 && ls.display === 'block' && gaps && f.scrollWidth <= f.clientWidth + 1;
      }));
    }],
    ['10 reflow and spacing: at 360px with the root font at 200% (all text must grow with it), and again with the WCAG text-spacing overrides, nothing scrolls sideways, nothing sticks out of the viewport and no label, help, error or button text is clipped', async () => {
      const w = 360, de = F[w].d.documentElement, ok = () => de.scrollWidth <= w && qa(w, 'input, select, textarea, .btn').every((e) => e.getBoundingClientRect().right <= w + 0.5 && e.getBoundingClientRect().left >= -0.5) && !clipped(w, 'label, legend, .help, .btn, .error');
      de.style.fontSize = '200%'; await settle(80); const grew = ['label', '.help', 'legend', '.choice', '#first', '.btn'].every((s) => parseFloat(S(w, q(w, s)).fontSize) >= 28); const big = grew && ok() && qa(w, '.btn').every((b) => b.getBoundingClientRect().height >= 43.5); de.style.fontSize = ''; await settle(40);
      const st = F[w].d.createElement('style'); st.textContent = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }'; F[w].d.head.append(st); await settle(80);
      const sp = ok() && textInputs(w).filter((e) => e.tagName !== 'TEXTAREA').every((e) => e.getBoundingClientRect().height >= 43.5); st.remove(); await settle(40);
      return big && sp;
    }],
    ['11 governance: a layer order statement of at least five layers, 25 to 150 rules, none unlayered, none with !important, no id selectors', async () => {
      const rs = styleRules(1200), st = allRules(1200).filter((x) => x.r instanceof F[1200].win.CSSLayerStatementRule);
      return st.some((x) => x.r.nameList.length >= 5) && rs.length >= 25 && rs.length <= 150 && rs.every((x) => x.layered) && rs.every((x) => !/!important/.test(x.r.cssText)) && rs.every((x) => !/#/.test(x.r.selectorText));
    }],
    ['12 platform: color-scheme includes light and dark on the root; rules for prefers-reduced-motion: reduce and forced-colors: active (the latter targeting form controls) each hold a declaration; no transition: all; forced-color-adjust: none only inside the forced-colors rule', async () => {
      const w = 1200, rs = styleRules(w), cs = S(w, F[w].d.documentElement).colorScheme;
      const has = (re, sel) => rs.some((x) => re.test(x.media) && x.r.style.length > 0 && (!sel || sel.test(x.r.selectorText)));
      const fca = rs.every((x) => x.r.style.getPropertyValue('forced-color-adjust') !== 'none' || /forced-colors/.test(x.media));
      const tall = ['input', 'select', '.btn', 'input.switch'].every((s) => { const t = S(w, q(w, s)); return !(t.transitionProperty === 'all' && parseFloat(t.transitionDuration) > 0); });
      return /light/.test(cs) && /dark/.test(cs) && has(/prefers-reduced-motion:\s*reduce/) && has(/forced-colors:\s*active/, /input|select|textarea|button|\.btn|choice|switch/) && fca && tall;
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

Suggested order (judgment): layer statement and reset → tokens (colours, `--control-h`) → base and focus → layout → labels, required, help and error → inputs, select, textarea → states → custom choice controls → fieldsets → buttons → `rem` check at 200% → media rules.

After the harness reports 12 / 12, do these by hand:

1. **Keyboard only:** Tab through the form; each control shows a ring that is not clipped; Space toggles checkboxes and the switch; arrow keys move the radio group.
2. **Forced colours:** in the DevTools Rendering panel emulate forced colours. Can you see which options are checked? Is the invalid field still marked? Is the disabled button distinguishable?
3. **Zoom to 200% and 400%** (browser zoom) and enlarge the browser's default font size: does everything reflow without sideways scroll?
4. **A screen reader pass** (if you have one): the labels, the groups (legend), the error line announced by `aria-describedby`; this project did not test it.
5. **Check colour blindness:** remove all hue (a greyscale filter) and see whether invalid, required, disabled and checked can still be told apart.
6. **Read your CSS as a reviewer** ([Lesson 63](63_interview_2.md)): `outline: none`, a `px` body font, `transition: all`, `forced-color-adjust: none`, colour literals outside tokens.

## 8. Hints (open one at a time)

<details markdown="1"><summary>Hint 1 — specificity of states</summary>

A base rule such as `input:not([type="checkbox"], [type="radio"])` has the specificity of its most specific argument plus the element, so it beats a state rule like `[aria-invalid="true"]`. Wrap the base selector in `:where()`.
</details>

<details markdown="1"><summary>Hint 2 — required marker</summary>

`.field:has(> [required]) > label::after { content: " (required)" }` marks only required fields. The marker is text, so it does not rely on colour.
</details>

<details markdown="1"><summary>Hint 3 — custom checkbox</summary>

`appearance: none`, a 24px box with a 2px border, `::before` for the check mark (`clip-path`) that scales from 0 to 1 when checked. A switch is the same input with a wider box and a knob that translates. Make sure the checkbox mark rules do not also shape the switch knob.
</details>

<details markdown="1"><summary>Hint 4 — text that grows</summary>

The root font size is what the user's browser setting changes. Set text in `rem` (or `em`), not `px`, and avoid fixed heights on anything that contains text. Use `min-height` for the 44px targets.
</details>

<details markdown="1"><summary>Hint 5 — forced colours</summary>

In forced-colours mode the browser replaces many colours with system colours and drops backgrounds. Keep a border, and draw marks with system colours (`CanvasText`, `Highlight`) inside `@media (forced-colors: active)`.
</details>

## 9. Reference solution (open after you have tried)

<details markdown="1"><summary markdown="span">CSS that passes 12 / 12 (replace the contents of `<style id="form-css">` in the starter)</summary>

```css
@layer reset, tokens, base, layout, components, utilities;

@layer reset {
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; }
  h1, p { margin: 0; }
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  legend { padding: 0; }
  button, input, select, textarea { font: inherit; color: inherit; }
}

@layer tokens {
  :root {
    color-scheme: light dark;
    --bg: #f7f7f5; --field: #ffffff; --ink: #1b1b1b; --muted: #4f4f4f; --border: #6b6b6b; --accent: #0b57b8; --on-accent: #ffffff;
    --danger: #b3261e; --disabled-bg: #e4e4e0; --disabled-ink: #6f6f6f; --readonly-bg: #eef0f2; --focus: #0b57b8;
    --control-h: 44px; --gap: 16px;
  }
}

@layer base {
  body { background: var(--bg); color: var(--ink); font: 1rem/1.5 system-ui, sans-serif; }
  :focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  h1 { font-size: 1.5rem; margin-bottom: 24px; }
}

@layer layout {
  main { max-width: 640px; margin-inline: auto; padding: 24px 16px 48px; }
  form { display: grid; gap: 20px; }
  .row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--gap); }
  @media (max-width: 479px) { .row { grid-template-columns: minmax(0, 1fr); } }
  .field { display: grid; gap: 6px; min-width: 0; }
  .group { display: grid; gap: 4px; }
  .actions { display: flex; flex-wrap: wrap; gap: 12px; }
}

@layer components {
  label { font-weight: 600; }
  .field:has(> [required]) > label::after { content: " (required)"; font-weight: 400; color: var(--muted); }
  :where(input:not([type="checkbox"], [type="radio"]), select, textarea) { width: 100%; min-height: var(--control-h); padding: 8px 12px; background: var(--field); border: 2px solid var(--border); border-radius: 6px; font-size: 1rem; }
  textarea { min-height: 96px; resize: vertical; }
  ::placeholder { color: #666; opacity: 1; }
  .help { color: var(--muted); font-size: 0.9rem; overflow-wrap: anywhere; }
  .error { display: none; color: var(--danger); font-size: 0.9rem; font-weight: 600; }
  .error::before { content: "⚠ "; }
  .field:has([aria-invalid="true"]) > .error { display: block; }
  [aria-invalid="true"] { border-color: var(--danger); border-width: 3px; }
  input:disabled { background: var(--disabled-bg); color: var(--disabled-ink); border-style: dashed; cursor: not-allowed; }
  input[readonly] { background: var(--readonly-bg); border-color: transparent; }
  legend { font-weight: 700; margin-bottom: 4px; display: block; }
  .choice { display: flex; align-items: center; gap: 10px; min-height: var(--control-h); font-weight: 400; cursor: pointer; }
  input[type="checkbox"], input[type="radio"] { appearance: none; flex: none; position: relative; width: 24px; height: 24px; margin: 0; background: var(--field); border: 2px solid var(--border); }
  input[type="checkbox"] { border-radius: 4px; }
  input[type="radio"] { border-radius: 50%; }
  input[type="checkbox"]::before, input[type="radio"]::before { content: ""; position: absolute; inset: 3px; transform: scale(0); }
  input[type="checkbox"]:checked { background: var(--accent); border-color: var(--accent); }
  input[type="checkbox"]:checked::before { background: var(--on-accent); clip-path: polygon(14% 52%, 0 66%, 38% 100%, 100% 22%, 86% 8%, 38% 72%); transform: scale(1); }
  input[type="radio"]:checked { border-color: var(--accent); border-width: 3px; }
  input[type="radio"]:checked::before { background: var(--accent); border-radius: 50%; transform: scale(1); }
  input.switch { width: 44px; border-radius: 12px; }
  input.switch::before { inset: 2px auto 2px 2px; width: 16px; border-radius: 50%; background: var(--border); transform: none; clip-path: none; transition: transform 150ms; }
  input.switch:checked { background: var(--accent); border-color: var(--accent); }
  input.switch:checked::before { background: var(--on-accent); transform: translateX(20px); clip-path: none; }
  .btn { min-height: var(--control-h); min-width: 88px; padding: 8px 20px; border: 2px solid var(--border); border-radius: 6px; background: var(--field); color: var(--ink); font-weight: 600; cursor: pointer; }
  .btn-primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .btn:disabled { background: var(--disabled-bg); color: var(--disabled-ink); border-style: dashed; cursor: not-allowed; }
  label, legend, .help, .error, .btn { overflow-wrap: anywhere; }
}

@layer utilities {
  .skip { position: absolute; left: 8px; top: -100px; z-index: 20; padding: 8px 12px; background: var(--field); color: var(--ink); border-radius: 6px; }
  .skip:focus { top: 8px; }
  @media (prefers-reduced-motion: reduce) { input.switch::before { transition: none; } }
  @media (forced-colors: active) {
    input, select, textarea, .btn { border: 2px solid ButtonText; }
    input:checked, input[aria-invalid="true"] { border-color: Highlight; }
    input[type="checkbox"]:checked::before, input[type="radio"]:checked::before, input.switch::before { background: CanvasText; }
  }
}
```

Design notes: tokens carry every colour; the field base rule is inside `:where()` so state rules win by order of specificity, not by repetition; `--control-h` is a minimum, never a height; text is in `rem`; the switch resets the check mark's `clip-path`; the forced-colours rule restores the checked marks and borders with system colours; `.btn`, `label`, `legend`, `.help` and `.error` break long words so a 70-character address cannot widen the page.
</details>

### 9.1 How the harness was tested

| Test | Result |
|---|---|
| Starter (no CSS) | 0 / 12 |
| Reference | 12 / 12 |
| 83 breakages of the reference | **83 caught**, 0 survivors |

Every mutation changes one thing in the reference and runs through the same harness; the final run had **no survivors**. Groups: layer contract (4), layout (5), required marker (4), sizing and boxes (11), contrast (8), focus and skip link (9), invalid and error (9), disabled and read-only (7), custom controls (7), groups (6), text scaling (6), platform (7). The failing check numbers match the intent (for example a `px` body font fails 10, a missing check mark fails 8, `focus-visible` at 1px fails 5, removing the forced-colours rule's controls fails 12).

**Equivalent mutations I removed** (explanations, not defects): (a) `repeat(2, 1fr)` instead of `minmax(0, 1fr)` in the name row, because the field already has `min-width: 0`; (b) a smaller textarea `min-height` alone, because `rows="4"` already makes it 116px (a fixed `height` is the real defect and is caught); (c) a smaller button `min-width` alone, because the labels are wider than 88px (a narrower padding is caught); (d) a lighter button text colour that still measured above 4.5:1 (a lighter one is caught); (e) removing only the radio's thicker border or only its dot, because each leaves one non-colour cue; (f) removing only the `overflow-wrap` on the group rule, because `.help` already carried its own; (g) a read-only edit that changed nothing, my mistake. **Not measured:** wrong implementations that are correct in Chrome and wrong elsewhere, and everything that needs a person or a screen reader.

## 10. What the checks do not cover

- Whether a screen reader announces the labels, groups and errors correctly (the markup was given and not tested).
- Real forced-colours themes and high-contrast modes (section 5.1 is one emulation in one engine).
- Dark mode: `color-scheme` is checked, but no dark palette is built or measured (that is Capstone P6).
- Validation, error timing, and any script; `:user-invalid` was not used.
- Touch, voice control, and the claim that 16px text prevents zoom on focus.
- Other engines (the `:has()`, `:where()` and `appearance` behaviour was measured in Chrome 153 only).
- Visual quality.

## 11. Self-assessment rubric (judgment; you score yourself)

| Area | 0 | 1 | 2 |
|---|---|---|---|
| Harness | under 8 / 12 | 8–11 / 12 | 12 / 12 |
| Manual checks of section 7 | none done | some done | all six done and written down |
| States | colour only | colour plus a second cue | each state has a non-colour cue and a measured contrast |
| Custom controls | native only | custom and working | custom, working and visible in forced colours |
| Text scaling | `px` everywhere | `rem` for text | `rem` for text, no fixed heights, tested at 200% |
| Focus | browser default | custom ring | custom ring, 3:1, tested on every control |
| Explanation | cannot say why | says what | says why, the cost and what would change the design |

Scoring: under 7 points, repeat the weak areas ([Lessons 39, 40, 45, 46](40_form_controls.md)); 7–10, polish; 11–14, move on to P6. This project is **not marked complete** until you confirm.

## 12. Extensions (optional)

1. Add a dark palette with `prefers-color-scheme: dark` and prove every contrast pair again with the harness' `ratio` function.
2. Add `:user-invalid` styling and compare it with `aria-invalid` (what changes before the user has interacted?).
3. Add a "show password" toggle and a character counter; keep the checks green.
4. Add a `Select` built from `appearance: base-select` where supported (check support first; do not assume).
5. Add `scroll-margin` so an error summary link lands below a sticky header (Lesson 63).

## 13. Explaining it in an interview

Prepare a two-minute answer: the constraint ("a form that must work for keyboard, zoom, forced colours and large text"), the mechanism (tokens with measured contrast, `:where()` for base rules, custom controls with a non-colour checked cue, `rem` text and `min-height` targets), the cost (custom controls need their own forced-colours rule), the check ("removing the forced-colours rule made checked and unchecked checkboxes identical: 184 pixels each") and what you did not test (screen readers, other engines, real devices).

## 14. Reflection questions

1. Which of the 12 checks could you have satisfied with a wrong implementation?
2. Why did the first reference's invalid border stay at 2px?
3. What does the `px` body font do to a user who set a larger default font size?
4. Why must the checked state differ in more than colour? What would a user with forced colours see?
5. What would you add to the harness?

## 15. Key takeaways

- A base rule with `:not()` carries the specificity of its argument; put base rules in `:where()` so state rules win.
- Mark required fields with text, errors with an icon, checked states with a shape or border: never colour alone.
- Boundaries of controls need 3:1, text 4.5:1; measure them from computed colours.
- A focus ring needs 2px, 3:1 contrast and a small offset on every kind of control.
- Text must be in `rem` to follow the user's font size; use `min-height`, not `height`, for targets.
- Custom checkboxes and switches need a forced-colours rule; without it the check mark can vanish (measured: 184 against 184 pixels).
- Long unbroken strings need `overflow-wrap: anywhere`; a hyphen is a break opportunity, an underscore is not.
- A passing harness is evidence, not proof; test with a screen reader and real devices.

## 16. References

- In this course: [Lesson 39](39_generated_content_and_states.md), [Lesson 40](40_form_controls.md), [Lesson 45](45_a11y_visual.md), [Lesson 46](46_a11y_structure_audits.md), [Lesson 59](59_tables_and_forms.md), [Lesson 63](63_interview_2.md), [Capstone P2](P2_component_library.md), [Capstone P4](P4_admin_interface.md), [Review R08](R08_review_patterns.md).
- WCAG (starting points, not opened this session): Success Criteria 1.4.3 Contrast, 1.4.4 Resize Text, 1.4.10 Reflow, 1.4.11 Non-text Contrast, 1.4.12 Text Spacing, 2.4.7 Focus Visible, 2.5.8 Target Size.
- MDN (starting points, not opened this session): [`:where()`](https://developer.mozilla.org/en-US/docs/Web/CSS/:where), [`appearance`](https://developer.mozilla.org/en-US/docs/Web/CSS/appearance), [`forced-colors`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors), [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme), [`:has()`](https://developer.mozilla.org/en-US/docs/Web/CSS/:has), [`overflow-wrap`](https://developer.mozilla.org/en-US/docs/Web/CSS/overflow-wrap).

---

*Say `next` for Capstone P6 — Light/dark design system (see the roadmap).*
