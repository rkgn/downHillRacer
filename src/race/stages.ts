import * as THREE from "three";
import { PHYSICS } from "../config/gameplay";
import { SKATEBOARDS, STARTER_BOARD } from "../content/equipment";
import { clamp } from "../shared/math";
import { compileRoad, type RoadProfile, type RoadSectionDefinition, type SectionedRoad, type TrackSample } from "./road";
import type { EnvironmentZoneDefinition } from "../content/environments";

type Stage = Readonly<{
  id: string;
  environment: EnvironmentZoneDefinition["environment"];
  sections: readonly RoadSectionDefinition[];
  initial?: RoadProfile;
}>;

const CINEMATIC_TRICKS = ["Ollie", "Indy", "Melon", "Kickflip", "Heelflip"] as const;
export const JUMP_TRICKS = [...CINEMATIC_TRICKS, "BodyRollLeft", "BodyRollRight"] as const;
export type JumpTrick = typeof JUMP_TRICKS[number];
type CinematicTrick = typeof CINEMATIC_TRICKS[number];

type Connection = Readonly<{ from: string; to: string }> & ({
  readonly kind: "continuous";
} | Readonly<{
  kind: "airborne";
  forward: number;
  lateral?: number;
  drop: number;
  landingYaw?: number;
  ramp: Readonly<{
    length: number;
    exitGrade: number;
    height?: number;
    halfWidth?: number;
    bank?: number;
    direction?: number;
  }>;
  landing: Readonly<{ length: number; halfWidth: number }>;
  speed: readonly [min: number, max: number];
  gravity: number;
  airTurnRate: number;
  tricks?: readonly CinematicTrick[];
  minAirtime?: number;
  checkpoint: Readonly<{ back: number; delay: number }>;
  camera: Readonly<{ anticipation: number; height: number; back: number; fov: number; reveal: number }>;
  pickups?: Readonly<{
    referenceSpeed: number;
    offsets: readonly number[];
    first: number;
    count: number;
    spacing: number;
    approachMagnet?: number;
    airMagnet?: number;
  }>;
}>);

export type StagedRoad = Readonly<{
  id: string;
  seed: number;
  origin: SectionedRoad["origin"];
  heading?: number;
  initial: RoadProfile;
  stages: readonly Stage[];
  connections: readonly Connection[];
}>;

type AirConnection = Extract<Connection, { kind: "airborne" }>;
export type Gap = {
  definition: AirConnection;
  start: number;
  end: number;
  rampStart: number;
  checkpoint: number;
  takeoff: TrackSample;
  destination: TrackSample;
  forward: THREE.Vector3;
  landingForward: THREE.Vector3;
  landingNormal: THREE.Vector3;
  grade: number;
};

export const BOARD_CLEARANCE = 0.07;
const SPEED_SAMPLE_INTERVAL = 0.25;

function headingOf(sample: TrackSample): number {
  return Math.atan2(-sample.normal.z, sample.normal.x);
}

export function landingFrame(gap: Gap, point: THREE.Vector3) {
  const offset = point.clone().sub(gap.destination.position);
  const distance = offset.dot(gap.landingForward);
  const lat = offset.dot(gap.destination.normal);
  const height = offset.y - distance * gap.grade - lat * gap.destination.crossfall - BOARD_CLEARANCE;
  return { distance, lat, height };
}

export function inLandingZone(gap: Gap, distance: number, lat: number, yaw: number): boolean {
  const angle = yaw - headingOf(gap.destination);
  const { riderHalfLength, riderHalfWidth } = PHYSICS.collision;
  const length = Math.abs(Math.cos(angle)) * riderHalfLength + Math.abs(Math.sin(angle)) * riderHalfWidth;
  const width = Math.abs(Math.sin(angle)) * riderHalfLength + Math.abs(Math.cos(angle)) * riderHalfWidth;
  return Math.cos(angle) > 0.5 && distance >= length && distance <= gap.definition.landing.length - length
    && Math.abs(lat) <= gap.definition.landing.halfWidth - width;
}

export function departure(gap: Gap, horizontal: THREE.Vector3): THREE.Vector3 {
  const velocity = horizontal.clone();
  velocity.y = horizontal.dot(gap.forward) * gap.takeoff.tangent.y / Math.hypot(gap.takeoff.tangent.x, gap.takeoff.tangent.z)
    + horizontal.dot(gap.takeoff.normal) * gap.takeoff.crossfall;
  return velocity;
}

export function flightPoint(position: THREE.Vector3, velocity: THREE.Vector3, gravity: number, seconds: number): THREE.Vector3 {
  const point = position.clone().addScaledVector(velocity, seconds);
  point.y -= gravity * seconds ** 2 / 2;
  return point;
}

/** Time of the descending intersection with the actual landing plane. */
export function intersectionTime(gap: Gap, position: THREE.Vector3, velocity: THREE.Vector3): number | undefined {
  const height = landingFrame(gap, position).height;
  if (height < 0) return;
  const relative = velocity.dot(gap.landingNormal) / gap.landingNormal.y;
  return (relative + Math.sqrt(relative ** 2 + 2 * gap.definition.gravity * height)) / gap.definition.gravity;
}

export function referenceFlight(gap: Gap, speed: number, offset = 0) {
  const origin = gap.takeoff.position.clone().addScaledVector(gap.takeoff.normal, offset);
  origin.y += BOARD_CLEARANCE + offset * gap.takeoff.crossfall;
  const velocity = departure(gap, gap.forward.clone().multiplyScalar(speed));
  const at = (time: number) => flightPoint(origin, velocity, gap.definition.gravity, time);
  const duration = intersectionTime(gap, origin, velocity) ?? 0;
  const { distance, lat } = landingFrame(gap, at(duration));
  return { at, duration, distance, lat, clearance: Math.min(distance, gap.definition.landing.length - distance,
    gap.definition.landing.halfWidth - Math.abs(lat)), viable: duration > 0 && inLandingZone(gap, distance, lat, headingOf(gap.takeoff)) };
}

export function inspectGap(gap: Gap) {
  const [min, max] = gap.definition.speed;
  const count = Math.ceil((max - min) / SPEED_SAMPLE_INTERVAL);
  const supported = Array.from({ length: count + 1 }, (_, i) => {
    const speed = min + (max - min) * i / Math.max(1, count);
    return { speed, ...referenceFlight(gap, speed) };
  });
  const tested = Array.from({ length: Math.ceil(PHYSICS.speed.maximumBoardSpeed / SPEED_SAMPLE_INTERVAL) }, (_, i) =>
    (i + 1) * SPEED_SAMPLE_INTERVAL);
  const minimum = tested.find(speed => referenceFlight(gap, speed).viable);
  const fast = referenceFlight(gap, PHYSICS.speed.maximumBoardSpeed);
  return { supported, minimum, overshootAtBoardLimit: fast.distance > gap.definition.landing.length };
}

// Neutral starter-board planning estimate on the straight checkpoint run-up.
// The race replay verifies this independently with the full fixed-step rider.
function checkpointEntrySpeed(gap: Gap, sample: (s: number) => TrackSample): number {
  const p = PHYSICS;
  const starter = SKATEBOARDS[STARTER_BOARD].base.maxNormalSpeed;
  let speed = 0, s = gap.checkpoint;
  const dt = 1 / 30;
  for (let i = 0; i < 30 / dt && s < gap.start; i++) {
    const tangent = sample(s).tangent;
    const grade = tangent.y / Math.hypot(tangent.x, tangent.z);
    const acceleration = Math.min(p.acceleration.drive, (starter - speed) * p.acceleration.governor)
      - grade * p.acceleration.gravityAlongRoad - p.drag.rolling - p.drag.tucked * speed ** 2;
    speed = clamp(speed + acceleration * dt, 0, starter);
    s += speed * dt;
  }
  return s >= gap.start ? speed : 0;
}

export function compileStages(road: StagedRoad) {
  const { stages, connections } = road;
  if (!road.id.trim() || !Number.isSafeInteger(road.seed) || !stages.length || connections.length !== stages.length - 1
    || stages[0].initial || new Set(stages.map(stage => stage.id)).size !== stages.length) throw new Error("Invalid stage list or race identity");
  const sections: ReturnType<typeof compileRoad> = [];
  const gaps: Gap[] = [];
  const spans: { id: string; environment: Stage["environment"]; start: number; end: number }[] = [];
  let origin = new THREE.Vector3(...road.origin), yaw = road.heading ?? 0, station = 0, initial = road.initial;
  for (const [i, stage] of stages.entries()) {
    const link = connections[i];
    if (!stage.id.trim() || !stage.sections.length || (link && (link.from !== stage.id || link.to !== stages[i + 1].id))) {
      throw new Error(`Invalid connection order at ${stage.id}`);
    }
    const start = station;
    const built = compileRoad({ origin: origin.toArray(), initial, sections: stage.sections }, yaw, station);
    sections.push(...built);
    const last = built[built.length - 1];
    station = last.end;
    const end = last.sampleAt(station);
    yaw = headingOf(end);
    origin = end.position;
    const tail = stage.sections[stage.sections.length - 1];
    initial = tail.profile[tail.profile.length - 1];
    if (link?.kind === "airborne") {
      const to = stages[i + 1];
      const entry = to.sections[0];
      const landingProfile = to.initial;
      const gapLabel = `${link.from} → ${link.to}`;
      const numbers = [link.forward, link.drop, link.lateral ?? 0, link.landingYaw ?? 0, link.ramp.length,
        link.ramp.exitGrade, link.gravity, link.airTurnRate, ...link.speed, link.checkpoint.back, link.checkpoint.delay,
        link.landing.length, link.landing.halfWidth, link.camera.anticipation, link.camera.height, link.camera.back,
        link.camera.fov, link.camera.reveal];
      if (link.tricks?.some(trick => !CINEMATIC_TRICKS.includes(trick))
        || (link.minAirtime !== undefined && !(link.minAirtime >= 0 && Number.isFinite(link.minAirtime)))
        || !numbers.every(Number.isFinite) || !(link.forward > 2 && link.drop > 0 && link.ramp.length > 0
        && link.ramp.exitGrade >= 0 && link.gravity > 0 && link.airTurnRate >= 0 && link.airTurnRate <= PHYSICS.airTurnRate
        && link.speed[0] > 0 && link.speed[1] > link.speed[0] && link.speed[1] <= PHYSICS.speed.maximumBoardSpeed
        && link.speed[0] <= SKATEBOARDS[STARTER_BOARD].base.maxNormalSpeed && link.checkpoint.delay >= 0
        && link.checkpoint.back > link.ramp.length && link.camera.anticipation > 0 && link.camera.reveal >= 0 && link.camera.reveal <= 1
        && link.camera.fov >= 0 && link.camera.fov <= 20 && link.camera.height >= 0 && link.camera.back >= 0
        && link.landing.length > 2 && link.landing.halfWidth > 0.5) || !landingProfile || !entry
        || entry.turn || entry.controls || entry.length < link.landing.length
        || link.landing.halfWidth > landingProfile.halfWidth
        || entry.profile.some(p => p.grade !== landingProfile.grade || p.bank !== landingProfile.bank
          || p.halfWidth < link.landing.halfWidth)
        || tail.turn || tail.controls || station + link.ramp.length - link.checkpoint.back < last.start) {
        throw new Error(`Invalid jump geometry, checkpoint or landing surface: ${gapLabel}`);
      }
      const rampStart = station;
      const { height, halfWidth = initial.halfWidth, bank = initial.bank, direction = 0 } = link.ramp;
      const lipProfile = { at: 1, halfWidth, bank, grade: link.ramp.exitGrade };
      const profile = height === undefined ? [lipProfile] : [
        { at: 0.5, halfWidth: (initial.halfWidth + halfWidth) / 2, bank: (initial.bank + bank) / 2,
          grade: (4 * height / link.ramp.length - initial.grade - link.ramp.exitGrade) / 2 },
        lipProfile,
      ];
      const [ramp] = compileRoad({ origin: origin.toArray(), initial, sections: [{
        id: `${stage.id}-takeoff`, name: "Cinematic takeoff", length: link.ramp.length,
        surface: tail.surface, boundary: tail.boundary,
        turn: direction === 0 ? undefined : { degrees: THREE.MathUtils.radToDeg(direction), ease: 0.3 },
        profile,
      }] }, yaw, station);
      sections.push(ramp);
      station = ramp.end;
      const takeoff = ramp.sampleAt(station);
      yaw = headingOf(takeoff);
      const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      origin = takeoff.position.clone().addScaledVector(forward, link.forward).addScaledVector(takeoff.normal, link.lateral ?? 0);
      origin.y -= link.drop;
      yaw += link.landingYaw ?? 0;
      initial = landingProfile;
      const endStation = station + Math.hypot(link.forward, link.lateral ?? 0);
      const destination = compileRoad({ origin: origin.toArray(), initial, sections: [entry] }, yaw, endStation)[0].sampleAt(endStation);
      const landingForward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const landingNormal = new THREE.Vector3(0, 1, 0).addScaledVector(landingForward, -initial.grade)
        .addScaledVector(destination.normal, -destination.crossfall).normalize();
      const gap: Gap = { definition: link, start: station, end: endStation, rampStart,
        checkpoint: station - link.checkpoint.back, takeoff, destination, forward, landingForward, landingNormal, grade: initial.grade };
      const report = inspectGap(gap);
      const starter = checkpointEntrySpeed(gap, s => s < rampStart ? last.sampleAt(s) : ramp.sampleAt(s));
      const previous = gaps.at(-1);
      if (report.supported.some(result => !result.viable) || starter < link.speed[0] || !referenceFlight(gap, starter).viable
        || (previous && gap.checkpoint <= previous.end + previous.definition.landing.length)) {
        throw new Error(`Unsupported approach speed, checkpoint run-up or landing clearance: ${gapLabel}`);
      }
      gaps.push(gap);
    } else if (stages[i + 1]?.initial) {
      throw new Error("Continuous stages inherit the preceding road profile");
    }
    spans.push({ id: stage.id, environment: stage.environment, start, end: station });
    if (link?.kind === "airborne") station = gaps[gaps.length - 1].end;
  }
  if (new Set(sections.map(section => section.id)).size !== sections.length) throw new Error("Duplicate staged road section ID");
  const environments = spans.map(({ environment, start }, i) => ({
    environment, start: start / station, end: (spans[i + 1]?.start ?? station) / station,
  }));
  return { sections, gaps, spans, length: station, environments };
}
