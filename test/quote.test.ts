import assert from "node:assert/strict";
import { test } from "node:test";
import { lineTotalCents, suggestLine, weightKg, type QuoteLine } from "../src/quote.ts";
import {
  approve, edit, emptyReview, reconsider, reject, removeLine, suggest, totalCents, undo,
} from "../src/review.ts";
import { close, read } from "./helpers.ts";
import { box, circle } from "./helpers.ts";

test("weight: a 1000 x 1000 x 1 mm steel sheet is 7.85 kg", () => {
  close(weightKg(1e6, 1, 7850), 7.85);
});

test("quote math, worked out by hand", () => {
  const measurement = read([box(0, 0, 10, 5), circle(5, 2.5, 1)], 1).measurement;
  assert.ok(measurement);
  const line = suggestLine({
    description: "Plate", measurement, materialId: "mild", thicknessMm: 25.4 / 4, quantity: 10, unit: "in",
    rates: { materialPerLb: 1, cutPerInch: 0.1, perPierce: 0.5, setup: 30 },
  });
  // Blank: 10 x 5 x 0.25 in = 12.5 cubic in = 204.8 cubic cm, x 7.85 g = 1.60798 kg = 3.54499 lb. At $1: $3.54.
  close(line.blankLb, 3.54499, 0.00001);
  assert.equal(line.materialCents, 354);
  // Cutting: 30 + 3.1416 in at $0.10 = $3.31, two pierces = $1.00.
  assert.equal(line.cuttingCents, 431);
  assert.equal(line.setupCents, 300);
  assert.equal(line.unitCents, 354 + 431 + 300);
  assert.equal(lineTotalCents(line), 10850);
});

const line = (description: string, unitCents: number): QuoteLine => ({
  description, details: "", quantity: 2, blankLb: 1, materialCents: unitCents, cuttingCents: 0, setupCents: 0,
  unitCents, edited: false,
});

test("nothing is on the quote until it is approved, and approving can be undone", () => {
  const waiting = suggest(emptyReview, line("A", 100));
  assert.equal(waiting.lines.length, 0);
  const approved = approve(waiting);
  assert.equal(totalCents(approved), 200);
  assert.equal(approve(approved).lines.length, 1);
  const back = undo(approved);
  assert.equal(back.lines.length, 0);
  assert.equal(back.status, "waiting");
  assert.equal(undo(back), back);
});

test("a rejected line cannot be approved until someone looks at it again", () => {
  const rejected = reject(suggest(emptyReview, line("A", 100)));
  assert.equal(approve(rejected).lines.length, 0);
  assert.equal(approve(reconsider(rejected)).lines.length, 1);
});

test("an edited line keeps what the person typed, and a removal can be undone", () => {
  let review = approve(edit(suggest(emptyReview, line("A", 100)), { description: "B", unitCents: 250 }));
  review = approve(suggest(review, line("C", 100)));
  assert.deepEqual(review.lines.map((l) => [l.description, l.unitCents, l.edited]), [["B", 250, true], ["C", 100, false]]);
  assert.equal(totalCents(review), 700);
  const removed = removeLine(review, 1);
  assert.equal(totalCents(removed), 200);
  assert.equal(totalCents(undo(removed)), 700);
});
