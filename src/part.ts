import { boundsOf, scaleSegment, type Bounds, type Point, type Segment } from "./geometry.ts";
import { joinPaths, type Gap } from "./join.ts";
import { measure, type Measurement, type ShapeProblem } from "./measure.ts";
import type { Drawing } from "./parse.ts";
import { formatLength, lengthNumber, mmPer, unitFromCode, unitName, type Unit } from "./units.ts";

export type Problem =
  | ShapeProblem
  | { kind: "no-units"; message: string }
  | { kind: "gap"; gap: Gap }
  | { kind: "open"; count: number }
  | { kind: "branch"; at: Point }
  | { kind: "skipped"; names: string[] };

/** Everything the page shows about one file. In millimetres, whatever the file used. */
export type Part = {
  unit: Unit | null;
  loops: Segment[][];
  open: Segment[][];
  bounds: Bounds | null;
  /** Null unless the file was read in full and forms one closed part. */
  measurement: Measurement | null;
  problems: Problem[];
  notes: string[];
};

/** Turns a parsed drawing into a measured part, or into the list of reasons why it can't be. */
export function readPart(drawing: Drawing, chosenUnit: Unit | null): Part {
  const fromFile = unitFromCode(drawing.unitCode);
  const unit = chosenUnit ?? fromFile.unit;
  const scale = unit ? mmPer(unit) : 1;
  const joined = joinPaths(
    drawing.paths.map((p) => ({ ...p, segments: p.segments.map((s) => scaleSegment(s, scale)) })),
  );

  const problems: Problem[] = [];
  if (!unit) problems.push({ kind: "no-units", message: fromFile.problem ?? "" });
  const missing = drawing.skipped.filter((s) => s.blocks).map((s) => s.name);
  if (missing.length > 0) problems.push({ kind: "skipped", names: missing });
  problems.push(...joined.branches.map((at): Problem => ({ kind: "branch", at })));
  problems.push(...joined.gaps.map((gap): Problem => ({ kind: "gap", gap })));
  if (joined.open.length > joined.gaps.length && joined.branches.length === 0) {
    problems.push({ kind: "open", count: joined.open.length - joined.gaps.length });
  }
  const result = measure(joined.loops);
  if (result.problem && joined.open.length === 0) problems.push(result.problem);

  const notes: string[] = [];
  if (chosenUnit && fromFile.unit !== chosenUnit) {
    const said = fromFile.unit ? `The file says ${unitName(fromFile.unit)}.` : fromFile.problem;
    notes.push(`${said} You chose ${unitName(chosenUnit)}, so check the overall size.`);
  }
  if (drawing.layers.length > 1) {
    notes.push(
      `Shapes come from ${drawing.layers.length} layers (${drawing.layers.join(", ")}). All of them are treated as cut lines.`,
    );
  }
  if (joined.tiny > 0) {
    notes.push(`${joined.tiny} loose ${joined.tiny === 1 ? "line" : "lines"} too short to join, left out.`);
  }

  const all = [...joined.loops, ...joined.open].flat();
  return {
    unit,
    loops: joined.loops,
    open: joined.open,
    bounds: all.length > 0 ? boundsOf(all) : null,
    measurement: problems.length === 0 ? result.measurement : null,
    problems,
    notes,
  };
}

/** Says a problem in words. Places are counted from the bottom left corner of the part. */
export function describeProblem(problem: Problem, part: Part): string {
  const unit = part.unit ?? "mm";
  const place = (p: Point): string => {
    const x = p.x - (part.bounds?.minX ?? 0);
    const y = p.y - (part.bounds?.minY ?? 0);
    return `${lengthNumber(x, unit)} across, ${lengthNumber(y, unit)} up`;
  };
  switch (problem.kind) {
    case "no-units":
      return `${problem.message} Choose the units to get measurements.`;
    case "gap": {
      const size = part.unit ? `The gap is ${formatLength(problem.gap.size, unit)} wide. ` : "";
      return `The outline is not closed. ${size}It runs from ${place(problem.gap.from)} to ${place(problem.gap.to)}.`;
    }
    case "open":
      return `${problem.count} more loose lines are not joined to anything.`;
    case "branch":
      return `More than two lines meet at ${place(problem.at)}. A line may be drawn twice.`;
    case "skipped":
      return `Some shapes could not be read (${problem.names.join(", ")}), so the measurements could be wrong.`;
    case "no-outline":
      return "There is no closed outline in this file.";
    case "crossing":
      return `Two lines cross or touch near ${place(problem.at)}.`;
    case "doubled":
      return `The same shape is drawn twice at ${place(problem.at)}.`;
    case "several-parts":
      return `This file holds ${problem.count} separate parts. This sample reads one part per file.`;
  }
}

/** The points to mark on the drawing for a problem, if it has a place. */
export function problemPoints(problem: Problem): Point[] {
  if (problem.kind === "gap") return [problem.gap.from, problem.gap.to];
  return "at" in problem ? [problem.at] : [];
}
