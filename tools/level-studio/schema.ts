import { BOARD_ATTRIBUTE_KEYS, CHARACTERS, SKATEBOARD_IDS } from "../../src/content/equipment";
import { ROAD_SURFACES, ZONE_ENVIRONMENTS } from "../../src/content/environments";
import { BENCHMARK_RIVALS, PHYSICS, RIVAL_PROFILES } from "../../src/config/gameplay";
import { DEFAULT_RIVALS } from "../../src/content/roster";
import { PLAYABLE_LEVEL } from "../../src/content/levels";
import { BENCHMARK_RAMP_TRAILS } from "../../src/content/collectibles";
import { JUMP_TRICKS } from "../../src/race/stages";
import { benchmark, jump, profile, section } from "./draft";
import { curves, difficulties, edges, limits, obstacles } from "./options";

export type Field = {
  type?: "number" | "string" | "boolean"; min?: number; max?: number; unit?: string; integer?: boolean;
  choices?: readonly string[]; fields?: Record<string, Field>; items?: Field; tuple?: Field[];
  optional?: unknown; example?: unknown; variant?: (value: any) => Field;
};
export const num = (min = -100000, max = 100000, unit = "", integer = false): Field => ({ type: "number", min, max, unit, integer });
export const count = (max = 10000, min = 0) => num(min, max, "", true);
export const choice = (choices: readonly string[]): Field => ({ type: "string", choices });
export const flag: Field = { type: "boolean" };
const str: Field = { type: "string" };
const opt = (f: Field, optional: unknown): Field => ({ ...f, optional });
export const group = (fields: Record<string, Field>): Field => ({ fields });
export const list = (items: Field, example: unknown, min = 0, max = 500): Field => ({ items, example, min, max });
const tuple = (...tuple: Field[]): Field => ({ tuple });
const id = count(Number.MAX_SAFE_INTEGER, 1), seed = num(-2147483648, 4294967295, "", true);
const ratio = num(0, 1, "fraction"), metres = num(-50000, 50000, "m"), size = num(0.001, 50000, "m");
const angle = num(-Math.PI, Math.PI, "rad"), speed = num(0, 35, "m/s");
export const environments = Object.keys(ZONE_ENVIRONMENTS);
export const boundaries = Object.keys(edges);
const boundary = choice(boundaries);
const shape = { halfWidth: num(1, 40, "m"), grade: num(-0.99, 0.99, "rise/run"), bank: num(-44.99, 44.99, "°") };
const point = tuple(metres, metres);
const sections = list(group({
  id: str, name: opt(str, "Section"), length: num(0.1, 30000, "m"), surface: choice(Object.keys(ROAD_SURFACES)),
  boundary: opt({ variant: v => Array.isArray(v) ? tuple(boundary, boundary) : boundary }, ["metal", "metal"]),
  turn: opt(group({ degrees: num(-180, 180, "°"), ease: num(0.001, 0.5) }), { degrees: 30, ease: 0.3 }),
  controls: opt(tuple(size, point, point), [20, [0, 40], [15, 60]]),
  profile: list(group({ at: ratio, ...shape }), { at: 1, ...profile }, 1, 32),
  asset: opt(group({
    url: str, sourceLength: size, sourceHalfWidth: size, tileLength: num(0.5, 1000, "m"), faceSegments: opt(count(100, 1), 1),
    anchor: choice(["deck", "fence"]), baseY: opt(metres, 0), yaw: opt(angle, 0), replacesDeck: opt(flag, false)
  }), undefined)
}), section("section"), 1, 256);
const base = { origin: tuple(metres, metres, metres), initial: group(shape) };
const landing = group({ length: size, halfWidth: size });
const offsets = list(num(-20, 20, "m"), 0, 1, 3);
const links = { from: str, to: str, kind: choice(["continuous", "airborne"]) };
const airborne = group({
  ...links, forward: size, lateral: opt(metres, 0), drop: size, landingYaw: opt(angle, 0),
  ramp: group({ length: size, exitGrade: num(0, 0.99), height: opt(size, 1), halfWidth: opt(size, 5), bank: opt(shape.bank, 0), direction: opt(angle, 0) }),
  landing, speed: tuple(speed, speed), gravity: num(0.1, 100), airTurnRate: num(0, 1), minAirtime: opt(num(0, 10, "s"), 1),
  tricks: opt(list(choice(JUMP_TRICKS.slice(0, 5)), "Indy"), ["Indy"]), checkpoint: group({ back: size, delay: num(0, 60, "s") }),
  camera: group({ anticipation: size, height: num(), back: num(), fov: num(), reveal: ratio }),
  pickups: opt(group({
    referenceSpeed: speed, offsets, first: size, count: count(500, 1), spacing: size,
    approachMagnet: opt(size, 15), airMagnet: opt(size, 23)
  }), jump.kind === "airborne" ? jump.pickups : undefined)
});
const stages = group({
  ...base, id: str, seed, heading: opt(angle, 0),
  stages: list(group({ id: str, environment: choice(environments), initial: opt(group(shape), profile), sections }),
    { id: "stage", environment: "alpine", sections: [section("section")] }, 1, 64),
  connections: list({ variant: v => v?.kind === "airborne" ? airborne : group(links) }, { kind: "continuous", from: "source", to: "destination" })
});
const attrs = group(Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(k => [k, opt(k === "maxNormalSpeed" ? num(PHYSICS.speed.minimumBoardSpeed, PHYSICS.speed.maximumBoardSpeed, "m/s") : num(PHYSICS.boardMultiplier.min, PHYSICS.boardMultiplier.max, "×"), k === "maxNormalSpeed" ? 26 : 1)])));
const setup = {
  board: choice(SKATEBOARD_IDS), attributes: opt(attrs, {}),
  upgrades: opt(group(Object.fromEntries(BOARD_ATTRIBUTE_KEYS.map(k => [k, opt(count(100), 1)]))), {})
};
const rival = group({
  id: str, name: str, character: choice(Object.keys(CHARACTERS)), ...setup, start: point,
  personality: choice(Object.keys(RIVAL_PROFILES)), lineBias: num(-10, 10),
  driving: opt(group({
    reactionSeconds: num(0.001, 10, "s"), aimError: num(0, 10), anticipation: num(0, 10),
    risk: ratio, cornering: num(0, 10), preferredSpeed: num(0, 10), exitSteering: num(0, 10)
  }), BENCHMARK_RIVALS.balanced)
});
const ramp = { fraction: ratio, length: size, height: size, halfWidth: size, flatHalfWidth: size, edgeWidth: size };
const airTrail = opt(group({
  speed, start: num(0, 10, "s"), interval: num(0, 10, "s"), count: count(500, 1), offsets,
  magnet: opt(group({ offset: metres, time: num(0.001, 10, "s") }), { offset: 0, time: 0.35 })
}), BENCHMARK_RAMP_TRAILS);
const unlock = opt(group({
  totalStars: opt(count(), 1), chapterStars: opt(group({ chapterId: str, stars: count() }), { chapterId: "summit", stars: 7 }),
  levelStars: opt(list(group({ levelId: id, stars: count(3) }), { levelId: 1, stars: 2 }), [])
}), {});
const amount = count(100000000);
export const schema = group({
  update: opt(group({ number: id, revision: id }), undefined),
  version: count(1, 1), key: str, target: num(10, 30000, "m"), difficulty: str, locked: list(str, "section"),
  defaultEnvironment: opt(choice(environments), undefined), rivalDifficulty: opt(choice(difficulties), undefined),
  manualBoards: opt(flag, false), starterObjects: opt(flag, false),
  roadOptions: opt(list(group({
    id: str, curve: opt(choice(curves), undefined), automatic: opt(flag, true),
    direction: opt(num(-1, 1), 1)
  }), {}, 0, limits.roads), undefined),
  positions: opt(list(group({ road: str, distance: metres, end: opt(metres, 0) }), {}, 0, 2200), undefined),
  chapter: group({ id: str, name: str, requiresChapter: opt(str, "summit"), rewardedUnlock: opt(flag, false), unlock }),
  level: group({
    id, order: id, name: str, chapterId: str, environment: choice(["alpine"]), setting: str, unlock,
    equipment: opt(group({ mode: choice(["soft", "hard"]), minimumPR: opt(count(), 400), recommendedPR: opt(count(), 450) }), { mode: "soft" }),
    rewards: group({
      perPickup: amount, podium: tuple(amount, amount, amount), firstCompletion: amount, repeat: amount,
      rewardedAd: opt(group({
        components: list(choice(["collected", "podium", "firstCompletion", "repeat"]), "collected", 1, 4),
        multiplier: count(100, 1), maximumPlace: opt(count(100, 1), 3)
      }), { components: ["collected"], multiplier: 2 })
    }),
    course: group({
      finishInset: size, sampleStep: num(0.25, 10, "m"), fenceClearance: opt(num(0, 10, "m"), undefined),
      stages: opt(stages, undefined), road: opt(group({ ...base, sections }), undefined),
      roadHalf: opt(size, undefined), fenceOffset: opt(size, undefined),
      spline: opt(group({ segments: count(500, 2), stride: size, elevation: metres, descent: metres, tension: ratio }), undefined),
      bends: opt(tuple(point, point), undefined),
      environments: opt(list(group({ environment: choice(environments), start: ratio, end: ratio, blendMetres: opt(size, 56) }),
        { environment: "snow", start: 0.5, end: 1 }, 1), [{ environment: "alpine", start: 0, end: 1 }]),
      raceGrid: opt(group({
        seed: opt(seed, 811), commonLaunch: opt(flag, true), player: opt(group(setup), { board: "longboard" }),
        rivals: list(rival, DEFAULT_RIVALS[0], 0, limits.rivals)
      }), { rivals: DEFAULT_RIVALS }),
      ramp: { variant: v => v === null ? {} : group(ramp), example: PLAYABLE_LEVEL.course.ramp },
      advancedRamps: opt(list(group({
        ...ramp, id: str, lateral: metres, launchAngle: angle, tilt: angle, direction: angle,
        landing, tricks: list(choice(JUMP_TRICKS), "Ollie"), minAirtime: num(0, 10, "s"), trails: airTrail
      }), benchmark.advancedRamps![0], 0, 60), []),
      rampCoinTrails: airTrail,
      obstacles: list(tuple(choice(obstacles), ratio, metres), ["cone", 0.2, 1]),
      boosts: list(tuple(ratio, metres), [0.3, 0]), boostHalfWidth: size, boostHalfLength: size,
      magnets: opt(list(tuple(ratio, metres), [0.1, 0]), []),
      coins: opt(group({ seed, count: count(), first: ratio, spacing: ratio, spread: metres }), { seed: 1, count: 10, first: 0.1, spacing: 0.01, spread: 2 }),
      groundCoinTrails: opt(list(group({
        start: ratio, end: ratio, spacing: num(0.25, 50000, "m"), offsets: list(num(-1, 1, "width"), 0, 1, 3),
        stagger: opt(num(0, 100, "m"), 2), curve: opt(group({ amplitude: num(-1, 1), wavelength: size }), { amplitude: 0.35, wavelength: 60 })
      }),
        { start: 0.1, end: 0.2, spacing: 5, offsets: [0] }), []),
      magnetCoinTrail: opt(group({ firstMetres: size, spacingMetres: num(0.25, 1000, "m"), lengthMetres: size, lateralOffsets: offsets }),
        { firstMetres: 2, spacingMetres: 6, lengthMetres: 180, lateralOffsets: [0] })
    })
  })
});

export function check(field: Field, v: any, path = "draft"): void {
  if (v === undefined && "optional" in field) return;
  if (field.variant) return check(field.variant(v), v, path);
  if (field.fields && v && typeof v === "object" && !Array.isArray(v)) {
    for (const [key, f] of Object.entries(field.fields)) check(f, v[key], path + "." + key);
    return;
  }
  if ((field.items || field.tuple) && Array.isArray(v) && (field.tuple ? v.length === field.tuple.length : v.length >= field.min! && v.length <= field.max!)) {
    v.forEach((item, i) => check(field.items ?? field.tuple![i], item, path + "[" + i + "]"));
    return;
  }
  if (field.type && typeof v === field.type && (field.type !== "string" || (v.trim() && (!field.choices || field.choices.includes(v))))
    && (field.type !== "number" || (v >= field.min! && v <= field.max! && (!field.integer || Number.isSafeInteger(v))))) return;
  if (!Object.keys(field).length && v === null) return;
  throw Error(path + " requires " + (field.choices?.join(" / ") ?? (field.type === "number" ? field.min + "…" + field.max + " " + field.unit : field.type ?? (field.fields ? "an object" : "a valid list"))));
}
