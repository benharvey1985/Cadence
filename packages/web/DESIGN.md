# Cadence web design system

The running data is the interface. Layout, type and colour exist to make
distance, pace and effort scannable — not to decorate them.

## Direction

Editorial data: a calm slate canvas, one confident blue, white cards with a
single hairline border, and amber reserved for records and warnings. Numbers
are set in a mono face so columns line up; prose is a humanist sans.

## Type

| Role | Token | Size / weight | Notes |
| --- | --- | --- | --- |
| Page title | `PageHeader` | 24–32 / 700 | `clamp(24px, 3.2vw, 32px)`, tracking −0.035em |
| Section | `SectionHeading` | 15 / 600 | One per card |
| Body | — | 14 / 400 | Line height 1.55–1.6, measure 58–62ch |
| Label | — | 11 / 600 | Uppercase, tracking 0.08em, `gray-500` |
| Numeral | `.cadence-num` | inherits | Fira Code, tabular, tracking −0.02em |

Fonts: Fira Sans (UI) and Fira Code (numbers), loaded in `index.html` with
`display=swap`. Fallback is the system UI stack, so an offline load still works.

## Colour

All tokens live in `src/index.css`. Components must use tokens, never raw hex.

| Token | Value | Use |
| --- | --- | --- |
| `--color-primary` | `#1d4ed8` | Primary action, active nav, current-month bar |
| `--color-primary-soft` | `#e6edff` | Active nav pill, selected template |
| `--color-gray-50` | `#f8fafc` | App canvas |
| `--color-gray-200` | `#e2e8f0` | Card borders, dividers |
| `--color-gray-500` | `#64748b` | Secondary text (4.76:1 on white) |
| `--color-gray-900` | `#0f172a` | Primary text |
| `--color-amber` | `#b45309` | Records, high effort |
| `--color-red` | `#b91c1c` | Destructive only |

`gray-400` is for non-text marks only; it fails 4.5:1 as body or label text.

## Shape and depth

- Radius: 6 (chips), 10 (inputs, buttons), 16 (cards), 24 (hero panels).
- Shadow: `sm` on cards, `md` on popovers and the active-day ring.
- One border (`1px gray-200`) plus one shadow — never both heavier variants.

## Layout

- `.cadence-shell`: max 1160px, 24px gutters (16px under 480px).
- Nav is sticky, translucent, and uses the same shell so links align with page
  content. Links are pills; the active one is `primary-soft`.
- Under 860px the nav wraps: brand + actions on row one, links in a
  horizontally scrollable row. No 3-row wrapped text nav.
- Dashboard: stat band full width, then a 1.6fr / 1fr grid of charts and
  records/activity. Collapses to one column at 940px.
- Week: seven columns on desktop, four at 900px, compact day rows under 700px
  (84px rail + body) so a rest week is ~500px tall instead of ~1,000px.

## Components

`src/components/ui.tsx` is the contract:

- `Card` — white surface, hairline border, radius 16.
- `PageHeader` — optional eyebrow, title, description, one action slot.
- `SectionHeading` — title plus optional action, used inside cards.
- `EmptyState` — title, one-sentence explanation, one or two next actions.
- `Badge` — neutral / primary / success / warning / danger.
- `AuthShell` — split brand/form layout; brand panel hides under 860px.
- `primaryActionStyle`, `secondaryActionStyle`, `ghostActionStyle`,
  `textInputStyle`, `fieldLabelStyle`, `formErrorStyle`, `submitButtonStyle`.

## Interaction rules

- One primary action per view. Destructive actions use red and sit apart from
  the primary cluster.
- Every interactive element has a visible `:focus-visible` ring (2px primary,
  3px offset). Touch targets are ≥40px; form inputs are ≥42px.
- Motion is 150ms ease. `prefers-reduced-motion` disables transitions and
  skeleton pulses globally.
- Charts always render a meaningful empty state, label axes with units, and
  use the primary blue for the current period. Bars do not animate in — the
  first paint must already show the data.

## Copy

Sentence case, active voice, no exclamation marks. Empty states say what will
appear and the single next step. Numbers in prose use tabular figures and a
fixed unit (`4.0 km`, `20 min`, `4:36 /km`).
