---
layout: default
title: "CSS Engineering Course — Roadmap"
---
# CSS Engineering Course — Roadmap

> Goal: go from "I use CSS daily" to "I can reason about the browser, architect styling systems, and debug anything."
> Navigation: [Index](index.md) · [Continuous learning notes](continuous_learning.md)

## How this course works

- Say **`next`**, **`continua`** or **`siguiente`** and the next pending lesson below is generated (one lesson at a time).
- Ask any question at any time; questions do not advance the course.
- Status values: `⬜ pending` · `✅ lesson delivered`. Exercises and projects are marked **done** only when you confirm you completed them (column "Your work").
- Every lesson follows the same 17-part structure (objectives → … → references).
- Review sessions (`R##`) and capstone projects (`P#`) are delivered as their own "next" steps.
- Re-checked on 2026-12-30: every playground, review test and capstone solution was run again in Chrome 159, and the playgrounds of Lessons 25–64 also in Firefox 162, on macOS. "Compat data of 2026-12-17" in a lesson means the `web-features` and `@mdn/browser-compat-data` packages of that date. Safari was not run.
- Support claims in lessons about newer features (Modules 16+) are checked against current compatibility data when the lesson is written; treat anything labeled *experimental* as not production-ready.

## Progress summary

| Lessons delivered | Total lessons | Reviews delivered | Total reviews | Capstones delivered | Total capstones |
|---|---|---|---|---|---|
| 64 | 64 | 8 | 8 | 6 | 6 |

**Next item:** none. All 64 lessons, 8 reviews and 6 capstones have been delivered. Exercises, reviews and projects stay "not confirmed" in the work log until you confirm them.

---

## Dependency map (high level)

```
M1 Foundations ─► M2 Selectors ─► M3 Values ─► M4 Box model ─► M5 Typography
                                                   │
                      ┌────────────────────────────┤
                      ▼                            ▼
              M6 Visual styling            M7 Positioning/Stacking
                                                   │
              M8 Flexbox ─► M9 Grid ─► M10 Responsive ─► M11 Architecture ─► M12 Custom props
                                                   │
        M13 Motion ─► M14 Interaction ─► M15 Advanced sizing ─► M16 Modern platform
                                                   │
        M17 A11y ─► M18 Rendering internals ─► M19 Performance ─► M20 Debugging ─► M21 Compat/tooling
                                                   │
        M22 CSS in frameworks ─► M23 Ecosystem comparison ─► M24 Real patterns ─► M25 Interview ─► M26 Capstones
```

Hard prerequisites are listed per lesson in the `Needs` column. Concepts from M1 (cascade, value processing), M4 (box model, formatting contexts) and M7 (stacking/containing blocks) are revisited repeatedly with increasing complexity (interleaving).

---

## Module 1 — CSS foundations and mental models

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 01 | How CSS Works: syntax, delivery, parsing, and the pipeline | [01_how_css_works.md](01_how_css_works.md) | Read/write rulesets precisely; know every way CSS enters a document; explain error recovery; sketch the DOM → CSSOM → style → layout → paint → composite pipeline; inspect UA styles | — | ✅ |
| 02 | The Cascade and Inheritance | [02_cascade_and_inheritance.md](02_cascade_and_inheritance.md) | Apply the full cascade sort (origin, importance, context, layers, specificity, order); predict which declaration wins; know which properties inherit | 01 | ✅ |
| 03 | Specificity, Source Order, `!important` and Layers (intro) | [03_specificity_and_importance.md](03_specificity_and_importance.md) | Compute specificity by hand incl. `:is/:where/:not`; reason about `!important` inversion across origins/layers | 02 | ✅ |
| 04 | The Value Processing Model | [04_value_processing.md](04_value_processing.md) | Trace declared → cascaded → specified → computed → used → actual; use `initial/inherit/unset/revert/revert-layer` correctly | 02 | ✅ |
| R01 | Review: Foundations | [R01_review_foundations.md](R01_review_foundations.md) | Cumulative retrieval + debugging challenges on M1 | 01–04 | ✅ |

## Module 2 — Selectors and selector logic

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 05 | Selectors I: Basic, Attribute, Combinators | [05_selectors_basic_and_combinators.md](05_selectors_basic_and_combinators.md) | Type/class/ID/universal/attribute selectors; the four combinators; how matching works conceptually | 03 | ✅ |
| 06 | Selectors II: Pseudo-classes and Pseudo-elements | [06_pseudo_classes_and_elements.md](06_pseudo_classes_and_elements.md) | Structural, state, form, link pseudo-classes; pseudo-element model; `:focus-visible` | 05 | ✅ |
| 07 | Selectors III: `:is()`, `:where()`, `:not()`, `:has()` and selector strategy | [07_modern_selectors_and_strategy.md](07_modern_selectors_and_strategy.md) | Forgiving lists, specificity effects, relational selection, performance realities, common mistakes | 06 | ✅ |

## Module 3 — Values, units, and CSS functions

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 08 | Length Units and Viewport Units | [08_units.md](08_units.md) | `px/em/rem/%/ch/lh`, `vw/vh/svh/lvh/dvh`, container units; choose units by purpose | 04 | ✅ |
| 09 | Intrinsic Keywords and Math Functions | [09_sizing_keywords_and_math.md](09_sizing_keywords_and_math.md) | `auto/min-content/max-content/fit-content`, `calc/min/max/clamp`, `env()` | 08 | ✅ |
| 10 | Color, Color Spaces, and Gradients | [10_color_and_gradients.md](10_color_and_gradients.md) | Hex/rgb/hsl/`oklch`/`lab`/`color()`, `color-mix()`, gradients, gamut | 04 | ✅ |

## Module 4 — Box model and fundamental layout behavior

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 11 | The Box Model and Sizing | [11_box_model.md](11_box_model.md) | Content/padding/border/margin, `box-sizing`, min/max constraints, how widths resolve | 08,09 | ✅ |
| 12 | Normal Flow, Formatting Contexts, Margin Collapsing | [12_flow_and_formatting_contexts.md](12_flow_and_formatting_contexts.md) | Block/inline formatting, anonymous boxes, inline-block, BFC, why margins collapse | 11 | ✅ |
| 13 | Overflow, Scroll Containers, Replaced Elements, Containing Blocks | [13_overflow_replaced_containing_blocks.md](13_overflow_replaced_containing_blocks.md) | Overflow rules, scroll containers, intrinsic dimensions, finding the containing block | 12 | ✅ |
| R02 | Review: Values and Box Model | [R02_review_values_boxmodel.md](R02_review_values_boxmodel.md) | Cumulative challenges M2–M4 | 05–13 | ✅ |

## Module 5 — Typography and text rendering

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 14 | Fonts, Web Fonts, Variable Fonts | [14_fonts_and_webfonts.md](14_fonts_and_webfonts.md) | Font stacks, `@font-face`, `font-display`, variable axes, loading behavior | 04 | ✅ |
| 15 | Text Layout: line-height, wrapping, breaking, overflow | [15_text_layout.md](15_text_layout.md) | Line box mechanics, `white-space`, `overflow-wrap`, hyphenation, `text-wrap`, `text-overflow` | 12,14 | ✅ |
| 16 | Responsive Typography and Readability | [16_responsive_typography.md](16_responsive_typography.md) | Fluid type scales with `clamp()`, measure, accessibility of text | 09,15 | ✅ |

## Module 6 — Colors, backgrounds, borders, visual styling

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 17 | Backgrounds, Borders, Radius, Shadows | [17_backgrounds_borders_shadows.md](17_backgrounds_borders_shadows.md) | Multiple backgrounds, sizing/positioning/clip, outlines, `box-shadow` vs `drop-shadow` | 10,11 | ✅ |
| 18 | Opacity, Filters, Blend Modes, Masks, Clipping | [18_effects_filters_masks.md](18_effects_filters_masks.md) | Compositing-related effects and their side effects (stacking contexts, cost) | 17 | ✅ |

## Module 7 — Positioning and stacking

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 19 | Positioning Schemes | [19_positioning.md](19_positioning.md) | static/relative/absolute/fixed/sticky; containing blocks; logical offsets; sticky constraints | 13 | ✅ |
| 20 | Stacking Contexts and `z-index` | [20_stacking_contexts.md](20_stacking_contexts.md) | Painting order, what creates a context, "z-index doesn't work" diagnosis | 19 | ✅ |
| 21 | Overlays and the Top Layer | [21_overlays_and_top_layer.md](21_overlays_and_top_layer.md) | Modals, popovers, `<dialog>`, `::backdrop`, tooltip/dropdown strategies | 20 | ✅ |
| R03 | Review: Visual Styling and Positioning | [R03_review_visual_positioning.md](R03_review_visual_positioning.md) | Cumulative challenges M5–M7 | 14–21 | ✅ |

## Module 8 — Flexbox in depth

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 22 | Flexbox I: The Model | [22_flexbox_model.md](22_flexbox_model.md) | Axes, containers/items, alignment, wrapping, `gap` | 13 | ✅ |
| 23 | Flexbox II: The Flex Sizing Algorithm | [23_flexbox_sizing.md](23_flexbox_sizing.md) | grow/shrink/basis, automatic minimum size, why items overflow/shrink | 22 | ✅ |
| 24 | Flexbox III: Patterns, Pitfalls, Debugging | [24_flexbox_patterns.md](24_flexbox_patterns.md) | Navbars, cards, nested flex, when not to use flex | 23 | ✅ |

## Module 9 — CSS Grid in depth

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 25 | Grid I: Tracks, Lines, Placement | [25_grid_fundamentals.md](25_grid_fundamentals.md) | Explicit/implicit grid, `fr`, `repeat`, line-based placement | 22 | ✅ |
| 26 | Grid II: Track Sizing and Auto-Placement | [26_grid_sizing_autoplacement.md](26_grid_sizing_autoplacement.md) | `minmax`, `auto-fit/fill`, `dense`, intrinsic track sizing | 25 | ✅ |
| 27 | Grid III: Areas, Alignment, Subgrid | [27_grid_areas_alignment_subgrid.md](27_grid_areas_alignment_subgrid.md) | Named areas, alignment, nested grids, subgrid | 26 | ✅ |
| 28 | Flexbox vs Grid and Application Layouts | [28_flex_vs_grid_layouts.md](28_flex_vs_grid_layouts.md) | Decision framework; app shell, dashboard layouts | 24,27 | ✅ |
| R04 | Review: Layout Systems | [R04_review_layout.md](R04_review_layout.md) | Cumulative challenges M8–M9 | 22–28 | ✅ |

## Module 10 — Responsive and adaptive design

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 29 | Responsive Principles and Media Queries | [29_media_queries.md](29_media_queries.md) | Viewport meta, mobile-first, breakpoints, range syntax, user-preference queries | 28 | ✅ |
| 30 | Fluid Layouts and Responsive Images | [30_fluid_layout_and_images.md](30_fluid_layout_and_images.md) | Intrinsic layouts, `srcset/sizes/picture`, art direction | 29 | ✅ |
| 31 | Container Queries and Adaptive Components | [31_container_queries.md](31_container_queries.md) | Size/style/scroll-state queries (with support status), container units | 29 | ✅ |

## Module 11 — Modern CSS architecture

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 32 | Architecture Methodologies | [32_architecture_methodologies.md](32_architecture_methodologies.md) | BEM, OOCSS, SMACSS, utility-first, atomic, CSS Modules — objective comparison | 07 | ✅ |
| 33 | `@layer`, Nesting, `@scope`, Managing Specificity | [33_layers_nesting_scope.md](33_layers_nesting_scope.md) | Cascade layers strategy, native nesting, scoping; legacy refactoring | 32 | ✅ |

## Module 12 — Custom properties and dynamic styling

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 34 | Custom Properties | [34_custom_properties.md](34_custom_properties.md) | Scope, inheritance, fallbacks, IACVT, JS interaction | 04 | ✅ |
| 35 | `@property`, Tokens, Theming, Dark Mode | [35_property_tokens_theming.md](35_property_tokens_theming.md) | Typed properties, animation of variables, token architecture, `color-scheme`, `light-dark()` | 34 | ✅ |
| R05 | Review: Responsive, Architecture, Variables | [R05_review_architecture.md](R05_review_architecture.md) | Cumulative challenges M10–M12 | 29–35 | ✅ |

## Module 13 — Transitions, animations, motion

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 36 | Transforms and Transitions | [36_transforms_transitions.md](36_transforms_transitions.md) | 2D/3D transforms, origin, perspective, transitions, easing | 20 | ✅ |
| 37 | Keyframe Animations and Motion Design | [37_keyframes_motion.md](37_keyframes_motion.md) | Animation properties, fill modes, orchestration, reduced motion | 36 | ✅ |
| 38 | Scroll-Driven Animations and View Transitions | [38_scroll_and_view_transitions.md](38_scroll_and_view_transitions.md) | Timelines, view transitions API, `@starting-style`; support status | 37 | ✅ |

## Module 14 — Pseudo-elements, visual techniques, interaction

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 39 | Generated Content and Interaction States | [39_generated_content_and_states.md](39_generated_content_and_states.md) | `::before/after`, markers, selection, focus, `pointer-events`, tooltips | 06 | ✅ |
| 40 | Styling Form Controls | [40_form_controls.md](40_form_controls.md) | `appearance`, `accent-color`, custom checkbox/radio/switch, validation states | 39 | ✅ |

## Module 15 — Layout algorithms and advanced sizing

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 41 | Intrinsic vs Extrinsic Sizing and Percentage Resolution | [41_sizing_algorithms.md](41_sizing_algorithms.md) | Min/max-content contributions, percentage rules, why things shrink/expand | 23,26 | ✅ |
| 42 | Aspect Ratio, `object-fit`, Scroll Snap, Scroll Padding | [42_aspect_ratio_scroll_snap.md](42_aspect_ratio_scroll_snap.md) | Media sizing, snapping, scrollbars, `scrollbar-gutter` | 41 | ✅ |
| 43 | Logical Properties, Writing Modes, i18n, Multi-column | [43_logical_writing_multicol.md](43_logical_writing_multicol.md) | Flow-relative layout, RTL, vertical text, fragmentation | 41 | ✅ |

## Module 16 — Modern CSS platform

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 44 | Anchor Positioning, Popover Styling, `interpolate-size`, Other Emerging Features | [44_emerging_platform.md](44_emerging_platform.md) | Support tiers (widely / partial / experimental), progressive enhancement strategies | 21,38 | ✅ |
| R06 | Review: Motion, Interaction, Sizing, Modern CSS | [R06_review_modern.md](R06_review_modern.md) | Cumulative challenges M13–M16 | 36–44 | ✅ |

## Module 17 — Accessibility and inclusive CSS

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 45 | Accessible Visual Design in CSS | [45_a11y_visual.md](45_a11y_visual.md) | Focus, contrast, zoom/text scaling, reduced motion, forced colors | 40 | ✅ |
| 46 | Hiding Content, Order, and Accessibility Audits | [46_a11y_structure_audits.md](46_a11y_structure_audits.md) | `display:none` vs visually-hidden, focus vs visual order, practical audit | 45 | ✅ |

## Module 18 — Browser rendering and CSS internals

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 47 | From Bytes to Pixels: Parsing, DOM, CSSOM, Style Calc | [47_parsing_dom_cssom_style.md](47_parsing_dom_cssom_style.md) | Detailed pipeline up to computed style; invalidation | 04 | ✅ |
| 48 | Layout, Paint, Compositing | [48_layout_paint_composite.md](48_layout_paint_composite.md) | Reflow/repaint, layers, compositor-only properties, GPU misconceptions | 47 | ✅ |
| 49 | Rendering Internals in DevTools | [49_rendering_in_devtools.md](49_rendering_in_devtools.md) | Performance panel, Layers, Rendering tab, engine differences | 48 | ✅ |

## Module 19 — Performance

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 50 | CSS Delivery and Loading Performance | [50_loading_performance.md](50_loading_performance.md) | Render-blocking, critical CSS, size, fonts loading, unused CSS | 49 | ✅ |
| 51 | Rendering Performance, Containment, `content-visibility` | [51_rendering_performance.md](51_rendering_performance.md) | Measure first; layout thrash; `contain`; Web Vitals | 49 | ✅ |

## Module 20 — Debugging and DevTools

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 52 | A Systematic CSS Debugging Methodology | [52_debugging_methodology.md](52_debugging_methodology.md) | Cascade tracing, flex/grid overlays, stacking/overflow hunting, minimal repros | 49 | ✅ |
| R07 | Review: Internals, Performance, Debugging | [R07_review_internals.md](R07_review_internals.md) | Cumulative challenges M17–M20 | 45–52 | ✅ |

## Module 21 — Cross-browser compatibility and tooling

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 53 | Compatibility, `@supports`, PostCSS, Sass, Build Tooling | [53_compat_and_tooling.md](53_compat_and_tooling.md) | Feature detection, progressive enhancement, Autoprefixer, preprocessors, bundlers | 44 | ✅ |

## Module 22 — CSS in modern frontend applications

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 54 | CSS in React and Next.js | [54_css_in_react_nextjs.md](54_css_in_react_nextjs.md) | CSS Modules, global styles, SSR/RSC and hydration concerns, dynamic classes, CSS variables from JS | 33,35 | ✅ |
| 55 | CSS in Angular, Design Systems, Third-party Components | [55_css_in_angular_and_libraries.md](55_css_in_angular_and_libraries.md) | View encapsulation, `::ng-deep` caveats, theming, styling libraries | 54 | ✅ |

## Module 23 — Methodologies and ecosystem comparison

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 56 | Comparing Styling Approaches | [56_ecosystem_comparison.md](56_ecosystem_comparison.md) | Plain CSS, Sass, Less, CSS Modules, styled-components, Emotion, Tailwind, UnoCSS, Vanilla Extract | 55 | ✅ |
| 57 | Utility-first Deep Dive (Tailwind) and Decision Framework | [57_utility_first_and_decisions.md](57_utility_first_and_decisions.md) | When utilities help/hurt, tokens integration, team trade-offs | 56 | ✅ |

## Module 24 — Advanced patterns and real-world interface engineering

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 58 | App Shells, Navigation, Headers, Sidebars | [58_app_shell_navigation.md](58_app_shell_navigation.md) | Responsive nav, sticky layouts, dashboards | 28,31 | ✅ |
| 59 | Data Tables and Forms | [59_tables_and_forms.md](59_tables_and_forms.md) | Sticky headers/columns, overflow, validation states | 58 | ✅ |
| 60 | Dialogs, Menus, Tabs, Accordions, Tooltips | [60_overlay_components.md](60_overlay_components.md) | Overlay and disclosure patterns with modern primitives | 21,44 | ✅ |
| 61 | Theming Systems and Reusable UI Primitives | [61_theming_and_primitives.md](61_theming_and_primitives.md) | Token layers, component APIs via custom properties | 35,60 | ✅ |
| R08 | Review: Real-world Engineering | [R08_review_patterns.md](R08_review_patterns.md) | Cumulative challenges M21–M24 | 53–61 | ✅ |

## Module 25 — Problem solving and interview preparation

| # | Lesson | File | Objectives | Needs | Status |
|---|---|---|---|---|---|
| 62 | Interview Challenges I: Layout, Box Model, Specificity, Stacking | [62_interview_1.md](62_interview_1.md) | Progressive problems requiring reasoning and explanation | R03,R04 | ✅ |
| 63 | Interview Challenges II: Debugging, Code Review, Performance, A11y | [63_interview_2.md](63_interview_2.md) | Debug scenarios, code review exercises | R07 | ✅ |
| 64 | Senior Interviews: CSS Architecture and System Design | [64_interview_senior_architecture.md](64_interview_senior_architecture.md) | Architecture discussions, trade-off articulation | R08 | ✅ |

## Module 26 — Capstone projects

| # | Project | File | Focus | Needs | Status |
|---|---|---|---|---|---|
| P1 | Responsive SaaS dashboard | [P1_saas_dashboard.md](P1_saas_dashboard.md) | Grid/Flex app shell, container queries | M8–M10 | ✅ |
| P2 | Component library with tokens and theming | [P2_component_library.md](P2_component_library.md) | Layers, custom properties, a11y | M11–M12 | ✅ |
| P3 | Responsive e-commerce interface | [P3_ecommerce.md](P3_ecommerce.md) | Cards, responsive images, performance | M10, M19 | ✅ |
| P4 | Data-heavy admin interface | [P4_admin_interface.md](P4_admin_interface.md) | Tables, sticky layouts, containment | M15, M19 | ✅ |
| P5 | Accessible form system | [P5_form_system.md](P5_form_system.md) | Form controls, states, forced colors | M14, M17 | ✅ |
| P6 | Light/dark design system | [P6_design_system.md](P6_design_system.md) | Everything | All | ✅ |

---

## Spaced-repetition schedule

Each lesson's "Active recall" questions are re-asked in the **next two lessons** and again in the nearest `R##` review. The [continuous learning notes](continuous_learning.md) include a "Retrieval queue" section updated every lesson.

## Your work log (updated only when you confirm)

| Item | Completed? |
|---|---|
| 01 exercises | not confirmed |
| 02 exercises | not confirmed |
| 03 exercises | not confirmed |
| 04 exercises | not confirmed |
| R01 review | not confirmed |
| 05 exercises | not confirmed |
| 06 exercises | not confirmed |
| 07 exercises | not confirmed |
| 08 exercises | not confirmed |
| 09 exercises | not confirmed |
| 10 exercises | not confirmed |
| 11 exercises | not confirmed |
| 12 exercises | not confirmed |
| 13 exercises | not confirmed |
| R02 review | not confirmed |
| 14 exercises | not confirmed |
| 15 exercises | not confirmed |
| 16 exercises | not confirmed |
| 17 exercises | not confirmed |
| 18 exercises | not confirmed |
| 19 exercises | not confirmed |
| 20 exercises | not confirmed |
| 21 exercises | not confirmed |
| R03 review | not confirmed |
| R04 review | not confirmed |
| R05 review | not confirmed |
| 22 exercises | not confirmed |
| 23 exercises | not confirmed |
| 24 exercises | not confirmed |
| 25 exercises | not confirmed |
| 26 exercises | not confirmed |
| 27 exercises | not confirmed |
| 28 exercises | not confirmed |
| 29 exercises | not confirmed |
| 30 exercises | not confirmed |
| 31 exercises | not confirmed |
| 32 exercises | not confirmed |
| 33 exercises | not confirmed |
| 34 exercises | not confirmed |
| 35 exercises | not confirmed |
| 36 exercises | not confirmed |
| 37 exercises | not confirmed |
| 38 exercises | not confirmed |
| 39 exercises | not confirmed |
| 40 exercises | not confirmed |
| 41 exercises | not confirmed |
| 42 exercises | not confirmed |
| 43 exercises | not confirmed |
| 44 exercises | not confirmed |
| R06 review | not confirmed |
| 45 exercises | not confirmed |
| 46 exercises | not confirmed |
| 47 exercises | not confirmed |
| 48 exercises | not confirmed |
| 49 exercises | not confirmed |
| 50 exercises | not confirmed |
| 51 exercises | not confirmed |
| 52 exercises | not confirmed |
| R07 review | not confirmed |
| 53 exercises | not confirmed |
| 54 exercises | not confirmed |
| 55 exercises | not confirmed |
| 56 exercises | not confirmed |
| 57 exercises | not confirmed |
| 58 exercises | not confirmed |
| 59 exercises | not confirmed |
| 60 exercises | not confirmed |
| 61 exercises | not confirmed |
| R08 review | not confirmed |
| 62 exercises | not confirmed |
| 63 exercises | not confirmed |
| 64 exercises | not confirmed |
| P1 project | not confirmed |
| P2 project | not confirmed |
| P3 project | not confirmed |
| P4 project | not confirmed |
| P5 project | not confirmed |
| P6 project | not confirmed |
