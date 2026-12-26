import { PHYSICS } from "../config/gameplay";
import { RENDERING, TRICKS } from "../config/rendering";
import { MathUtils } from "three";
import type { Racer } from "../race/race";

type ClipSettings = { fade: number; once?: boolean; seconds?: number };

export const RIDER_CLIPS = {
  Idle: { fade: 0.22 },
  Push: { fade: 0.09, once: true },
  Cruise: { fade: 0.18 },
  CarveLeft: { fade: 0.16 },
  CarveRight: { fade: 0.16 },
  Tuck: { fade: 0.22 },
  Jump: { fade: 0.05, once: true, seconds: PHYSICS.jump.animationSeconds },
  Air: { fade: 0.1 },
  Land: { fade: 0.09, once: true, seconds: PHYSICS.jump.landSeconds },
  Crash: { fade: 0.08, once: true },
  Celebrate: { fade: 0.16, once: true },
} as const satisfies Record<string, ClipSettings>;

export type RiderClip = keyof typeof RIDER_CLIPS;
export type FaceName = "Determined" | "Surprised" | "Excited" | "Worried" | "Disappointed" | "Neutral";

export type RideState = Pick<Racer, "crashed" | "remounting" | "finished" | "place" | "finishElapsed"
  | "flightTime" | "flightBudget" | "takeoffLat" | "rampAir"
  | "air" | "jumpTimer" | "landTimer" | "landingImpact" | "braking" | "tuck" | "steer" | "speed">;

export type Trick = "Ollie" | "Indy" | "Melon" | "Kickflip" | "Heelflip";

export function selectTrick(seconds: number, offset: number): Trick {
  if (seconds < TRICKS.grabSeconds) return "Ollie";
  if (seconds >= TRICKS.flipSeconds && Math.abs(offset) < TRICKS.flipHalfWidth) {
    return offset < 0 ? "Heelflip" : "Kickflip";
  }
  return offset < 0 ? "Melon" : "Indy";
}

export function trickPose(racer: RideState) {
  if (!racer.air || !racer.rampAir || !(racer.flightBudget > 0)) return;
  const name = selectTrick(racer.flightBudget, racer.takeoffLat);
  const t = racer.flightTime / racer.flightBudget;
  const { ollie, grab, flip } = TRICKS;
  const ease = (a: number, b: number) => MathUtils.smoothstep(t, a, b);
  const grabWeight = name === "Indy" || name === "Melon"
    ? ease(grab.start, grab.hold) * (1 - ease(grab.release, grab.ready)) : 0;
  const direction = name === "Kickflip" ? 1 : name === "Heelflip" ? -1 : 0;
  const release = direction ? ease(flip.start, flip.rollStart) * (1 - ease(flip.rollEnd, flip.catch)) : 0;
  const roll = direction * ease(flip.rollStart, flip.rollEnd) * 2 * Math.PI;
  const flick = direction * ease(flip.start, flip.rollStart) * (1 - ease(flip.rollStart, flip.flickEnd));
  const tuck = name === "Ollie" ? ease(0, ollie.peak) * (1 - ease(ollie.peak, ollie.release))
    * MathUtils.smoothstep(racer.flightBudget, PHYSICS.jump.animationSeconds, 2 * PHYSICS.jump.animationSeconds) : 0;
  return { name, grabWeight, release, roll, flick, tuck };
}

export function selectRiderClip(racer: RideState, phase: number, countdown: number | null, previous: RiderClip | ""): RiderClip {
  if (racer.crashed && !racer.remounting) return "Crash";
  if (racer.remounting) return "Idle";
  if (countdown !== null) return countdown < 1.1 ? "Tuck" : "Idle";
  if (racer.air) return racer.jumpTimer > 0 ? "Jump" : "Air";
  if (racer.landTimer > 0) return "Land";
  if (racer.finished) {
    if (racer.place === 1 || (racer.place === 2 && racer.finishElapsed < 1.15)) return "Celebrate";
    return racer.speed > PHYSICS.finish.stopSpeed ? "Cruise" : "Idle";
  }
  if (phase >= 0 || racer.braking === "foot") return "Push";
  const { carveEnter, carveExit, carveMinSpeed } = RENDERING.rider;
  if (racer.speed >= carveMinSpeed) {
    // The authored Left pose leans toward +X in the board's coordinate frame.
    if (racer.steer > (previous === "CarveLeft" ? carveExit : carveEnter)) return "CarveLeft";
    if (racer.steer < -(previous === "CarveRight" ? carveExit : carveEnter)) return "CarveRight";
  }
  return racer.tuck && racer.speed >= PHYSICS.riding.tuckMinSpeed ? "Tuck" : "Cruise";
}
