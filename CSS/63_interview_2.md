---
layout: default
title: "Lesson 63 — Interview Challenges II: Debugging, Code Review, Performance, A11y"
---
# Lesson 63 — Interview Challenges II: Debugging, Code Review, Performance, A11y

> Module 25 — Problem solving and interview preparation · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 62](62_interview_1.md) · Next: Lesson 64 — Senior Interviews: CSS Architecture and System Design *(say `next`)*

**Prerequisites:** [Review R07](R07_review_internals.md) (required). Relevant: [Lesson 45](45_a11y_visual.md) and [Lesson 46](46_a11y_structure_audits.md) (accessibility), [Lesson 48](48_layout_paint_composite.md) (layout, paint, composite), [Lesson 50](50_loading_performance.md) and [Lesson 51](51_rendering_performance.md) (performance), [Lesson 52](52_debugging_methodology.md) (debugging loop), [Lesson 62](62_interview_1.md) (the answering routine).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-27. **In the page:** the playground in section 7 passes 15/15 (three consecutive runs) and was mutation-tested with 69 deliberate breakages in two rounds: 66 fail at least one check and 3 survived because I had chosen edits that did not change behaviour (section 7.2). Several probes run **outside the page** with Playwright and a pixel read (section 4.17). **Reported:** `interpolate-size` support (caniuse and Chrome documentation, retrieved 2026-11-27) and WCAG 2.2 criteria 2.4.11 and 2.5.8 (W3C pages, retrieved 2026-11-27). **Not measured:** other engines, assistive technology, a real device, what any company asks, and Core Web Vitals on a real page.
>
> **What went wrong, kept in view.** (1) My first "unknown selector" test used an id rule on the same link, so the dropped rule changed nothing and the check proved nothing; the final test uses a bare link with its default colour. (2) I expected `focus()` on a far-away button to leave it under a 60px sticky header; Chrome scrolls it to the middle of the viewport (139px), so the bug appears with anchors and `scrollIntoView({ block: 'start' })` (0px), not with `focus()` (and not with a button already on screen: Lesson 46 measured that case). (3) I expected `content-visibility: auto` to skip off-screen sections; with no `contain-intrinsic-size` it skipped none (all 200 sections rendered). (4) My first `content-visibility` numbers also showed sections growing from 56px to 88px: layout containment stops the paragraphs' margins collapsing through the section. (5) Three of my first-round mutations were equivalent edits (a `display: block` on a div, a specificity bump on a rule that already loses, `direction: ltr` on the child of a right-to-left box); they survived, were disclosed, and were replaced by three edits that do change behaviour. (6) The layout-thrash check is a timing check and the only one in the playground; its margin is a factor of ten against a measured factor of about forty.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L46)* The course said "hidden" is five questions. Name them, and say which of `display: none`, `visibility: hidden` and `opacity: 0` leaves a button focusable.
2. *(L51)* What does `contain: size` do to a box with no `contain-intrinsic-size`?
3. *(L52)* Which wins, a layered `!important` declaration or an unlayered one? And which of two layers?
4. *(L45)* What contrast ratio does WCAG AA ask of normal-size text?
5. *(L48)* Name two things that force a synchronous layout from script.
6. *(R08)* Which `overflow` values on a wrapper stop `position: sticky` from working, and which does not?

(Answers: 1. space, paint, focus, findable, in the accessibility tree; only `opacity: 0` leaves the button focusable · 2. it collapses the box's content size to zero · 3. the layered `!important` wins over the unlayered one, and among layers the earlier layer wins for important declarations (the order reverses) · 4. 4.5:1 · 5. reading `offsetWidth`, `offsetHeight`, `getBoundingClientRect()` or `getComputedStyle()` values that depend on layout after a style write · 6. `hidden` and `auto` (and `scroll`) make the wrapper the scroll container; `clip` does not, as the measurement in R08 and in check D3 below shows)

---

## 1. Learning objectives

By the end you can:

- Run a debugging scenario aloud: restate the symptom, predict, name the mechanism, find the offending rule with the cheapest probe, fix it, and say what you did not test.
- Review a CSS snippet and write a review comment with the defect, its measured cost and the smallest fix, for fifteen recurring patterns.
- Explain four performance traps (`transition: all`, `will-change` and containment side effects, `content-visibility` without a placeholder, layout thrash) with a number each.
- Explain four accessibility traps (an outline removed, an indicator that vanishes in forced colours, focus under a sticky header, targets under 24px) with a number or a pixel result each.
- Say what a measurement does not prove.

---

## 2. Context and motivation

The second half of a CSS interview is rarely "what does this property do". It is a broken page ("the page scrolls sideways", "the header does not stick", "the accordion jumps open"), a pull-request snippet ("what would you say about this?") and a question that mixes performance with accessibility ("this animation is janky and keyboard users cannot see where they are"). These are the same skills as Lesson 52, under time pressure and with someone watching.

This lesson gives fifteen playground scenarios and a set of outside-the-page probes. Every claim about what Chrome does is read from Chrome 153 here; interview scoring, other engines and assistive technology are not.

---

## 3. Conceptual explanation (mental model)

```
 DEBUG scenario      "it does not work"          → what did the browser decide?  (matched rules · computed value · rectangle)
 REVIEW snippet      "what would you say?"       → what is the cost?             (a number, a side effect, a user it excludes)
 PERFORMANCE         "it feels slow"             → which stage?                  (style · layout · paint · composite · loading)
 ACCESSIBILITY       "who cannot use it?"        → which question of the five?   (space · paint · focus · findable · tree)

 every answer:  predict → mechanism → one probe → smallest fix → what I did not test
```

Three ideas carry most of the lesson:

1. **A silent failure has a rule.** Invalid declarations, invalid-at-computed-value-time `var()`, a media query declared before its base rule, a sticky element with the wrong ancestor: nothing throws, so you ask the browser what it decided.
2. **A "harmless" property has side effects.** `will-change: transform`, `contain: layout` and `content-visibility: auto` create stacking contexts or containing blocks, stop margin collapsing or skip rendering.
3. **Accessibility is measurable more often than people think.** A pixel read, a rectangle and a focus test settle most of what an interviewer asks.

---

## 4. Technical explanation

### 4.1 The routine for a debugging question (Engineering judgment, built on Lessons 52 and 62)

1. **Restate** the symptom and ask what was expected.
2. **Predict** the likeliest mechanism out loud.
3. **Probe** with the cheapest tool: computed style, matched rules, `getBoundingClientRect()`, `scrollWidth`, `getAnimations()`, `elementFromPoint()`.
4. **Bisect** if two hypotheses remain (delete half the rules, Lesson 52).
5. **Fix** with the smallest change and say what else it could break.
6. **Say what you did not test:** other engines, assistive technology, a real device, real data.

For a *review* question, replace step 3 with a cost: "this changes five properties", "this traps a z-index", "this is 16px wide, the minimum is 24".

### 4.2 D1 — Invalid declarations and selector lists (check D1)

*"The width does not apply, the colour does not apply, the link is not red."*

| Case | Result |
|---|---|
| `width: 200px; width: 10 px` | **200px**: the invalid declaration is dropped, the earlier one survives |
| `color: red; colr: blue` | **red**: the unknown property is ignored |
| `a, :unknown-thing { color: red }`, no other rule | link stays **rgb(0, 0, 238)**: one unknown selector drops the whole rule |
| `:is(#m, :unknown-thing) { color: green }` | **green**: `:is()` forgives the unknown selector |

Model answer: parse errors drop one declaration, or, in a plain selector list, the whole rule; `:is()` and `:where()` use a forgiving list. The probe is the Styles pane (struck-through, warning icon) or `CSS.supports('width', '10 px')`, which returned `false` here (and `true` for `10px`). Follow-up: a feature query (`@supports`) protects a rule from this; `@supports selector(:x)` tests a selector.

### 4.3 D2 — "The page scrolls sideways" (check D2)

An 800px-wide frame with a vertical scrollbar and a `width: 100vw` element:

| Case | Scrollbar | Horizontal overflow | Offender found by scanning `right > clientWidth` |
|---|---|---|---|
| `width: 100vw` | 15px | **15px** (the scrollbar's width) | `w` |
| `width: 100%` | 15px | **0** | none |

Model answer: `100vw` includes the vertical scrollbar, so the element is exactly one scrollbar wider than the space available; scan for elements whose right edge exceeds `documentElement.clientWidth`. Fix: `width: 100%` (or none: a block fills its parent). Trade-off: `overflow-x: hidden` on `body` hides the symptom but can break `position: sticky` (check D3) and hides real overflow. Not measured: overlay scrollbars, where the scrollbar is 0px and the bug does not show; macOS and mobile browsers often use them (judgment).

### 4.4 D3 — "The header does not stick" (check D3)

A 40px sticky header inside a wrapper, after scrolling the window by 200:

| Case | Header's top |
|---|---|
| `position: sticky; top: 0` | **0** |
| `position: sticky` (no `top`) | **−200** (scrolled away) |
| ancestor with `overflow: hidden` | **−200** |
| ancestor with `overflow: clip` | **0** |
| ancestor with `overflow: auto` | **−200** |

Model answer: sticky needs an inset (`top`), and sticks within the nearest scrolling ancestor; `hidden` and `auto` make the wrapper a scroll container that does not scroll, so nothing sticks; `clip` clips without creating a scroll container. This agrees with the R08 measurement. Fix: remove the `overflow`, or use `overflow: clip`.

### 4.5 D4 — "The accordion jumps open" (check D4)

A `height: 0` panel with `transition: height .4s` that gets `height: auto`:

| Case | Animations 150 ms in | Height then | Height at the end |
|---|---|---|---|
| target `auto` | **0** | 60px (jumped) | 60px |
| target `auto` with `interpolate-size: allow-keywords` | **1** | 22.5px | 60px |
| target `60px` | **1** | 22.5px | 60px |

Model answer: `auto` is not interpolable by default, so the browser sets the end value at once. Fixes: animate to a known length, or opt in with `interpolate-size: allow-keywords` (inheritable, so it is usually set on `:root`; Chrome's own guidance). Support (Reported, caniuse and Chrome documentation, retrieved 2026-11-27): Chrome and Edge 129, Samsung Internet 28 and Opera 115; Firefox through 155 and Safari through 27 (technology preview) are listed as not supported, so it is a progressive enhancement. Alternatives: grid-row `0fr` to `1fr` (not measured here) or `<details>` (Lesson 60).

### 4.6 D5 — `var()` and units (check D5)

| Declaration | Width of a block in an 800px page |
|---|---|
| `--x: 10; width: var(--x)px` | **800** (invalid at computed-value time: acts as `unset`) |
| `--x: 10; width: calc(var(--x) * 1px)` | **10** |
| `width: 50px; --y: 10; width: var(--y)px` | **800**, not 50: the earlier valid declaration does not come back |

Model answer: `var(--x)px` becomes the tokens `10` and `px` with no unit join, so the declaration is invalid *after* the cascade has chosen it; unlike a parse error, there is no fallback to the previous declaration. Fix: store the unit (`--x: 10px`) or multiply (`calc(var(--x) * 1px)`).

### 4.7 C1 — `transition: all` (check C1)

A box whose class change alters width, height, margin-left, color and background-color:

| `transition` | Properties that started a transition |
|---|---|
| `all .3s` | **background-color, color, height, margin-left, width** (five) |
| `color .3s, background-color .3s` | **background-color, color** |
| `opacity .3s` (nothing named changed) | **none** |

Review comment: `all` animates every property that changes, including layout properties (`width`, `height`, `margin-left`); a later edit that changes another property will animate it too. List the properties. Not measured here: how much each costs on a real page (Lesson 51 covers measuring).

### 4.8 C2 — Media query order (check C2)

| Rule order | Frame 800px wide | Frame 400px wide |
|---|---|---|
| base first, then `@media (min-width: 600px)` | **300** | 100 |
| `@media (min-width: 600px)` first, then base | **100** | 100 |

Review comment: a media query adds no specificity, so a base rule written after it overrides it. Write the base rule first and the `min-width` queries after (mobile first), or put them in layers (Lesson 33).

### 4.9 C3 — Physical versus logical properties (check C3)

A 100px box in a 400px `dir="rtl"` container:

| Declaration | Left edge (x) |
|---|---|
| none | **300** (it sits at the right) |
| `margin-left: 20px` | **300** (the margin is on the wrong side to matter) |
| `margin-inline-start: 20px` | **280** |
| `margin-right: 20px` | **280** |

Review comment: `margin-left` encodes a direction; `margin-inline-start` follows the writing mode (Lesson 43). Counter-argument: sometimes you really mean left (a map, a code gutter); say which.

### 4.10 C4 — "It is just `will-change`" (check C4)

Fixed child inside a positioned card, and a `z-index: 999` child inside a card that overlaps a `z-index: 1` header:

| Declaration on the card | Fixed child at | `z-index: 999` child vs header |
|---|---|---|
| none | (10, 10) | child (**d**) |
| `will-change: transform` | **(110, 110)** | **header (h)** |
| `will-change: opacity` | (10, 10) | not measured |
| `will-change: top` | (10, 10) | not measured |
| `will-change: z-index` (static card) | not measured | child (**d**) |
| `contain: layout` | **(110, 110)** | **header (h)** |
| `contain: paint` | not measured | **header (h)** |
| `content-visibility: auto` | not measured | **header (h)** |

Review comment: `will-change: transform` on every card makes each a stacking context and a containing block for fixed descendants, and the browser may keep a layer for each. The hint is not free (Lesson 48; layer memory not measured here). Add it on the element for the duration of the animation, not in the base rule.

### 4.11 C5 — "We hid the modal with `opacity: 0`" (check C5)

A 100×100 modal over a page element; `focus()` called on the button inside, then `elementFromPoint(10, 10)`:

| Hiding | Focused element | Hit element |
|---|---|---|
| `opacity: 0` | **b** (the button) | **b** (it catches clicks) |
| `visibility: hidden` | none | page underneath |
| `display: none` | none | page underneath |
| `opacity: 0; pointer-events: none` | **b** | page underneath |
| `opacity: 0` with `inert` | none | page underneath |

Review comment: an invisible modal that is still focusable and clickable is a keyboard trap and a ghost click target. Use `visibility: hidden` (transitions with a delay), `display: none`/`[hidden]` or `inert`. This matches the hiding matrix of Lesson 46.

### 4.12 C6 — `outline: none` (check C6)

After `focus()` on a button (Chrome treated it as keyboard-like focus: `:focus-visible` matched):

| CSS | `outline-style` |
|---|---|
| none | **auto** |
| `button:focus { outline: none }` | **none** |
| `button:focus:not(:focus-visible) { outline: none }` | **auto** |
| `button:focus-visible { outline: 2px solid red }` | **solid** |

Review comment: removing the outline on `:focus` removes the indicator for keyboard users; restyle it on `:focus-visible` instead of removing it.

### 4.13 P1 — `content-visibility` needs a placeholder (check P1)

200 sections of two paragraphs in a 600×400 frame (the browser window was 1200×800):

| Rule | Section height | Sections skipped | Document height |
|---|---|---|---|
| none | **56** (paragraph margins collapse through the section) | 0 | 14,416 |
| `display: flow-root` | **88** | 0 | 17,600 |
| `content-visibility: auto` | **88**, all rendered | **0** | 17,600 |
| plus `contain-intrinsic-size: 1px` | 88 | **0** | — |
| plus `10px` | — | **40** | — |
| plus `50px` | — | **168** | — |
| plus `100px` | 100 for the skipped | **181** | about 19,800 (19,772 and 19,808 in two runs) |

Findings: (1) layout containment (part of `content-visibility: auto`) stops margins collapsing through the box, so 56 becomes 88; check it when you add the property to an existing page. (2) Without a placeholder size nothing was skipped here. The number skipped grows with the placeholder (0, 40, 168, 181 for 1, 10, 50 and 100px). **Engineering inference, supported by that monotone result but not isolated by a separate experiment:** a skipped box with a tiny size lets every later section sit close to the viewport, so the browser judges them all relevant and renders them. Lesson 51's measured cost (about 61 ms against 492 ms for 4,000 cards) is the reason to use it, with `contain-intrinsic-size: auto <estimate>`. Reported: `content-visibility` is Baseline newly available (Lesson 51).

### 4.14 P2 — Layout thrash (check P2)

1,000 boxes, one loop that reads `offsetWidth` and writes `style.width` per element, against one loop that reads all then writes all (median of three runs):

| Pattern | Time in this run |
|---|---|
| read, write, read, write | **243.9 ms** |
| all reads, then all writes | **5.9 ms** |

About forty times slower here; the playground only asserts a factor of ten, because timing varies by machine. An earlier probe with 2,000 boxes gave about 1,200 ms against 8 ms. Review comment: reading layout after a write forces a layout per iteration; batch reads before writes (or use `requestAnimationFrame`, a `ResizeObserver`, or CSS). **Timing check, machine-dependent; not a stable number.**

### 4.15 A1 — Focus and anchors under a sticky header (check A1)

A 60px sticky header, a button 1,500px down, a 300px-high frame:

| How the button is brought into view | Button's top |
|---|---|
| `focus()` | **139** (centred; clear of the header) |
| `scrollIntoView({ block: 'start' })` | **0**, under the header |
| following `#b` | **0**, under the header |
| the same with `html { scroll-padding-top: 60px }` | **60** |
| `#b { scroll-margin-top: 60px }` | **60** |

Model answer: scrolling to the start edge ignores the header unless the scroll container declares `scroll-padding-top` or the target `scroll-margin-top`. WCAG 2.2 criterion 2.4.11, Focus Not Obscured (Minimum), Level AA, asks that a focused component is not entirely hidden by author-created content (Reported, W3C, retrieved 2026-11-27). Lesson 46 measured the other case, a target already on screen but 14px under the header, where `focus()` scrolls nothing and the header still covers it; `scroll-padding-top` fixed that too.

### 4.16 A2 — Target size (check A2)

| Button | Size | At least 24×24? |
|---|---|---|
| bare, 12px font, no padding | **6×14** | no |
| `width: 16px; height: 16px` | **16×16** | no |
| `min-width: 24px; min-height: 24px` | **24×24** | yes |
| content-box, 16px plus `padding: 4px` | **24×24** | yes |

WCAG 2.2 criterion 2.5.8, Target Size (Minimum), Level AA: pointer targets are at least 24 by 24 CSS pixels, with exceptions (Reported, W3C, retrieved 2026-11-27: the pages list five, and show spacing and equivalent controls among them). This measures the box, not the exceptions, so a passing size is evidence, not a conformance verdict. Padding enlarges the clickable area without changing the icon (Smashing Magazine's example, Reported).

### 4.17 Outside the page: forced colours, clipped outlines, reduced motion (script `x3.py`, Playwright with Chrome 153 and a screenshot pixel count)

Run once per condition; the keyboard moves focus with `Tab`.

| Probe | Result |
|---|---|
| Focus ring made with `outline: none; box-shadow: 0 0 0 3px #c00`, normal | `box-shadow` is `rgb(204, 0, 0) 0px 0px 0px 3px` |
| the same with `forced_colors='active'` | computed `box-shadow` is **`none`** and the outline is `none`: no indicator at all; the red pixels inside the wrapper drop from 324 to **0** (the system colours replace the author's red) |
| a real `outline: 3px solid #c00` with forced colours | still **`solid`, 3px** |
| button at the corner of a wrapper with `overflow: hidden`: red pixels in the 6px strip above the wrapper (the left strip is off-screen and not counted) | **0**; with `overflow: visible` **231**; red pixels inside the wrapper 324 in both |
| wrapper with `padding: 4px` and a box 8px larger in each direction | red pixels inside the wrapper **666** (the whole ring) against 324 |
| `outline-offset: -3px` on the button | inside **594**, strip above 0 |
| `overflow: clip; overflow-clip-margin: 4px` | strip above **231** (ring restored) |
| a transform transition with default settings, 300 ms in | `translateX` about **96 to 103px** of 200 across two runs (timing), one animation |
| the same with `reduced_motion='reduce'` and the transition inside `@media (prefers-reduced-motion: no-preference)` | at once **200px**, zero animations |

Review comments: a focus ring made of `box-shadow` disappears in forced-colours mode; use `outline`. An ancestor with `overflow: hidden` clips an outline that hangs outside the button; leave room (padding), draw it inside (`outline-offset` negative) or use `overflow: clip` with `overflow-clip-margin`. Honouring reduced motion by wrapping motion in `prefers-reduced-motion: no-preference` worked in this emulation. Not measured: a real screen reader, a real forced-colours theme (emulation only), a real device, and whether a user perceives the indicator as sufficient.

```python
# x3.py - outside-the-page probes (Playwright + Chrome, Pillow for pixels)
import io
from PIL import Image
from playwright.sync_api import sync_playwright

HTML = '''<!doctype html><meta charset=utf-8><style>
body{margin:0;font:16px Arial;background:#fff}
button{border:0;background:#eee;padding:8px 16px;margin:20px}
#ring:focus-visible{outline:none;box-shadow:0 0 0 3px #c00}
#out:focus-visible{outline:3px solid #c00}
#wrap{overflow:hidden;width:120px;height:60px;display:block}
#wrap button{margin:0}
#clip:focus-visible{outline:3px solid #c00}
@media (prefers-reduced-motion: no-preference){#anim{transition:transform 1s}}
#anim{transform:none} #anim.go{transform:translateX(200px)}
</style><style>@@EXTRA@@</style>
<button id=ring>ring</button><button id=out>outline</button>
<div id=wrap><button id=clip>clipped</button></div>
<div id=anim style="width:20px;height:20px;background:#000"></div>'''

def run(extra='', **media):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'],
                              ignore_default_args=['--hide-scrollbars'])
        pg = b.new_context(viewport={'width': 500, 'height': 300}).new_page()
        pg.emulate_media(**media); pg.set_content(HTML.replace('@@EXTRA@@', extra))
        res = {}
        for i in ['ring', 'out', 'clip']:
            pg.keyboard.press('Tab')
            res[i] = pg.evaluate("(i)=>{const e=document.getElementById(i),c=getComputedStyle(e);"
                                 "return [document.activeElement.id,e.matches(':focus-visible'),c.outlineStyle,c.outlineWidth,c.boxShadow]}", i)
        wx, wy, ww, wh = pg.evaluate("(()=>{const r=document.getElementById('wrap').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()")
        im = Image.open(io.BytesIO(pg.screenshot())).convert('RGB')
        def red(x0, y0, x1, y1):
            n = 0
            for x in range(max(0, int(x0)), min(im.width, int(x1))):
                for y in range(max(0, int(y0)), min(im.height, int(y1))):
                    r, g, bl = im.getpixel((x, y))
                    if r > 180 and g < 40 and bl < 40: n += 1
            return n
        res['red_in_wrap'] = red(wx, wy, wx + ww, wy + wh)
        res['red_above_wrap'] = red(wx, wy - 6, wx + ww, wy)      # the strip above the wrapper; the left strip is off-screen (x < 0)
        pg.evaluate("document.getElementById('anim').classList.add('go')"); pg.wait_for_timeout(300)
        res['anim'] = pg.evaluate("[getComputedStyle(document.getElementById('anim')).transform, document.getElementById('anim').getAnimations().length]")
        b.close(); return res

print('normal  ', run())
print('forced  ', run(forced_colors='active'))
print('reduced ', run(reduced_motion='reduce'))
for n, css in [('visible', '#wrap{overflow:visible}'), ('padding', '#wrap{padding:4px;width:128px;height:68px}'),
               ('offset-inside', '#clip:focus-visible{outline-offset:-3px}'),
               ('clip-margin', '#wrap{overflow:clip;overflow-clip-margin:4px}')]:
    r = run(css); print(n.ljust(14), r['red_in_wrap'], r['red_above_wrap'])
```

### 4.18 What this lesson cannot tell you

- Whether a company's interviewers care about these fifteen; they are chosen because each shows a mechanism.
- Other engines. Every number is Chrome 153; only the `interpolate-size` row carries support data.
- Real performance: the thrash timing is a ratio on one machine; no Core Web Vitals, no real page.
- Assistive technology: no screen reader, magnifier or voice control was used.
- Whether the fixes are enough for conformance; WCAG exceptions and context decide that.

### 4.19 Source classification

| Claim | Class | Basis |
|---|---|---|
| Invalid declarations and forgiving lists | Standard (CSS Syntax, Selectors 4), measured | Check D1 |
| `100vw` and the scrollbar | Standard (CSS Values), measured | Check D2 |
| Sticky behaviour with `overflow` | Standard (CSS Positioned Layout), measured | Check D3 |
| `auto` height not animating; `interpolate-size` | Standard (CSS Values 5 / Transitions), measured; support **Reported** (caniuse, Chrome docs) | Check D4, section 4.5 |
| `var()` invalid at computed-value time | Standard (CSS Variables), measured | Check D5 |
| `transition: all` property set | Standard (CSS Transitions), measured | Check C1 |
| Media query order | Standard (Cascade), measured | Check C2 |
| Logical properties in RTL | Standard (CSS Logical), measured | Check C3 |
| `will-change`, `contain` side effects | Standard (CSS Will Change, Containment), measured | Check C4 |
| Hiding methods and focus | Standard / implementation (Chrome 153), measured | Check C5 |
| `outline: none` and `:focus-visible` | Standard (Selectors 4) / Chrome 153, measured | Check C6 |
| `content-visibility` and placeholder size | Standard (CSS Containment 2) / Chrome 153, measured; reason for no skipping **Engineering inference** | Check P1 |
| Layout thrash ratio | Implementation behaviour, measured as a timing; machine-dependent | Check P2 |
| Scroll padding and focus under sticky UI | Standard (CSS Scroll Snap / Overflow), measured; WCAG 2.4.11 **Reported** | Check A1 |
| Target size | WCAG 2.5.8 **Reported**; box sizes measured | Check A2 |
| Forced colours, clipped outlines, reduced motion | Standard / Chrome 153, measured **outside the page** (emulation, pixel count) | Section 4.17 |
| The debugging and review routines | **Engineering judgment** | Section 4.1 |
| Other engines, real devices, assistive technology, interview content | **Not measured** | Section 4.18 |

---

## 5. Syntax and examples

A review comment that works:

```
Where:   .toolbar button  (components.css:42)
Problem: transition: all .3s
Cost:    a class change that touches width and margin-left animates both (measured: five properties)
Fix:     transition: color .3s, background-color .3s;
Test:    el.getAnimations().map(a => a.transitionProperty)
```

Probes worth keeping in the console:

```js
const e = document.documentElement;
[...document.body.querySelectorAll('*')]
  .filter((x) => x.getBoundingClientRect().right > e.clientWidth)   // who makes it scroll sideways
  .map((x) => x.tagName + '.' + x.className);
el.getAnimations().map((a) => a.transitionProperty);               // what started to transition
document.elementFromPoint(10, 10);                                  // who gets the click
getComputedStyle(el).outlineStyle;                                  // is there an indicator
CSS.supports('width', '10 px');                                     // false: why the rule was dropped
```

---

## 6. Step-by-step behaviour: "the page scrolls sideways on desktop only"

1. Restate: a horizontal scrollbar appears on desktop and not on a phone.
2. Predict: something is a scrollbar wider than its container, and the phone uses overlay scrollbars (check D2).
3. Probe: `document.documentElement.scrollWidth - document.documentElement.clientWidth`; it equals the scrollbar width.
4. Find: run the right-edge scan; it names the element with `width: 100vw`.
5. Fix: `width: 100%` (or remove the width).
6. Say what could still break it: `overflow-x: hidden` on `body` would hide the symptom and may stop sticky headers working (check D3), so it is a workaround, not a fix.
7. Say what you did not test: an overlay-scrollbar browser, which would not show the bug.

---

## 7. Visual demonstration: the playground

### 7.1 Playground

Save as `play.html` and open it in Chrome. Each check builds its scenario in an iframe, measures it and compares with the answers in section 4. The page ends with `15 / 15` in Chrome 153 with classic scrollbars. Check D2 needs a scrollbar that takes space: on macOS with overlay scrollbars it fails, which is the expected difference (System Settings → Appearance → Show scroll bars: Always). The timing check (P2) can fail on a very slow or heavily loaded machine; it only asks for a factor of ten.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L63 Interview challenges II playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: debugging scenarios, code-review snippets, performance and accessibility problems. Each check states the answer an interviewer expects and measures it in this browser.</p>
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
    const num = (s) => parseFloat(s);
    // ---- D1 invalid declarations and selector lists ----
    {
      const f = await fr('<p id=a>a</p><p id=b>b</p><a id=l href=#>l</a><a id=m href=#>m</a>',
        '#a{width:200px;width:10 px} #b{color:red;colr:blue} a,:unknown-thing{color:red} :is(#m,:unknown-thing){color:green}');
      const r = [f.cs('#a', 'width'), f.cs('#b', 'color'), f.cs('#l', 'color'), f.cs('#m', 'color')];
      check('D1 an invalid declaration is dropped and the earlier one survives (width 10 px leaves 200px); an unknown property is ignored; one unknown selector in a plain list drops the whole rule (the link keeps its default blue) but :is() forgives it (green)',
        eq(r, ['200px', 'rgb(255, 0, 0)', 'rgb(0, 0, 238)', 'rgb(0, 128, 0)']), r);
      f.done();
    }
    // ---- D2 horizontal scroll from 100vw ----
    {
      const mk = async (w) => {
        const f = await fr('<div style="height:2000px">x</div><div id=w style="width:' + w + ';height:10px;background:red"></div>', 'body{margin:0}', 800, 400);
        const e = f.d.documentElement; const bar = f.w.innerWidth - e.clientWidth;
        const off = [...f.d.body.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > e.clientWidth).map((x) => x.id || x.tagName.toLowerCase());
        const o = { bar, over: e.scrollWidth - e.clientWidth, off }; f.done(); return o;
      };
      const vw = await mk('100vw'), pct = await mk('100%');
      check('D2 width: 100vw on a page with a vertical scrollbar overflows by exactly the scrollbar width and a right-edge scan names the offender (w); width: 100% does not overflow',
        vw.bar > 0 && vw.over === vw.bar && eq(vw.off, ['w']) && pct.over === 0 && pct.off.length === 0, { vw, pct });
    }
    // ---- D3 sticky ----
    {
      const mk = async (css, par = '') => {
        const f = await fr('<div id=sp style="' + par + '"><div id=hd>h</div><div style="height:1000px">b</div></div><div style="height:1500px"></div>', 'body{margin:0} #hd{height:40px;background:#cde} ' + css, 400, 300);
        f.w.scrollTo(0, 200); await frames(2); const y = f.r('#hd').y; f.done(); return y;
      };
      const r = [await mk('#hd{position:sticky;top:0}'), await mk('#hd{position:sticky}'), await mk('#hd{position:sticky;top:0}', 'overflow:hidden'), await mk('#hd{position:sticky;top:0}', 'overflow:clip'), await mk('#hd{position:sticky;top:0}', 'overflow:auto')];
      check('D3 sticky with top: 0 stays at 0 after scrolling 200; without a top offset it scrolls away (-200); an ancestor with overflow hidden or auto becomes its scroll container and the header scrolls away (-200, -200); overflow: clip does not (0)',
        eq(r, [0, -200, -200, 0, -200]), r);
    }
    // ---- D4 transition to height auto ----
    {
      const run = async (css) => {
        const f = await fr('<div id=b>content<br>content<br>content</div>', '#b{overflow:hidden;transition:height .4s linear;height:0} #b.o{height:auto} ' + css);
        const b = f.$('#b'); b.offsetHeight; b.classList.add('o'); await sleep(150);
        const mid = num(f.cs('#b', 'height')), n = b.getAnimations().length; await sleep(450); const end = num(f.cs('#b', 'height')); f.done(); return { mid, n, end };
      };
      const auto = await run(''), interp = await run('#b{interpolate-size:allow-keywords}'), px = await run('#b{height:0} #b.o{height:60px}');
      check('D4 a height transition to auto does not run (no animation, 60px at once); with interpolate-size: allow-keywords, or with a pixel target, it animates (an in-between height, one animation) and ends at 60',
        auto.n === 0 && auto.mid === 60 && interp.n === 1 && interp.mid > 0 && interp.mid < 60 && interp.end === 60 && px.n === 1 && px.mid > 0 && px.mid < 60 && px.end === 60, { auto, interp, px });
    }
    // ---- D5 var() and units ----
    {
      const f = await fr('<div id=a></div><div id=b></div><div id=c></div>', 'div{height:5px} #a{--x:10;width:var(--x)px} #b{--x:10;width:calc(var(--x) * 1px)} #c{width:50px;--y:10;width:var(--y)px}');
      const r = [f.r('#a').w, f.r('#b').w, f.r('#c').w];
      check('D5 width: var(--x)px is invalid at computed-value time and acts as unset (a block fills its parent: 800), it does not fall back to the earlier 50px; calc(var(--x) * 1px) gives 10',
        eq(r, [800, 10, 800]), r);
      f.done();
    }
    // ---- C1 transition: all ----
    {
      const run = async (t) => {
        const f = await fr('<div id=b></div>', '#b{width:100px;height:20px;color:red;background:#eee;margin-left:0;transition:' + t + '} #b.o{width:200px;color:blue;margin-left:30px;background:#ccc;height:40px}');
        const b = f.$('#b'); b.offsetWidth; b.classList.add('o'); const p = b.getAnimations().map((a) => a.transitionProperty).sort(); f.done(); return p;
      };
      const all = await run('all .3s'), listed = await run('color .3s, background-color .3s'), none = await run('opacity .3s');
      check('C1 transition: all animates every property that changed, including width, height and margin-left (five here); a list animates only what you named (two); a list that misses the changed properties animates nothing',
        eq(all, ['background-color', 'color', 'height', 'margin-left', 'width']) && eq(listed, ['background-color', 'color']) && eq(none, []), { all, listed, none });
    }
    // ---- C2 media-query order ----
    {
      const run = async (css, w) => { const f = await fr('<div id=a>a</div>', css, w, 300); const v = f.r('#a').w; f.done(); return v; };
      const good = '#a{width:100px} @media (min-width:600px){#a{width:300px}}', bad = '@media (min-width:600px){#a{width:300px}} #a{width:100px}';
      const r = [await run(good, 800), await run(bad, 800), await run(good, 400), await run(bad, 400)];
      check('C2 a min-width media rule placed before the base rule loses to it (specificity ties, the later rule wins): 300 wide at 800px when ordered base first, 100 when ordered media first; both give 100 at 400px',
        eq(r, [300, 100, 100, 100]), r);
    }
    // ---- C3 physical versus logical ----
    {
      const run = async (css) => { const f = await fr('<div id=p dir=rtl style="width:400px"><div id=a style="width:100px">a</div></div>', '#a{' + css + '}'); const v = f.r('#a').x; f.done(); return v; };
      const r = [await run('margin-left:20px'), await run('margin-inline-start:20px'), await run('margin-right:20px'), await run('')];
      check('C3 in a right-to-left container the box sits at x = 300; margin-left: 20px does nothing visible (300), margin-inline-start: 20px and margin-right: 20px both move it (280)',
        eq(r, [300, 280, 280, 300]), r);
    }
    // ---- C4 will-change and containment side effects ----
    {
      const at = async (par) => { const f = await fr('<div id=p style="position:absolute;left:100px;top:100px;width:200px;height:200px;' + par + '"><div id=c style="position:fixed;left:10px;top:10px;width:10px;height:10px"></div></div>', 'body{margin:0}'); const r = f.r('#c'); f.done(); return [r.x, r.y]; };
      const cb = [await at(''), await at('will-change:transform'), await at('will-change:opacity'), await at('contain:layout'), await at('will-change:top')];
      const top = async (extra) => { const f = await fr('<div id=h>h</div><div id=m><div id=d>d</div></div>', 'body{margin:0} #h{position:relative;z-index:1;height:40px;background:#cde} #m{margin-top:-20px;height:100px;background:#eee} #d{position:absolute;z-index:999;top:0;left:0;width:100px;height:60px;background:#fcc}' + extra); const id = f.d.elementFromPoint(10, 25).id; f.done(); return id; };
      const st = [await top(''), await top('#m{will-change:transform}'), await top('#m{will-change:z-index}'), await top('#m{contain:layout}'), await top('#m{contain:paint}'), await top('#m{content-visibility:auto}')];
      check('C4 will-change: transform and contain: layout make a fixed child position against the card ((110,110)), will-change: opacity and top do not ((10,10)); will-change: transform, contain: layout, contain: paint and content-visibility: auto each trap a z-index: 999 child under a z-index 1 header (h), will-change: z-index on a static box does not (d)',
        eq(cb, [[10, 10], [110, 110], [10, 10], [110, 110], [10, 10]]) && eq(st, ['d', 'h', 'd', 'h', 'h', 'h']), { cb, st });
    }
    // ---- C5 hiding a modal ----
    {
      const run = async (css, attr = '') => {
        const f = await fr('<div id=m ' + attr + '><button id=b>x</button></div><div id=u style="position:absolute;left:0;top:0;width:100px;height:100px;z-index:-1"></div>', '#m{position:absolute;left:0;top:0;width:100px;height:100px;' + css + '}');
        f.$('#b').focus(); const o = [f.d.activeElement.id, f.d.elementFromPoint(10, 10).id]; f.done(); return o;
      };
      const op = await run('opacity:0'), vis = await run('visibility:hidden'), dn = await run('display:none'), pe = await run('opacity:0;pointer-events:none'), inert = await run('opacity:0', 'inert');
      check('C5 an opacity: 0 modal is still focusable and still catches clicks (b, b); visibility: hidden and display: none are neither (focus lost, the page underneath is hit); opacity 0 with pointer-events: none is focusable but click-through; inert is not focusable even at opacity 0',
        eq(op, ['b', 'b']) && eq(vis, ['', 'u']) && eq(dn, ['', 'u']) && eq(pe, ['b', 'u']) && inert[0] === '' && inert[1] !== 'b', { op, vis, dn, pe, inert });
    }
    // ---- C6 outline: none ----
    {
      const run = async (css) => { const f = await fr('<button id=b>b</button>', css); f.$('#b').focus(); const o = [f.$('#b').matches(':focus-visible'), f.cs('#b', 'outlineStyle')]; f.done(); return o; };
      const r = [await run(''), await run('button:focus{outline:none}'), await run('button:focus:not(:focus-visible){outline:none}'), await run('button:focus-visible{outline:2px solid red}')];
      check('C6 button:focus { outline: none } removes the indicator for keyboard focus too (none); button:focus:not(:focus-visible) { outline: none } keeps the default (auto) when the focus is keyboard-like; an explicit :focus-visible outline wins (solid)',
        eq(r, [[true, 'auto'], [true, 'none'], [true, 'auto'], [true, 'solid']]), r);
    }
    // ---- P1 content-visibility ----
    {
      const run = async (css) => {
        const f = await fr('<div>' + '<section><p>one</p><p>two</p></section>'.repeat(200) + '</div>', css, 600, 400); await sleep(150);
        const h = [...f.d.querySelectorAll('section')].map((x) => Math.round(x.getBoundingClientRect().height)); const sh = f.d.documentElement.scrollHeight; f.done();
        return { n56: h.filter((x) => x === 56).length, n88: h.filter((x) => x === 88).length, sized: h.filter((x) => x !== 56 && x !== 88).length, sh };
      };
      const none = await run(''), flow = await run('section{display:flow-root}'), cv = await run('section{content-visibility:auto}');
      const sk = []; for (const c of ['1px', '10px', '50px', '100px']) { const r = await run('section{content-visibility:auto;contain-intrinsic-size:' + c + '}'); sk.push(r.sized); }
      check('P1 sections of two paragraphs are 56 tall (margins collapse through); display: flow-root or content-visibility: auto make them 88 (margins contained); content-visibility: auto alone skips nothing here (every section is 88 and all are rendered); with contain-intrinsic-size the skipped count grows with the placeholder size (1px: none; 10px: some; 50px: most; 100px: more still)',
        none.n56 === 200 && flow.n88 === 200 && cv.n88 === 200 && cv.sized === 0 && sk[0] === 0 && sk[0] < sk[1] && sk[1] < sk[2] && sk[2] <= sk[3] && sk[3] > 150, { none, flow, cv, sk });
    }
    // ---- P2 layout thrash ----
    {
      const f = await fr('<div id=l>' + '<div class=i style="width:100px;height:10px">x</div>'.repeat(1000) + '</div>', '.i{box-sizing:content-box}', 800, 400);
      const els = [...f.d.querySelectorAll('.i')];
      const thrash = () => { const t = performance.now(); for (const e of els) e.style.width = (e.offsetWidth + 1) + 'px'; return performance.now() - t; };
      const batch = () => { const t = performance.now(); const w = els.map((e) => e.offsetWidth); els.forEach((e, i) => { e.style.width = (w[i] + 1) + 'px'; }); return performance.now() - t; };
      const med = (fn) => { const a = [fn(), fn(), fn()].sort((x, y) => x - y); return a[1]; };
      thrash(); batch(); const T = med(thrash), B = med(batch);
      check('P2 reading offsetWidth and writing style.width in the same loop forces a layout per element and is more than ten times slower than reading all then writing all (timing check; the exact ratio varies by machine, see section 4)',
        T > 10 * B, { thrash_ms: Math.round(T * 10) / 10, batch_ms: Math.round(B * 10) / 10 });
      f.done();
    }
    // ---- A1 focus and anchors under a sticky header ----
    {
      const run = async (css, how) => {
        const f = await fr('<header id=h>h</header><div style="height:1500px"></div><button id=b>b</button><div style="height:600px"></div>', 'body{margin:0} #h{position:sticky;top:0;height:60px;background:#cde} ' + css, 400, 300);
        if (how === 'focus') f.$('#b').focus(); else if (how === 'start') f.$('#b').scrollIntoView({ block: 'start' }); else f.w.location.hash = 'b';
        await frames(3); const y = f.r('#b').y; f.done(); return y;
      };
      const r = [await run('', 'focus'), await run('', 'start'), await run('', 'hash'), await run('html{scroll-padding-top:60px}', 'start'), await run('html{scroll-padding-top:60px}', 'hash'), await run('#b{scroll-margin-top:60px}', 'start')];
      check('A1 focus() scrolls the button to the middle of the viewport (139, clear of the 60px sticky header), but scrolling it to the start or following #b puts it at 0, under the header; scroll-padding-top: 60px or scroll-margin-top: 60px on the target puts it at 60',
        eq(r, [139, 0, 0, 60, 60, 60]), r);
    }
    // ---- A2 target size ----
    {
      const run = async (css) => { const f = await fr('<button id=b>x</button>', 'button{border:0;font:12px Arial;padding:0}' + css); const r = f.r('#b'); f.done(); return [r.w, r.h, r.w >= 24 && r.h >= 24]; };
      const r = [await run(''), await run('button{width:16px;height:16px}'), await run('button{min-width:24px;min-height:24px}'), await run('button{box-sizing:content-box;padding:4px;width:16px;height:16px}')];
      check('A2 a bare 12px icon button is 6x14 and a 16x16 one fails the 24 CSS px minimum; min-width and min-height of 24px, or 16px plus 4px padding on each side (content-box), pass',
        eq(r, [[6, 14, false], [16, 16, false], [24, 24, true], [24, 24, true]]), r);
    }
    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })();
</script>
```

### 7.2 Mutation results

69 mutations were run in two rounds. **Round 1: 66 mutations, 63 caught.** The edits changed invalid declarations, selector lists, the `100vw` and `100%` cases, the scan threshold, sticky offsets and ancestors, transition targets and the `interpolate-size` opt-in, `var()` forms, the properties in the `transition` lists, media-query widths and order, margin properties and the direction attribute, each `will-change` and `contain` case, each hiding method and `inert`, each outline rule, flow-root and `content-visibility` placeholders, the thrash and batch loops, focus and scroll methods, scroll-padding and scroll-margin values, and the button sizes and padding. **Three survived and were equivalent edits of mine:** `display: block` added to the transitioned div (D4), a specificity bump on a rule that already lost (C2) and `direction: ltr` on the child of a right-to-left box (C3). **Round 2:** replacements that do change behaviour (removing the transition, putting the media query after the base rule, adding `margin-right`) were all caught (3 of 3).

---

## 8. Real-world applications

- **Interviews and take-homes:** the debugging routine and the review-comment template.
- **Code review:** the fifteen snippets are the comments you will actually write (units in custom properties, `all` transitions, `opacity: 0` modals, `outline: none`).
- **Incident response:** the sideways-scroll scan and the cascade probes are the first five minutes of most layout bugs.
- **Accessibility audits:** the pixel probe of section 4.17 turns "is the focus ring visible?" into a number.

---

## 9. Alternatives and trade-offs

| Decision | Option | Gain | Cost |
|---|---|---|---|
| Hide a modal | `visibility: hidden` / `inert` | not focusable, not clickable | needs a delay to fade out |
| Animate to content height | `interpolate-size` | one line | Chrome-only today (Reported) |
| | known length | works everywhere | must be known |
| Focus ring | `outline` | survives forced colours | can be clipped by `overflow` |
| | `box-shadow` | never clipped by siblings | disappears in forced colours |
| Long page | `content-visibility: auto` + placeholder | less rendering work | margin change, scroll-bar drift |
| Layer promotion | `will-change` for the duration | smoother start | side effects while it is set |
| Full-width element | `width: 100%` | no scrollbar overflow | none |

Engineering judgment about which fits a given page.

---

## 10. Common mistakes and misconceptions

1. **"An invalid declaration is ignored, so `var(--x)px` falls back to the earlier one."** It becomes `unset` (D5).
2. **"`100vw` is the width of the page."** It includes the scrollbar (D2).
3. **Putting `overflow: hidden` on a sticky element's wrapper** (D3).
4. **Expecting `height: auto` to transition** (D4).
5. **`transition: all` as a convenience** (C1).
6. **Writing the base rule after the media query** (C2).
7. **Using `left` and `right` for something that should flip** (C3).
8. **Treating `will-change` as free** (C4).
9. **Hiding with `opacity: 0` and calling it hidden** (C5).
10. **`:focus { outline: none }`** (C6).
11. **`content-visibility: auto` with no placeholder** (P1).
12. **Reading layout inside a write loop** (P2).
13. **Fixing a sticky-header overlap with a magic margin on every anchor** instead of `scroll-padding-top` (A1).
14. **Icon buttons the size of the icon** (A2).
15. **Focus rings made only of `box-shadow`**, or inside an `overflow: hidden` parent (4.17).

---

## 11. Debugging techniques

- **A rule does not apply:** matched-styles pane; look for a struck-through value, a layer, a later rule or a dropped declaration (`CSS.supports`).
- **A value is not what you wrote:** read the computed value; an invalid-at-computed-value-time `var()` shows the property's unset value.
- **A transition does not run:** `getAnimations()` on the element after the class change.
- **A page scrolls sideways:** `scrollWidth - clientWidth`, then the right-edge scan.
- **Something does not stick or is behind another box:** walk ancestors for `overflow`, `transform`, `will-change`, `contain` (checks D3, C4).
- **Focus is invisible or covered:** `getComputedStyle(el).outlineStyle` on focus, a screenshot, and the element's top after the scroll.
- **A page is slow:** name the stage first (Lesson 49); then change one thing and re-measure with a median.

---

## 12. Best practices

- Say the prediction and the probe before typing.
- Keep a unit inside the custom property (`--x: 10px`) unless you multiply.
- Name the properties in `transition`.
- Put base rules first, queries after.
- Prefer logical properties for anything that should flip.
- Add `will-change` temporarily; give `content-visibility` a placeholder.
- Use `inert`, `hidden` or `visibility` to remove things from interaction.
- Style `:focus-visible`; draw focus with `outline`; leave room for it.
- Declare `scroll-padding-top` where a sticky header exists.
- Give targets at least 24×24 CSS pixels, then check the exceptions.

---

## 13. Exercises

Predict first, then check. E1–E7 are answered by the playground.

**E1.** `#c { width: 50px; --y: 10; width: var(--y)px }` in an 800px page. Width?
<details markdown="1"><summary>Answer</summary>800: invalid at computed-value time, so `unset`; the 50px is not restored (check D5).</details>

**E2.** A sticky header inside a wrapper with `overflow: auto`; the window is scrolled by 200. Header's top?
<details markdown="1"><summary>Answer</summary>−200 (check D3). With `overflow: clip` it would be 0.</details>

**E3.** `transition: opacity .3s` while a class change alters width, color and margin-left. How many properties animate?
<details markdown="1"><summary>Answer</summary>None (check C1).</details>

**E4.** `@media (min-width: 600px) { #a { width: 300px } }` followed by `#a { width: 100px }`. Width at 800px?
<details markdown="1"><summary>Answer</summary>100 (check C2).</details>

**E5.** `margin-left: 20px` on a 100px box in a 400px right-to-left container. Where is its left edge?
<details markdown="1"><summary>Answer</summary>300 (check C3); `margin-right: 20px` moves it to 280.</details>

**E6.** `will-change: opacity` on a card with a fixed child; and `contain: paint` on a card holding a `z-index: 999` child that overlaps a `z-index: 1` header. Where is the fixed child and who is on top?
<details markdown="1"><summary>Answer</summary>(10, 10) and the header (check C4).</details>

**E7.** 200 sections, `content-visibility: auto; contain-intrinsic-size: 10px`. Roughly how many are skipped?
<details markdown="1"><summary>Answer</summary>40 in this playground (1,200×800 window, 600×400 frame; check P1); yours will differ, but it falls between the 1px result (0) and the 50px result (168).</details>

**E8 (project; you run it).** Review this stylesheet as if it were a pull request. Write a comment for each defect you find (defect, measured cost, smallest fix), then run the probes yourself.

```css
.hero      { width: 100vw; }
.bar button { width: 16px; height: 16px; outline: none; transition: all .3s; margin-left: 8px; }
@media (min-width: 768px) { .bar button { margin-left: 16px; } }
.bar button { margin-left: 8px; }
.panel     { height: 0; overflow: hidden; transition: height .3s; }
.panel.open { height: auto; }
.modal     { opacity: 0; }  .modal.open { opacity: 1; }
.card      { will-change: transform; --pad: 10; padding: var(--pad)px; }
.feed section { content-visibility: auto; }
```

<details markdown="1"><summary>Model comments (open after you have tried)</summary>

1. `.hero`: `100vw` overflows by the scrollbar width on a page with a vertical scrollbar (D2); use `width: 100%` or nothing.
2. Button size 16×16 is under 24×24 (A2); `min-width`/`min-height: 24px` or padding.
3. `outline: none` (C6): style `:focus-visible` instead.
4. `transition: all` (C1): name `color` and `background-color`.
5. The media query comes first and then the base rule, so `margin-left: 16px` never applies at 768px (C2); and `margin-left` should probably be `margin-inline-start` (C3).
6. `height: auto` will not transition (D4); use a known length or `interpolate-size`.
7. `.modal` at `opacity: 0` is still focusable and clickable (C5); add `visibility: hidden` or `inert`.
8. `.card`: `will-change: transform` is on the base rule and traps z-indexes and fixed children (C4); `var(--pad)px` is invalid, so the padding is `unset` (D5); write `--pad: 10px`.
9. `.feed section`: no placeholder size, so nothing is skipped in the measured case and the margins stop collapsing (P1); add `contain-intrinsic-size: auto <estimate>` and check the heights.

*Not marked complete until you confirm.*</details>

---

## 14. Active recall (without looking)

1. What happens to `width: 200px; width: 10 px`, and what happens to `a, :unknown {}`?
2. Why does `100vw` produce a horizontal scrollbar, and how do you find the element?
3. Which ancestors break `position: sticky`, and which `overflow` value does not?
4. Why does a height transition to `auto` not run, and what are two fixes?
5. What does `width: var(--x)px` compute to?
6. What does `transition: all` start when four properties change?
7. Why does a base rule after a `min-width` query override it?
8. Why is `margin-left` risky in a right-to-left layout?
9. Name two side effects of `will-change: transform`.
10. Which of `opacity: 0`, `visibility: hidden`, `inert` keeps the modal focusable?
11. How do you keep a focus indicator for keyboard users and remove it for mouse clicks?
12. What stops `content-visibility: auto` from skipping, and what changes at the same time?
13. What makes layout thrash, and how do you batch?
14. How do you keep an anchor from landing under a sticky header?
15. What is the minimum target size in WCAG 2.2 AA, and does the number prove conformance?

---

## 15. Interview preparation

1. "The width is not applied. Why?" — Dropped declaration or unset `var()` (D1, D5).
2. "The page scrolls sideways." — `100vw`, the scan (D2).
3. "The header does not stick." — `top`, ancestor `overflow` (D3).
4. "The accordion jumps." — `auto` is not animatable by default (D4).
5. "Review this transition." — `all` (C1).
6. "The tablet layout never applies." — Order (C2).
7. "Support Arabic and Hebrew." — Logical properties (C3).
8. "Why did my dropdown stop working after adding `will-change`?" — Stacking and containing block (C4).
9. "Is a faded-out modal hidden?" — No (C5).
10. "Is `outline: none` OK?" — Not on `:focus` (C6, 4.17).
11. "Speed up a long page." — Containment with a placeholder, then measure (P1).
12. "Why is this loop slow?" — Thrash (P2).
13. "Fix anchors under a fixed header." — `scroll-padding-top` (A1).
14. "How big should a tap target be?" — 24×24 as a minimum, with exceptions; bigger is better (A2).
15. Open: give a snippet and ask for five review comments in three minutes, using the template of section 5.

---

## 16. Key takeaways

- A silent failure has a rule: dropped declarations, unset `var()`, order, ancestors.
- Ask the browser: computed value, rectangle, `getAnimations()`, `elementFromPoint()`, a pixel.
- `100vw` includes the scrollbar; `100%` does not.
- Sticky needs `top` and an ancestor that is not a dead scroll container; `clip` is safe.
- `auto` height does not animate without `interpolate-size` (Chrome 129+, Reported) or a known length.
- `will-change: transform`, `contain: layout/paint` and `content-visibility: auto` have side effects on stacking, containing blocks and margins.
- `opacity: 0` hides nothing from keyboards or pointers.
- Draw focus with `outline` on `:focus-visible`; leave room for it; account for sticky headers and 24px targets.
- Timing checks are ratios on one machine.
- Not measured: other engines, assistive technology, real devices, real pages.

---

## 17. References

- In this course: [Lesson 43](43_logical_writing_multicol.md), [Lesson 45](45_a11y_visual.md), [Lesson 46](46_a11y_structure_audits.md), [Lesson 48](48_layout_paint_composite.md), [Lesson 49](49_rendering_in_devtools.md), [Lesson 50](50_loading_performance.md), [Lesson 51](51_rendering_performance.md), [Lesson 52](52_debugging_methodology.md), [Lesson 60](60_overlay_components.md), [Lesson 62](62_interview_1.md), [Review R07](R07_review_internals.md), [Review R08](R08_review_patterns.md).
- Retrieved 2026-11-27: [caniuse: `interpolate-size`](https://caniuse.com/wf-interpolate-size), [Chrome for Developers: animate to `height: auto`](https://developer.chrome.com/docs/css-ui/animate-to-height-auto), [W3C: What's new in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/), [W3C: Understanding SC 2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [Smashing Magazine: minimum interactive element size](https://www.smashingmagazine.com/2024/07/getting-bottom-minimum-wcag-conformant-interactive-element-size/).
- MDN (starting points, not opened this session): [`position: sticky`](https://developer.mozilla.org/en-US/docs/Web/CSS/position), [`:focus-visible`](https://developer.mozilla.org/en-US/docs/Web/CSS/:focus-visible), [`scroll-padding`](https://developer.mozilla.org/en-US/docs/Web/CSS/scroll-padding), [`will-change`](https://developer.mozilla.org/en-US/docs/Web/CSS/will-change), [`content-visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility).

---

*Say `next` for Lesson 64 — Senior Interviews: CSS Architecture and System Design (see the roadmap).*
