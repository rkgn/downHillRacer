import { PHYSICS } from "../config/gameplay";
import { RENDERING, TRICKS } from "../config/rendering";
import { MathUtils } from "three";
import type { Racer } from "../race/race";
import { intersectionTime, type JumpTrick } from "../race/stages";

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
  | "air" | "jumpTimer" | "landTimer" | "landingImpact" | "braking" | "tuck" | "steer" | "speed" | "gapFlight"
  | "connectedRamp" | "stuntBudget">;

export type Trick = JumpTrick;

export function selectTrick(seconds: number, offset: number, eligible?: readonly Trick[]): Trick {
  if (seconds < TRICKS.grabSeconds) return "Ollie";
  const allows = (trick: Trick) => eligible?.includes(trick) ?? true;
  if (seconds >= TRICKS.flipSeconds && Math.abs(offset) < TRICKS.flipHalfWidth) {
    const [preferred, alternate] = offset < 0 ? ["Heelflip", "Kickflip"] as const : ["Kickflip", "Heelflip"] as const;
    if (allows(preferred)) return preferred;
    if (allows(alternate)) return alternate;
  }
  const [preferred, alternate] = offset < 0 ? ["Melon", "Indy"] as const : ["Indy", "Melon"] as const;
  return allows(preferred) ? preferred : allows(alternate) ? alternate : "Ollie";
}

export function trickPose(racer: RideState) {
  if (!racer.air || !racer.rampAir || !(racer.flightBudget > 0)) return;
  const flight = racer.gapFlight;
  const cinematic = Boolean(flight && racer.flightBudget >= 2);
  const advanced = racer.connectedRamp?.advanced;
  const allowed = flight?.gap.definition.tricks ?? advanced?.tricks;
  const rollConfig = TRICKS.bodyRoll;
  const rotation = advanced?.tilt ? advanced.tilt > 0 ? "BodyRollLeft" : "BodyRollRight" : undefined;
  const rollEligible = rotation && advanced?.tricks.includes(rotation)
    && racer.stuntBudget >= Math.max(rollConfig.minimumSeconds, advanced.minAirtime);
  const name = rollEligible ? rotation : flight && racer.flightBudget < (flight.gap.definition.minAirtime ?? 0)
    ? "Ollie" : selectTrick(racer.flightBudget, racer.takeoffLat, allowed);
  const t = racer.flightTime / racer.flightBudget;
  const { ollie, grab, flip } = TRICKS;
  const ease = (a: number, b: number) => MathUtils.smoothstep(t, a, b);
  let grabWeight = 0;
  if (name === "Indy" || name === "Melon") {
    grabWeight = ease(grab.start, grab.hold) * (1 - ease(grab.release, grab.ready));
    if (flight && cinematic) {
      const window = TRICKS.cinematicGrab;
      const remaining = Math.min(racer.flightBudget - racer.flightTime,
        intersectionTime(flight.gap, flight.position, flight.velocity) ?? 0);
      grabWeight = MathUtils.smoothstep(racer.flightTime, window.reachStart, window.heldAt)
        * MathUtils.smoothstep(remaining, window.readyBefore, window.releaseBefore);
    }
  }
  const direction = name === "Kickflip" ? 1 : name === "Heelflip" ? -1 : 0;
  const release = direction ? ease(flip.start, flip.rollStart) * (1 - ease(flip.rollEnd, flip.catch)) : 0;
  const roll = direction * ease(flip.rollStart, flip.rollEnd) * 2 * Math.PI;
  const flick = direction * ease(flip.start, flip.rollStart) * (1 - ease(flip.rollStart, flip.flickEnd));
  const tuck = name === "Ollie" ? ease(0, ollie.peak) * (1 - ease(ollie.peak, ollie.release))
    * MathUtils.smoothstep(racer.flightBudget, PHYSICS.jump.animationSeconds, 2 * PHYSICS.jump.animationSeconds) : 0;
  const bodyDirection = name === "BodyRollLeft" ? 1 : name === "BodyRollRight" ? -1 : 0;
  const bodyRoll = bodyDirection * ease(rollConfig.start, rollConfig.complete) * 2 * Math.PI;
  const bodyCrouch = bodyDirection ? ease(0.03, 0.22) * (1 - ease(0.6, 0.87)) : 0;
  return { name, grabWeight, release, roll, flick, tuck, cinematic, bodyRoll, bodyCrouch };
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
