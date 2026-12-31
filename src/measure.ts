import {
  boundsOf, distance, isInside, pathLength, signedArea, toPoints,
  type Bounds, type Point, type Segment,
} from "./geometry.ts";
import { JOIN_TOLERANCE_MM } from "./join.ts";

export type RoundHole = { center: Point; diameter: number };
export type HoleGroup = { diameter: number; holes: RoundHole[] };

/** All lengths in millimetres, all areas in square millimetres. */
export type Measurement = {
  bounds: Bounds;
  width: number;
  height: number;
  netArea: number;
  cutLength: number;
  pierces: number;
  holeGroups: HoleGroup[];
  holeCount: number;
  /** Inside openings that are not round, such as slots. */
  otherCutouts: number;
};

export type ShapeProblem =
  | { kind: "no-outline" }
  | { kind: "crossing"; at: Point }
  | { kind: "doubled"; at: Point }
  | { kind: "several-parts"; count: number };

export type MeasureResult =
  | { measurement: Measurement; problem: null }
  | { measurement: null; problem: ShapeProblem };

const fail = (problem: ShapeProblem): MeasureResult => ({ measurement: null, problem });

export function measure(loops: Segment[][]): MeasureResult {
  if (loops.length === 0) return fail({ kind: "no-outline" });
  const shapes = loops.map((loop) => ({
    loop,
    ring: toPoints(loop),
    bounds: boundsOf(loop),
    area: Math.abs(signedArea(loop)),
  }));

  for (const [i, s] of shapes.entries()) {
    const twin = shapes.slice(i + 1).find((t) => sameBounds(s.bounds, t.bounds) && sameArea(s.area, t.area));
    if (twin) return fail({ kind: "doubled", at: s.ring[0] as Point });
  }

  const crossing = findCrossing(shapes.map((s) => s.ring));
  if (crossing) return fail({ kind: "crossing", at: crossing });

  // 0 shapes around it: an outline. 1: an opening in the part. 2: another part inside an opening.
  const depths = shapes.map((s) => {
    const p = s.ring[0] as Point;
    // The quick box check first keeps a sheet with many holes fast.
    return shapes.filter((t) => t !== s && inBox(p, t.bounds) && isInside(p, t.ring)).length;
  });
  const parts = depths.filter((depth) => depth % 2 === 0).length;
  if (parts !== 1) return fail({ kind: "several-parts", count: parts });

  const outer = shapes[depths.indexOf(0)] as (typeof shapes)[number];
  const inner = shapes.filter((s) => s !== outer);
  const round = inner.map((s) => asRoundHole(s.loop)).filter((hole) => hole !== null);
  return {
    problem: null,
    measurement: {
      bounds: outer.bounds,
      width: outer.bounds.maxX - outer.bounds.minX,
      height: outer.bounds.maxY - outer.bounds.minY,
      netArea: outer.area - inner.reduce((sum, s) => sum + s.area, 0),
      cutLength: loops.reduce((sum, loop) => sum + pathLength(loop), 0),
      // The cutter has to punch through once to start each closed loop.
      pierces: loops.length,
      holeGroups: groupBySize(round),
      holeCount: round.length,
      otherCutouts: inner.length - round.length,
    },
  };
}

const inBox = (p: Point, box: Bounds): boolean =>
  p.x >= box.minX && p.x <= box.maxX && p.y >= box.minY && p.y <= box.maxY;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= JOIN_TOLERANCE_MM;
const sameBounds = (a: Bounds, b: Bounds): boolean =>
  near(a.minX, b.minX) && near(a.minY, b.minY) && near(a.maxX, b.maxX) && near(a.maxY, b.maxY);
const sameArea = (a: number, b: number): boolean => Math.abs(a - b) <= 0.01 * Math.max(a, b);

/** Round means every piece of the loop is an arc of the same circle. Some programs draw a hole as two halves. */
function asRoundHole(loop: Segment[]): RoundHole | null {
  const first = loop[0];
  if (first?.kind !== "arc") return null;
  const sameCircle = loop.every(
    (s) => s.kind === "arc" && distance(s.center, first.center) <= JOIN_TOLERANCE_MM && near(s.radius, first.radius),
  );
  return sameCircle ? { center: first.center, diameter: first.radius * 2 } : null;
}

function groupBySize(holes: RoundHole[]): HoleGroup[] {
  const groups: HoleGroup[] = [];
  for (const hole of [...holes].sort((a, b) => a.diameter - b.diameter)) {
    const group = groups.find((g) => near(g.diameter, hole.diameter));
    if (group) group.holes.push(hole);
    else groups.push({ diameter: hole.diameter, holes: [hole] });
  }
  return groups;
}

/** Which side of the line p to q the point r is on: 1, -1, or 0 when it is on the line. */
const side = (p: Point, q: Point, r: Point): number =>
  Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));

type Edge = { a: Point; b: Point; ring: number; index: number; last: number };

const areNeighbors = (e: Edge, f: Edge): boolean => {
  const apart = Math.abs(e.index - f.index);
  return e.ring === f.ring && (apart <= 1 || apart === e.last);
};

/** Finds a place where two edges cross or touch. Neighbors in a loop always touch, so they do not count. */
function findCrossing(rings: Point[][]): Point | null {
  const edges = rings
    .flatMap((points, ring) =>
      points.map((a, index): Edge => ({ a, b: points[(index + 1) % points.length] ?? a, ring, index, last: points.length - 1 })),
    )
    .sort((e, f) => Math.min(e.a.x, e.b.x) - Math.min(f.a.x, f.b.x));
  for (const [i, e] of edges.entries()) {
    const right = Math.max(e.a.x, e.b.x);
    // Edges are sorted left to right, so stop at the first one that starts past this edge.
    for (let j = i + 1; j < edges.length; j++) {
      const f = edges[j] as Edge;
      if (Math.min(f.a.x, f.b.x) > right) break;
      if (Math.min(e.a.y, e.b.y) > Math.max(f.a.y, f.b.y) || Math.max(e.a.y, e.b.y) < Math.min(f.a.y, f.b.y)) continue;
      if (areNeighbors(e, f)) continue;
      if (side(e.a, e.b, f.a) * side(e.a, e.b, f.b) <= 0 && side(f.a, f.b, e.a) * side(f.a, f.b, e.b) <= 0) {
        return { x: (f.a.x + f.b.x) / 2, y: (f.a.y + f.b.y) / 2 };
      }
    }
  }
  return null;
}
