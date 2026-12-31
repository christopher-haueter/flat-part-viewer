import { distance, pathLength, reversePath, type Point, type Segment } from "./geometry.ts";
import type { Path } from "./parse.ts";

/** Ends closer than this count as touching. In millimetres, about 0.002 inches. */
export const JOIN_TOLERANCE_MM = 0.05;

export type Gap = { from: Point; to: Point; size: number };

export type Joined = {
  loops: Segment[][];
  /** Chains that never get back to where they started. */
  open: Segment[][];
  gaps: Gap[];
  /** Places where more than two lines meet, so there is no single way round. */
  branches: Point[];
  /** Loose lines shorter than the tolerance, left out. */
  tiny: number;
};

const MAX_LISTED = 50;

const startOf = (path: Segment[]): Point => (path[0] as Segment).a;
const endOf = (path: Segment[]): Point => (path.at(-1) as Segment).b;

export function joinPaths(paths: Path[], tolerance = JOIN_TOLERANCE_MM): Joined {
  const meets = (p: Point, q: Point): boolean => distance(p, q) <= tolerance;
  const loops: Segment[][] = [];
  const loose: Segment[][] = [];
  let tiny = 0;
  for (const { segments, closed } of paths) {
    if (closed) loops.push(segments);
    else if (pathLength(segments) <= tolerance) tiny++;
    else if (meets(startOf(segments), endOf(segments))) loops.push(segments);
    else loose.push(segments);
  }

  const branches = findBranches(loose, meets);
  // With a branch, any way round would be a guess. Report it and leave the lines as they are.
  if (branches.length > 0) return { loops, open: loose, gaps: [], branches, tiny };

  const open: Segment[][] = [];
  const waiting = new Set(loose);
  const extend = (chain: Segment[]): Segment[] => {
    for (;;) {
      const end = endOf(chain);
      if (meets(end, startOf(chain))) return chain;
      const next = [...waiting].find((p) => meets(end, startOf(p)) || meets(end, endOf(p)));
      if (!next) return chain;
      waiting.delete(next);
      chain = chain.concat(meets(end, startOf(next)) ? next : reversePath(next));
    }
  };
  for (const path of loose) {
    if (!waiting.delete(path)) continue;
    // Grow the chain from one end, then turn it round and grow it from the other.
    const chain = extend(reversePath(extend(path)));
    (meets(startOf(chain), endOf(chain)) ? loops : open).push(chain);
  }
  return { loops, open, gaps: findGaps(open), branches, tiny };
}

function findBranches(loose: Segment[][], meets: (p: Point, q: Point) => boolean): Point[] {
  const ends = loose.flatMap((path) => [startOf(path), endOf(path)]);
  const branches: Point[] = [];
  for (const end of ends) {
    if (branches.some((known) => meets(known, end))) continue;
    if (ends.filter((other) => meets(other, end)).length > 2) branches.push(end);
    if (branches.length >= MAX_LISTED) break;
  }
  return branches;
}

/** Pairs up the loose ends, closest first. Each pair is one gap. */
function findGaps(open: Segment[][]): Gap[] {
  let ends = open.slice(0, MAX_LISTED).flatMap((chain) => [startOf(chain), endOf(chain)]);
  const pairs = ends
    .flatMap((from, i) => ends.slice(i + 1).map((to) => ({ from, to, size: distance(from, to) })))
    .sort((p, q) => p.size - q.size);
  const gaps: Gap[] = [];
  for (const gap of pairs) {
    if (!ends.includes(gap.from) || !ends.includes(gap.to)) continue;
    gaps.push(gap);
    ends = ends.filter((end) => end !== gap.from && end !== gap.to);
  }
  return gaps;
}
