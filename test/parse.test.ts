import assert from "node:assert/strict";
import { test } from "node:test";
import { DxfError, parseDxf } from "../src/parse.ts";
import { arc, box, circle, close, dxf, line, read } from "./helpers.ts";

test("reads Windows and Unix line endings the same way", () => {
  const text = dxf([box(0, 0, 100, 50)]);
  assert.deepEqual(parseDxf(text.replaceAll("\n", "\r\n")), parseDxf(text));
});

test("notes are named as skipped, but do not stop the measuring", () => {
  const text = dxf([box(0, 0, 100, 50), [[0, "TEXT"], [8, "NOTES"], [1, "hello"]], [[0, "MTEXT"], [1, "hi"]]]);
  assert.deepEqual(parseDxf(text).skipped, [
    { name: "TEXT", count: 1, blocks: false },
    { name: "MTEXT", count: 1, blocks: false },
  ]);
  assert.ok(read([box(0, 0, 100, 50), [[0, "TEXT"], [1, "hello"]]]).measurement);
});

test("a skipped shape that could be cut stops the measuring", () => {
  const part = read([box(0, 0, 100, 50), [[0, "SPLINE"], [8, "CUT"]], [[0, "SPLINE"], [8, "CUT"]]]);
  assert.equal(part.measurement, null);
  assert.deepEqual(part.problems, [{ kind: "skipped", names: ["SPLINE"] }]);
});

test("a mirrored plane, a tilted line and an unreadable number are skipped by name", () => {
  const { skipped, paths } = parseDxf(dxf([
    [...circle(5, 5, 2), [230, -1]],
    [...line(0, 0, 1, 1), [30, 0], [31, 4]],
    [[0, "LINE"], [10, "abc"], [20, 0], [11, 1], [21, 1]],
    circle(0, 0, 0),
  ]));
  assert.equal(paths.length, 0);
  assert.deepEqual(skipped.map((s) => s.name), [
    "CIRCLE that is not plain and flat",
    "LINE that is not plain and flat",
    "LINE with unreadable numbers",
    "CIRCLE with unreadable numbers",
  ]);
  assert.ok(skipped.every((s) => s.blocks));
});

test("an arc that passes 0 degrees has the right length", () => {
  const [path] = parseDxf(dxf([arc(0, 0, 10, 270, 90)])).paths;
  const s = path?.segments[0];
  assert.equal(s?.kind, "arc");
  if (s?.kind === "arc") close(s.sweep, Math.PI);
});

test("files that are not usable give a plain error", () => {
  assert.throws(() => parseDxf("hello\nworld\n"), DxfError);
  assert.throws(() => parseDxf(""), DxfError);
  assert.throws(() => parseDxf("AutoCAD Binary DXF\r\n"), /binary DXF/);
  assert.throws(() => parseDxf(dxf([box(0, 0, 10, 10)]).split("0\nENDSEC\n0\nEOF")[0] ?? ""), /cut short/);
});
