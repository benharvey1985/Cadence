export function getElapsedMilliseconds(
  accumulatedMs: number,
  startedAtMs: number | null,
  nowMs: number,
): number {
  const runningElapsed =
    startedAtMs === null ? 0 : Math.max(0, nowMs - startedAtMs);

  return Math.max(0, accumulatedMs) + runningElapsed;
}

export function formatElapsedTime(milliseconds: number): string {
  const totalSeconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => value.toString().padStart(2, '0'))
    .join(':');
}

export function toDurationMinutes(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) {
    return '0.00';
  }

  return (milliseconds / 60_000).toFixed(2);
}
