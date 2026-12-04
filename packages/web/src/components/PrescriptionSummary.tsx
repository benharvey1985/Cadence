import type { CSSProperties } from 'react';
import type { WorkoutPrescription } from '../types/training';
import { getPrescriptionMinutes, summarizePrescription } from '../utils/training';

interface PrescriptionSummaryProps {
  prescription: WorkoutPrescription;
  plannedDurationMinutes?: number | null;
}

const styles: Record<string, CSSProperties> = {
  summary: {
    display: 'flex',
    flexDirection: 'column',
    gap: '3px',
    minWidth: 0,
  },
  segments: {
    color: 'var(--color-gray-800)',
    fontSize: '11px',
    lineHeight: 1.45,
    overflowWrap: 'anywhere',
  },
  total: {
    color: 'var(--color-gray-600)',
    fontSize: '11px',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
  },
};

export function PrescriptionSummary({
  prescription,
  plannedDurationMinutes,
}: PrescriptionSummaryProps) {
  const minutes = getPrescriptionMinutes(prescription, plannedDurationMinutes);

  return (
    <div style={styles.summary}>
      <span style={styles.segments}>{summarizePrescription(prescription)}</span>
      <span style={styles.total}>
        {minutes !== null && `${minutes} min total · `}Stage {prescription.stageIndex + 1}
      </span>
    </div>
  );
}
