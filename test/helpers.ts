import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parseDxf } from "../src/parse.ts";
import { readPart, type Part } from "../src/part.ts";
import type { Unit } from "../src/units.ts";

type Fields = [number, string | number][];

/** Builds the smallest DXF text that holds the given shapes. */
export function dxf(shapes: Fields[], units: number | null = 4): string {
  const pairs: Fields = [
    [0, "SECTION"], [2, "HEADER"],
    ...(units === null ? [] : ([[9, "$INSUNITS"], [70, units]] as Fields)),
    [0, "ENDSEC"], [0, "SECTION"], [2, "ENTITIES"], ...shapes.flat(), [0, "ENDSEC"], [0, "EOF"],
  ];
  return pairs.map(([code, value]) => `${code}\n${value}\n`).join("");
}

export const line = (x1: number, y1: number, x2: number, y2: number, layer = "CUT"): Fields => [
  [0, "LINE"], [8, layer], [10, x1], [20, y1], [11, x2], [21, y2],
];
export const circle = (x: number, y: number, diameter: number): Fields => [
  [0, "CIRCLE"], [8, "CUT"], [10, x], [20, y], [40, diameter / 2],
];
export const arc = (x: number, y: number, r: number, from: number, to: number): Fields => [
  [0, "ARC"], [8, "CUT"], [10, x], [20, y], [40, r], [50, from], [51, to],
];
export const polyline = (points: [number, number, number?][], closed = true): Fields => [
  [0, "LWPOLYLINE"], [8, "CUT"], [90, points.length], [70, closed ? 1 : 0],
  ...points.flatMap(([x, y, bulge = 0]): Fields => [[10, x], [20, y], [42, bulge]]),
];
export const box = (x: number, y: number, w: number, h: number): Fields =>
  polyline([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);

export const read = (shapes: Fields[], units: number | null = 4, chosen: Unit | null = null): Part =>
  readPart(parseDxf(dxf(shapes, units)), chosen);

export const sampleText = (name: string): string =>
  readFileSync(new URL(`../samples/${name}`, import.meta.url), "utf8");
export const readSample = (name: string): Part => readPart(parseDxf(sampleText(name)), null);

export function close(actual: number | undefined, expected: number, within = 1e-6): void {
  assert.ok(actual !== undefined && Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);
}
