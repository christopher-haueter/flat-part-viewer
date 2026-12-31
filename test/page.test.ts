// Runs the built page in jsdom, a DOM library. No layout or colors are checked here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM, VirtualConsole } from "jsdom";
import { buildPage } from "../scripts/build.ts";
import { box, dxf, sampleText } from "./helpers.ts";

const page = buildPage();

function open() {
  const errors: unknown[] = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error));
  const { window } = new JSDOM(page, { runScripts: "dangerously", virtualConsole });
  const { document } = window;
  const get = (id: string) => {
    const element = document.getElementById(id);
    assert.ok(element, id);
    return element as HTMLInputElement;
  };
  return {
    window, document, errors, get,
    text: (id: string) => get(id).textContent ?? "",
    click: (id: string) => get(id).click(),
    type: (id: string, value: string) => {
      get(id).value = value;
      get(id).dispatchEvent(new window.Event("input", { bubbles: true }));
    },
    async load(name: string, content: string) {
      const file = new window.File([content], name);
      Object.defineProperty(get("file"), "files", { value: [file], configurable: true });
      get("file").dispatchEvent(new window.Event("change"));
      await new Promise((done) => setTimeout(done, 50));
    },
  };
}

test("opens on a measured part with a line waiting and an empty quote", () => {
  const p = open();
  assert.deepEqual(p.errors, []);
  assert.equal(p.text("part-name"), "Bracket plate");
  assert.match(p.text("measurements"), /8\.000 x 5\.000 in/);
  assert.match(p.text("measurements"), /35\.190 sq in/);
  assert.match(p.text("measurements"), /43\.279 in/);
  assert.match(p.text("measurements"), /2\.49 lb/);
  assert.match(p.text("notes"), /Skipped, not drawn: 1 x TEXT/);
  // Material: 10 cubic in is 2.836 lb, at $0.90. Cutting: 43.279 in at $0.06 and 7 pierces at $0.35. Setup: $35 over 10.
  assert.match(p.text("line-costs"), /\$2\.55.*\$5\.05.*\$3\.50.*\$11\.10.*\$111\.00/);
  assert.match(p.text("status"), /Waiting for you/);
  assert.match(p.text("line-source"), /suggested by Claude, prepared in advance/);
  assert.equal(p.get("list").hidden, true);
  assert.equal(p.document.querySelectorAll("#drawing .hole circle").length, 5);
});

test("approve adds the line, undo takes it back", () => {
  const p = open();
  p.click("approve");
  assert.equal(p.get("list").hidden, false);
  assert.equal(p.document.querySelectorAll("#list-rows tr").length, 1);
  assert.notEqual(p.text("list-total"), "$0.00");
  assert.equal(p.get("waiting-actions").hidden, true);
  p.click("undo");
  assert.equal(p.get("list").hidden, true);
  assert.equal(p.get("waiting-actions").hidden, false);
  assert.match(p.text("status"), /Waiting/);
});

test("reject adds nothing, and the line can be looked at again", () => {
  const p = open();
  p.click("reject");
  assert.match(p.text("status"), /Rejected/);
  assert.equal(p.get("list").hidden, true);
  p.click("reconsider");
  assert.equal(p.get("waiting-actions").hidden, false);
});

test("edit changes the line, and a later change to the inputs asks again", () => {
  const p = open();
  p.click("edit");
  p.get("edit-price").value = "nope";
  p.click("save-edit");
  assert.equal(p.get("edit-error").hidden, false);
  p.get("edit-price").value = "20";
  p.get("edit-description").value = "My bracket";
  p.click("save-edit");
  assert.equal(p.text("line-description"), "My bracket");
  assert.equal(p.text("line-source"), "Edited by you.");
  p.click("approve");
  assert.equal(p.text("list-total"), "$200.00");
  p.type("quantity", "3");
  assert.match(p.text("status"), /Waiting/);
  assert.equal(p.text("list-total"), "$200.00");
});

test("bad numbers stop the suggestion", () => {
  const p = open();
  for (const [id, value] of [["quantity", "1.5"], ["quantity", "0"], ["thickness", ""], ["rate-cut", "-1"]] as const) {
    const before = p.get(id).value;
    p.type(id, value);
    assert.equal(p.get("line").hidden, true, `${id} ${value}`);
    assert.equal(p.get("input-error").hidden, false);
    p.type(id, before);
    assert.equal(p.get("line").hidden, false);
  }
});

test("the part with a gap shows where it is and offers no line", () => {
  const p = open();
  p.click("sample-cover-plate-with-gap.dxf");
  assert.match(p.text("problems"), /The gap is 6\.00 mm wide\. It runs from .* across, 80\.00 up/);
  assert.match(p.text("drawing"), /Gap 6\.00 mm/);
  assert.equal(p.get("line").hidden, true);
  assert.equal(p.text("measurements"), "");
  assert.match(p.text("status"), /Nothing suggested/);
});

test("a file with no units asks, then measures with the units chosen", async () => {
  const p = open();
  await p.load("plate.dxf", sampleText("try-no-units.dxf"));
  assert.equal(p.text("part-name"), "plate");
  assert.match(p.text("units-legend"), /Units are missing/);
  assert.match(p.text("problems"), /does not say which units/);
  assert.equal(p.get("line").hidden, true);
  p.click("unit-mm");
  assert.match(p.text("measurements"), /100\.00 x 50\.00 mm/);
  assert.match(p.text("measurements"), /49\.21 sq cm/);
  assert.match(p.text("line-source"), /filled in from the file name/);
  assert.equal(p.get("line").hidden, false);
});

test("text from a file is shown as text, never as markup", async () => {
  const p = open();
  const evil = "<img src=x onerror=alert(1)>";
  await p.load(`${evil}.dxf`, dxf([box(0, 0, 10, 10), [[0, evil], [8, evil]], [[0, "LINE"], [8, evil], [10, 0], [20, 20], [11, 5], [21, 20]]]));
  assert.equal(p.text("part-name"), evil);
  assert.ok(p.text("notes").includes(evil));
  assert.equal(p.document.querySelectorAll("img").length, 0);
});

test("a file that is not a DXF gives a message and keeps the last part", async () => {
  const p = open();
  await p.load("photo.dxf", "not a drawing\nat all");
  assert.match(p.text("file-error"), /photo\.dxf: This does not look like a DXF file/);
  assert.equal(p.text("part-name"), "Bracket plate");
  p.click("sample-flange-ring.dxf");
  assert.equal(p.get("file-error").hidden, true);
});

test("the built page is one file with no calls out, apart from the web font", () => {
  assert.doesNotMatch(page, /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|innerHTML|alert|confirm|prompt)\s*[(=]/);
  assert.match(page, /connect-src 'none'/);
  const hosts = new Set([...page.matchAll(/https?:\/\/([\w.]+)/g)].map((m) => m[1]));
  assert.deepEqual([...hosts].sort(), ["fonts.googleapis.com", "fonts.gstatic.com", "www.w3.org"]);
});

test("the page says what is made up and who built it", () => {
  const p = open();
  assert.match(p.text("notice"), /not for real quoting.*made up.*AI coding agents/);
});
