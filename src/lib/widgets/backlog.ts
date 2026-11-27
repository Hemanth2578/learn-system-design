export interface BurstParams {
  /** Steady arrivals per second. */
  readonly baseline: number;
  /** Arrivals per second during the burst. */
  readonly burst: number;
  readonly burstStart: number;
  readonly burstLength: number;
  /** Total seconds to simulate. */
  readonly seconds: number;
}

export function burstProfile(p: BurstParams): number[] {
  return Array.from({ length: p.seconds }, (_, s) =>
    s >= p.burstStart && s < p.burstStart + p.burstLength ? p.burst : p.baseline,
  );
}

/** Messages waiting at the end of each second, given consumers that handle `capacityPerSec` in total. */
export function backlogSeries(arrivalsPerSec: readonly number[], capacityPerSec: number): number[] {
  let waiting = 0;
  return arrivalsPerSec.map((arrivals) => {
    waiting = Math.max(0, waiting + arrivals - capacityPerSec);
    return waiting;
  });
}

/**
 * Whole seconds after `burstEnd` until the queue is empty, or null if it never empties in the window.
 * `series[s]` is the backlog at the END of second s, so the first empty second s means s + 1 - burstEnd seconds have passed.
 */
export function drainSecondsAfter(series: readonly number[], burstEnd: number): number | null {
  if (burstEnd <= 0 ? series[0] === 0 : series[burstEnd - 1] === 0) return 0;
  for (let s = Math.max(0, burstEnd); s < series.length; s++) {
    if (series[s] === 0) return s + 1 - burstEnd;
  }
  return null;
}
