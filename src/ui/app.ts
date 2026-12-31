import { DxfError, parseDxf, type Drawing } from "../parse.ts";
import { describeProblem, readPart, type Part } from "../part.ts";
import {
  formatMoney, lineTotalCents, materialById, MATERIALS, SHOP_RATES, suggestLine, weightKg,
  type QuoteLine,
} from "../quote.ts";
import {
  approve, edit, emptyReview, reconsider, reject, removeLine, suggest, totalCents, undo, type Review,
} from "../review.ts";
import type { SampleInfo } from "../samples.ts";
import { formatArea, formatLength, formatWeight, lengthNumber, mmPer, unitName, type Unit } from "../units.ts";
import { byId, html } from "./dom.ts";
import { drawPart, groupLetter, widthOf } from "./drawing.ts";

export type Sample = SampleInfo & { dxf: string };

type Loaded = { name: string; drawing: Drawing; description: string; sample: Sample | null };

const MAX_FILE_BYTES = 5_000_000;
const ENTRY_IDS = ["thickness", "quantity", "rate-material", "rate-cut", "rate-pierce", "rate-setup"];

export function startApp(samples: Sample[]): void {
  let loaded: Loaded;
  let part: Part;
  let chosenUnit: Unit | null = null;
  let thicknessMm: number | null = null;
  let review: Review = emptyReview;
  let editing = false;
  let fileTurn = 0;

  const field = (id: string): HTMLInputElement => byId<HTMLInputElement>(id);
  const materialSelect = byId<HTMLSelectElement>("material");
  const displayUnit = (): Unit => part.unit ?? "mm";

  // ---- loading a part ----

  function show(next: Loaded): void {
    loaded = next;
    chosenUnit = null;
    byId("file-error").hidden = true;
    if (next.sample) {
      materialSelect.value = next.sample.materialId;
      field("rate-material").value = materialById(next.sample.materialId).pricePerLb.toFixed(2);
      thicknessMm = next.sample.thicknessMm;
      field("quantity").value = String(next.sample.quantity);
    }
    for (const button of byId("sample-buttons").children) {
      button.setAttribute("aria-pressed", String(button.id === `sample-${next.sample?.file}`));
    }
    remeasure();
  }

  const showSample = (sample: Sample): void => {
    fileTurn++;
    show({ name: sample.name, drawing: parseDxf(sample.dxf), description: sample.claudeDescription, sample });
  };

  async function openFile(file: File): Promise<void> {
    const turn = ++fileTurn;
    let message = "";
    try {
      if (file.size > MAX_FILE_BYTES) throw new DxfError("This file is over 5 MB, too large for this work sample.");
      const drawing = parseDxf(await file.text());
      // A slow file must not replace a part that was picked after it.
      if (turn !== fileTurn) return;
      const name = file.name.replace(/\.dxf$/i, "");
      show({ name, drawing, description: `Flat part from ${file.name}`.slice(0, 200), sample: null });
      return;
    } catch (error) {
      message = error instanceof DxfError ? error.message : "This file could not be read.";
    }
    if (turn !== fileTurn) return;
    byId("file-error").textContent = `${file.name}: ${message} The last part is still shown.`;
    byId("file-error").hidden = false;
  }

  function remeasure(): void {
    part = readPart(loaded.drawing, chosenUnit);
    writeThickness();
    renderPart();
    reprice();
  }

  // ---- inputs ----

  function writeThickness(): void {
    const unit = displayUnit();
    byId("thickness-label").textContent = `Thickness, ${unit}`;
    if (thicknessMm !== null) field("thickness").value = String(Number((thicknessMm / mmPer(unit)).toFixed(4)));
  }

  /** Reads an amount. Null when it is blank, not a number, or out of range. */
  function amount(id: string, minimum: "zero" | "above zero"): number | null {
    const text = field(id).value.trim();
    const value = Number(text);
    const good = text !== "" && Number.isFinite(value) && value <= 1e6 && (minimum === "zero" ? value >= 0 : value > 0);
    field(id).setAttribute("aria-invalid", String(!good));
    return good ? value : null;
  }

  /** Works out a new suggestion from everything on the page. It replaces the old one and waits. */
  function reprice(): void {
    editing = false;
    const thickness = amount("thickness", "above zero");
    const quantity = amount("quantity", "above zero");
    const materialPerLb = amount("rate-material", "zero");
    const cutPerInch = amount("rate-cut", "zero");
    const perPierce = amount("rate-pierce", "zero");
    const setup = amount("rate-setup", "zero");
    thicknessMm = thickness === null ? null : thickness * mmPer(displayUnit());

    const wholeQuantity = quantity !== null && Number.isInteger(quantity);
    if (!wholeQuantity) field("quantity").setAttribute("aria-invalid", "true");
    const ready =
      thicknessMm !== null && wholeQuantity && materialPerLb !== null &&
      cutPerInch !== null && perPierce !== null && setup !== null;
    byId("input-error").hidden = ready;
    byId("input-error").textContent = ready
      ? ""
      : "Check the numbers. Thickness must be above zero, quantity a whole number, and rates zero or more.";

    const line = ready && part.measurement && thicknessMm !== null
      ? suggestLine({
          description: loaded.description,
          measurement: part.measurement,
          materialId: materialSelect.value,
          thicknessMm,
          quantity,
          rates: { materialPerLb, cutPerInch, perPierce, setup },
          unit: displayUnit(),
        })
      : null;
    review = suggest(review, line);
    renderMeasurements();
    renderReview();
  }

  // ---- drawing the page ----

  function renderPart(): void {
    byId("part-name").textContent = loaded.name;
    field("unit-in").checked = part.unit === "in";
    field("unit-mm").checked = part.unit === "mm";
    byId("units-legend").textContent = part.unit
      ? `${chosenUnit ? "You chose" : "The file says"} ${unitName(part.unit)}`
      : "Units are missing. Which does this file use?";

    const problems = byId("problems");
    problems.replaceChildren();
    if (part.problems.length > 0) {
      problems.append(html("h3", {}, "No quote line for this part yet"));
      for (const problem of part.problems.slice(0, 8)) problems.append(html("p", {}, describeProblem(problem, part)));
      const more = part.problems.length - 8;
      if (more > 0) problems.append(html("p", {}, `And ${more} more like these.`));
    }

    const notes = loaded.drawing.skipped.map((s) => `Skipped, not drawn: ${s.count} x ${s.name}.`);
    byId("notes").replaceChildren(...[...notes, ...part.notes].map((note) => html("li", {}, note)));
    redraw();
  }

  function redraw(): void {
    const drawing = byId<SVGSVGElement>("drawing");
    drawPart(drawing, part);
    const size = part.bounds && part.unit
      ? `, ${lengthNumber(part.bounds.maxX - part.bounds.minX, part.unit)} by ${formatLength(part.bounds.maxY - part.bounds.minY, part.unit)}`
      : "";
    drawing.setAttribute("aria-label", `Drawing of ${loaded.name}${size}`);
  }

  function renderMeasurements(): void {
    const m = part.measurement;
    const list = byId("measurements");
    list.replaceChildren();
    if (!m) return;
    const unit = displayUnit();
    const fact = (name: string, value: string, wide = false): void => {
      list.append(html("div", wide ? { class: "wide" } : {}, html("dt", {}, name), html("dd", {}, value)));
    };
    fact("Overall size", `${lengthNumber(m.width, unit)} x ${formatLength(m.height, unit)}`, true);
    fact("Cutting length", formatLength(m.cutLength, unit));
    fact("Pierces", String(m.pierces));
    fact("Net area", formatArea(m.netArea, unit));
    const density = materialById(materialSelect.value).density;
    fact("Weight each", thicknessMm === null ? "Needs a thickness" : formatWeight(weightKg(m.netArea, thicknessMm, density), unit));
    fact("Round holes", String(m.holeCount));
    fact("Other openings", String(m.otherCutouts));
    m.holeGroups.forEach((group, i) => {
      fact(`Hole ${groupLetter(i)}`, `${group.holes.length} x ${formatLength(group.diameter, unit)} across`, true);
    });
  }

  function statusText(line: QuoteLine | null): string {
    if (!line) {
      return part.measurement
        ? "Fix the marked numbers to get a suggestion."
        : "Nothing suggested. The drawing has to be fixed or completed first.";
    }
    if (review.status === "approved") return "Approved. The line went to the quote list.";
    if (review.status === "rejected") return "Rejected. Nothing was added to the quote list.";
    return "Waiting for you. Nothing is added until you approve it.";
  }

  function renderReview(): void {
    const line = review.suggestion;
    byId("status").textContent = statusText(line);
    byId("line").hidden = !line || editing;
    byId("edit-form").hidden = !line || !editing;
    byId("waiting-actions").hidden = review.status !== "waiting";
    byId("reconsider").hidden = review.status !== "rejected";
    if (line) renderLine(line);
    renderList();
  }

  function renderLine(line: QuoteLine): void {
    byId("line-description").textContent = line.description;
    byId("line-source").textContent = line.edited
      ? "Edited by you."
      : loaded.sample
        ? "Description suggested by Claude, prepared in advance. The numbers are calculated on this page."
        : "Description filled in from the file name. The numbers are calculated on this page.";
    byId("line-details").textContent = line.details;
    const m = part.measurement;
    const costs = byId("line-costs");
    costs.replaceChildren();
    const cost = (name: string, how: string, cents: number, total = false): void => {
      costs.append(
        html("div", total ? { class: "total" } : {},
          html("dt", {}, name, html("span", {}, how)),
          html("dd", {}, formatMoney(cents))),
      );
    };
    const calculated = line.materialCents + line.cuttingCents + line.setupCents;
    cost("Material", `${line.blankLb.toFixed(2)} lb, the full rectangle it is cut from`, line.materialCents);
    if (m) cost("Cutting", `${lengthNumber(m.cutLength, "in")} in of cut and ${m.pierces} pierces`, line.cuttingCents);
    cost("Setup", `shared over ${line.quantity}`, line.setupCents);
    cost("Unit price", line.unitCents === calculated ? "each" : `changed by you, calculated ${formatMoney(calculated)}`, line.unitCents, true);
    cost(`Quantity ${line.quantity}`, "line total", lineTotalCents(line));
  }

  function renderList(): void {
    byId("list-empty").hidden = review.lines.length > 0;
    byId("list").hidden = review.lines.length === 0;
    byId("list-rows").replaceChildren(
      ...review.lines.map((line) => {
        const remove = html("button", { type: "button", "aria-label": `Remove ${line.description}` }, "Remove");
        remove.addEventListener("click", () => {
          review = removeLine(review, line.id);
          renderReview();
          byId("undo").focus();
        });
        return html("tr", {},
          html("td", {}, line.description, html("small", {}, line.details)),
          html("td", { "data-label": "Quantity" }, String(line.quantity)),
          html("td", { "data-label": "Unit price" }, formatMoney(line.unitCents)),
          html("td", { "data-label": "Line total" }, formatMoney(lineTotalCents(line))),
          html("td", {}, remove),
        );
      }),
    );
    byId("list-total").textContent = formatMoney(totalCents(review));
    const last = review.past.at(-1);
    byId("undo").hidden = !last;
    byId("undo").textContent = `Undo last ${last?.action ?? "approval"}`;
  }

  // ---- buttons and fields ----

  const change = (id: string, step: (review: Review) => Review): void =>
    byId(id).addEventListener("click", () => {
      review = step(review);
      renderReview();
      byId("status").focus();
    });
  change("approve", approve);
  change("reject", reject);
  change("reconsider", reconsider);
  change("undo", (r) => {
    editing = false;
    return undo(r);
  });

  byId("edit").addEventListener("click", () => {
    if (!review.suggestion) return;
    editing = true;
    field("edit-description").value = review.suggestion.description;
    field("edit-price").value = (review.suggestion.unitCents / 100).toFixed(2);
    byId("edit-error").hidden = true;
    renderReview();
    field("edit-description").focus();
  });
  byId("cancel-edit").addEventListener("click", () => {
    editing = false;
    renderReview();
    byId("edit").focus();
  });
  // Not a form element, because a sandboxed frame can block form submits.
  const saveEdit = (): void => {
    const description = field("edit-description").value.trim();
    const price = amount("edit-price", "zero");
    if (!description || price === null) {
      byId("edit-error").textContent = "Give a description and a price of zero or more.";
      byId("edit-error").hidden = false;
      return;
    }
    review = edit(review, { description, unitCents: Math.round(price * 100) });
    editing = false;
    renderReview();
    byId("status").focus();
  };
  byId("save-edit").addEventListener("click", saveEdit);
  for (const id of ["edit-description", "edit-price"]) {
    field(id).addEventListener("keydown", (event) => {
      if (event.key === "Enter") saveEdit();
    });
  }

  for (const id of ENTRY_IDS) field(id).addEventListener("input", reprice);
  materialSelect.addEventListener("change", () => {
    field("rate-material").value = materialById(materialSelect.value).pricePerLb.toFixed(2);
    reprice();
  });
  for (const unit of ["in", "mm"] as const) {
    field(`unit-${unit}`).addEventListener("change", () => {
      chosenUnit = unit;
      remeasure();
    });
  }
  field("file").addEventListener("change", () => {
    const file = field("file").files?.[0];
    if (file) void openFile(file).then(() => (field("file").value = ""));
  });

  // ---- first view ----

  materialSelect.append(...MATERIALS.map((m) => html("option", { value: m.id }, m.name)));
  field("rate-cut").value = SHOP_RATES.cutPerInch.toFixed(2);
  field("rate-pierce").value = SHOP_RATES.perPierce.toFixed(2);
  field("rate-setup").value = SHOP_RATES.setup.toFixed(2);
  byId("sample-buttons").append(
    ...samples.map((sample) => {
      const button = html("button", { type: "button", id: `sample-${sample.file}` }, sample.name);
      button.addEventListener("click", () => showSample(sample));
      return button;
    }),
  );
  if (samples[0]) showSample(samples[0]);

  if (typeof ResizeObserver === "function") {
    let lastWidth = 0;
    const watcher = new ResizeObserver(() => {
      const width = widthOf(byId("drawing"));
      if (width !== lastWidth) redraw();
      lastWidth = width;
    });
    watcher.observe(byId("drawing"));
  }
}
