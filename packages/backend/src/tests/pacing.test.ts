import { describe, expect, it } from 'vitest';
import {
  parsePace,
  formatPace,
  calculateRacePacing,
  type RacePacingGuidance,
} from '../services/pacing.service';

const TARGET_PACE_KM = '5:00/km';
const TARGET_PACE_MI = '8:03/mi';
const DISTANCES = { '5k': 5, '10k': 10, half: 21.1, full: 42.2 };

describe('parsePace', () => {
  it('parses valid km pace to seconds per km', () => {
    expect(parsePace('5:00/km')).toBe(300);
    expect(parsePace('4:30/km')).toBe(270);
    expect(parsePace('6:15/km')).toBe(375);
  });

  it('parses valid mi pace and converts to seconds per km', () => {
    // 8:03/mi = 483 sec/mi = 300 sec/km (483 / 1.60934 ≈ 300)
    expect(parsePace('8:03/mi')).toBe(300);
    // 7:00/mi = 420 sec/mi = 261 sec/km
    expect(parsePace('7:00/mi')).toBe(261);
  });

  it('handles edge case: 0:00/km', () => {
    expect(parsePace('0:00/km')).toBe(0);
  });

  it('handles edge case: 59:59/km', () => {
    expect(parsePace('59:59/km')).toBe(3599);
  });

  it('throws on invalid format (missing unit)', () => {
    expect(() => parsePace('5:00')).toThrow('Invalid pace format');
  });

  it('throws on invalid format (wrong separator)', () => {
    expect(() => parsePace('5.00/km')).toThrow('Invalid pace format');
  });

  it('throws on invalid format (seconds not two digits)', () => {
    expect(() => parsePace('5:0/km')).toThrow('Invalid pace format');
  });

  it('throws on invalid format (invalid unit)', () => {
    expect(() => parsePace('5:00/m')).toThrow('Invalid pace format');
  });

  it('throws on invalid format (empty string)', () => {
    expect(() => parsePace('')).toThrow('Invalid pace format');
  });

  it('throws on invalid format (whitespace only)', () => {
    expect(() => parsePace('   ')).toThrow('Invalid pace format');
  });

  it('trims whitespace before parsing', () => {
    expect(parsePace('  5:00/km  ')).toBe(300);
  });
});

describe('formatPace', () => {
  it('formats seconds per km to km format', () => {
    expect(formatPace(300, 'km')).toBe('5:00/km');
    expect(formatPace(270, 'km')).toBe('4:30/km');
    expect(formatPace(375, 'km')).toBe('6:15/km');
    expect(formatPace(0, 'km')).toBe('0:00/km');
  });

  it('formats seconds per km to mi format (converts)', () => {
    // 300 sec/km * 1.60934 = 482.8 ≈ 483 sec/mi = 8:03/mi
    expect(formatPace(300, 'mi')).toBe('8:03/mi');
    // 261 sec/km * 1.60934 = 420 sec/mi = 7:00/mi
    expect(formatPace(261, 'mi')).toBe('7:00/mi');
  });

  it('zero-pads seconds', () => {
    expect(formatPace(301, 'km')).toBe('5:01/km');
    expect(formatPace(309, 'km')).toBe('5:09/km');
    expect(formatPace(359, 'km')).toBe('5:59/km');
  });

  it('round-trip with parsePace for km', () => {
    const paces = ['5:00/km', '4:30/km', '6:15/km', '0:00/km', '59:59/km'];
    for (const pace of paces) {
      const sec = parsePace(pace);
      const formatted = formatPace(sec, 'km');
      expect(formatted).toBe(pace);
    }
  });

  it('round-trip with parsePace for mi', () => {
    const paces = ['8:03/mi', '7:00/mi', '9:30/mi'];
    for (const pace of paces) {
      const sec = parsePace(pace);
      const formatted = formatPace(sec, 'mi');
      expect(formatted).toBe(pace);
    }
  });

  it('defaults to km when unit not specified', () => {
    expect(formatPace(300)).toBe('5:00/km');
  });
});

describe('calculateRacePacing - with targetRacePace', () => {
  const targetPace = TARGET_PACE_KM; // 5:00/km = 300 sec/km

  it('returns correct structure for 5K (5km)', () => {
    const result = calculateRacePacing(targetPace, DISTANCES['5k']);

    expect(result.targetPacePerKm).toBe('5:00/km');
    expect(result.targetPacePerMile).toBe('8:03/mi');
    expect(result.evenSplits).toHaveLength(5);
    expect(result.negativeSplitGuidance).not.toBeNull();
    expect(result.effortZones).toEqual({
      start: 'RPE 4-5, conversational',
      middle: 'RPE 6-7, controlled',
      finish: 'RPE 8-9, hard',
    });
    expect(result.nutritionCues.length).toBeGreaterThan(0);
  });

  it('returns correct structure for 10K (10km)', () => {
    const result = calculateRacePacing(targetPace, DISTANCES['10k']);

    expect(result.evenSplits).toHaveLength(10);
    expect(result.negativeSplitGuidance).not.toBeNull();
    expect(result.effortZones).toEqual({
      start: 'RPE 4-5, conversational',
      middle: 'RPE 6-7, controlled',
      finish: 'RPE 8-9, hard',
    });
  });

  it('returns correct structure for Half Marathon (21.1km) - rounds up splits', () => {
    const result = calculateRacePacing(targetPace, DISTANCES.half);

    expect(result.evenSplits).toHaveLength(22); // ceil(21.1) = 22
    expect(result.negativeSplitGuidance).not.toBeNull();
  });

  it('returns correct structure for Marathon (42.2km) - rounds up splits', () => {
    const result = calculateRacePacing(targetPace, DISTANCES.full);

    expect(result.evenSplits).toHaveLength(43); // ceil(42.2) = 43
    expect(result.negativeSplitGuidance).not.toBeNull();
  });

  it('even splits match target pace within ±1 sec/km', () => {
    const result = calculateRacePacing(targetPace, DISTANCES.half);

    for (const split of result.evenSplits) {
      const splitSec = parsePace(split.split);
      expect(Math.abs(splitSec - 300)).toBeLessThanOrEqual(1);
    }
  });

  it('cumulative times are correct', () => {
    const result = calculateRacePacing(targetPace, 10);

    // 1km: 5:00, 2km: 10:00, ..., 10km: 50:00
    expect(result.evenSplits[0].cumulative).toBe('5:00');
    expect(result.evenSplits[1].cumulative).toBe('10:00');
    expect(result.evenSplits[4].cumulative).toBe('25:00');
    expect(result.evenSplits[9].cumulative).toBe('50:00');
  });

  it('negative split guidance shows ~2-3% faster second half', () => {
    const result = calculateRacePacing(targetPace, DISTANCES.half);

    const guidance = result.negativeSplitGuidance!;
    const firstHalfSec = parsePace(guidance.firstHalfPace);
    const secondHalfSec = parsePace(guidance.secondHalfPace);

    // First half should be ~2.5% slower (1.025x), second half ~2.5% faster (0.975x)
    expect(firstHalfSec).toBeCloseTo(300 * 1.025, -1); // ~307-308 sec/km
    expect(secondHalfSec).toBeCloseTo(300 * 0.975, -1); // ~292-293 sec/km

    // Differential should be ~5% total
    const diffPct = (firstHalfSec - secondHalfSec) / 300;
    expect(diffPct).toBeGreaterThan(0.04);
    expect(diffPct).toBeLessThan(0.06);
  });

  it('negative split guidance includes rationale', () => {
    const result = calculateRacePacing(targetPace, DISTANCES.half);

    expect(result.negativeSplitGuidance!.rationale.toLowerCase()).toContain('negative split');
    expect(result.negativeSplitGuidance!.rationale).toContain('2-3%');
  });

  it('effort zones are present with correct RPE strings', () => {
    const result = calculateRacePacing(targetPace, DISTANCES.half);

    expect(result.effortZones.start).toBe('RPE 4-5, conversational');
    expect(result.effortZones.middle).toBe('RPE 6-7, controlled');
    expect(result.effortZones.finish).toBe('RPE 8-9, hard');
  });

  it('nutrition cues at appropriate intervals for half marathon (every 5km)', () => {
    const result = calculateRacePacing(targetPace, DISTANCES.half);

    const cueKms = result.nutritionCues.map((c) => c.km);
    expect(cueKms).toContain(5);
    expect(cueKms).toContain(10);
    expect(cueKms).toContain(15);
    expect(cueKms).toContain(20);
    // Should not exceed race distance
    expect(cueKms.every((km) => km <= 21.1)).toBe(true);
  });

  it('nutrition cues at appropriate intervals for 10K (every 3-5km)', () => {
    const result = calculateRacePacing(targetPace, DISTANCES['10k']);

    const cueKms = result.nutritionCues.map((c) => c.km);
    // For 10K, cues at 3, 6, 9 or 5, 10
    expect(cueKms.length).toBeGreaterThan(0);
    expect(cueKms.every((km) => km <= 10)).toBe(true);
  });

  it('nutrition cues include appropriate cue text', () => {
    const result = calculateRacePacing(targetPace, DISTANCES.half);

    for (const cue of result.nutritionCues) {
      expect(cue.cue).toMatch(/gel|water|electrolyte|fluid/i);
    }
  });
});

describe('calculateRacePacing - without targetRacePace (null)', () => {
  it('returns effort zones only', () => {
    const result = calculateRacePacing(null, DISTANCES.half);

    expect(result.effortZones).toEqual({
      start: 'RPE 4-5, conversational',
      middle: 'RPE 6-7, controlled',
      finish: 'RPE 8-9, hard',
    });
  });

  it('returns empty evenSplits array', () => {
    const result = calculateRacePacing(null, DISTANCES.half);

    expect(result.evenSplits).toEqual([]);
  });

  it('returns null negativeSplitGuidance', () => {
    const result = calculateRacePacing(null, DISTANCES.half);

    expect(result.negativeSplitGuidance).toBeNull();
  });

  it('returns empty nutritionCues array', () => {
    const result = calculateRacePacing(null, DISTANCES.half);

    expect(result.nutritionCues).toEqual([]);
  });

  it('targetPacePerKm and targetPacePerMile are empty strings', () => {
    const result = calculateRacePacing(null, DISTANCES.half);

    expect(result.targetPacePerKm).toBe('');
    expect(result.targetPacePerMile).toBe('');
  });
});