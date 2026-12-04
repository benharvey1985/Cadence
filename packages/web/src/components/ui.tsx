import type { CSSProperties, ReactNode } from 'react';

export const cardStyle: CSSProperties = {
  background: 'var(--color-white)',
  border: '1px solid var(--color-gray-200)',
  borderRadius: 'var(--radius-lg)',
  boxShadow: 'var(--shadow-sm)',
  padding: '24px',
};

export const sectionTitleStyle: CSSProperties = {
  fontSize: '15px',
  fontWeight: 600,
  letterSpacing: '-0.01em',
  color: 'var(--color-gray-900)',
  marginBottom: '16px',
};

const actionBase: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '6px',
  minHeight: '40px',
  padding: '9px 16px',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
  fontWeight: 600,
  lineHeight: 1.3,
  textDecoration: 'none',
  cursor: 'pointer',
  transition: 'background-color 150ms ease, border-color 150ms ease, color 150ms ease',
};

export const primaryActionStyle: CSSProperties = {
  ...actionBase,
  border: '1px solid var(--color-primary)',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
};

export const secondaryActionStyle: CSSProperties = {
  ...actionBase,
  border: '1px solid var(--color-gray-300)',
  background: 'var(--color-white)',
  color: 'var(--color-gray-700)',
};

export const ghostActionStyle: CSSProperties = {
  ...actionBase,
  minHeight: '36px',
  padding: '7px 12px',
  border: '1px solid transparent',
  background: 'transparent',
  color: 'var(--color-primary)',
};

export function Card({
  children,
  style,
  className,
}: {
  children: ReactNode;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <div className={className ? `cadence-card ${className}` : 'cadence-card'} style={{ ...cardStyle, ...style }}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  eyebrow,
  action,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  action?: ReactNode;
}) {
  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px 24px',
        marginBottom: '4px',
      }}
    >
      <div style={{ minWidth: 0 }}>
        {eyebrow && (
          <p
            style={{
              fontSize: '11px',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: 'var(--color-gray-500)',
              marginBottom: '8px',
            }}
          >
            {eyebrow}
          </p>
        )}
        <h1
          style={{
            fontSize: 'clamp(24px, 3.2vw, 32px)',
            lineHeight: 1.12,
            fontWeight: 700,
            letterSpacing: '-0.035em',
            color: 'var(--color-gray-900)',
            marginBottom: description ? '8px' : 0,
          }}
        >
          {title}
        </h1>
        {description && (
          <p
            style={{
              color: 'var(--color-gray-600)',
              fontSize: '14px',
              lineHeight: 1.55,
              maxWidth: '62ch',
            }}
          >
            {description}
          </p>
        )}
      </div>
      {action && <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>{action}</div>}
    </header>
  );
}

export function SectionHeading({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        marginBottom: '16px',
      }}
    >
      <h2 style={{ ...sectionTitleStyle, marginBottom: 0 }}>{title}</h2>
      {action}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
}) {
  const tones: Record<string, CSSProperties> = {
    neutral: { background: 'var(--color-gray-100)', color: 'var(--color-gray-600)' },
    primary: { background: 'var(--color-primary-soft)', color: 'var(--color-primary)' },
    success: { background: 'var(--color-green-light)', color: 'var(--color-green)' },
    warning: { background: 'var(--color-amber-light)', color: 'var(--color-amber)' },
    danger: { background: 'var(--color-red-light)', color: 'var(--color-red)' },
  };
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 9px',
        borderRadius: '999px',
        fontSize: '11px',
        fontWeight: 600,
        lineHeight: 1.5,
        letterSpacing: '0.01em',
        ...tones[tone],
      }}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
      <p style={{ fontSize: '16px', fontWeight: 600, lineHeight: 1.35, color: 'var(--color-gray-900)' }}>
        {title}
      </p>
      <p
        style={{
          fontSize: '14px',
          lineHeight: 1.6,
          color: 'var(--color-gray-600)',
          maxWidth: '58ch',
        }}
      >
        {description}
      </p>
      {children && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '14px' }}>
          {children}
        </div>
      )}
    </div>
  );
}

/** Full-screen split layout used by sign in and registration. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="cadence-auth">
      <aside className="cadence-auth-brand" aria-hidden="true">
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '18px',
            fontWeight: 700,
            letterSpacing: '-0.03em',
          }}
        >
          <span
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '10px',
              background: 'rgba(255,255,255,0.16)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BrandGlyph size={18} />
          </span>
          Cadence
        </div>

        <div className="cadence-auth-copy">
          <h1>Run the week you planned.</h1>
          <p>
            Cadence builds each week from your race date, then adapts the next one from what you
            actually ran — mileage, pace, effort and how you felt.
          </p>
          <PaceLine />
        </div>

        <p style={{ position: 'relative', zIndex: 1, fontSize: '12px', color: 'rgba(232,239,255,0.55)' }}>
          Training plans that listen to your legs.
        </p>
      </aside>
      <main className="cadence-auth-panel">
        <div className="cadence-auth-mobile-brand">
          <span
            style={{
              width: '30px',
              height: '30px',
              borderRadius: '9px',
              background: 'var(--color-primary)',
              color: 'var(--color-white)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BrandGlyph size={18} />
          </span>
          Cadence
        </div>
        {children}
      </main>
    </div>
  );
}

/* ---------- Form primitives ---------- */
export const fieldLabelStyle: CSSProperties = {
  display: 'block',
  fontSize: '13px',
  fontWeight: 600,
  color: 'var(--color-gray-700)',
  marginBottom: '6px',
};

export const textInputStyle: CSSProperties = {
  width: '100%',
  minHeight: '42px',
  padding: '10px 12px',
  border: '1px solid var(--color-gray-300)',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
  background: 'var(--color-white)',
  color: 'var(--color-gray-900)',
};

export const formErrorStyle: CSSProperties = {
  padding: '10px 12px',
  background: 'var(--color-red-light)',
  color: 'var(--color-red)',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-border-red)',
  fontSize: '13px',
  lineHeight: 1.5,
  marginBottom: '16px',
};

export const submitButtonStyle: CSSProperties = {
  width: '100%',
  minHeight: '44px',
  padding: '10px 16px',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  border: '1px solid var(--color-primary)',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
  fontWeight: 600,
  cursor: 'pointer',
};

export function BrandGlyph({ size = 18 }: { size?: number }) {  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 15.5c3.2 0 3.6-7 6.8-7s3.6 7 6.8 7 3.6-7 4.4-7"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PaceLine() {
  return (
    <svg
      viewBox="0 0 420 120"
      width="100%"
      height="120"
      fill="none"
      aria-hidden="true"
      style={{ marginTop: '40px', display: 'block', opacity: 0.9 }}
    >
      <path
        d="M2 96 C 52 96, 58 30, 104 34 S 150 90, 196 78 S 248 18, 292 26 S 340 72, 418 22"
        stroke="rgba(255,255,255,0.9)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M2 96 C 52 96, 58 30, 104 34 S 150 90, 196 78 S 248 18, 292 26 S 340 72, 418 22"
        stroke="rgba(255,255,255,0.18)"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <circle cx="418" cy="22" r="5" fill="#fbbf24" />
    </svg>
  );
}
