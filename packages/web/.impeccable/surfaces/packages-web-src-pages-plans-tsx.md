---
version: 1
slug: "packages-web-src-pages-plans-tsx"
primary_target: "packages/web/src/pages/Plans.tsx"
related_targets: []
---

Scope: protected `/plans` route for first-plan setup and active-plan status.
Visitor mode: Operate.
Audience: newly registered runners and returning users checking their plan.
Job: choose a template, set race date and availability, create a plan, then open the weekly schedule.
Constraints: reuse existing APIs and visual tokens; no schema changes; first-plan-only creation in this slice.

## Direction contract

THESIS: A two-column setup workspace makes the plan decision concrete before commitment; refuse a long generic form that hides the generated schedule behind inputs.

OWN-WORLD: Inherit Cadence's white surfaces, gray borders, blue primary accent, system sans, 8–12px radii, and restrained shadows. Selection uses blue border and tint, not decorative illustration.

STORY: The runner picks a template, sees its defaults, adjusts the three scheduling inputs, and creates a plan that immediately opens the weekly calendar.

FIRST VIEWPORT: Page heading and concise setup explanation above a responsive template list on the left and a sticky customization form on the right. The primary Create Plan action stays visible with the form.

FORM: Established-surface extension; no new visual identity. seed: none (unavailable).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
