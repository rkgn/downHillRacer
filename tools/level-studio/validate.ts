import { RaceCourse } from "../../src/race/course";
import { RaceSim } from "../../src/race/race";
import { DEFAULT_RIVALS, PLAYER_ENTRY } from "../../src/content/roster";
import { validUpgradeTier, isBoardAttribute } from "../../src/content/equipment";
import { benchmark, chapters, originals, paved, type Draft } from "./draft";
import { coinCount, footprint, itemName, items } from "./objects";
import { spans } from "./roads";
import { metres } from "./options";
import { check, schema } from "./schema";
import bridge from "../../src/assets/alpine/bridge-rail.glb?url";
import { PRODUCTION_CAMPAIGN } from "../../src/content/levels";

export function friendly(error: unknown) {
  const s = error instanceof Error ? error.message : String(error);
  if (error instanceof SyntaxError) return "This file could not be read. Select a Level Studio export.";
  if (/requires |Invalid |Unsupported |Unreachable |Continuous stages|outside the opening|duplicate race grid|advanced ramp|Road profile|Road controls/.test(s)) {
    const i = s.match(/stages\[(\d+)\]/)?.[1], road = i ? "Road " + (+i + 1) : "A road";
    if (/raceGrid|rival|race grid|opening road/.test(s)) return "Check rival characters, boards and starting positions. Allow more space before the first jump.";
    if (/jump|landing|checkpoint|connection|airborne/.test(s)) return "Check the jump approach and landing. Try a benchmark gap and drop with a longer, wider landing road.";
    if (/ramp/i.test(s)) return "Check the ramp and its landing. Move it to a clear straight, away from other ramps, jumps and the finish.";
    if (/environment/.test(s)) return road + " needs a supported environment.";
    if (/surface|asset/.test(s)) return road + " needs a supported surface and road asset.";
    if (/halfWidth|width/.test(s)) return road + " has an invalid width. Choose a wider road.";
    if (/groundCoinTrails|coin trail|magnets|obstacles|boosts/.test(s)) return "Check object distances, trail length and spacing. Keep placements inside their road.";
    if (/stages|section|profile|controls/.test(s)) return road + " needs valid lengths and bends. Add a road or choose a curve preset.";
    if (/draft\./.test(s)) return "Check the level number, road length and quantities. Import a complete Level Studio export.";
  }
  return s;
}

export function validate(d: Draft, peers: Draft[] = [], production = PRODUCTION_CAMPAIGN) {
  const errors: string[] = [], warnings: string[] = [];
  let course: RaceCourse | undefined;
  try {
    JSON.stringify(d, (key, value) => {
      if (typeof value === "number" && !Number.isFinite(value)) throw Error("Non-finite number at " + key);
      return value;
    });
    check(schema, d);
    const { level: l, chapter } = d, c = l.course, r = c.stages;
    if (d.update?.number !== l.order && production.levels.some(p => p.id === l.id && JSON.stringify(p) !== JSON.stringify(l)))
      errors.push("Level " + l.id + " belongs to the production campaign. Choose another number.");
    if (!d.update && peers.some(p => p.key !== d.key && p.level.id === l.id)) errors.push("Duplicate level number " + l.id + ". Choose another number.");
    const knownChapter = (id: string) => [chapter, ...chapters, ...production.chapters, ...peers.map(p => p.chapter)].some(ch => ch.id === id);
    if (l.chapterId !== chapter.id || chapter.requiresChapter && (!knownChapter(chapter.requiresChapter) || chapter.requiresChapter === chapter.id))
      errors.push("Choose an existing campaign group and a different prerequisite group.");
    for (const rule of [l.unlock, chapter.unlock]) {
      if (rule?.chapterStars && !knownChapter(rule.chapterStars.chapterId)) errors.push("The required group is missing from the campaign.");
      for (const ref of rule?.levelStars ?? []) if (ref.levelId === l.id || ![...originals, ...production.levels, ...peers.filter(p => p.key !== d.key).map(p => p.level)].some(p => p.id === ref.levelId && p.order < l.order))
        errors.push("Save an earlier level before requiring stars from Level " + ref.levelId + ".");
    }
    if (l.equipment?.mode === "hard" && l.equipment.minimumPR === undefined) errors.push("Enter the required board performance.");
    if ([r, c.road, "spline" in c && c.spline].filter(Boolean).length !== 1) throw Error("Choose one supported road layout.");
    if ((r || c.road) && !("fenceClearance" in c)) throw Error("Missing road edge information. Import a complete Studio export.");
    if (r && c.environments) throw Error("Choose environments on the individual roads.");
    const sections = c.road?.sections ?? r?.stages.flatMap(s => s.sections) ?? [];
    if (new Set(sections.map(s => s.id)).size !== sections.length) throw Error("Two stretches share the same identity. Duplicate the road in Studio.");
    for (const s of sections) if (s.asset && s.asset.url !== bridge) throw Error("Unsupported road asset. Use an existing road surface.");
    let length = sections.reduce((a, s) => a + s.length, 0);
    if ("spline" in c) {
      if (!c.bends || !c.roadHalf || !c.fenceOffset || c.fenceOffset < c.roadHalf) throw Error("Check spline bends, road width and fences");
      length = c.spline.segments * (c.spline.stride + 2 * (Math.abs(c.bends[0][1]) + Math.abs(c.bends[1][1]))) + Math.abs(c.spline.descent);
      if (c.spline.tension > 0.9 || length > 60000) throw Error("Spline exceeds Studio limits");
      length *= 2;
    }
    let attempts = c.coins?.count ?? 0;
    for (const link of r?.connections ?? []) if (link.kind === "airborne") {
      length += link.ramp.length + Math.hypot(link.forward, link.lateral ?? 0);
      attempts += (link.pickups?.count ?? 0) * 3;
    }
    if (length > 120000 || sections.length > 512 || length / c.sampleStep > 150000) throw Error("Reduce course size or sample density");
    for (const t of c.groundCoinTrails ?? []) attempts += t.offsets.length * (1 + Math.max(0, t.end - t.start) * length / t.spacing);
    if (c.magnetCoinTrail) attempts += (c.magnets?.length ?? 0) * (1 + c.magnetCoinTrail.lengthMetres / c.magnetCoinTrail.spacingMetres);
    for (const t of [c.rampCoinTrails, ...(c.advancedRamps ?? []).map(a => a.trails)]) attempts += (t?.count ?? 0) * 3;
    if (attempts > 50000) throw Error("Reduce pickup density (50,000 attempt budget)");
    const cuts = sections.reduce((sum, s) => sum + (s.asset ? Math.ceil(s.length / s.asset.tileLength) * (s.asset.faceSegments ?? 1) : 0), 0);
    if (cuts > 100000) throw Error("Reduce fence tile density");
    const rivals = c.raceGrid?.rivals ?? DEFAULT_RIVALS;
    if (c.raceGrid?.player && Object.keys(PLAYER_ENTRY).some(k => k !== "board" && Object.hasOwn(c.raceGrid!.player!, k)))
      errors.push("Player setup can only override board performance");
    if (c.raceGrid?.seed !== undefined && r && c.raceGrid.seed !== r.seed) warnings.push("This imported race uses separate driving and scenery variations.");
    for (const setup of [...rivals, c.raceGrid?.player]) if (setup) {
      for (const [key, tier] of Object.entries("upgrades" in setup ? setup.upgrades ?? {} : {}))
        if (!isBoardAttribute(key) || validUpgradeTier(setup.board, key, tier) !== tier) errors.push("Choose a valid skateboard upgrade for this rider.");
    }
    const roads = spans(d);
    if (r) {
      if (r.connections.length !== roads.length - 1) throw Error("Each road needs a connection to the next road.");
      r.connections.forEach((link, i) => {
        if (link.from !== roads[i].id || link.to !== roads[i + 1]?.id) throw Error("The jump or connection after Road " + (i + 1) + " needs a valid landing road.");
      });
      for (const [i, road] of r.stages.entries()) {
        if (road.sections.some(s => s.profile.some(p => p.halfWidth < 1.5))) errors.push("Road " + (i + 1) + " is too narrow. Increase Road Width.");
        if (road.sections.some(s => s.turn && Math.abs(s.turn.degrees) > s.length * 1.9))
          errors.push("Road " + (i + 1) + " turns too sharply. Reduce the angle or lengthen the curve.");
      }
    }
    const track = course = new RaceCourse(c);
    if (d.positions) {
      const list = items(d);
      if (d.positions.length !== list.length) errors.push("Object counts have changed. Check and resave placements.");
      for (const [i, o] of list.entries()) {
        const j = roads.findIndex(r => r.id === o.road), road = roads[j];
        const [a, b] = footprint(o), name = "Road " + (j + 1) + " · " + itemName(o) + " at " + metres(o.distance);
        if (!road || o.distance < 0 || o.distance >= road.length || b > road.length + 0.001 || o.kind === "Coins" && o.end <= o.distance)
          errors.push(name + " no longer fits. Move it earlier or lengthen its road.");
        if (road && o.kind === "Coins" && road.start + o.end > track.finishS)
          errors.push(name + " crosses the finish. Shorten the trail.");
        if (road && (o.kind === "Ramp" || o.kind === "Tilt") && road.start + b >= track.finishS)
          errors.push(name + " needs more landing space before the finish.");
        if (list.slice(0, i).some(p => {
          if (p.road !== o.road) return false;
          const [left, right] = footprint(p);
          if (a >= right || b <= left) return false;
          if (o.kind === "Coins" && p.kind === "Coins") return o.trail.offsets.some(x => p.trail.offsets.includes(x));
          if (o.kind === "Coins" || p.kind === "Coins") return false;
          return o.kind === "Ramp" || o.kind === "Tilt" || p.kind === "Ramp" || p.kind === "Tilt" || Math.abs(o.x - p.x) < 1.5;
        })) errors.push(name + " overlaps another object. Move one of them.");
      }
      const wanted = list.reduce((n, o) => n + coinCount(o), 0);
      if (!c.coins && !c.magnetCoinTrail && track.coins.filter(p => !p.airborne).length < wanted)
        errors.push("A coin overlaps an obstacle, a gap or the finish. Move the trail or shorten it.");
      const ground = [...track.coins, ...track.magnets].filter(o => !o.airborne).sort((a, b) => a.s - b.s);
      for (let i = 1; i < ground.length; i++) {
        const p = ground[i];
        if (Math.abs(p.s - ground[i - 1].s) < 0.5 && Math.abs(p.lat - ground[i - 1].lat) < 0.5) {
          const j = roads.findIndex(r => p.s >= r.start && p.s < r.start + r.length);
          if (j >= 0) errors.push("Road " + (j + 1) + " has overlapping collectibles at " + metres(p.s - roads[j].start) + ". Move one or change the trail spacing.");
          break;
        }
      }
    }
    if (!Number.isFinite(track.length) || track.finishS <= 5) errors.push("Finish must follow player start at 5 m");
    if (Math.abs(paved(track) - d.target) > 0.01) errors.push("Configured roads total " + metres(paved(track)) + ". " + (paved(track) < d.target ? "Add " : "Remove ") + metres(Math.abs(paved(track) - d.target)) + " or adjust the target length.");
    function placement(label: string, s: number, x: number, width = 0, depth = 0) {
      if (s - depth < 0 || s + depth >= track.finishS || track.gaps.some(g => s + depth > g.start && s - depth < g.end)
        || Math.abs(x) + width > Math.min(track.halfWidth(s - depth), track.halfWidth(s), track.halfWidth(s + depth)))
        errors.push("Road " + (1 + roads.findIndex(r => s >= r.start && s < r.start + r.length)) + " is too narrow or short for this " + label + ". Move it toward the centre or earlier.");
    }
    const riders = [PLAYER_ENTRY, ...rivals];
    for (const [i, rider] of riders.entries()) {
      const [s, x] = rider.start;
      placement("rider", s, x, 0.28);
      if (riders.slice(0, i).some(a => Math.abs(s - a.start[0]) < 1 && Math.abs(x - a.start[1]) < 0.6))
        errors.push("Two riders share a starting position. Reduce the rival count and add them again.");
      if (track.obstacles.some(o => Math.abs(o.s - s) < o.halfLength + 1 && Math.abs(o.lat - x) < o.halfWidth + 0.4))
        errors.push("Move the obstacle at " + metres(s) + " away from the starting riders.");
    }
    // The staged fixture deliberately reuses continuous placements. Preserve the engine's exclusions.
    const fixture = !!r && JSON.stringify(r.stages) === JSON.stringify(benchmark.stages!.stages) &&
      JSON.stringify(r.connections) === JSON.stringify(benchmark.stages!.connections);
    function filtered(key: "obstacles" | "boosts" | "magnets", i: number, message: string) {
      const original = fixture && JSON.stringify(c[key]?.[i]) === JSON.stringify(benchmark[key]?.[i]);
      (original ? warnings : errors).push(message + (original ? " (fixture skipped)" : ""));
    }
    track.obstacles.forEach((o, i) => {
      placement("obstacle", o.s, o.lat, o.halfWidth, o.halfLength);
      if (track.obstacles.slice(0, i).some(p => Math.abs(p.s - o.s) < o.halfLength + p.halfLength && Math.abs(p.lat - o.lat) < o.halfWidth + p.halfWidth))
        errors.push("Obstacles overlap near " + metres(o.s) + ". Move one along the road.");
    });
    track.boosts.forEach((o, i) => placement("Pad " + i, o.s, o.lat, o.halfWidth, o.halfLength));
    c.obstacles.forEach(([, f, x], i) => {
      if (!track.obstacles.some(o => o.s === f * track.length && o.lat === x)) filtered("obstacles", i, "Obstacle " + i + " inside protected jump window");
    });
    c.boosts.forEach(([f, x], i) => {
      if (!track.boosts.some(o => o.s === f * track.length && o.lat === x)) filtered("boosts", i, "Pad " + i + " inside jump approach");
    });
    c.magnets?.forEach(([f, x], i) => {
      if (!track.magnets.some(o => o.s === f * track.length && o.lat === x)) filtered("magnets", i, "Magnet " + i + " outside pickup clearance");
    });
    for (const [i, t] of (c.groundCoinTrails ?? []).entries()) {
      const start = t.start * track.length;
      if (start >= track.finishS || track.gapAt(start)) errors.push("Trail " + i + " starts outside ground");
      else if (!track.coins.some(p => !p.airborne && Math.abs(p.s - start) < 0.001)) {
        const single = (t.end - t.start) * track.length <= t.spacing;
        (single ? errors : warnings).push("Trail " + i + " first pickup filtered by engine clearance");
      }
      if (t.end * track.length > track.finishS || track.gaps.some(g => start < g.end && t.end * track.length > g.start))
        warnings.push("Trail " + i + " crosses finish or air. Only clear ground positions are used.");
      if (t.offsets.some(x => Math.abs(x) + Math.abs(t.curve?.amplitude ?? 0) > 1)) errors.push("Trail " + i + " exceeds usable width");
    }
    if (c.coins && c.coins.count && (c.coins.first + (c.coins.count - 1) * c.coins.spacing) * track.length >= track.finishS)
      errors.push("The imported coin trail extends past the finish.");
    for (const ramp of track.ramps) {
      const trail = ramp.advanced ? ramp.advanced.trails : c.rampCoinTrails;
      if (!trail) continue;
      const name = ramp.advanced ? "Tilted ramp" : "Standard ramp";
      if (trail.offsets.some(x => Math.abs(x) >= ramp.shape.halfWidth)) errors.push(name + " trail starts outside lip");
      const range = trail.speed * (trail.start + trail.interval * (trail.count - 1));
      if (track.gaps.some(g => ramp.end < g.start && ramp.end + range >= g.start)) errors.push(name + " trail crosses a cinematic gap");
    }
    const airExpected = track.ramps.reduce((n, ramp) => {
      const t = ramp.advanced ? ramp.advanced.trails : c.rampCoinTrails;
      return n + (t ? t.count * t.offsets.length : 0);
    }, 0) + track.gaps.reduce((n, g) => {
      const t = g.definition.pickups;
      return n + (t ? t.count * t.offsets.length : 0);
    }, 0);
    const actualAir = track.coins.filter(p => p.airborne).length;
    if (actualAir < airExpected) (actualAir ? warnings : errors).push("Air trails placed " + actualAir + "/" + airExpected + " coins. Use fewer coins or a straighter landing.");
    const airMagnets = track.ramps.filter(ramp => (ramp.advanced ? ramp.advanced.trails : c.rampCoinTrails)?.magnet).length +
      track.gaps.filter(g => g.definition.pickups?.airMagnet !== undefined).length;
    if (track.magnets.filter(m => m.airborne).length !== airMagnets) errors.push("Air magnet outside the flight path. Choose a straighter landing or remove the airborne magnet.");
    if (c.ramp) {
      const a = c.ramp;
      placement("Standard ramp", track.rampStart, a.halfWidth);
      placement("Standard ramp lip", track.rampEnd, a.halfWidth);
      if (Math.abs(a.flatHalfWidth + a.edgeWidth - a.halfWidth) > 1e-6) errors.push("The ramp width is invalid. Replace it with a standard ramp.");
    } else if (c.rampCoinTrails) warnings.push("Add standard ramp to enable its airborne trail");
    const cells = new Map<string, number>();
    for (let s = 0; s < track.length; s += 4) {
      if (track.gapAt(s)) continue;
      const p = track.sample(s).position;
      const key = [p.x, p.y, p.z].map(n => Math.round(n / 8)).join(",");
      if (s - (cells.get(key) ?? s) > 24) { warnings.push("Possible road overlap near " + s + " m"); break; }
      cells.set(key, s);
    }
    new RaceSim(track);
  } catch (e) { errors.push(friendly(e)); }
  return { errors, warnings, course };
}

export function totals(track: RaceCourse) {
  const air = track.coins.filter(p => p.airborne).length;
  return {
    ground: track.coins.length - air, air, magnets: track.magnets.length, pads: track.boosts.length,
    obstacles: track.obstacles.length, ramps: track.ramps.length, jumps: track.gaps.length,
    rivals: (track.definition.raceGrid?.rivals ?? DEFAULT_RIVALS).length
  };
}
