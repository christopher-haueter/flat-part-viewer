// Lines and arcs, y pointing up. Everything here is exact except toPoints,
// which turns arcs into short straight steps for the inside and crossing checks.

export type Point = { x: number; y: number };
export type Line = { kind: "line"; a: Point; b: Point };
/** Angles are radians. A positive sweep turns counterclockwise. */
export type Arc = {
  kind: "arc";
  a: Point;
  b: Point;
  center: Point;
  radius: number;
  start: number;
  sweep: number;
};
export type Segment = Line | Arc;
export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

const FULL_TURN = Math.PI * 2;

export const distance = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);

const onCircle = (center: Point, radius: number, angle: number): Point => ({
  x: center.x + radius * Math.cos(angle),
  y: center.y + radius * Math.sin(angle),
});

export const makeLine = (a: Point, b: Point): Line => ({ kind: "line", a, b });

export function makeArc(center: Point, radius: number, start: number, sweep: number): Arc {
  const a = onCircle(center, radius, start);
  const full = Math.abs(sweep) >= FULL_TURN;
  return { kind: "arc", a, b: full ? a : onCircle(center, radius, start + sweep), center, radius, start, sweep };
}

/**
 * A polyline stores an arc as a "bulge" between two points:
 * bulge = tan(sweep / 4). 0 is a straight line, 1 is a half circle.
 */
export function fromBulge(a: Point, b: Point, bulge: number): Segment {
  if (bulge === 0) return makeLine(a, b);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const chord = Math.hypot(dx, dy);
  const toCenter = (1 - bulge * bulge) / (4 * bulge);
  const center = { x: (a.x + b.x) / 2 - dy * toCenter, y: (a.y + b.y) / 2 + dx * toCenter };
  return {
    kind: "arc",
    a,
    b,
    center,
    radius: (chord * (1 + bulge * bulge)) / (4 * Math.abs(bulge)),
    start: Math.atan2(a.y - center.y, a.x - center.x),
    sweep: 4 * Math.atan(bulge),
  };
}

export const segmentLength = (s: Segment): number =>
  s.kind === "line" ? distance(s.a, s.b) : s.radius * Math.abs(s.sweep);

export const pathLength = (path: Segment[]): number => path.reduce((sum, s) => sum + segmentLength(s), 0);

export const reversePath = (path: Segment[]): Segment[] =>
  path
    .map((s): Segment =>
      s.kind === "line"
        ? makeLine(s.b, s.a)
        : { ...s, a: s.b, b: s.a, start: s.start + s.sweep, sweep: -s.sweep },
    )
    .reverse();

export function scaleSegment(s: Segment, k: number): Segment {
  const p = (q: Point): Point => ({ x: q.x * k, y: q.y * k });
  return s.kind === "line"
    ? makeLine(p(s.a), p(s.b))
    : { ...s, a: p(s.a), b: p(s.b), center: p(s.center), radius: s.radius * k };
}

const arcReaches = (arc: Arc, angle: number): boolean => {
  const from = arc.sweep >= 0 ? arc.start : arc.start + arc.sweep;
  const turn = (((angle - from) % FULL_TURN) + FULL_TURN) % FULL_TURN;
  return turn <= Math.abs(arc.sweep);
};

export function boundsOf(segments: Segment[]): Bounds {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const add = (p: Point): void => {
    box.minX = Math.min(box.minX, p.x);
    box.minY = Math.min(box.minY, p.y);
    box.maxX = Math.max(box.maxX, p.x);
    box.maxY = Math.max(box.maxY, p.y);
  };
  for (const s of segments) {
    add(s.a);
    add(s.b);
    if (s.kind === "arc") {
      // An arc can stick out past its two ends, but only at 0, 90, 180 or 270 degrees.
      for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        if (arcReaches(s, angle)) add(onCircle(s.center, s.radius, angle));
      }
    }
  }
  return box;
}

/**
 * Area inside a closed loop, by walking its edge (Green's theorem, the shoelace
 * formula with an exact extra term for arcs). Positive if counterclockwise.
 */
export function signedArea(loop: Segment[]): number {
  const first = loop[0];
  if (!first) return 0;
  // Work relative to one point of the loop, so a part drawn far from 0,0 stays accurate.
  const o = first.a;
  const cross = (p: Point, q: Point): number => (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y);
  let twice = 0;
  loop.forEach((s, i) => {
    if (s.kind === "line") {
      twice += cross(s.a, s.b);
    } else {
      const end = s.start + s.sweep;
      twice +=
        s.radius * s.radius * s.sweep +
        s.radius * (s.center.x - o.x) * (Math.sin(end) - Math.sin(s.start)) -
        s.radius * (s.center.y - o.y) * (Math.cos(end) - Math.cos(s.start));
    }
    const next = loop[(i + 1) % loop.length] ?? first;
    twice += cross(s.b, next.a);
  });
  return twice / 2;
}

/** The corner points of a loop, with arcs cut into steps of at most 2 degrees. */
export function toPoints(loop: Segment[]): Point[] {
  const points: Point[] = [];
  for (const s of loop) {
    points.push(s.a);
    if (s.kind === "arc") {
      const steps = Math.ceil(Math.abs(s.sweep) / (Math.PI / 90));
      for (let i = 1; i < steps; i++) points.push(onCircle(s.center, s.radius, s.start + (s.sweep * i) / steps));
    }
  }
  return points;
}

/** Counts how often a ray to the right crosses the edge: an odd count means inside. */
export function isInside(p: Point, ring: Point[]): boolean {
  let inside = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length] ?? a;
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x)) inside = !inside;
  });
  return inside;
}
