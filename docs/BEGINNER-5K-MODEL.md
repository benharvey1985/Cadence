# Beginner 5K Adaptive Model v1

## Scope

General guidance for apparently healthy adults returning after years inactive. Injury rehabilitation, pregnancy/postpartum return, chronic disease, and cardiovascular symptoms require clinician-led pathways. Cadence is a training tool, not a diagnostic device.

## Product principles

1. Start with screening, easy walk/run intervals, and rest days.
2. Progress running time before distance or pace.
3. Repeat sessions or stages without penalty.
4. Never create catch-up workouts or remove rest to compensate for missed sessions.
5. Use completed work, effort, soreness, pain, and illness—not planned mileage alone.
6. Explain every recommendation and require user approval before changing the schedule.
7. Missing data means hold, not progress.
8. A 30-minute continuous run and a 5K distance are separate milestones.

## Default weekly pattern

- Three sessions per week.
- At least one full rest/easy day between sessions.
- Five-minute easy walk warm-up and five-minute easy walk cool-down.
- Conversational effort; target whole-session RPE 2–4/10.
- No pace target in v1.

## Progression stages

The same stage is repeated for three sessions. Stage advancement requires three green outcomes.

| Stage | Main work |
|---|---|
| 0 | 6 × (1 min run / 2 min walk) |
| 1 | 8 × (1 min run / 90 sec walk) |
| 2 | 6 × (90 sec run / 2 min walk) |
| 3 | 4 × (3 min run / 2 min walk) |
| 4 | 3 × (5 min run / 3 min walk) |
| 5 | 2 × (8 min run / 3 min walk) |
| 6 | 20 min continuous easy run |
| 7 | 25 min continuous easy run |
| 8 | 30 min continuous easy run |

After stage 8, Cadence may recommend easy distance consolidation toward 5K. It must not force a 10:00 min/km pace to guarantee 5K in 30 minutes.

## Required session check-in

For completed or partial planned sessions:

- Outcome: `completed` or `partial`.
- Actual duration in minutes.
- Session RPE (`perceivedEffort`), 1–10.
- Soreness at check-in, 0–10.
- Pain flag and illness flag, explicit booleans.
- Extra walk breaks, integer 0–20.
- Actual workout type, normally `run_walk` or `easy_run`.
- Optional distance and notes.

For skipped sessions:

- Outcome: `skipped`.
- Skip reason: `schedule`, `fatigue`, `illness`, `injury`, `weather`, or `other`.
- Duration 0.
- Explicit pain and illness flags.
- No RPE, soreness, extra-walk count, actual type, or positive distance.

Legacy logs remain readable but are ineligible as adaptation evidence until upgraded with a complete check-in.

## Weekly decision rules

Evaluate the last three required sessions for the current stage, oldest to newest.

### Priority order

1. Medical red flag.
2. Injury/illness lock.
3. Missing required session or check-in.
4. Red fatigue response.
5. Amber response.
6. Green progression.

### Green

All three required sessions are logged and:

- Outcome is `completed`.
- RPE ≤ 4.
- Soreness ≤ 3.
- No pain or illness.
- No extra walk breaks.

Action: recommend the next stage.

### Amber

Any of the following, without a safety lock:

- Outcome is `partial`.
- RPE 5–6.
- Soreness 4–6.
- Extra walk breaks > 0.
- Completed duration is below 90% of planned duration.

Action: repeat the current stage. Two consecutive amber sessions recommend a reduction to the previous stage or a walking recovery session.

### Red

Any of the following, without a medical red flag:

- RPE ≥ 7.
- Soreness ≥ 7.
- Two consecutive amber sessions.

Action: recommend reduction/rest; never progress.

### Unknown

A required session is missing, a check-in is incomplete, or data is implausible.

Action: hold and request completion. Do not infer zero load or success.

### Safety lock

- Chest pain, fainting, severe breathlessness, or concerning palpitations: stop exercise and seek urgent/emergency assessment.
- Fever or systemic illness: no running; reassess after recovery.
- Sharp, focal, worsening, or bony pain; swelling; limp/gait change: stop running and recommend prompt clinical assessment.
- Pain or illness flags always block progression. The app cannot auto-clear a lock.

A pain/illness check-in or injury/illness skip creates a durable active lock for the plan in the same transaction as the log. Only one active lock may exist. Editing or deleting the source log never clears it. Clearing requires an explicit, ownership-checked action targeting the active lock and a confirmation string; the lock and its source evidence remain in history.

## Recommendation cohort and precedence

Recommendations are computed only for supported beginner plans with a valid rules snapshot and current stage.

The cohort is the last three **due, required, non-rest planned sessions for the current stage**, ordered by scheduled date and workout ID. Due means `scheduledDate <= asOfDate`. Missing workouts are included as unknown outcomes; fewer than three due sessions means hold. Rest days are excluded. Legacy/v0/incomplete/implausible logs mean hold.

Precedence is deterministic:

1. Active safety lock or injury/illness skip → `stop`.
2. Missing/unknown/v0/incomplete data → `hold`.
3. Red response → `reduce`.
4. Two consecutive amber sessions → `reduce`.
5. One amber session → `repeat`.
6. Three green sessions → `progress`.

A completed session counts green only when actual duration is at least 90% of planned duration, actual type matches the prescription, RPE ≤ 4, soreness ≤ 3, there are no extra walk breaks, and pain/illness are false. Ordinary skipped sessions hold; injury/illness skips stop.

## Recommendation contract

A preview is read-only and contains:

- `action`: `progress | repeat | reduce | hold | stop`.
- Ordered `reasonCodes`.
- `canApply`.
- `safetyLocked`.
- Current stage and proposed stage.
- Exact future-session changes.
- Rules version and source log IDs.
- A fingerprint of the inputs and schedule version.

No recommendation auto-applies. Applying is deferred to the versioned apply pass.

## Goal feasibility

The initial plan uses a flexible stage sequence rather than a nine-week guarantee. If the target race date is too close for the runner's current stage and permitted progression, Cadence recommends extending the date or changing the goal. It never compresses stages, doubles sessions, or removes rest.

## Why not the 10% rule or ACWR?

- A 36-study systematic review found conflicting evidence and did not justify a universal 10% rule.
- Single-session spikes are more interpretable than acute:chronic workload ratios for this use case.
- ACWR has mathematical-coupling and small-denominator problems and should not drive automatic progression.
- Percentage caps may be conservative product policy, but are not safety guarantees.

## Evidence

- NHS Couch to 5K: repeated weekly patterns, three nonconsecutive sessions, rest days, and permission to repeat weeks. https://www.nhs.uk/better-health/get-active/get-running-with-couch-to-5k/couch-to-5k-running-plan/
- CDC activity intensity: talk test and 0–10 RPE. https://www.cdc.gov/physical-activity-baselines/measuring/index.html
- PAR-Q+ screening pathway. https://eparmedx.com/
- Fredette et al., 2022 systematic review: 10% rule not justified. https://pmc.ncbi.nlm.nih.gov/articles/PMC9528699/
- Frandsen et al., 2025 single-session spike cohort. https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110/
- IOC load and injury consensus. https://bjsm.bmj.com/content/50/17/1030
- Impellizzeri et al., ACWR pitfalls. https://pubmed.ncbi.nlm.nih.gov/32502973/
- ML injury-prediction scoping review. https://pmc.ncbi.nlm.nih.gov/articles/PMC12013557/
