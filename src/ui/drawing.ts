import type { Point, Segment } from "../geometry.ts";
import type { HoleGroup } from "../measure.ts";
import { problemPoints, type Part } from "../part.ts";
import { formatLength, lengthNumber } from "../units.ts";
import { svg } from "./dom.ts";

/** Hole sizes are marked A, B, C on the drawing and listed under the same letters. */
export const groupLetter = (index: number): string =>
  index < 26 ? String.fromCharCode(65 + index) : String(index + 1);

/** Not clientWidth, which some browsers report as 0 for an SVG. */
export const widthOf = (target: Element): number => Math.round(target.getBoundingClientRect().width);

const MAX_HOLE_LABELS = 80;

export function drawPart(target: SVGSVGElement, part: Part): void {
  target.replaceChildren();
  const width = widthOf(target) || 800;
  const narrow = width < 520;
  const margin = narrow ? { top: 20, right: 14, bottom: 46, left: 42 } : { top: 28, right: 28, bottom: 58, left: 62 };
  const box = part.bounds ?? { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  const partWidth = Math.max(box.maxX - box.minX, 1e-6);
  const partHeight = Math.max(box.maxY - box.minY, 1e-6);
  const room = {
    x: width - margin.left - margin.right,
    y: (narrow ? 360 : 540) - margin.top - margin.bottom,
  };
  const scale = Math.min(room.x / partWidth, room.y / partHeight);
  const height = Math.max(partHeight * scale + margin.top + margin.bottom, 200);
  target.setAttribute("viewBox", `0 0 ${width} ${height}`);
  target.setAttribute("height", String(height));

  // Screen y points down, drawing y points up, so y is flipped here and nowhere else.
  const left = margin.left + (room.x - partWidth * scale) / 2;
  const bottom = height - margin.bottom;
  const at = (p: Point): Point => ({ x: left + (p.x - box.minX) * scale, y: bottom - (p.y - box.minY) * scale });
  const xy = (p: Point): string => `${at(p).x.toFixed(2)} ${at(p).y.toFixed(2)}`;

  const step = (s: Segment): string => {
    if (s.kind === "line") return `L${xy(s.b)}`;
    // Two halves, because one SVG arc command cannot draw a full circle.
    const middle = s.start + s.sweep / 2;
    const half = { x: s.center.x + s.radius * Math.cos(middle), y: s.center.y + s.radius * Math.sin(middle) };
    const arc = `A${s.radius * scale} ${s.radius * scale} 0 0 ${s.sweep > 0 ? 0 : 1}`;
    return `${arc} ${xy(half)}${arc} ${xy(s.b)}`;
  };
  const trace = (path: Segment[]): string => (path[0] ? `M${xy(path[0].a)}${path.map(step).join("")}` : "");

  if (part.measurement) {
    const d = part.loops.map((loop) => `${trace(loop)}Z`).join("");
    target.append(
      svg("path", { d, class: "shadow", "fill-rule": "evenodd", transform: "translate(7 8)" }),
      svg("path", { d, class: "steel", "fill-rule": "evenodd" }),
    );
    part.measurement.holeGroups.forEach((group, i) => drawHoles(target, group, groupLetter(i), at, scale));
  } else {
    target.append(svg("path", { d: [...part.loops, ...part.open].map(trace).join(""), class: "loose" }));
  }

  if (part.bounds) {
    const unit = part.unit;
    const words = (mm: number): string => (unit ? formatLength(mm, unit) : `${lengthNumber(mm, "mm")} (no units)`);
    const right = left + partWidth * scale;
    const top = bottom - partHeight * scale;
    drawDimension(target, { x: left, y: bottom + 26 }, { x: right, y: bottom + 26 }, words(box.maxX - box.minX));
    drawDimension(target, { x: left - 24, y: bottom }, { x: left - 24, y: top }, words(box.maxY - box.minY));
  }
  drawProblems(target, part, at, scale, width);
}

function drawHoles(
  target: SVGElement, group: HoleGroup, letter: string, at: (p: Point) => Point, scale: number,
): void {
  const r = (group.diameter / 2) * scale;
  const holes = svg("g", { class: "hole", "data-group": letter });
  group.holes.forEach((hole, i) => {
    const c = at(hole.center);
    holes.append(svg("circle", { cx: c.x, cy: c.y, r }));
    if (i > 0 && group.holes.length > MAX_HOLE_LABELS) return;
    const inside = r >= 8;
    const place = inside ? { x: c.x, y: c.y + 5 } : { x: c.x + r + 8, y: c.y - r - 1 };
    holes.append(svg("text", { ...place, "text-anchor": "middle", class: inside ? "in" : "beside" }, letter));
  });
  target.append(holes);
}

/** A dimension line with an arrow at each end and its text on a gap in the middle. */
function drawDimension(target: SVGElement, from: Point, to: Point, words: string): void {
  const upright = from.x === to.x;
  const length = Math.abs(upright ? to.y - from.y : to.x - from.x);
  const textWidth = words.length * 8.5 + 16;
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const turn = upright ? `rotate(-90 ${middle.x} ${middle.y})` : "";
  const x1 = middle.x - length / 2;
  const x2 = middle.x + length / 2;
  const y = middle.y;
  const group = svg("g", { class: "dimension", transform: turn });
  // On a very thin part the text does not fit between the arrows, so it goes below them.
  const fits = length > textWidth + 24;
  const line = fits
    ? `M${x1} ${y}H${middle.x - textWidth / 2}M${middle.x + textWidth / 2} ${y}H${x2}`
    : `M${x1} ${y}H${x2}`;
  group.append(
    svg("path", { d: `${line}M${x1} ${y - 8}V${y + 8}M${x2} ${y - 8}V${y + 8}` }),
    svg("path", { class: "arrow", d: `M${x1} ${y}l9 -3.5v7zM${x2} ${y}l-9 -3.5v7z` }),
    svg("text", { x: middle.x, y: fits ? y + 5 : y + (upright ? -8 : 20), "text-anchor": "middle" }, words),
  );
  target.append(group);
}

function drawProblems(
  target: SVGElement, part: Part, at: (p: Point) => Point, scale: number, width: number,
): void {
  for (const problem of part.problems) {
    const points = problemPoints(problem).map(at);
    const [first, second] = points;
    if (!first) continue;
    const c = second ? { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 } : first;
    const size = problem.kind === "gap" ? problem.gap.size : 0;
    const r = Math.max(14, (size * scale) / 2 + 8);
    const words = problem.kind === "gap" ? `Gap${part.unit ? ` ${formatLength(size, part.unit)}` : ""}` : "Problem here";
    const w = words.length * 8.5 + 18;
    const x = Math.min(Math.max(c.x - w / 2, 4), width - w - 4);
    const y = c.y + r + 10;
    target.append(
      svg("g", { class: "problem" },
        svg("circle", { cx: c.x, cy: c.y, r }),
        svg("rect", { x, y, width: w, height: 28 }),
        svg("text", { x: x + w / 2, y: y + 19, "text-anchor": "middle" }, words),
      ),
    );
  }
}
