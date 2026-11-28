---
version: 1
slug: "packages-web-src-pages-weeklyview-tsx"
primary_target: "packages/web/src/pages/WeeklyView.tsx"
related_targets: ["packages/web/src/pages/LogWorkout.tsx","packages/web/src/components/DayCell.tsx","packages/web/src/components/CalendarGrid.tsx"]
---

Scope: protected weekly training surface plus beginner workout check-in and recommendation controls.
Visitor mode: Operate.
Audience: new and returning runners following a beginner 5K time plan.
Job: see today's run/walk prescription, log outcome/readiness, understand safety locks, and approve the next plan adjustment.
Constraints: extend existing Cadence tokens/components; no redesign; preserve legacy distance workouts; no mobile changes.

## Direction contract

THESIS: The week is the runner's control center — prescription, outcome, and next adjustment read as one loop; refuse a passive calendar that hides adaptation.

OWN-WORLD: Inherit white surfaces, gray borders, blue primary, system sans, 8–12px radii, restrained shadows, and existing form vocabulary. Safety uses semantic red; progress uses green/blue, never decorative color.

STORY: The runner sees the current stage and daily session, opens a session to log completion/effort/soreness/pain, then reviews a plain-language recommendation and explicitly applies it.

FIRST VIEWPORT: Compact plan header with stage and safety state; responsive seven-day schedule with clear run/walk/rest prescriptions; recommendation card adjacent or immediately below; primary action appears only when apply is eligible.

FORM: Established-surface extension; no new identity. seed: none (unavailable).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
