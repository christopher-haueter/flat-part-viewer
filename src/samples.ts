import type { MaterialId } from "./quote.ts";
import { MM_PER_INCH } from "./units.ts";

export type SampleInfo = {
  file: string;
  name: string;
  materialId: MaterialId;
  thicknessMm: number;
  quantity: number;
  /** Written by Claude while this sample was built. The page never calls an AI. */
  claudeDescription: string;
};

export const SAMPLES: SampleInfo[] = [
  {
    file: "bracket-plate.dxf",
    name: "Bracket plate",
    materialId: "mild",
    thicknessMm: 0.25 * MM_PER_INCH,
    quantity: 10,
    claudeDescription: "Mounting bracket plate, rounded corners, four bolt holes, one large hole and one slot",
  },
  {
    file: "flange-ring.dxf",
    name: "Flange ring",
    materialId: "ss304",
    thicknessMm: 10,
    quantity: 4,
    claudeDescription: "Flat flange ring with center bore and eight evenly spaced bolt holes",
  },
  {
    file: "cover-plate-with-gap.dxf",
    name: "Cover plate with a gap",
    materialId: "al5052",
    thicknessMm: 3,
    quantity: 5,
    // Only shown if the gap gets fixed, because a part with a gap gets no quote line.
    claudeDescription: "Flat cover plate with two mounting holes",
  },
];
