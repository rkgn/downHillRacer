export type GroundCoinTrail = Readonly<{
  /** Start and end fractions of course length. Spacing and stagger are in metres. */
  start: number;
  end: number;
  spacing: number;
  /** Signed fractions of usable paved half-width. */
  offsets: readonly number[];
  stagger?: number;
  curve?: Readonly<{ amplitude: number; wavelength: number }>;
}>;

export type RampCoinTrails = Readonly<{
  /** Reference approach speed in m/s, and sample times in seconds after takeoff. */
  speed: number;
  start: number;
  interval: number;
  count: number;
  /** Takeoff offsets in metres. Each trail follows its own reference trajectory. */
  offsets: readonly number[];
  magnet?: Readonly<{ offset: number; time: number }>;
}>;

export function benchmarkCoinTrails(spacing: number): readonly GroundCoinTrail[] {
  return [
    { start: 0.025, end: 0.19, spacing, offsets: [0] },
    { start: 0.19, end: 0.34, spacing, offsets: [0], curve: { amplitude: 0.45, wavelength: 62 } },
    { start: 0.34, end: 0.48, spacing, offsets: [0] },
    { start: 0.48, end: 0.76, spacing, offsets: [-0.35, 0.35], stagger: spacing / 2 },
    { start: 0.76, end: 0.98, spacing, offsets: [-0.5, 0, 0.5] },
  ];
}

export const BENCHMARK_RAMP_TRAILS: RampCoinTrails = {
  speed: 21, start: 0.12, interval: 0.095, count: 10, offsets: [-1.35, 0, 1.35],
  magnet: { offset: 0, time: 0.355 },
};
