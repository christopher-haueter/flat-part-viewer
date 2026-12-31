// Puts the page, styles, code and sample files into one HTML file.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const path = (relative: string): string => fileURLToPath(new URL(`../${relative}`, import.meta.url));

export function buildPage(): string {
  const script = buildSync({
    entryPoints: [path("src/ui/main.ts")],
    bundle: true,
    write: false,
    format: "iife",
    target: "es2022",
    charset: "utf8",
    loader: { ".dxf": "text" },
  }).outputFiles[0]?.text;
  if (!script) throw new Error("The build made no script");
  // Functions, because replace() treats $ in a plain replacement string as special.
  return readFileSync(path("src/ui/index.html"), "utf8")
    .replace("/*STYLES*/", () => readFileSync(path("src/ui/styles.css"), "utf8"))
    .replace("/*SCRIPT*/", () => script);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(path("dist"), { recursive: true });
  const page = buildPage();
  writeFileSync(path("dist/index.html"), page);
  console.log(`dist/index.html, ${Math.round(page.length / 1024)} KB`);
}
