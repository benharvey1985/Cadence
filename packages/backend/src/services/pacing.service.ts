/**
 * Race-day pacing calculator.
 * Derives even splits, negative-split guidance, effort zones, and nutrition cues
 * from a target race pace and distance.
 */

export interface RacePacingGuidance {
  targetPacePerKm: string;
  targetPacePerMile: string;
  evenSplits: Array<{ km: number; split: string; cumulative: string }>;
  negativeSplitGuidance: {
    firstHalfPace: string;
    secondHalfPace: string;
    rationale: string;
  } | null;
  effortZones: {
    start: string;
    middle: string;
    finish: string;
  };
  nutritionCues: Array<{ km: number; cue: string }>;
}

const KM_PER_MILE = 1.60934;
const PACE_REGEX = /^(\d+):(\d{2})\/(km|mi)$/;

/**
 * Parses a pace string (e.g., "5:00/km" or "8:03/mi") into seconds per kilometer.
 * Uses strict regex to prevent ReDoS (threat model T-09-02-01).
 *
 * @param paceStr - Pace string in format "M:SS/km" or "M:SS/mi"
 * @returns Seconds per kilometer (rounded)
 * @throws Error if format is invalid
 */
export function parsePace(paceStr: string): number {
  const trimmed = paceStr.trim();
  const match = PACE_REGEX.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid pace format: ${paceStr}. Expected format: "M:SS/km" or "M:SS/mi"`);
  }
  const minutes = parseInt(match[1], 10);
  const seconds = parseInt(match[2], 10);
  const unit = match[3];
  const totalSec = minutes * 60 + seconds;
  return unit === 'mi' ? Math.round(totalSec / KM_PER_MILE) : totalSec;
}

/**
 * Formats seconds per kilometer into a pace string.
 *
 * @param secPerKm - Pace in seconds per kilometer
 * @param unit - Output unit: 'km' (default) or 'mi'
 * @returns Formatted pace string "M:SS/km" or "M:SS/mi"
 */
export function formatPace(secPerKm: number, unit: 'km' | 'mi' = 'km'): string {
  const sec = unit === 'mi' ? Math.round(secPerKm * KM_PER_MILE) : secPerKm;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}/${unit}`;
}

/**
 * Calculates race-day pacing guidance from target race pace and distance.
 *
 * @param targetRacePace - Target pace string (e.g., "5:00/km") or null for effort-only guidance
 * @param distanceKm - Race distance in kilometers
 * @returns Complete RacePacingGuidance object
 */
export function calculateRacePacing(
  targetRacePace: string | null,
  distanceKm: number,
): RacePacingGuidance {
  // Effort-only guidance when no target pace provided
  if (targetRacePace === null) {
    return {
      targetPacePerKm: '',
      targetPacePerMile: '',
      evenSplits: [],
      negativeSplitGuidance: null,
      effortZones: {
        start: 'RPE 4-5, conversational',
        middle: 'RPE 6-7, controlled',
        finish: 'RPE 8-9, hard',
      },
      nutritionCues: [],
    };
  }

  const paceSecPerKm = parsePace(targetRacePace);
  const targetPacePerKm = formatPace(paceSecPerKm, 'km');
  const targetPacePerMile = formatPace(paceSecPerKm, 'mi');

  // Even splits - round up distance to next whole km for split count
  const splitCount = Math.ceil(distanceKm);
  const evenSplits: Array<{ km: number; split: string; cumulative: string }> = [];

  for (let km = 1; km <= splitCount; km++) {
    const cumulativeSec = paceSecPerKm * km;
    const cumulativeMin = Math.floor(cumulativeSec / 60);
    const cumulativeSecRem = cumulativeSec % 60;
    const cumulative = `${cumulativeMin}:${cumulativeSecRem.toString().padStart(2, '0')}`;

    evenSplits.push({
      km,
      split: targetPacePerKm,
      cumulative,
    });
  }

  // Negative split guidance: first half ~2.5% slower, second half ~2.5% faster
  const firstHalfPaceSec = Math.round(paceSecPerKm * 1.025);
  const secondHalfPaceSec = Math.round(paceSecPerKm * 0.975);

  const negativeSplitGuidance = {
    firstHalfPace: formatPace(firstHalfPaceSec, 'km'),
    secondHalfPace: formatPace(secondHalfPaceSec, 'km'),
    rationale:
      'Negative split strategy: run first half ~2-3% slower than target pace, second half ~2-3% faster. ' +
      'This conserves energy early and allows a strong finish. Total differential ~5%.',
  };

  // Effort zones (static per RESEARCH.md)
  const effortZones = {
    start: 'RPE 4-5, conversational',
    middle: 'RPE 6-7, controlled',
    finish: 'RPE 8-9, hard',
  };

  // Nutrition cues: every 5km for half marathon+, every 3km for 10K and shorter
  const nutritionCues: Array<{ km: number; cue: string }> = [];
  const interval = distanceKm >= 21.1 ? 5 : distanceKm >= 10 ? 5 : 3;

  for (let km = interval; km < distanceKm; km += interval) {
    const cueIndex = (km / interval) % 3;
    const cues = ['Energy gel + water', 'Electrolyte drink', 'Water'];
    nutritionCues.push({
      km,
      cue: cues[cueIndex],
    });
  }

  return {
    targetPacePerKm,
    targetPacePerMile,
    evenSplits,
    negativeSplitGuidance,
    effortZones,
    nutritionCues,
  };
}