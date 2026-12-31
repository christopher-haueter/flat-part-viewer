// Writes the .dxf files in samples/. All parts are made up. Run with: npm run samples
import { writeFileSync } from "node:fs";

type Value = string | number;
type Pairs = [number, Value][];

let lastHandle = 0x100;
const handle = (): string => (++lastHandle).toString(16).toUpperCase();
const text = (pairs: Pairs): string => pairs.map(([code, value]) => `${code}\n${value}\n`).join("");

const MODEL = "1F";
const PAPER = "1B";

const entity = (type: string, layer: string, body: Pairs): Pairs => [
  [0, type], [5, handle()], [330, MODEL], [100, "AcDbEntity"], [8, layer], ...body,
];
const line = (x1: number, y1: number, x2: number, y2: number, layer = "CUT"): Pairs =>
  entity("LINE", layer, [[100, "AcDbLine"], [10, x1], [20, y1], [30, 0], [11, x2], [21, y2], [31, 0]]);
const circle = (x: number, y: number, diameter: number, layer = "CUT"): Pairs =>
  entity("CIRCLE", layer, [[100, "AcDbCircle"], [10, x], [20, y], [30, 0], [40, diameter / 2]]);
const arc = (x: number, y: number, r: number, from: number, to: number, layer = "CUT"): Pairs =>
  entity("ARC", layer, [
    [100, "AcDbCircle"], [10, x], [20, y], [30, 0], [40, r], [100, "AcDbArc"], [50, from], [51, to],
  ]);
const note = (x: number, y: number, height: number, words: string): Pairs =>
  entity("TEXT", "NOTES", [
    [100, "AcDbText"], [10, x], [20, y], [30, 0], [40, height], [1, words], [100, "AcDbText"],
  ]);

function roundedRectangle(w: number, h: number, r: number): Pairs {
  const bulge = Math.tan(Math.PI / 8); // a quarter circle
  const points: [number, number, number][] = [
    [r, 0, 0], [w - r, 0, bulge], [w, r, 0], [w, h - r, bulge],
    [w - r, h, 0], [r, h, bulge], [0, h - r, 0], [0, r, bulge],
  ];
  return entity("LWPOLYLINE", "CUT", [
    [100, "AcDbPolyline"], [90, points.length], [70, 1],
    ...points.flatMap(([x, y, b]): Pairs => [[10, x], [20, y], [42, b]]),
  ]);
}

/** A circle the old way: a POLYLINE with two half circle bulges. */
function polylineCircle(diameter: number): Pairs {
  const vertex = (x: number): Pairs =>
    entity("VERTEX", "CUT", [[100, "AcDbVertex"], [100, "AcDb2dVertex"], [10, x], [20, 0], [30, 0], [42, 1]]);
  return [
    ...entity("POLYLINE", "CUT", [[100, "AcDb2dPolyline"], [66, 1], [10, 0], [20, 0], [30, 0], [70, 1]]),
    ...vertex(diameter / 2),
    ...vertex(-diameter / 2),
    ...entity("SEQEND", "CUT", []),
  ];
}

const table = (name: string, tableHandle: string, rows: Pairs[]): Pairs => [
  [0, "TABLE"], [2, name], [5, tableHandle], [330, 0], [100, "AcDbSymbolTable"], [70, rows.length],
  ...(name === "DIMSTYLE" ? ([[100, "AcDbDimStyleTable"]] as Pairs) : []),
  ...rows.flat(),
  [0, "ENDTAB"],
];
const row = (type: string, own: string, owner: string, subclass: string, name: string, rest: Pairs = []): Pairs => [
  [0, type], [type === "DIMSTYLE" ? 105 : 5, own], [330, owner],
  [100, "AcDbSymbolTableRecord"], [100, subclass], [2, name], ...rest,
];
const block = (record: string, name: string, paper: boolean): Pairs => {
  const space: Pairs = paper ? [[67, 1]] : [];
  return [
    [0, "BLOCK"], [5, handle()], [330, record], [100, "AcDbEntity"], ...space, [8, "0"],
    [100, "AcDbBlockBegin"], [2, name], [70, 0], [10, 0], [20, 0], [30, 0], [3, name], [1, ""],
    [0, "ENDBLK"], [5, handle()], [330, record], [100, "AcDbEntity"], ...space, [8, "0"], [100, "AcDbBlockEnd"],
  ];
};

/** units: 1 is inches, 4 is millimetres, null leaves the setting out. */
function dxf(units: number | null, entities: Pairs[]): string {
  const layer = (own: string, name: string, color: number): Pairs =>
    row("LAYER", own, "2", "AcDbLayerTableRecord", name, [[70, 0], [62, color], [6, "Continuous"], [390, "F"]]);
  const lineType = (own: string, name: string): Pairs =>
    row("LTYPE", own, "5", "AcDbLinetypeTableRecord", name, [[70, 0], [3, ""], [72, 65], [73, 0], [40, 0]]);
  const body: Pairs = [
    [0, "SECTION"], [2, "HEADER"],
    [9, "$ACADVER"], [1, "AC1015"],
    ...(units === null ? [] : ([[9, "$INSUNITS"], [70, units]] as Pairs)),
    [9, "$HANDSEED"], [5, "FFFF"],
    [0, "ENDSEC"],
    [0, "SECTION"], [2, "CLASSES"], [0, "ENDSEC"],
    [0, "SECTION"], [2, "TABLES"],
    ...table("VPORT", "8", []),
    ...table("LTYPE", "5", [lineType("14", "ByBlock"), lineType("15", "ByLayer"), lineType("16", "Continuous")]),
    ...table("LAYER", "2", [layer("10", "0", 7), layer("11", "CUT", 7), layer("12", "NOTES", 3)]),
    ...table("STYLE", "3", [
      row("STYLE", "13", "3", "AcDbTextStyleTableRecord", "Standard", [
        [70, 0], [40, 0], [41, 1], [50, 0], [71, 0], [42, 0.2], [3, "txt"], [4, ""],
      ]),
    ]),
    ...table("VIEW", "6", []),
    ...table("UCS", "7", []),
    ...table("APPID", "9", [row("APPID", "17", "9", "AcDbRegAppTableRecord", "ACAD", [[70, 0]])]),
    ...table("DIMSTYLE", "A", [row("DIMSTYLE", "18", "A", "AcDbDimStyleTableRecord", "Standard", [[70, 0]])]),
    ...table("BLOCK_RECORD", "1", [
      row("BLOCK_RECORD", MODEL, "1", "AcDbBlockTableRecord", "*Model_Space"),
      row("BLOCK_RECORD", PAPER, "1", "AcDbBlockTableRecord", "*Paper_Space"),
    ]),
    [0, "ENDSEC"],
    [0, "SECTION"], [2, "BLOCKS"],
    ...block(MODEL, "*Model_Space", false),
    ...block(PAPER, "*Paper_Space", true),
    [0, "ENDSEC"],
    [0, "SECTION"], [2, "ENTITIES"], ...entities.flat(), [0, "ENDSEC"],
    [0, "SECTION"], [2, "OBJECTS"],
    [0, "DICTIONARY"], [5, "C"], [330, 0], [100, "AcDbDictionary"], [281, 1], [3, "ACAD_GROUP"], [350, "D"],
    [3, "ACAD_PLOTSTYLENAME"], [350, "E"],
    [0, "DICTIONARY"], [5, "D"], [330, "C"], [100, "AcDbDictionary"], [281, 1],
    [0, "ACDBDICTIONARYWDFLT"], [5, "E"], [330, "C"], [100, "AcDbDictionary"], [281, 1],
    [3, "Normal"], [350, "F"], [100, "AcDbDictionaryWithDefault"], [340, "F"],
    [0, "ACDBPLACEHOLDER"], [5, "F"], [330, "E"],
    [0, "ENDSEC"],
    [0, "EOF"],
  ];
  return text(body);
}

const save = (name: string, content: string): void => {
  writeFileSync(new URL(`../samples/${name}`, import.meta.url), content);
  console.log(`samples/${name}`);
};

// Inches. The slot is loose lines and arcs, out of order, so it has to be joined.
save("bracket-plate.dxf", dxf(1, [
  roundedRectangle(8, 5, 0.5),
  circle(0.75, 0.75, 0.5625), circle(7.25, 0.75, 0.5625),
  circle(0.75, 4.25, 0.5625), circle(7.25, 4.25, 0.5625),
  circle(3.25, 2.5, 1.75),
  line(5.25, 1.5, 5.25, 3.5), arc(5.5, 3.5, 0.25, 0, 180),
  line(5.75, 1.5, 5.75, 3.5), arc(5.5, 1.5, 0.25, 180, 0),
  note(0, -0.6, 0.2, "MADE UP SAMPLE PART"),
]));

// Millimetres.
save("flange-ring.dxf", dxf(4, [
  circle(0, 0, 200),
  polylineCircle(100),
  ...Array.from({ length: 8 }, (_, i) => {
    const angle = ((i + 0.5) * Math.PI) / 4;
    return circle(80 * Math.cos(angle), 80 * Math.sin(angle), 18);
  }),
]));

// Millimetres. The top edge stops at 63 and starts again at 57, which leaves a 6 mm gap.
save("cover-plate-with-gap.dxf", dxf(4, [
  line(0, 0, 120, 0), line(57, 80, 0, 80), line(120, 80, 120, 0), line(0, 80, 0, 0), line(120, 80, 63, 80),
  circle(20, 40, 10), circle(100, 40, 10),
]));

// Not in the page's list. For trying the file picker: a 100 x 50 plate with no units set.
save("try-no-units.dxf", dxf(null, [
  line(0, 0, 100, 0), line(100, 0, 100, 50), line(100, 50, 0, 50), line(0, 50, 0, 0), circle(50, 25, 10),
]));
