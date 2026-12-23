export type CoursePoint = { x: number; y: number; z: number; width: number };

export type ObstacleKind = "rock" | "barrier" | "log" | "fence";

export type CourseDef = {
  id: string;
  index: number;
  name: string;
  blurb: string;
  starsRequired: number;
  /** 3-star, 2-star, 1-star times in seconds. Faster is better. */
  starTimes: { three: number; two: number; one: number };
  points: CoursePoint[];
  boosts: { at: number; lat: number }[];
  ramps: { at: number; lat: number; length: number }[];
  gaps: { at: number; length: number }[];
  obstacles: { at: number; lat: number; kind: ObstacleKind; span: number }[];
  movers: { at: number; amp: number; speed: number; phase: number }[];
  shortcut?: { at: number; length: number; landAt: number };
};

type Seg = { len: number; turn: number; slope: number; width: number };

function weave(segs: Seg[], startWidth: number): CoursePoint[] {
  const pts: CoursePoint[] = [{ x: 0, y: 0, z: 0, width: startWidth }];
  let x = 0;
  let y = 0;
  let z = 0;
  let heading = 0;
  for (const seg of segs) {
    const steps = Math.max(3, Math.round(seg.len / 16));
    for (let i = 0; i < steps; i++) {
      heading += seg.turn / steps;
      const step = seg.len / steps;
      x += Math.sin(heading) * step;
      z += Math.cos(heading) * step;
      y += seg.slope * step;
      pts.push({ x, y, z, width: seg.width });
    }
  }
  return pts;
}

export const COURSES: CourseDef[] = [
  {
    id: "meadow",
    index: 1,
    name: "Sun Meadow",
    blurb: "Wide road, gentle bends, first jumps.",
    starsRequired: 0,
    starTimes: { three: 22.5, two: 27, one: 36 },
    points: weave(
      [
        { len: 90, turn: 0.05, slope: -0.09, width: 10.5 },
        { len: 80, turn: 0.42, slope: -0.11, width: 10 },
        { len: 70, turn: -0.5, slope: -0.1, width: 10 },
        { len: 90, turn: 0.28, slope: -0.12, width: 9.6 },
        { len: 80, turn: -0.22, slope: -0.09, width: 9.6 },
        { len: 100, turn: 0.12, slope: -0.08, width: 10 },
        { len: 70, turn: -0.18, slope: -0.1, width: 10 },
      ],
      10.5,
    ),
    boosts: [
      { at: 0.22, lat: 0 },
      { at: 0.58, lat: -1.2 },
    ],
    ramps: [{ at: 0.4, lat: 0, length: 9 }],
    gaps: [],
    obstacles: [
      { at: 0.3, lat: 3.4, kind: "rock", span: 1.1 },
      { at: 0.48, lat: -3.5, kind: "rock", span: 1.2 },
      { at: 0.72, lat: 3.2, kind: "barrier", span: 1.4 },
    ],
    movers: [],
  },
  {
    id: "switchbacks",
    index: 2,
    name: "Pine Switchbacks",
    blurb: "Tighter turns and roadside barriers.",
    starsRequired: 2,
    starTimes: { three: 21, two: 26, one: 34 },
    points: weave(
      [
        { len: 70, turn: 0.1, slope: -0.1, width: 8.4 },
        { len: 64, turn: 0.85, slope: -0.12, width: 7.8 },
        { len: 58, turn: -0.95, slope: -0.11, width: 7.6 },
        { len: 62, turn: 0.9, slope: -0.13, width: 7.4 },
        { len: 70, turn: -0.7, slope: -0.1, width: 7.6 },
        { len: 66, turn: 0.55, slope: -0.12, width: 7.8 },
        { len: 80, turn: -0.35, slope: -0.09, width: 8 },
        { len: 60, turn: 0.25, slope: -0.11, width: 8 },
      ],
      8.4,
    ),
    boosts: [
      { at: 0.18, lat: 0.4 },
      { at: 0.63, lat: -0.6 },
    ],
    ramps: [
      { at: 0.36, lat: 0, length: 8 },
      { at: 0.74, lat: 0.3, length: 8 },
    ],
    gaps: [],
    obstacles: [
      { at: 0.26, lat: -2.4, kind: "barrier", span: 1.5 },
      { at: 0.44, lat: 2.5, kind: "rock", span: 1.2 },
      { at: 0.55, lat: -2.6, kind: "fence", span: 1.6 },
      { at: 0.82, lat: 2.3, kind: "barrier", span: 1.4 },
    ],
    movers: [],
  },
  {
    id: "glacier",
    index: 3,
    name: "Glacier Gaps",
    blurb: "Broken road. Carry speed and jump the gaps.",
    starsRequired: 4,
    starTimes: { three: 19.5, two: 24, one: 32 },
    points: weave(
      [
        { len: 80, turn: 0.08, slope: -0.11, width: 8.2 },
        { len: 70, turn: -0.4, slope: -0.12, width: 7.8 },
        { len: 60, turn: 0.35, slope: -0.1, width: 7.6 },
        { len: 74, turn: -0.55, slope: -0.13, width: 7.4 },
        { len: 68, turn: 0.48, slope: -0.11, width: 7.6 },
        { len: 80, turn: -0.2, slope: -0.1, width: 8 },
        { len: 70, turn: 0.22, slope: -0.12, width: 8 },
      ],
      8.2,
    ),
    boosts: [
      { at: 0.16, lat: 0 },
      { at: 0.5, lat: 0 },
      { at: 0.78, lat: 0.5 },
    ],
    ramps: [
      { at: 0.3, lat: 0, length: 8 },
      { at: 0.58, lat: 0, length: 9 },
    ],
    gaps: [
      { at: 0.318, length: 11 },
      { at: 0.598, length: 12 },
    ],
    obstacles: [
      { at: 0.22, lat: 2.8, kind: "rock", span: 1.1 },
      { at: 0.46, lat: -2.7, kind: "barrier", span: 1.3 },
      { at: 0.86, lat: 2.6, kind: "rock", span: 1.2 },
    ],
    movers: [],
  },
  {
    id: "timber",
    index: 4,
    name: "Timber Rush",
    blurb: "Moving logs and a narrower line.",
    starsRequired: 7,
    starTimes: { three: 20, two: 25, one: 33 },
    points: weave(
      [
        { len: 64, turn: 0.15, slope: -0.11, width: 7.4 },
        { len: 58, turn: -0.8, slope: -0.12, width: 7 },
        { len: 56, turn: 0.88, slope: -0.13, width: 6.8 },
        { len: 60, turn: -0.72, slope: -0.11, width: 6.8 },
        { len: 70, turn: 0.5, slope: -0.12, width: 7 },
        { len: 64, turn: -0.6, slope: -0.1, width: 7.1 },
        { len: 72, turn: 0.3, slope: -0.12, width: 7.2 },
        { len: 58, turn: -0.2, slope: -0.1, width: 7.4 },
      ],
      7.4,
    ),
    boosts: [
      { at: 0.2, lat: 0 },
      { at: 0.68, lat: -0.4 },
    ],
    ramps: [{ at: 0.42, lat: 0, length: 8 }],
    gaps: [{ at: 0.438, length: 10 }],
    obstacles: [
      { at: 0.28, lat: 2.2, kind: "log", span: 1.5 },
      { at: 0.6, lat: -2.1, kind: "fence", span: 1.5 },
      { at: 0.84, lat: 2.0, kind: "barrier", span: 1.3 },
    ],
    movers: [
      { at: 0.34, amp: 2.1, speed: 1.35, phase: 0.2 },
      { at: 0.74, amp: 2.3, speed: 1.7, phase: 1.4 },
    ],
  },
  {
    id: "summit",
    index: 5,
    name: "Summit Line",
    blurb: "A precise shortcut jump, gaps, and moving timber.",
    starsRequired: 10,
    starTimes: { three: 22, two: 27, one: 36 },
    points: weave(
      [
        { len: 70, turn: 0.1, slope: -0.12, width: 7.2 },
        { len: 60, turn: 0.7, slope: -0.13, width: 6.8 },
        { len: 58, turn: -0.85, slope: -0.12, width: 6.6 },
        { len: 66, turn: 0.62, slope: -0.14, width: 6.6 },
        { len: 54, turn: -0.4, slope: -0.1, width: 6.8 },
        { len: 72, turn: 0.45, slope: -0.13, width: 6.7 },
        { len: 64, turn: -0.7, slope: -0.12, width: 6.8 },
        { len: 70, turn: 0.25, slope: -0.11, width: 7 },
        { len: 56, turn: -0.15, slope: -0.1, width: 7.2 },
      ],
      7.2,
    ),
    boosts: [
      { at: 0.14, lat: 0 },
      { at: 0.52, lat: 1.4 },
      { at: 0.8, lat: 0 },
    ],
    ramps: [
      { at: 0.27, lat: 0, length: 8 },
      { at: 0.47, lat: 1.6, length: 7 },
      { at: 0.7, lat: 0, length: 8 },
    ],
    gaps: [
      { at: 0.288, length: 11 },
      { at: 0.718, length: 11 },
    ],
    obstacles: [
      { at: 0.2, lat: -2.2, kind: "barrier", span: 1.3 },
      { at: 0.4, lat: -2.0, kind: "rock", span: 1.1 },
      { at: 0.62, lat: 2.1, kind: "fence", span: 1.4 },
      { at: 0.88, lat: -2.2, kind: "barrier", span: 1.3 },
    ],
    movers: [
      { at: 0.57, amp: 2.0, speed: 1.8, phase: 0.6 },
      { at: 0.83, amp: 2.2, speed: 2.05, phase: 2.1 },
    ],
    shortcut: { at: 0.488, length: 18, landAt: 0.56 },
  },
];

export const BOARDS = [
  { id: "sunset", name: "Sunset", cost: 0, deck: ["#ffb703", "#fb8500", "#7b2cbf"], wheel: "#ff9f1c" },
  { id: "glacier", name: "Glacier", cost: 180, deck: ["#90e0ef", "#0077b6", "#caf0f8"], wheel: "#48cae4" },
  { id: "berry", name: "Berry", cost: 260, deck: ["#ff4d6d", "#c9184a", "#ffb3c1"], wheel: "#ff758f" },
  { id: "night", name: "Night Run", cost: 340, deck: ["#22223b", "#4a4e69", "#f2e9e4"], wheel: "#9a8c98" },
] as const;

export function courseById(id: string): CourseDef {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}

export function dailyCourseId(): string {
  const day = Math.floor(Date.now() / 86400000);
  return COURSES[day % COURSES.length].id;
}
