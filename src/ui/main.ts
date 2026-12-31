import bracket from "../../samples/bracket-plate.dxf";
import cover from "../../samples/cover-plate-with-gap.dxf";
import flange from "../../samples/flange-ring.dxf";
import { SAMPLES } from "../samples.ts";
import { startApp } from "./app.ts";

const files: Record<string, string> = {
  "bracket-plate.dxf": bracket,
  "flange-ring.dxf": flange,
  "cover-plate-with-gap.dxf": cover,
};

startApp(SAMPLES.map((sample) => ({ ...sample, dxf: files[sample.file] ?? "" })));
