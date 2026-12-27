import type { RaceCourse } from "../../src/race/course";
import { node, button } from "./inspector";
import { metres, styles } from "./options";
import { type Span, title } from "./roads";
import { totals } from "./validate";

export function countText(track: RaceCourse, r?: Span) {
  const within = (s: number) => !r || (s >= r.start - 1e-6 && s < r.start + r.length + r.gap - 1e-6);
  // Late cinematic pickups are clamped to the destination station in RaceCourse.
  const count = (list: readonly { s: number; airborne?: boolean }[]) => list.filter(o =>
    within(o.airborne && track.gaps.some(g => g.end === o.s) ? o.s - 0.001 : o.s)).length;
  return [count(track.obstacles) + " obstacles", count(track.coins) + " coins", count(track.magnets) + " magnets",
  track.ramps.filter(o => within(o.start)).length + " ramps", count(track.boosts) + " pads"].join(" · ");
}
export function summary(host: HTMLElement, roads: Span[], selected: number, choose: (i: number) => void, track?: RaceCourse) {
  host.replaceChildren();
  node(host, "h2", "Road layout");
  if (track) node(host, "p", countText(track) + " · " + totals(track).rivals + " rivals");
  node(host, "strong", "START");
  roads.forEach((r, i) => {
    const b = button(host, title(r, i) + " · " + metres(r.length), () => choose(i));
    b.className = "summary" + (i === selected ? " active" : "");
    b.style.borderLeftColor = styles[r.environment].color;
    if (track) {
      const strip = node(b, "span", "", "strip");
      const marks = (points: number[], type: string, color: string) => {
        for (const s of points) if (s >= r.start - 0.001 && s < r.start + r.length) {
          const mark = node(strip, "i", "", type);
          mark.style.left = (s - r.start) / r.length * 100 + "%"; mark.style.background = color;
          mark.title = type + " · " + metres(s - r.start);
        }
      };
      marks(track.coins.map(c => c.s), "Coin", "#ffe27a");
      marks(track.boosts.map(c => c.s), "Pad", "#49daff");
      marks(track.obstacles.map(c => c.s), "Obstacle", "#ff847a");
      marks(track.magnets.map(c => c.s), "Magnet", "#d6a2ff");
      marks(track.ramps.map(c => c.start), "Ramp", "#ffae51");
      node(b, "small", countText(track, r));
    }
    if (r.gap) node(host, "strong", "↗ Cinematic Jump · " + metres(r.gap));
  });
  node(host, "strong", "FINISH");
  if (track) {
    node(host, "p", "Paved " + metres(roads.reduce((a, r) => a + r.length, 0)) + " · with gaps " + metres(track.length));
    for (const [label, color] of [["Coins", "#ffe27a"], ["Obstacles", "#ff847a"], ["Magnets", "#d6a2ff"], ["Ramps", "#ffae51"], ["Pads", "#49daff"]])
      node(host, "span", "● " + label + "  ").style.color = color;
  }
}
