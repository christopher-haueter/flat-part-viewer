import type { Measurement } from "./measure.ts";
import { formatLength, lengthNumber, LB_PER_KG, MM_PER_INCH, type Unit } from "./units.ts";

/** Densities are common handbook values in kg per cubic metre. Prices are made up. */
export const MATERIALS = [
  { id: "mild", name: "Mild steel", density: 7850, pricePerLb: 0.9 },
  { id: "ss304", name: "Stainless steel 304", density: 8000, pricePerLb: 2.8 },
  { id: "ss316", name: "Stainless steel 316", density: 8000, pricePerLb: 4.1 },
  { id: "al5052", name: "Aluminum 5052", density: 2680, pricePerLb: 3.1 },
  { id: "al6061", name: "Aluminum 6061", density: 2700, pricePerLb: 3.4 },
] as const;

export type MaterialId = (typeof MATERIALS)[number]["id"];

/** Dollars. Made up for this sample. */
export type Rates = { materialPerLb: number; cutPerInch: number; perPierce: number; setup: number };

export const SHOP_RATES = { cutPerInch: 0.06, perPierce: 0.35, setup: 35 };

export const materialById = (id: string): (typeof MATERIALS)[number] =>
  MATERIALS.find((m) => m.id === id) ?? MATERIALS[0];

/** mm2 x mm gives cubic mm, and there are a billion of those in a cubic metre. */
export const weightKg = (areaMm2: number, thicknessMm: number, density: number): number =>
  (areaMm2 * thicknessMm * density) / 1e9;

/** Money is in whole cents, so that the parts of a price always add up to it. */
export type QuoteLine = {
  description: string;
  details: string;
  quantity: number;
  blankLb: number;
  materialCents: number;
  cuttingCents: number;
  setupCents: number;
  unitCents: number;
  edited: boolean;
};

export type QuoteInput = {
  description: string;
  measurement: Measurement;
  materialId: string;
  thicknessMm: number;
  quantity: number;
  rates: Rates;
  unit: Unit;
};

const toCents = (dollars: number): number => Math.round(dollars * 100);

export function suggestLine(input: QuoteInput): QuoteLine {
  const { measurement: m, rates, quantity, unit } = input;
  const material = materialById(input.materialId);
  // Priced on the full rectangle the part is cut from, because the shop pays for the offcut too.
  const blankLb = weightKg(m.width * m.height, input.thicknessMm, material.density) * LB_PER_KG;
  const materialCents = toCents(blankLb * rates.materialPerLb);
  const cuttingCents = toCents((m.cutLength / MM_PER_INCH) * rates.cutPerInch + m.pierces * rates.perPierce);
  const setupCents = toCents(rates.setup / quantity);
  return {
    description: input.description,
    details: `${material.name}, ${formatLength(input.thicknessMm, unit)} thick, ${lengthNumber(m.width, unit)} x ${formatLength(m.height, unit)}`,
    quantity,
    blankLb,
    materialCents,
    cuttingCents,
    setupCents,
    unitCents: materialCents + cuttingCents + setupCents,
    edited: false,
  };
}

export const lineTotalCents = (line: QuoteLine): number => line.unitCents * line.quantity;

export const formatMoney = (cents: number): string =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
