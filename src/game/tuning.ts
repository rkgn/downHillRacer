/**
 * Tuning knobs for Downhill Legends.
 * Change these to alter speed, steering, camera, and star pacing.
 * Star target times themselves live on each course in courses.ts.
 */
export const TUNING = {
  /** Downhill pull. Higher = faster acceleration on steep sections. */
  gravity: 28,
  /** Extra forward push so flats still roll. */
  basePush: 6.5,
  /** Speed cap while standing tall. */
  maxSpeed: 34,
  /** Speed cap while tucked. */
  maxSpeedTuck: 44,
  /** Quadratic drag. Lower = faster top speed. */
  drag: 0.012,
  /** Drag multiplier while tucked (less drag). */
  tuckDrag: 0.55,
  /** How quickly steer input becomes lateral speed. */
  steerAccel: 26,
  /** Lateral grip. Higher = snappier, less slide. */
  grip: 7.2,
  /** Grip multiplier while tucked (slide more). */
  tuckGrip: 0.62,
  /** Touch drag distance in px that equals full steer. */
  steerPixels: 78,
  /** Keyboard steer ramp, units per second. */
  keySteerRate: 3.4,
  /** Launch boost added by a ramp, scaled by speed. */
  rampBoost: 0.55,
  /** Upward launch from a ramp. */
  rampLift: 11.2,
  /** Boost pad speed add. */
  boostAdd: 9,
  /** Boost duration feel is instant speed; this is the cap bump. */
  boostCap: 6,
  /** Crash if airborne and you drop this far below the road. */
  fallDepth: 7,
  /** Extra half-width forgiveness before an edge fall. */
  edgeGrace: 0.15,
  /** Camera follow distance. */
  camBack: 3.55,
  /** Camera height. */
  camHeight: 1.72,
  /** Look-ahead distance. */
  camLook: 8.5,
  /** Base field of view. */
  fovBase: 62,
  /** Extra FOV at top speed. */
  fovKick: 16,
  /** Ghost sample rate, Hz. */
  ghostHz: 20,
  /** Seconds of crash tumble before the retry prompt is tappable. */
  crashLock: 0.85,
  /** Pixel ratio caps by quality tier. */
  pixelRatio: { low: 1, medium: 1.35, high: 1.75 },
};

export type QualityTier = "low" | "medium" | "high";

export function detectQuality(): QualityTier {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency || 4;
  const mobile = matchMedia("(pointer: coarse)").matches || Math.min(innerWidth, innerHeight) < 820;
  if (mobile || mem <= 3 || cores <= 4) return "low";
  if (mem <= 6 || cores <= 6) return "medium";
  return "high";
}
