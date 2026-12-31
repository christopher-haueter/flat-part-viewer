import assert from "node:assert/strict";
import { test } from "node:test";
import { boundsOf, fromBulge, makeArc, reversePath, segmentLength, signedArea } from "../src/geometry.ts";
import { close } from "./helpers.ts";

test("a bulge of 1 is a half circle", () => {
  // Points 10 apart, so the radius is 5 and the length is pi x 5.
  const half = fromBulge({ x: 0, y: 0 }, { x: 10, y: 0 }, 1);
  close(segmentLength(half), Math.PI * 5);
  const box = boundsOf([half]);
  // Counterclockwise from left to right passes below the line.
  close(box.minY, -5);
  close(box.maxY, 0);
});

test("a negative bulge turns the other way", () => {
  const box = boundsOf([fromBulge({ x: 0, y: 0 }, { x: 10, y: 0 }, -1)]);
  close(box.minY, 0);
  close(box.maxY, 5);
});

test("a quarter circle bulge has the right center and radius", () => {
  const quarter = fromBulge({ x: 10, y: 0 }, { x: 0, y: 10 }, Math.tan(Math.PI / 8));
  assert.equal(quarter.kind, "arc");
  if (quarter.kind !== "arc") return;
  close(quarter.radius, 10);
  close(quarter.center.x, 0);
  close(quarter.center.y, 0);
  close(segmentLength(quarter), Math.PI * 5);
});

test("circle area is exact, in either direction and far from the origin", () => {
  const circle = [makeArc({ x: 1e6, y: -1e6 }, 5, 0, Math.PI * 2)];
  close(signedArea(circle), Math.PI * 25);
  close(signedArea(reversePath(circle)), -Math.PI * 25);
});

test("the bounds of an arc include the part that sticks out past its ends", () => {
  const arc = makeArc({ x: 0, y: 0 }, 10, Math.PI / 4, Math.PI / 2);
  close(boundsOf([arc]).maxY, 10);
  close(boundsOf([arc]).maxX, 10 * Math.SQRT1_2);
});
