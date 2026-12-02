import { useEffect, useState, type CSSProperties } from 'react';
import { api } from '../api/client';

interface Celebration {
  id: string;
  kind: 'personal_record' | 'streak';
  title: string;
  detail: string;
  createdAt: string;
}

const MAX_VISIBLE = 3;
const EXIT_MS = 120;

const styles: Record<string, CSSProperties> = {
  stack: {
    position: 'fixed',
    right: '24px',
    bottom: '24px',
    width: '320px',
    maxWidth: 'calc(100vw - 48px)',
    zIndex: 900,
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
  },
  headerText: {
    fontSize: '13px',
    lineHeight: 1.4,
    fontWeight: 600,
    color: 'var(--color-gray-600)',
    fontVariantNumeric: 'tabular-nums',
  },
  dismissAll: {
    border: 0,
    padding: 0,
    background: 'transparent',
    color: 'var(--color-gray-600)',
    fontSize: '13px',
    lineHeight: 1.4,
    fontWeight: 600,
    textDecoration: 'underline',
    textUnderlineOffset: '3px',
    cursor: 'pointer',
  },
  toast: {
    width: '100%',
    padding: '16px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-md)',
  },
  toastHead: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '8px',
  },
  toastTitle: {
    fontSize: '14px',
    lineHeight: 1.5,
    fontWeight: 600,
    color: 'var(--color-gray-900)',
    overflowWrap: 'anywhere',
  },
  toastDetail: {
    marginTop: '2px',
    fontSize: '13px',
    lineHeight: 1.5,
    color: 'var(--color-gray-600)',
    fontVariantNumeric: 'tabular-nums',
    overflowWrap: 'anywhere',
  },
  dismiss: {
    flexShrink: 0,
    width: '32px',
    height: '32px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 0,
    borderRadius: 'var(--radius-sm)',
    background: 'transparent',
    color: 'var(--color-gray-500)',
    fontSize: '18px',
    lineHeight: 1,
    fontWeight: 600,
    cursor: 'pointer',
  },
};

const componentStyles = `
  .cadence-celebration-dismiss:hover {
    color: var(--color-gray-900);
  }
  .cadence-celebration-toast {
    animation: cadence-celebration-in 180ms ease-out;
  }
  .cadence-celebration-toast.is-exiting {
    animation: cadence-celebration-out 120ms ease-in forwards;
  }
  @keyframes cadence-celebration-in {
    from { transform: translateY(8px); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }
  @keyframes cadence-celebration-out {
    from { opacity: 1; }
    to { opacity: 0; }
  }
  @media (max-width: 540px) {
    .cadence-celebration-stack {
      right: 16px;
      left: 16px;
      bottom: 16px;
      width: auto;
      max-height: 60vh;
      overflow-y: auto;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .cadence-celebration-toast,
    .cadence-celebration-toast.is-exiting {
      animation: none;
    }
  }
`;

export function MilestoneCelebrationStack() {
  const [pending, setPending] = useState<Celebration[]>([]);
  const [regionReady, setRegionReady] = useState(false);
  const [exitingIds, setExitingIds] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;

    api.get<{ pending: Celebration[] }>('/celebrations')
      .then((response) => {
        if (!cancelled) setPending(response.data.pending ?? []);
      })
      .catch((error: unknown) => {
        console.error('Could not load milestone celebrations', error);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const hasPending = pending.length > 0;

  useEffect(() => {
    if (!hasPending) {
      setRegionReady(false);
      return;
    }
    // Fill the live region one commit after it mounts so screen readers announce it.
    const frame = window.requestAnimationFrame(() => setRegionReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, [hasPending]);

  const acknowledge = (id: string) => {
    api.post(`/celebrations/${id}/seen`, {}).catch((error: unknown) => {
      console.error('Could not acknowledge milestone celebration', error);
    });
  };

  const dismissOne = (id: string) => {
    setExitingIds((current) => (current.includes(id) ? current : [...current, id]));
    window.setTimeout(() => {
      setPending((current) => current.filter((item) => item.id !== id));
      setExitingIds((current) => current.filter((item) => item !== id));
    }, EXIT_MS);
    acknowledge(id);
  };

  const dismissAll = () => {
    const ids = pending.map((item) => item.id);
    setExitingIds([]);
    setPending([]);
    for (const id of ids) acknowledge(id);
  };

  if (!hasPending) return null;

  const total = pending.length;
  const ordered = pending.slice(0, MAX_VISIBLE).reverse();

  return (
    <>
      <style>{componentStyles}</style>
      <section
        className="cadence-celebration-stack"
        style={styles.stack}
        role="region"
        aria-label="Milestone celebrations"
        aria-live="polite"
        aria-atomic="false"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && ordered.length > 0) {
            event.stopPropagation();
            dismissOne(ordered[0].id);
          }
        }}
      >
        {regionReady && (
          <>
            {total >= 2 && (
              <div style={styles.header}>
                <span style={styles.headerText}>{total} milestones</span>
                <button
                  type="button"
                  className="cadence-celebration-dismiss"
                  style={styles.dismissAll}
                  onClick={dismissAll}
                >
                  Dismiss all
                </button>
              </div>
            )}
            {ordered.map((celebration) => {
              const title = celebration.title?.trim()
                || (celebration.kind === 'streak' ? 'Running streak milestone' : 'New personal record');
              const detail = celebration.detail?.trim() ?? '';
              const accent = celebration.kind === 'streak'
                ? 'var(--color-primary)'
                : 'var(--color-green)';
              return (
                <article
                  key={celebration.id}
                  className={`cadence-celebration-toast${exitingIds.includes(celebration.id) ? ' is-exiting' : ''}`}
                  style={{ ...styles.toast, borderLeft: `4px solid ${accent}` }}
                >
                  <div style={styles.toastHead}>
                    <p style={styles.toastTitle}>{title}</p>
                    <button
                      type="button"
                      className="cadence-celebration-dismiss"
                      style={styles.dismiss}
                      aria-label={`Dismiss: ${title}`}
                      onClick={() => dismissOne(celebration.id)}
                    >
                      ×
                    </button>
                  </div>
                  {detail ? <p style={styles.toastDetail}>{detail}</p> : null}
                </article>
              );
            })}
          </>
        )}
      </section>
    </>
  );
}
