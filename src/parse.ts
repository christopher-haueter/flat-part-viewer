import { distance, fromBulge, makeArc, makeLine, type Point, type Segment } from "./geometry.ts";

/** One shape as it was drawn. Closed means the file itself says it is a full loop. */
export type Path = { segments: Segment[]; closed: boolean };

/** blocks: this shape could be something to cut, so leaving it out may make the numbers wrong. */
export type Skipped = { name: string; count: number; blocks: boolean };

export type Drawing = {
  paths: Path[];
  skipped: Skipped[];
  layers: string[];
  /** The $INSUNITS value, or null when the file has none. */
  unitCode: number | null;
};

/** Thrown with a plain message that is safe to show to the visitor. */
export class DxfError extends Error {}

type Pair = { code: number; value: string };
type Entity = { type: string; pairs: Pair[] };

export const MAX_SEGMENTS = 20_000;
export const MAX_SHAPES = 2_000;

// Notes and markings. They are never cut, so leaving them out does not change the numbers.
const NOTE_TYPES = new Set([
  "TEXT", "MTEXT", "DIMENSION", "LEADER", "MLEADER", "MULTILEADER",
  "TOLERANCE", "ATTDEF", "ATTRIB", "POINT", "VIEWPORT",
]);

/** A DXF is a list of pairs: one line with a number code, the next line with its value. */
function readPairs(text: string): Pair[] {
  if (text.startsWith("AutoCAD Binary DXF")) {
    throw new DxfError("This is a binary DXF. Save it as an ASCII (text) DXF and open it again.");
  }
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const pairs: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = (lines[i] ?? "").trim();
    if (!/^-?\d+$/.test(code)) {
      throw new DxfError(`This does not look like a DXF file. Line ${i + 1} should be a number code.`);
    }
    pairs.push({ code: Number(code), value: (lines[i + 1] ?? "").trim() });
  }
  return pairs;
}

function readUnitCode(pairs: Pair[]): number | null {
  const at = pairs.findIndex((p) => p.code === 9 && p.value === "$INSUNITS");
  const next = pairs[at + 1];
  return at >= 0 && next?.code === 70 && next.value !== "" ? Number(next.value) : null;
}

function readEntities(pairs: Pair[]): Entity[] {
  const start = pairs.findIndex(
    (p, i) => p.code === 2 && p.value === "ENTITIES" && pairs[i - 1]?.value === "SECTION",
  );
  if (start < 0) throw new DxfError("This file has no drawing in it (no ENTITIES section).");
  const entities: Entity[] = [];
  for (const pair of pairs.slice(start + 1)) {
    if (pair.code !== 0) entities.at(-1)?.pairs.push(pair);
    else if (pair.value === "ENDSEC") return entities;
    else entities.push({ type: pair.value, pairs: [] });
  }
  throw new DxfError("This file stops part way through its drawing. It may be cut short.");
}

/** Reads a number. A missing one becomes the fallback, an unreadable one becomes NaN. */
function num(entity: Entity, code: number, fallback = NaN): number {
  const found = entity.pairs.find((p) => p.code === code);
  if (!found) return fallback;
  return found.value === "" ? NaN : Number(found.value);
}

const isFinitePath = (path: Path): boolean =>
  path.segments.every((s) =>
    [s.a.x, s.a.y, s.b.x, s.b.y, ...(s.kind === "arc" ? [s.radius, s.sweep] : [])].every(Number.isFinite),
  );

type Vertex = Point & { bulge: number };

function polylinePath(vertices: Vertex[], closed: boolean): Path {
  const segments: Segment[] = [];
  vertices.forEach((v, i) => {
    const next = vertices[i + 1] ?? (closed ? vertices[0] : undefined);
    // A repeated point has no length. NaN points are kept so that they get reported.
    if (next && distance(v, next) !== 0) {
      segments.push(fromBulge({ x: v.x, y: v.y }, { x: next.x, y: next.y }, v.bulge));
    }
  });
  return { segments, closed };
}

function lwpolylineVertices(entity: Entity): Vertex[] {
  const vertices: Vertex[] = [];
  for (const { code, value } of entity.pairs) {
    if (code === 10) vertices.push({ x: Number(value), y: NaN, bulge: 0 });
    const last = vertices.at(-1);
    if (last && code === 20) last.y = Number(value);
    if (last && code === 42) last.bulge = Number(value);
  }
  return vertices;
}

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Returns null for a shape type or plane this reader does not handle. */
function toPath(entity: Entity, vertices: Entity[]): Path | null {
  // Codes 210, 220, 230 tilt or mirror the drawing plane. Only the normal, flat one is read.
  if (num(entity, 210, 0) !== 0 || num(entity, 220, 0) !== 0 || num(entity, 230, 1) !== 1) return null;
  const at = { x: num(entity, 10), y: num(entity, 20) };
  const flags = num(entity, 70, 0);
  switch (entity.type) {
    case "LINE":
      if (num(entity, 30, 0) !== num(entity, 31, 0)) return null;
      return { segments: [makeLine(at, { x: num(entity, 11), y: num(entity, 21) })], closed: false };
    case "CIRCLE":
      return { segments: [makeArc(at, num(entity, 40), 0, Math.PI * 2)], closed: true };
    case "ARC": {
      const start = num(entity, 50);
      // DXF arcs always run counterclockwise from the start angle to the end angle.
      const sweep = (((num(entity, 51) - start) % 360) + 360) % 360 || 360;
      return { segments: [makeArc(at, num(entity, 40), toRadians(start), toRadians(sweep))], closed: sweep === 360 };
    }
    case "LWPOLYLINE":
      return polylinePath(lwpolylineVertices(entity), (flags & 1) === 1);
    case "POLYLINE":
      // 4: smoothed curve, 8: 3D line, 16 and 64: surfaces. None of them is a plain flat outline.
      if (flags & (4 | 8 | 16 | 64)) return null;
      return polylinePath(
        vertices.map((v) => ({ x: num(v, 10), y: num(v, 20), bulge: num(v, 42, 0) })),
        (flags & 1) === 1,
      );
    default:
      return null;
  }
}

const READ_TYPES = new Set(["LINE", "ARC", "CIRCLE", "LWPOLYLINE", "POLYLINE"]);

export function parseDxf(text: string): Drawing {
  const pairs = readPairs(text);
  const entities = readEntities(pairs);
  const paths: Path[] = [];
  const layers = new Set<string>();
  const skipped = new Map<string, Skipped>();
  const skip = (name: string, blocks: boolean): void => {
    const known = skipped.get(name);
    skipped.set(name, { name, count: (known?.count ?? 0) + 1, blocks });
  };

  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    if (!entity) continue;
    // An old style POLYLINE is followed by its points as separate VERTEX entries, then SEQEND.
    const vertices: Entity[] = [];
    if (entity.type === "POLYLINE") {
      while (entities[i + 1]?.type === "VERTEX") vertices.push(entities[++i] as Entity);
      if (entities[i + 1]?.type === "SEQEND") i++;
    }
    if (num(entity, 67, 0) === 1) {
      skip(`${entity.type} on the print layout`, false);
      continue;
    }
    if (!READ_TYPES.has(entity.type)) {
      skip(entity.type, !NOTE_TYPES.has(entity.type));
      continue;
    }
    const path = toPath(entity, vertices);
    if (!path) skip(`${entity.type} that is not plain and flat`, true);
    else if (!isFinitePath(path) || path.segments.some((s) => s.kind === "arc" && !(s.radius > 0))) {
      skip(`${entity.type} with unreadable numbers`, true);
    } else if (path.segments.length === 0) skip(`${entity.type} with no length`, false);
    else {
      paths.push(path);
      layers.add(entity.pairs.find((p) => p.code === 8)?.value ?? "0");
    }
  }

  const segmentCount = paths.reduce((sum, p) => sum + p.segments.length, 0);
  if (paths.length > MAX_SHAPES || segmentCount > MAX_SEGMENTS) {
    throw new DxfError("This drawing has too many shapes for this work sample.");
  }
  return { paths, skipped: [...skipped.values()], layers: [...layers], unitCode: readUnitCode(pairs) };
}
