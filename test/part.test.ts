import assert from "node:assert/strict";
import { test } from "node:test";
import { describeProblem } from "../src/part.ts";
import { arc, box, circle, close, line, polyline, read, readSample } from "./helpers.ts";

test("100 x 50 plate with one 10 mm hole", () => {
  const m = read([box(0, 0, 100, 50), circle(50, 25, 10)]).measurement;
  close(m?.netArea, 5000 - Math.PI * 25);
  close(m?.cutLength, 300 + Math.PI * 10);
  close(m?.width, 100);
  close(m?.height, 50);
  assert.equal(m?.pierces, 2);
  assert.equal(m?.holeCount, 1);
  close(m?.holeGroups[0]?.diameter, 10);
});

test("rounded rectangle, 100 x 50 with 10 mm corners", () => {
  const b = Math.tan(Math.PI / 8);
  const m = read([polyline([
    [10, 0], [90, 0, b], [100, 10], [100, 40, b], [90, 50], [10, 50, b], [0, 40], [0, 10, b],
  ])]).measurement;
  // Straight sides 80 + 30 + 80 + 30, and four quarter circles make one full circle.
  close(m?.cutLength, 220 + Math.PI * 20);
  close(m?.netArea, 5000 - (4 - Math.PI) * 100);
  close(m?.width, 100);
});

test("loose lines and arcs join whatever their order and direction", () => {
  // A slot: 40 straight, 10 mm radius ends.
  const m = read([
    line(0, 20, 40, 20), arc(0, 10, 10, 90, 270), line(0, 0, 40, 0), arc(40, 10, 10, 270, 90),
  ]).measurement;
  close(m?.cutLength, 80 + Math.PI * 20);
  close(m?.netArea, 800 + Math.PI * 100);
  assert.equal(m?.pierces, 1);
});

test("a hole drawn as two half circles counts as a round hole, a slot does not", () => {
  const m = read([
    box(0, 0, 100, 60), polyline([[20, 30, 1], [40, 30, 1]]),
    polyline([[60, 20], [80, 20, 1], [80, 40], [60, 40, 1]]),
  ]).measurement;
  assert.equal(m?.holeCount, 1);
  close(m?.holeGroups[0]?.diameter, 20);
  assert.equal(m?.otherCutouts, 1);
});

test("an open outline is found, located and not measured", () => {
  const part = read([line(0, 0, 100, 0), line(100, 0, 100, 50), line(100, 50, 60, 50), line(54, 50, 0, 50), line(0, 50, 0, 0)]);
  assert.equal(part.measurement, null);
  assert.equal(part.problems.length, 1);
  const [problem] = part.problems;
  assert.equal(problem?.kind, "gap");
  if (problem?.kind !== "gap") return;
  close(problem.gap.size, 6);
  assert.deepEqual([problem.gap.from.x, problem.gap.to.x].sort((a, b) => a - b), [54, 60]);
  assert.match(describeProblem(problem, part), /The gap is 6\.00 mm wide\. It runs from .* across, 50\.00 up/);
});

test("two gaps are both reported", () => {
  const part = read([line(0, 0, 100, 0), line(100, 0, 100, 47), line(100, 50, 0, 50), line(0, 50, 0, 4)]);
  assert.deepEqual(part.problems.map((p) => (p.kind === "gap" ? Math.round(p.gap.size) : p.kind)), [3, 4]);
});

test("the join tolerance is 0.05 mm", () => {
  const plate = (gap: number) => read([polyline([[gap, 0], [100, 0], [100, 50], [0, 50], [0, 0]], false)]);
  assert.ok(plate(0.04).measurement);
  assert.equal(plate(0.06).measurement, null);
});

test("lines that branch, cross, repeat or make two parts are refused", () => {
  const first = (shapes: Parameters<typeof read>[0]) => read(shapes).problems[0]?.kind;
  const square = [line(0, 0, 10, 0), line(10, 0, 10, 10), line(10, 10, 0, 10), line(0, 10, 0, 0)];
  assert.ok(read(square).measurement);
  assert.equal(first([...square, line(0, 0, 10, 0)]), "branch");
  assert.equal(first([box(0, 0, 100, 50), circle(100, 25, 10)]), "crossing");
  // A hole that only just touches the edge, and an outline that crosses itself.
  assert.equal(first([box(0, 0, 100, 50), circle(95, 25, 10)]), "crossing");
  assert.equal(first([polyline([[0, 0], [10, 10], [10, 0], [0, 10]])]), "crossing");
  assert.equal(first([box(0, 0, 100, 50), circle(50, 25, 10), circle(50, 25, 10)]), "doubled");
  assert.equal(first([box(0, 0, 10, 10), box(20, 0, 10, 10)]), "several-parts");
  assert.equal(first([box(0, 0, 100, 50), circle(50, 25, 30), circle(50, 25, 10)]), "several-parts");
  assert.equal(first([]), "no-outline");
});

test("inches become millimetres", () => {
  const m = read([box(0, 0, 4, 2), circle(2, 1, 0.5)], 1).measurement;
  close(m?.width, 101.6);
  close(m?.netArea, (8 - Math.PI * 0.0625) * 645.16);
});

test("missing or unsupported units block measuring until a person chooses", () => {
  const shapes = [box(0, 0, 100, 50)];
  for (const units of [null, 0, 5]) {
    const part = read(shapes, units);
    assert.equal(part.unit, null);
    assert.equal(part.measurement, null);
    assert.equal(part.problems[0]?.kind, "no-units");
  }
  const chosen = read(shapes, null, "in");
  close(chosen.measurement?.width, 2540);
  assert.match(chosen.notes[0] ?? "", /You chose inches/);
});

test("sample: bracket plate, against hand calculated inches", () => {
  const m = readSample("bracket-plate.dxf").measurement;
  // 8 x 5 with 0.5 corners, four 0.5625 holes, one 1.75 hole, one slot 2.5 long and 0.5 wide.
  const corners = (4 - Math.PI) * 0.25;
  const slot = 2 * 0.5 + Math.PI * 0.0625;
  const holes = 4 * Math.PI * 0.28125 ** 2 + Math.PI * 0.875 ** 2;
  close((m?.netArea ?? 0) / 645.16, 40 - corners - slot - holes);
  close((m?.netArea ?? 0) / 645.16, 35.189746, 1e-5);
  close((m?.cutLength ?? 0) / 25.4, 22 + Math.PI + 4 + Math.PI * (0.5 + 4 * 0.5625 + 1.75));
  close((m?.cutLength ?? 0) / 25.4, 43.278759, 1e-5);
  assert.equal(m?.pierces, 7);
  assert.equal(m?.holeCount, 5);
  assert.equal(m?.otherCutouts, 1);
});

test("sample: flange ring", () => {
  const m = readSample("flange-ring.dxf").measurement;
  close(m?.netArea, Math.PI * (100 ** 2 - 50 ** 2 - 8 * 9 ** 2));
  close(m?.cutLength, Math.PI * (200 + 100 + 8 * 18));
  assert.equal(m?.pierces, 10);
  assert.deepEqual(m?.holeGroups.map((g) => [g.holes.length, Math.round(g.diameter)]), [[8, 18], [1, 100]]);
});

test("sample: cover plate has one 6 mm gap in its top edge", () => {
  const part = readSample("cover-plate-with-gap.dxf");
  assert.equal(part.measurement, null);
  assert.equal(part.problems.length, 1);
  const [problem] = part.problems;
  assert.ok(problem?.kind === "gap");
  close(problem.gap.size, 6);
  close(problem.gap.from.y, 80);
});
