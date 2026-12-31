export type Unit = "mm" | "in";

export const MM_PER_INCH = 25.4;
export const LB_PER_KG = 2.2046226218;

export const mmPer = (unit: Unit): number => (unit === "in" ? MM_PER_INCH : 1);
export const unitName = (unit: Unit): string => (unit === "in" ? "inches" : "millimetres");

// The $INSUNITS codes a flat part is likely to carry.
const OTHER_UNITS: Record<number, string> = { 2: "feet", 5: "centimetres", 6: "metres" };

export type FileUnit = { unit: Unit; problem: null } | { unit: null; problem: string };

export function unitFromCode(code: number | null): FileUnit {
  if (code === 1) return { unit: "in", problem: null };
  if (code === 4) return { unit: "mm", problem: null };
  if (code === null || code === 0) return { unit: null, problem: "This file does not say which units it uses." };
  const name = OTHER_UNITS[code] ?? `unit code ${code}`;
  return { unit: null, problem: `This file says it uses ${name}. This sample only reads inches and millimetres.` };
}

const fixed = (value: number, digits: number): string =>
  value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** A length without its unit, as printed on the drawing. */
export const lengthNumber = (mm: number, unit: Unit): string =>
  unit === "in" ? fixed(mm / MM_PER_INCH, 3) : fixed(mm, 2);

export const formatLength = (mm: number, unit: Unit): string => `${lengthNumber(mm, unit)} ${unit}`;

export const formatArea = (mm2: number, unit: Unit): string =>
  unit === "in" ? `${fixed(mm2 / MM_PER_INCH ** 2, 3)} sq in` : `${fixed(mm2 / 100, 2)} sq cm`;

export const formatWeight = (kg: number, unit: Unit): string =>
  unit === "in" ? `${fixed(kg * LB_PER_KG, 2)} lb` : `${fixed(kg, 2)} kg`;
