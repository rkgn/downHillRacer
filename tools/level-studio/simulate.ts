import { PHYSICS } from "../../src/config/gameplay";
import { SKATEBOARD_IDS, STARTER_BOARD, SKATEBOARDS, type BoardSetup } from "../../src/content/equipment";
import { RaceCourse, type ConnectedRamp } from "../../src/race/course";
import { RaceSim, type Racer } from "../../src/race/race";
import { clamp } from "../../src/shared/math";

export const setups: BoardSetup[] = [
  ...SKATEBOARD_IDS.map(board => ({ board })),
  { board: STARTER_BOARD, upgrades: { maxNormalSpeed: 3, acceleration: 3, handling: 3 } }
];
export const boardName = (setup: BoardSetup) => SKATEBOARDS[setup.board].name + (setup.upgrades ? " + upgrades" : " stock");

// Feed only normal steering inputs. Both drivers use the same grid and launch.
function steer(c: RaceCourse, p: Racer, novice: boolean) {
  if (p.gapFlight) return 0;
  const look = Math.max(6, p.speed * (novice ? 0.33 : 0.55));
  const gap = c.gaps[p.nextGap];
  const s = Math.min(gap?.start ?? c.length, p.s + look);
  let lat = novice ? 1.2 * Math.sin(p.s / 14) : 0;
  if (gap && p.s >= gap.checkpoint) lat = 0;
  if (!novice) {
    const obstacle = c.obstacles.find(o => o.s >= p.s - 2 && o.s <= s + 6 && Math.abs(o.lat) < o.halfWidth + 0.8);
    const magnet = c.magnets.find(m => !m.airborne && !m.taken && m.s >= p.s && m.s <= s + 3);
    const ramp = c.ramps.find(r => r.start <= s && p.s <= r.end);
    if (obstacle) lat = (obstacle.lat > 0 ? -1 : 1) * (obstacle.halfWidth + 1);
    else if (ramp) lat = c.rampCenter(ramp, Math.min(ramp.end, s));
    else if (magnet) lat = magnet.lat;
  }
  const target = c.worldPosition(s, lat);
  if (gap && s === gap.start) target.addScaledVector(gap.forward, p.s + look - s);
  const delta = target.sub(c.worldPosition(p.s, p.lat));
  const error = Math.atan2(delta.x, delta.z) - p.heading;
  return -clamp(Math.atan2(Math.sin(error), Math.cos(error)) * (novice ? 3 : 5.5), -1, 1);
}

function insideLanding(c: RaceCourse, p: Racer, ramp?: ConnectedRamp) {
  const zone = ramp?.advanced?.landing;
  return !ramp || (p.s > ramp.end && p.s < c.finishS && !c.gapAt(p.s)
    && Math.abs(p.lat) + PHYSICS.collision.riderHalfWidth < c.fenceInnerEdge(p.s)
    && (!zone || (p.s <= ramp.end + zone.length && Math.abs(p.lat) + PHYSICS.collision.riderHalfWidth <= zone.halfWidth)));
}

export function simulate(c: RaceCourse, setup: BoardSetup, novice: boolean) {
  const sim = new RaceSim(c, setup), p = sim.player;
  const hits = { obstacle: 0, boundary: 0 }, trouble: number[] = [];
  const limit = Math.min(300, Math.max(90, c.finishS / 9 + 30), 4200 / sim.racers.length);
  let landed = 0, missed = 0, skipped = 0, input = { steer: 0 };
  sim.start();
  for (let i = 0; i < limit / PHYSICS.step && !p.finished; i++) {
    if (i % (novice ? 24 : 6) === 0) input = { steer: steer(c, p, novice) };
    const before = p.s, ramp = p.connectedRamp;
    sim.update(PHYSICS.step, input, false);
    if (!p.connectedRamp && c.ramps.some(r => before <= r.end && p.s > r.end)) skipped++;
    for (const e of sim.events) {
      if (e.id !== p.id) continue;
      if (e.type === "bump" && e.source !== "rider") { hits[e.source]++; trouble.push(before); }
      if (e.type === "land" && insideLanding(c, p, ramp)) landed++;
      else if (e.type === "gapMiss" || e.type === "land") { missed++; trouble.push(before); }
    }
  }
  if (p.air) missed++;
  return { board: boardName(setup), skill: novice ? "Novice" : "Practised", seconds: p.finishTime || null,
    place: p.finished ? p.place : null, coins: sim.coins, hits, trouble, landed, missed, skipped,
    elapsed: sim.time, taken: c.coins.flatMap((coin, i) => coin.taken ? [i] : []) };
}

// Solo trials start just before each lip. Use the real integration, including
// speed caps, tilted deflection, fence contacts and the gap landing plane.
export function probeJumps(course: RaceCourse, reachable = new Set<number>()) {
  if (!course.ramps.length && !course.gaps.length) return [];
  const c = new RaceCourse({ ...course.definition, raceGrid: { rivals: [] } });
  const sim = new RaceSim(c);
  const jumps = [
    ...c.ramps.map(ramp => ({ lip: ramp.end, ramp, gap: undefined, kind: ramp.advanced ? "Tilted" : "Standard" })),
    ...c.gaps.map(gap => ({ lip: gap.start, gap, ramp: undefined, kind: "Cinematic" }))
  ].sort((a, b) => a.lip - b.lip);
  return jumps.map(({ lip, ramp, gap, kind }) => {
    const trials = setups.flatMap(setup => {
      sim.reset(setup);
      const max = sim.player.performance.maxNormalSpeed;
      const [low, high] = gap?.definition.speed ?? [15, PHYSICS.speed.maximumBoardSpeed];
      const top = Math.min(max, high);
      return [low, (low + top) / 2, top].map(speed => {
        sim.reset(setup);
        const p = sim.player;
        p.s = lip - 0.05;
        p.lat = ramp ? c.rampCenter(ramp, p.s) : 0;
        p.nextGap = c.gaps.filter(g => g.end <= p.s).length;
        p.y = c.groundHeight(p.s, p.lat);
        p.speed = speed;
        p.push = 0;
        sim.alignForStart(p);
        sim.start();
        let airborne = false, actual = speed, safe = false;
        for (let i = 0; i < 6 / PHYSICS.step; i++) {
          sim.update(PHYSICS.step, { steer: 0 }, false);
          if (sim.events.some(e => e.type === "gapMiss" || e.type === "bump" || e.type === "crash")) break;
          if (p.air && !airborne) { airborne = true; actual = p.speed; }
          if (airborne && !p.air) { safe = insideLanding(c, p, ramp); break; }
          if (p.finished || (!airborne && p.s > lip)) break;
        }
        if (safe) c.coins.forEach((coin, i) => { if (coin.airborne && coin.taken) reachable.add(i); });
        const distance = p.s - (gap?.end ?? lip);
        const length = gap?.definition.landing.length ?? ramp?.advanced?.landing.length ?? c.finishS - lip;
        const narrow = safe && Math.min(distance, length - distance) < 3;
        return { board: boardName(setup), speed: +actual.toFixed(1), safe, narrow, distance: safe ? +distance.toFixed(1) : null };
      });
    });
    return { kind, lip, trials };
  });
}
