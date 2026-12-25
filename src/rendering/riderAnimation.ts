import { PHYSICS } from "../config/gameplay";
import { RENDERING } from "../config/rendering";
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
  | "air" | "jumpTimer" | "landTimer" | "braking" | "tuck" | "steer" | "speed">;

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
