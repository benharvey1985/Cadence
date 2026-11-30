import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { api } from '../api/client';
import {
  BEGINNER_GENERATOR_VERSION,
  BEGINNER_TEMPLATE_SLUG,
  getNextSundayUtc,
  getUtcDateString,
  isSundayUtcDate,
  isValidUtcDateString,
} from '../utils/training';

interface TrainingTemplate {
  id: string;
  slug: string;
  generatorVersion: string;
  name: string;
  description: string | null;
  distanceKm: string;
  defaultDurationWeeks: number;
  defaultDaysPerWeek: number;
}

interface Plan {
  id: string;
  templateId: string;
  name: string;
  raceDate: string;
  daysPerWeek: number;
  durationWeeks: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

type FormErrors = Partial<
  Record<'template' | 'name' | 'raceDate' | 'startDate' | 'daysPerWeek' | 'durationWeeks', string>
>;

const styles: Record<string, React.CSSProperties> = {
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '24px',
  },
  header: {
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '12px 24px',
  },
  title: {
    fontSize: '28px',
    lineHeight: 1.2,
    fontWeight: 700,
    letterSpacing: '-0.02em',
    color: 'var(--color-gray-900)',
    marginBottom: '6px',
  },
  subtitle: {
    maxWidth: '620px',
    fontSize: '14px',
    lineHeight: 1.5,
    color: 'var(--color-gray-600)',
  },
  skipLink: {
    color: 'var(--color-gray-600)',
    fontSize: '13px',
    fontWeight: 500,
    textDecoration: 'none',
    textUnderlineOffset: '3px',
  },
  sectionHeading: {
    fontSize: '18px',
    lineHeight: 1.3,
    fontWeight: 600,
    color: 'var(--color-gray-900)',
    marginBottom: '6px',
  },
  sectionDescription: {
    fontSize: '14px',
    lineHeight: 1.5,
    color: 'var(--color-gray-600)',
    marginBottom: '20px',
  },
  templateSection: {
    minWidth: 0,
  },
  fieldset: {
    border: 0,
    minWidth: 0,
  },
  visuallyHidden: {
    position: 'absolute',
    width: '1px',
    height: '1px',
    padding: 0,
    margin: '-1px',
    overflow: 'hidden',
    clip: 'rect(0, 0, 0, 0)',
    whiteSpace: 'nowrap',
    border: 0,
  },
  templateOption: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '12px',
    padding: '14px 16px',
    borderRadius: 'var(--radius-md)',
  },
  templateOptionSelected: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '12px',
    padding: '14px 16px',
    borderRadius: 'var(--radius-md)',
  },
  templateOptionDisabled: {
    cursor: 'not-allowed',
    opacity: 0.65,
  },
  templateRadio: {
    width: '16px',
    height: '16px',
    marginTop: '2px',
    flexShrink: 0,
    accentColor: 'var(--color-primary)',
    outline: 'none',
    cursor: 'inherit',
  },
  templateContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
    minWidth: 0,
    flex: 1,
  },
  templateTitleRow: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '4px 12px',
  },
  templateName: {
    fontSize: '15px',
    lineHeight: 1.35,
    fontWeight: 600,
    color: 'var(--color-gray-900)',
  },
  templateDistance: {
    fontSize: '13px',
    lineHeight: 1.35,
    fontWeight: 600,
    color: 'var(--color-gray-600)',
    fontVariantNumeric: 'tabular-nums',
  },
  templateDescription: {
    fontSize: '13px',
    lineHeight: 1.5,
    color: 'var(--color-gray-600)',
  },
  templateDefaults: {
    fontSize: '12px',
    lineHeight: 1.4,
    color: 'var(--color-gray-600)',
    fontVariantNumeric: 'tabular-nums',
  },
  recommendedBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '3px 8px',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--color-primary-light)',
    color: 'var(--color-blue-900)',
    fontSize: '11px',
    lineHeight: 1.4,
    fontWeight: 700,
  },
  formPanel: {
    minWidth: 0,
    padding: '24px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-sm)',
  },
  field: {
    marginBottom: '18px',
  },
  label: {
    display: 'block',
    fontSize: '13px',
    lineHeight: 1.4,
    fontWeight: 600,
    color: 'var(--color-gray-800)',
    marginBottom: '7px',
  },
  optional: {
    fontWeight: 400,
    color: 'var(--color-gray-600)',
  },
  input: {
    width: '100%',
    minWidth: 0,
    padding: '10px 12px',
    borderRadius: 'var(--radius-md)',
    color: 'var(--color-gray-900)',
    fontSize: '14px',
    lineHeight: 1.4,
  },
  inputInvalid: {
    borderColor: '#dc2626',
  },
  inputDisabled: {
    background: 'var(--color-gray-100)',
    color: 'var(--color-gray-600)',
    cursor: 'not-allowed',
  },
  fieldHelp: {
    marginTop: '6px',
    fontSize: '12px',
    lineHeight: 1.4,
    color: 'var(--color-gray-600)',
  },
  fieldError: {
    marginTop: '6px',
    fontSize: '12px',
    lineHeight: 1.4,
    fontWeight: 500,
    color: '#b91c1c',
  },
  numberFields: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '14px',
  },
  submitError: {
    marginBottom: '18px',
    padding: '10px 12px',
    border: '1px solid #fecaca',
    borderRadius: 'var(--radius-md)',
    background: '#fef2f2',
    color: '#b91c1c',
    fontSize: '13px',
    lineHeight: 1.5,
  },
  primaryButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    minHeight: '42px',
    padding: '10px 16px',
    border: '1px solid var(--color-primary)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-primary)',
    color: 'var(--color-white)',
    fontSize: '14px',
    lineHeight: 1.4,
    fontWeight: 600,
    textDecoration: 'none',
    cursor: 'pointer',
    transition: 'opacity 150ms ease',
  },
  primaryButtonDisabled: {
    opacity: 0.6,
    cursor: 'not-allowed',
  },
  activeCard: {
    padding: '28px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-sm)',
  },
  activeHeadingRow: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '12px 20px',
    marginBottom: '24px',
  },
  activeName: {
    fontSize: '22px',
    lineHeight: 1.3,
    fontWeight: 600,
    letterSpacing: '-0.01em',
    color: 'var(--color-gray-900)',
  },
  status: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '4px 9px',
    borderRadius: 'var(--radius-md)',
    background: 'rgba(37, 99, 235, 0.08)',
    color: 'var(--color-primary)',
    fontSize: '12px',
    lineHeight: 1.4,
    fontWeight: 600,
  },
  activeDetails: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: '20px',
    margin: '0 0 28px',
  },
  detailTerm: {
    fontSize: '12px',
    lineHeight: 1.4,
    fontWeight: 500,
    color: 'var(--color-gray-600)',
    marginBottom: '5px',
  },
  detailValue: {
    fontSize: '16px',
    lineHeight: 1.4,
    fontWeight: 600,
    color: 'var(--color-gray-900)',
    fontVariantNumeric: 'tabular-nums',
  },
  activeButton: {
    width: 'auto',
    minWidth: '128px',
  },
  statePanel: {
    padding: '32px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-lg)',
    textAlign: 'center',
  },
  stateTitle: {
    fontSize: '18px',
    lineHeight: 1.3,
    fontWeight: 600,
    color: 'var(--color-gray-900)',
    marginBottom: '8px',
  },
  stateText: {
    maxWidth: '520px',
    margin: '0 auto 20px',
    fontSize: '14px',
    lineHeight: 1.5,
    color: 'var(--color-gray-600)',
  },
  errorPanel: {
    padding: '24px',
    background: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: 'var(--radius-lg)',
  },
  errorTitle: {
    fontSize: '17px',
    lineHeight: 1.3,
    fontWeight: 600,
    color: '#991b1b',
    marginBottom: '7px',
  },
  errorText: {
    maxWidth: '620px',
    fontSize: '14px',
    lineHeight: 1.5,
    color: '#991b1b',
    marginBottom: '18px',
  },
  secondaryButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '38px',
    padding: '8px 14px',
    border: '1px solid #fecaca',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: '#991b1b',
    fontSize: '13px',
    lineHeight: 1.4,
    fontWeight: 600,
    cursor: 'pointer',
  },
  skeletonPanel: {
    minWidth: 0,
    padding: '24px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-lg)',
  },
  skeletonSpacer: {
    height: '20px',
  },
};

const responsiveStyles = `
  .cadence-plans-workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
    align-items: start;
  }
  .cadence-template-option {
    border: 1px solid var(--color-gray-200);
    background: var(--color-white);
    cursor: pointer;
    transition: border-color 150ms ease, background-color 150ms ease;
  }
  .cadence-template-option.is-selected {
    border-color: var(--color-primary);
    background: rgba(37, 99, 235, 0.06);
  }
  .cadence-template-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .cadence-template-option:not(.is-disabled):hover {
    border-color: var(--color-gray-400);
    background: var(--color-gray-50);
  }
  .cadence-template-option.is-selected:not(.is-disabled):hover {
    border-color: var(--color-primary);
    background: rgba(37, 99, 235, 0.09);
  }
  .cadence-template-option:focus-within {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
  .cadence-plans-input {
    border: 1px solid var(--color-gray-200);
    background: var(--color-white);
    outline: none;
    transition: border-color 150ms ease, background-color 150ms ease;
  }
  .cadence-plans-input:hover:not(:disabled) {
    border-color: var(--color-gray-400);
  }
  .cadence-plans-input:focus {
    border-color: var(--color-primary);
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
  .cadence-plans-button:hover:not(:disabled) {
    opacity: 0.9;
  }
  .cadence-plans-button:focus-visible,
  .cadence-plans-link:focus-visible,
  .cadence-plans-secondary-button:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 3px;
  }
  .cadence-plans-secondary-button:hover {
    opacity: 0.85;
  }
  .cadence-plans-skip:hover {
    color: var(--color-gray-900);
    text-decoration: underline;
  }
  .cadence-plans-skeleton {
    border-radius: var(--radius-sm);
    background: var(--color-gray-200);
    animation: cadence-plans-pulse 1.4s ease-in-out infinite;
  }
  @keyframes cadence-plans-pulse {
    50% { opacity: 0.45; }
  }
  @media (min-width: 760px) {
    .cadence-plans-workspace {
      grid-template-columns: minmax(0, 1.1fr) minmax(320px, 0.9fr);
    }
    .cadence-plans-form {
      position: sticky;
      top: 24px;
    }
  }
  @media (max-width: 520px) {
    .cadence-plans-active-details {
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
    }
    .cadence-plans-number-fields {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .cadence-plans-skeleton {
      animation: none;
    }
    .cadence-template-option,
    .cadence-plans-input,
    .cadence-plans-button {
      transition: none;
    }
  }
`;

function formatRaceDate(value: string): string {
  try {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T12:00:00`)
      : new Date(value);
    return format(date, 'MMM d, yyyy');
  } catch {
    return value;
  }
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.trim()
  ) {
    return error.message;
  }
  return fallback;
}

function sortTemplates(templates: TrainingTemplate[]): TrainingTemplate[] {
  return [...templates].sort((a, b) =>
    Number(b.slug === BEGINNER_TEMPLATE_SLUG) - Number(a.slug === BEGINNER_TEMPLATE_SLUG),
  );
}

function LoadingState() {
  return (
    <div className="cadence-plans-workspace" aria-busy="true">
      <span style={styles.visuallyHidden} role="status">
        Loading plan setup
      </span>
      <section style={styles.templateSection} aria-hidden="true">
        <div className="cadence-plans-skeleton" style={{ width: '150px', height: '22px' }} />
        <div style={styles.skeletonSpacer} />
        <div className="cadence-plans-skeleton" style={{ width: '75%', height: '14px' }} />
        <div style={{ ...styles.skeletonSpacer, height: '28px' }} />
        <div className="cadence-template-list">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              style={{
                padding: '16px',
                border: '1px solid var(--color-gray-200)',
                borderRadius: 'var(--radius-md)',
                background: 'var(--color-white)',
              }}
            >
              <div className="cadence-plans-skeleton" style={{ width: '42%', height: '16px' }} />
              <div style={{ ...styles.skeletonSpacer, height: '12px' }} />
              <div className="cadence-plans-skeleton" style={{ width: '88%', height: '12px' }} />
              <div style={{ ...styles.skeletonSpacer, height: '10px' }} />
              <div className="cadence-plans-skeleton" style={{ width: '56%', height: '12px' }} />
            </div>
          ))}
        </div>
      </section>
      <section className="cadence-plans-form" style={styles.skeletonPanel} aria-hidden="true">
        <div className="cadence-plans-skeleton" style={{ width: '145px', height: '22px' }} />
        <div style={{ ...styles.skeletonSpacer, height: '12px' }} />
        <div className="cadence-plans-skeleton" style={{ width: '80%', height: '14px' }} />
        <div style={{ ...styles.skeletonSpacer, height: '28px' }} />
        {[0, 1, 2].map((item) => (
          <div key={item} style={{ marginBottom: '18px' }}>
            <div className="cadence-plans-skeleton" style={{ width: '110px', height: '13px' }} />
            <div style={{ ...styles.skeletonSpacer, height: '8px' }} />
            <div className="cadence-plans-skeleton" style={{ width: '100%', height: '42px' }} />
          </div>
        ))}
        <div className="cadence-plans-skeleton" style={{ width: '100%', height: '42px' }} />
      </section>
    </div>
  );
}

export default function Plans() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<TrainingTemplate[]>([]);
  const [allPlans, setAllPlans] = useState<Plan[]>([]);
  const [activePlan, setActivePlan] = useState<Plan | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [name, setName] = useState('');
  const [raceDate, setRaceDate] = useState('');
  const [startDate, setStartDate] = useState(() => getNextSundayUtc());
  const [daysPerWeek, setDaysPerWeek] = useState('');
  const [durationWeeks, setDurationWeeks] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [editPlanId, setEditPlanId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRaceDate, setEditRaceDate] = useState('');
  const [editDaysPerWeek, setEditDaysPerWeek] = useState('');
  const [editDurationWeeks, setEditDurationWeeks] = useState('');
  const [deletePlanId, setDeletePlanId] = useState<string | null>(null);
  const [planActionError, setPlanActionError] = useState<string | null>(null);
  const [planActionLoading, setPlanActionLoading] = useState(false);
  const today = getUtcDateString();
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId) ?? null;
  const isBeginnerTemplate = selectedTemplate?.slug === BEGINNER_TEMPLATE_SLUG
    && selectedTemplate.generatorVersion === BEGINNER_GENERATOR_VERSION;

  const handlePlanAction = (planId: string, status: string) => {
    setPlanActionLoading(true);
    api.put<{ data: Plan; error: null }>(`/api/plans/${planId}`, { status })
      .then(() => {
        setPlanActionLoading(false);
        setReloadKey((k) => k + 1);
      })
      .catch(() => {
        setPlanActionLoading(false);
        setPlanActionError(status === 'active' ? 'Failed to resume plan' : 'Failed to pause plan');
      });
  };

  const handleDuplicatePlan = (planId: string) => {
    setPlanActionLoading(true);
    api.post<{ data: { newPlanId: string }; error: null }>(`/api/plans/${planId}/duplicate`, {})
      .then(() => {
        setPlanActionLoading(false);
        setReloadKey((k) => k + 1);
      })
      .catch(() => {
        setPlanActionLoading(false);
        setPlanActionError('Failed to duplicate plan');
      });
  };

  useEffect(() => {
    let cancelled = false;

    async function loadSetup() {
      setLoading(true);
      setLoadError(null);

      const [plansResult, templatesResult] = await Promise.allSettled([
        api.get<Plan[]>('/plans'),
        api.get<TrainingTemplate[]>('/templates'),
      ]);

      if (cancelled) return;

      if (plansResult.status === 'rejected') {
        setLoadError(
          getErrorMessage(plansResult.reason, 'Your plans could not be loaded. Try again.'),
        );
        return;
      }

      const currentPlan = plansResult.value.data.find((plan) => plan.status === 'active') ?? null;
      setActivePlan(currentPlan);

      if (currentPlan) return;

      const plansFromServer = plansResult.value.data ?? [];
      setAllPlans(plansFromServer);

      if (templatesResult.status === 'rejected') {
        setLoadError(
          getErrorMessage(
            templatesResult.reason,
            'Training templates could not be loaded. Try again.',
          ),
        );
        return;
      }

      const availableTemplates = sortTemplates(templatesResult.value.data);
      const firstTemplate = availableTemplates[0];
      const firstIsBeginner = firstTemplate?.slug === BEGINNER_TEMPLATE_SLUG
        && firstTemplate.generatorVersion === BEGINNER_GENERATOR_VERSION;
      setTemplates(availableTemplates);
      setSelectedTemplateId(firstTemplate?.id ?? '');
      setStartDate(getNextSundayUtc());
      setDaysPerWeek(firstTemplate
        ? String(firstIsBeginner ? 3 : firstTemplate.defaultDaysPerWeek)
        : '');
      setDurationWeeks(firstTemplate
        ? String(firstIsBeginner ? 12 : firstTemplate.defaultDurationWeeks)
        : '');
    }

    void loadSetup().finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const clearError = (field: keyof FormErrors) => {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const handleTemplateSelect = (template: TrainingTemplate) => {
    if (submitting) return;
    const beginnerTemplate = template.slug === BEGINNER_TEMPLATE_SLUG
      && template.generatorVersion === BEGINNER_GENERATOR_VERSION;
    setSelectedTemplateId(template.id);
    setStartDate(getNextSundayUtc());
    setDaysPerWeek(String(beginnerTemplate ? 3 : template.defaultDaysPerWeek));
    setDurationWeeks(String(beginnerTemplate ? 12 : template.defaultDurationWeeks));
    clearError('template');
    clearError('startDate');
    clearError('daysPerWeek');
    clearError('durationWeeks');
    setSubmitError(null);
  };

  const focusFirstError = (nextErrors: FormErrors) => {
    const target = nextErrors.template
      ? document.getElementById(`plan-template-${templates[0]?.id ?? ''}`)
      : nextErrors.startDate
        ? document.getElementById('plan-start-date')
        : nextErrors.raceDate
          ? document.getElementById('plan-race-date')
          : nextErrors.daysPerWeek
            ? document.getElementById('plan-days-per-week')
            : nextErrors.durationWeeks
              ? document.getElementById('plan-duration-weeks')
              : nextErrors.name
                ? document.getElementById('plan-name')
                : null;
    target?.focus();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    const days = Number(daysPerWeek);
    const weeks = Number(durationWeeks);

    if (!selectedTemplate) {
      nextErrors.template = 'Choose a training template.';
    }
    if (trimmedName.length > 100) {
      nextErrors.name = 'Use 100 characters or fewer.';
    }
    if (!raceDate) {
      nextErrors.raceDate = 'Choose a race date.';
    } else if (!isValidUtcDateString(raceDate)) {
      nextErrors.raceDate = 'Enter a valid date in YYYY-MM-DD format.';
    } else if (raceDate < today) {
      nextErrors.raceDate = 'Choose today or a future race date.';
    }
    if (isBeginnerTemplate) {
      if (!startDate) {
        nextErrors.startDate = 'Choose a Sunday start date.';
      } else if (!isValidUtcDateString(startDate)) {
        nextErrors.startDate = 'Enter a valid date in YYYY-MM-DD format.';
      } else if (!isSundayUtcDate(startDate)) {
        nextErrors.startDate = 'The beginner plan must start on a Sunday.';
      } else if (startDate < today) {
        nextErrors.startDate = 'Choose today or a future Sunday.';
      }
    }
    if ((isBeginnerTemplate && days !== 3) || (!isBeginnerTemplate && (!Number.isInteger(days) || days < 2 || days > 7))) {
      nextErrors.daysPerWeek = isBeginnerTemplate
        ? 'The beginner plan uses exactly three days per week.'
        : 'Enter a whole number from 2 to 7.';
    }
    if (!Number.isInteger(weeks) || weeks < 4 || weeks > 52) {
      nextErrors.durationWeeks = 'Enter a whole number from 4 to 52.';
    }

    setErrors(nextErrors);
    setSubmitError(null);

    if (!selectedTemplate || Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/plans', {
        templateId: selectedTemplate.id,
        name: trimmedName || undefined,
        raceDate,
        daysPerWeek: isBeginnerTemplate ? 3 : days,
        durationWeeks: weeks,
        ...(isBeginnerTemplate ? { startDate, timeZone: 'UTC' } : {}),
      });
      navigate('/week');
    } catch (error: unknown) {
      setSubmitError(
        `${getErrorMessage(error, 'Check your details and try again.')}`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const pageTitle = loading
    ? 'Training plan'
    : activePlan
      ? 'Your active plan'
      : 'Set up your first plan';
  const pageDescription = loading
    ? 'Loading your plan and available training templates.'
    : activePlan
      ? 'Review your schedule details or open the weekly calendar.'
      : 'Choose a template, set your race date, and adjust your weekly availability.';

  return (
    <div style={styles.page}>
      <style>{responsiveStyles}</style>

      <header style={styles.header}>
        <div>
          <h1 style={styles.title}>{pageTitle}</h1>
          <p style={styles.subtitle}>{pageDescription}</p>
        </div>
        {!loading && !activePlan && (
          <Link to="/dashboard" className="cadence-plans-link cadence-plans-skip" style={styles.skipLink}>
            Skip for now
          </Link>
        )}
      </header>

      {loading && <LoadingState />}

      {!loading && loadError && (
        <section style={styles.errorPanel} role="alert">
          <h2 style={styles.errorTitle}>Couldn’t load plan setup</h2>
          <p style={styles.errorText}>
            {loadError} Check your connection, then try again.
          </p>
          <button
            type="button"
            className="cadence-plans-secondary-button"
            style={styles.secondaryButton}
            onClick={() => setReloadKey((current) => current + 1)}
          >
            Try again
          </button>
        </section>
      )}

      {!loading && !loadError && activePlan && (
        <section style={styles.activeCard} aria-labelledby="active-plan-name">
          <div style={styles.activeHeadingRow}>
            <div>
              <h2 id="active-plan-name" style={styles.activeName}>
                {activePlan.name}
              </h2>
            </div>
            <span style={styles.status}>Active</span>
          </div>
          <dl className="cadence-plans-active-details" style={styles.activeDetails}>
            <div>
              <dt style={styles.detailTerm}>Race date</dt>
              <dd style={styles.detailValue}>
                <time dateTime={activePlan.raceDate}>{formatRaceDate(activePlan.raceDate)}</time>
              </dd>
            </div>
            <div>
              <dt style={styles.detailTerm}>Days per week</dt>
              <dd style={styles.detailValue}>{activePlan.daysPerWeek}</dd>
            </div>
            <div>
              <dt style={styles.detailTerm}>Duration</dt>
              <dd style={styles.detailValue}>{activePlan.durationWeeks} weeks</dd>
            </div>
          </dl>
          <Link
            to="/week"
            className="cadence-plans-link cadence-plans-button"
            style={{ ...styles.primaryButton, ...styles.activeButton }}
          >
            View Week
          </Link>
        </section>
      )}

      {!loading && !loadError && allPlans.length > 0 && (
        <section style={styles.activeCard} aria-labelledby="your-plans-heading">
          <h2 id="your-plans-heading" style={styles.activeName}>
            Your plans
          </h2>
          <div style={{ display: 'grid', gap: '16px', marginTop: '16px' }}>
            {allPlans.map((plan) => {
              const isActive = plan.status === 'active';
              return (
                <div
                  key={plan.id}
                  style={{
                    padding: '16px',
                    border: '1px solid var(--color-gray-200)',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--color-white)',
                    marginBottom: 0,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--color-gray-900)' }}>{plan.name}</div>
                      <div style={{ fontSize: '13px', color: 'var(--color-gray-600)' }}>
                        {formatRaceDate(plan.raceDate)} · {plan.daysPerWeek} days/week · {plan.durationWeeks} weeks
                      </div>
                    </div>
                    <span style={styles.status}>{plan.status}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {isActive ? (
                      <button
                        style={{
                          minHeight: '32px',
                          padding: '6px 12px',
                          border: '1px solid var(--color-gray-300)',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--color-white)',
                          color: 'var(--color-gray-700)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                        onClick={() => setEditPlanId(plan.id)}
                      >
                        Edit
                      </button>
                    ) : null}
                    {isActive ? (
                      <button
                        style={{
                          minHeight: '32px',
                          padding: '6px 12px',
                          border: '1px solid var(--color-primary-light)',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--color-primary-light)',
                          color: 'var(--color-blue-900)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                        onClick={() => handlePlanAction(plan.id, 'paused')}
                      >
                        Pause
                      </button>
                    ) : null}
                    {plan.status === 'paused' ? (
                      <button
                        style={{
                          minHeight: '32px',
                          padding: '6px 12px',
                          border: '1px solid var(--color-primary)',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--color-primary)',
                          color: 'var(--color-white)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                        onClick={() => handlePlanAction(plan.id, 'active')}
                      >
                        Resume
                      </button>
                    ) : !isActive ? (
                      <button
                        style={{
                          minHeight: '32px',
                          padding: '6px 12px',
                          border: '1px solid var(--color-primary)',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--color-primary)',
                          color: 'var(--color-white)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                        onClick={() => handlePlanAction(plan.id, 'active')}
                      >
                        Restore
                      </button>
                    ) : (
                      <button
                        style={{
                          minHeight: '32px',
                          padding: '6px 12px',
                          border: '1px solid var(--color-red-light)',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--color-red-light)',
                          color: 'var(--color-red)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                        onClick={() => setDeletePlanId(plan.id)}
                      >
                        Archive
                      </button>
                    )}
                    <button
                      style={{
                        minHeight: '32px',
                        padding: '6px 12px',
                        border: '1px solid var(--color-gray-300)',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--color-white)',
                        color: 'var(--color-gray-700)',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                      onClick={() => handleDuplicatePlan(plan.id)}
                      disabled={planActionLoading}
                    >
                      Duplicate
                    </button>
                    {isActive ? (
                      <button
                        style={{
                          minHeight: '32px',
                          padding: '6px 12px',
                          border: '1px solid var(--color-red-light)',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--color-red-light)',
                          color: 'var(--color-red)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                        onClick={() => setDeletePlanId(plan.id)}
                      >
                        Delete
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!loading && !loadError && !activePlan && templates.length === 0 && (
        <section style={styles.statePanel}>
          <h2 style={styles.stateTitle}>No training templates yet</h2>
          <p style={styles.stateText}>
            Training templates will appear here once they’re added to this Cadence server.
          </p>
        </section>
      )}

      {!loading && !loadError && !activePlan && templates.length > 0 && (
        <div className="cadence-plans-workspace">
          <section style={styles.templateSection} aria-labelledby="template-heading">
            <h2 id="template-heading" style={styles.sectionHeading}>
              Choose a template
            </h2>
            <p style={styles.sectionDescription}>
              Each template supplies a starting duration and weekly schedule.
            </p>
            <fieldset style={styles.fieldset} aria-describedby={errors.template ? 'plan-template-error' : undefined}>
              <legend style={styles.visuallyHidden}>Training template</legend>
              <div className="cadence-template-list">
                {templates.map((template) => {
                  const selected = selectedTemplateId === template.id;
                  return (
                    <label
                      key={template.id}
                      className={`cadence-template-option${selected ? ' is-selected' : ''}${submitting ? ' is-disabled' : ''}`}
                      style={{
                        ...(selected ? styles.templateOptionSelected : styles.templateOption),
                        ...(submitting ? styles.templateOptionDisabled : {}),
                        marginBottom: 0,
                      }}
                    >
                      <input
                        id={`plan-template-${template.id}`}
                        className="cadence-template-radio"
                        style={styles.templateRadio}
                        type="radio"
                        name="training-template"
                        value={template.id}
                        checked={selected}
                        disabled={submitting}
                        onChange={() => handleTemplateSelect(template)}
                      />
                      <span style={styles.templateContent}>
                        <span style={styles.templateTitleRow}>
                          <span style={styles.templateName}>{template.name}</span>
                          <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                            {template.slug === BEGINNER_TEMPLATE_SLUG && (
                              <span style={styles.recommendedBadge}>Recommended for new runners</span>
                            )}
                            <span style={styles.templateDistance}>{template.distanceKm} km</span>
                          </span>
                        </span>
                        {template.description && (
                          <span style={styles.templateDescription}>{template.description}</span>
                        )}
                        <span style={styles.templateDefaults}>
                          {template.defaultDurationWeeks} weeks · {template.defaultDaysPerWeek} days per week
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {errors.template && (
              <p id="plan-template-error" style={styles.fieldError}>
                {errors.template}
              </p>
            )}
          </section>

          <form
            className="cadence-plans-form"
            style={styles.formPanel}
            onSubmit={handleSubmit}
            noValidate
            aria-labelledby="schedule-heading"
            aria-busy={submitting}
          >
            <h2 id="schedule-heading" style={styles.sectionHeading}>
              Schedule details
            </h2>
            <p style={styles.sectionDescription}>
              {isBeginnerTemplate
                ? 'Set your Sunday start and race date. This beginner plan uses three sessions each week.'
                : 'Adjust the template defaults to fit your race.'}
            </p>

            {submitError && (
              <div style={styles.submitError} role="alert">
                Couldn’t create your plan. {submitError}
              </div>
            )}

            <div style={styles.field}>
              <label htmlFor="plan-name" style={styles.label}>
                Plan name <span style={styles.optional}>(optional)</span>
              </label>
              <input
                id="plan-name"
                className="cadence-plans-input"
                style={{
                  ...styles.input,
                  ...(errors.name ? styles.inputInvalid : {}),
                  ...(submitting ? styles.inputDisabled : {}),
                }}
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  clearError('name');
                  setSubmitError(null);
                }}
                maxLength={100}
                disabled={submitting}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'plan-name-error' : undefined}
                placeholder="e.g. Spring 10K"
              />
              {errors.name && (
                <p id="plan-name-error" style={styles.fieldError}>
                  {errors.name}
                </p>
              )}
            </div>

            {isBeginnerTemplate && (
              <div style={styles.field}>
                <label htmlFor="plan-start-date" style={styles.label}>
                  Plan start date
                </label>
                <input
                  id="plan-start-date"
                  className="cadence-plans-input"
                  style={{
                    ...styles.input,
                    ...(errors.startDate ? styles.inputInvalid : {}),
                    ...(submitting ? styles.inputDisabled : {}),
                  }}
                  type="date"
                  value={startDate}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    clearError('startDate');
                    setSubmitError(null);
                  }}
                  min={today}
                  required
                  disabled={submitting}
                  aria-invalid={Boolean(errors.startDate)}
                  aria-describedby={`plan-start-date-help${errors.startDate ? ' plan-start-date-error' : ''}`}
                />
                <p id="plan-start-date-help" style={styles.fieldHelp}>
                  Sunday in UTC. The beginner schedule runs Monday, Wednesday, and Friday.
                </p>
                {errors.startDate && (
                  <p id="plan-start-date-error" style={styles.fieldError}>
                    {errors.startDate}
                  </p>
                )}
              </div>
            )}

            <div style={styles.field}>
              <label htmlFor="plan-race-date" style={styles.label}>
                Race date
              </label>
              <input
                id="plan-race-date"
                className="cadence-plans-input"
                style={{
                  ...styles.input,
                  ...(errors.raceDate ? styles.inputInvalid : {}),
                  ...(submitting ? styles.inputDisabled : {}),
                }}
                type="date"
                value={raceDate}
                onChange={(event) => {
                  setRaceDate(event.target.value);
                  clearError('raceDate');
                  setSubmitError(null);
                }}
                min={today}
                required
                disabled={submitting}
                aria-invalid={Boolean(errors.raceDate)}
                aria-describedby={errors.raceDate ? 'plan-race-date-error' : undefined}
              />
              {errors.raceDate && (
                <p id="plan-race-date-error" style={styles.fieldError}>
                  {errors.raceDate}
                </p>
              )}
            </div>

            <div className="cadence-plans-number-fields" style={styles.numberFields}>
              <div style={styles.field}>
                <label htmlFor="plan-days-per-week" style={styles.label}>
                  Days per week
                </label>
                <input
                  id="plan-days-per-week"
                  className="cadence-plans-input"
                  style={{
                    ...styles.input,
                    ...(errors.daysPerWeek ? styles.inputInvalid : {}),
                    ...(isBeginnerTemplate || submitting ? styles.inputDisabled : {}),
                  }}
                  type="number"
                  inputMode="numeric"
                  value={daysPerWeek}
                  onChange={(event) => {
                    setDaysPerWeek(event.target.value);
                    clearError('daysPerWeek');
                    setSubmitError(null);
                  }}
                  min={2}
                  max={7}
                  step={1}
                  required
                  readOnly={isBeginnerTemplate}
                  disabled={submitting}
                  aria-invalid={Boolean(errors.daysPerWeek)}
                  aria-describedby={`plan-days-help${errors.daysPerWeek ? ' plan-days-error' : ''}`}
                />
                <p id="plan-days-help" style={styles.fieldHelp}>
                  {isBeginnerTemplate
                    ? `Fixed at 3 sessions for ${selectedTemplate?.generatorVersion}.`
                    : 'Whole number, 2–7.'}
                </p>
                {errors.daysPerWeek && (
                  <p id="plan-days-error" style={styles.fieldError}>
                    {errors.daysPerWeek}
                  </p>
                )}
              </div>

              <div style={styles.field}>
                <label htmlFor="plan-duration-weeks" style={styles.label}>
                  Duration
                </label>
                <input
                  id="plan-duration-weeks"
                  className="cadence-plans-input"
                  style={{
                    ...styles.input,
                    ...(errors.durationWeeks ? styles.inputInvalid : {}),
                    ...(submitting ? styles.inputDisabled : {}),
                  }}
                  type="number"
                  inputMode="numeric"
                  value={durationWeeks}
                  onChange={(event) => {
                    setDurationWeeks(event.target.value);
                    clearError('durationWeeks');
                    setSubmitError(null);
                  }}
                  min={4}
                  max={52}
                  step={1}
                  required
                  disabled={submitting}
                  aria-invalid={Boolean(errors.durationWeeks)}
                  aria-describedby={`plan-duration-help${errors.durationWeeks ? ' plan-duration-error' : ''}`}
                />
                <p id="plan-duration-help" style={styles.fieldHelp}>
                  Whole number, 4–52 weeks.
                </p>
                {errors.durationWeeks && (
                  <p id="plan-duration-error" style={styles.fieldError}>
                    {errors.durationWeeks}
                  </p>
                )}
              </div>
            </div>

            <button
              type="submit"
              className="cadence-plans-button"
              style={{
                ...styles.primaryButton,
                ...(submitting ? styles.primaryButtonDisabled : {}),
              }}
              disabled={submitting}
            >
              {submitting ? 'Creating plan...' : 'Create Plan'}
            </button>
          </form>
        </div>
      )}
      {editPlanId && (
        <section style={styles.activeCard}>
          <h2 style={styles.activeName}>Edit plan</h2>
          <form
            className="cadence-plans-form"
            style={styles.formPanel}
            onSubmit={(e) => {
              e.preventDefault();
              if (!editPlanId) return;
              setPlanActionLoading(true);
              api
                .put<{ data: Plan; error: null }>(`/api/plans/${editPlanId}`, {
                  name: editName || undefined,
                  raceDate: editRaceDate || undefined,
                  ...(editDaysPerWeek ? { daysPerWeek: Number(editDaysPerWeek) } : {}),
                  ...(editDurationWeeks ? { durationWeeks: Number(editDurationWeeks) } : {}),
                })
                .then(() => {
                  setPlanActionLoading(false);
                  setEditPlanId(null);
                  setReloadKey((k) => k + 1);
                })
                .catch((err) => {
                  setPlanActionLoading(false);
                  setPlanActionError(
                    err && typeof err === 'object' && 'message' in err
                      ? `${err.message}`
                      : 'Failed to save changes',
                  );
                });
            }}
            aria-busy={planActionLoading}
          >
            <div style={styles.field}>
              <label htmlFor="edit-plan-name" style={styles.label}>
                Plan name <span style={styles.optional}>(optional)</span>
              </label>
              <input
                id="edit-plan-name"
                className="cadence-plans-input"
                style={styles.input}
                type="text"
                value={editName}
                onChange={(ev) => setEditName(ev.target.value)}
                maxLength={100}
                disabled={planActionLoading}
                placeholder="e.g. Spring 10K"
              />
            </div>
            <div style={styles.numberFields}>
              <div style={styles.field}>
                <label htmlFor="edit-race-date" style={styles.label}>
                  Race date
                </label>
                <input
                  id="edit-race-date"
                  className="cadence-plans-input"
                  style={styles.input}
                  type="date"
                  value={editRaceDate}
                  onChange={(ev) => setEditRaceDate(ev.target.value)}
                  disabled={planActionLoading}
                />
              </div>
              <div style={styles.field}>
                <label htmlFor="edit-days-per-week" style={styles.label}>
                  Days per week
                </label>
                <input
                  id="edit-days-per-week"
                  className="cadence-plans-input"
                  style={styles.input}
                  type="number"
                  min="2"
                  max="7"
                  value={editDaysPerWeek}
                  onChange={(ev) => setEditDaysPerWeek(ev.target.value)}
                  disabled={planActionLoading}
                />
              </div>
              <div style={styles.field}>
                <label htmlFor="edit-duration-weeks" style={styles.label}>
                  Duration (weeks)
                </label>
                <input
                  id="edit-duration-weeks"
                  className="cadence-plans-input"
                  style={styles.input}
                  type="number"
                  min="4"
                  max="52"
                  value={editDurationWeeks}
                  onChange={(ev) => setEditDurationWeeks(ev.target.value)}
                  disabled={planActionLoading}
                />
              </div>
            </div>
            {planActionError && (
              <div style={styles.submitError} role="alert">
                {planActionError}
              </div>
            )}
            <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
              <button
                type="submit"
                style={styles.primaryButton}
                className="cadence-plans-link cadence-plans-button"
                disabled={planActionLoading}
              >
                {planActionLoading ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                style={{
                  ...styles.secondaryButton,
                  marginLeft: '12px',
                }}
                className="cadence-plans-secondary-button"
                onClick={() => setEditPlanId(null)}
                disabled={planActionLoading}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
      {deletePlanId && (
        <section style={styles.activeCard}>
          <h2 style={styles.activeName}>Delete plan</h2>
          <p style={{ marginBottom: '16px', color: 'var(--color-gray-700)' }}>
            This will permanently delete the plan and all its scheduled workouts.
            This action cannot be undone.
          </p>
          {planActionError && (
            <div style={styles.submitError} role="alert">
              {planActionError}
            </div>
          )}
          <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
            <button
              type="button"
              style={{
                ...styles.primaryButton,
                background: 'var(--color-red)',
                borderColor: 'var(--color-red)',
                color: 'var(--color-white)',
              }}
              className="cadence-plans-link cadence-plans-button"
              onClick={() => {
                if (!deletePlanId) return;
                setPlanActionLoading(true);
                api
                  .delete<{ data: { message: string }; error: null }>(`/api/plans/${deletePlanId}`)
                  .then(() => {
                    setPlanActionLoading(false);
                    setDeletePlanId(null);
                    setReloadKey((k) => k + 1);
                  })
                  .catch((err) => {
                    setPlanActionLoading(false);
                    setPlanActionError(
                      err && typeof err === 'object' && 'message' in err
                        ? `${err.message}`
                        : 'Failed to delete plan',
                    );
                  });
              }}
              disabled={planActionLoading}
            >
              {planActionLoading ? 'Deleting...' : 'Delete permanently'}
            </button>
            <button
              type="button"
              style={styles.secondaryButton}
              className="cadence-plans-secondary-button"
              onClick={() => setDeletePlanId(null)}
              disabled={planActionLoading}
            >
              Cancel
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
