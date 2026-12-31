# Flat part viewer

It opens a DXF drawing of a flat metal part in the browser, measures it, and suggests a quote line. It's a sample, not for real quoting.

[Try it](https://christopherhaueter.com/flat-part-viewer/try/?from=github) or read [the choices behind it](https://christopherhaueter.com/flat-part-viewer/?from=github).

## What it does

- Draws lines, arcs, circles and polylines, with overall size and lettered holes. Anything it skips is named on the page.
- Measures overall size, net area, holes, cutting length, pierces and weight, in inches or millimetres.
- Joins loose lines whose ends are within 0.05 mm (0.002 in). If the outline is still open, it marks the gap and suggests no quote line.
- Works out a unit price from rates you can change, and keeps a quote list.
- Reads your own .dxf in the browser. The file is never uploaded: the page's security policy blocks it from sending data.

**Made up:** the three parts, the material prices, and the cutting and setup rates. The metal densities are common handbook values.

**Who did what:** AI coding agents suggested the approach and wrote the code and the tests. Claude also wrote the sample part descriptions in advance. I chose to build it, and I decide what goes online. The page makes no AI calls, and the measuring is plain geometry.

## Run it

Needs Node 22.18 or later.

```
npm install
npm test
npm run typecheck
npm run build
```

Then open `dist/index.html`. To try your own file input, use `samples/try-no-units.dxf`. `npm run samples` writes the sample files again.

## What it doesn't do

- No splines, ellipses, blocks, or mirrored and 3D shapes. It names them and suggests no price.
- One flat part per file. All layers count as cut lines, so a bend line would be measured or refused as one.
- No nesting on a sheet, cut width, bending, welding, finishing, tax or margin.
- One cutting rate for every material and thickness.
- Nothing is saved when the page closes.
- It hasn't been tried on real shop drawings.
