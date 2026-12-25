// The shape of every character: hair where hair belongs, whole from every side, whatever the sliders say.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(mkdtempSync(join(tmpdir(), "ada-figure-")), "figure.cjs");
require("esbuild").buildSync({ stdin: { contents: 'export * from "./web/src/figure/genome"; export * from "./web/src/figure/sculpt";', resolveDir: root, loader: "ts" }, bundle: true, format: "cjs", platform: "node", outfile: out, logLevel: "error" });
const { generateFigure, sculptParams, bodyColumn, skull } = require(out);

const preset = (n) => JSON.parse(readFileSync(new URL(`../characters/${n}.json`, import.meta.url), "utf8")).appearance;
const all = { ada: preset("ada"), juno: preset("juno"), orion: preset("orion"), sage: preset("sage") };
const hairOf = (f) => f.lines.filter((l) => l.group === "hair");

test("every character and every hairstyle, at both ends of the sliders", () => {
  for (const build of ["feminine", "neutral", "masculine"])
    for (const hair of ["long", "flow", "bob", "short", "bun", "none"])
      for (const v of [0, 1]) {
        const f = generateFigure({ ...all.ada, build, hair, hairLength: v, hairVolume: v, headSize: v, shoulderWidth: 1 - v }, "t");
        const at = `${build} ${hair} ${v}`;
        let points = 0;
        for (const l of f.lines)
          for (let i = 0; i < l.pts.length; i++) {
            points++;
            assert.ok(Number.isFinite(l.pts[i][0] + l.pts[i][1] + (l.z?.[i] ?? 0) + l.head[i]), `${at}: a broken point`);
            assert.ok(Math.abs(l.pts[i][0]) < 1.4 && l.pts[i][1] < 1.5 && l.pts[i][1] > -2, `${at}: a point far off the figure`);
          }
        assert.ok(points < 330_000, `${at}: ${points} points is too heavy`);
        assert.equal(hairOf(f).length > 0, hair !== "none", at);
        assert.equal((f.sheets?.length ?? 0) > 0, hair !== "none", at);
      }
});

test("hair covers the head all the way round", () => {
  for (const [name, a] of Object.entries(all)) {
    const sk = skull(sculptParams(a));
    // how many strands pass over each part of the upper head, seen from the middle of the skull
    const cells = new Map();
    for (const l of hairOf(generateFigure(a, name)))
      l.pts.forEach(([x, y], i) => {
        const d = [(x - sk.c[0]) / sk.r[0], (y - sk.c[1]) / sk.r[1], (l.z[i] - sk.c[2]) / sk.r[2]];
        const el = (Math.asin(d[1] / Math.hypot(...d)) * 180) / Math.PI;
        const az = (Math.atan2(d[0], d[2]) * 180) / Math.PI;
        if (el > 48) cells.set(Math.floor((az + 180) / 30) % 12, (cells.get(Math.floor((az + 180) / 30) % 12) ?? 0) + 1);
      });
    for (let c = 0; c < 12; c++) assert.ok((cells.get(c) ?? 0) > 40, `${name}: thin hair at ${c * 30 - 180}°`);
  }
});

test("long hair rests on the body instead of running through it", () => {
  for (const name of ["ada", "sage"]) {
    const sp = sculptParams(all[name]);
    let inside = 0,
      total = 0;
    for (const l of hairOf(generateFigure(all[name], name)))
      l.pts.forEach(([x, y], i) => {
        if (y > 0.0 || y < -1) return;
        const b = bodyColumn(x, y, sp);
        if (!b) return;
        total++;
        if (l.z[i] < b.front - 0.02 && l.z[i] > b.back + 0.02) inside++;
      });
    // the locks that meet the top of the shoulder end inside it, which closes the gap there
    assert.ok(total > 2000 && inside / total < 0.2, `${name}: ${((inside / total) * 100).toFixed(0)}% inside the body`);
  }
});

test("Juno's bun shows above her head, Orion's hair stays off his face, and lines on the skin don't zigzag", () => {
  const top = (n) => Math.max(...hairOf(generateFigure(all[n], n)).flatMap((l) => l.pts.map((p) => p[1])));
  const sk = skull(sculptParams(all.juno));
  assert.ok(top("juno") > sk.c[1] + sk.r[1] + 0.08);
  const face = hairOf(generateFigure(all.orion, "orion")).flatMap((l) => l.pts.filter((p, i) => Math.abs(p[0]) < 0.15 && p[1] < 0.62 && l.z[i] > 0.3));
  assert.equal(face.length, 0);
  for (const [n, a] of Object.entries(all))
    for (const l of generateFigure(a, n).lines.filter((x) => x.group === "inner" && x.z && x.pts.length > 20)) {
      let turns = 0;
      for (let i = 2; i < l.z.length; i++) if ((l.z[i] - l.z[i - 1]) * (l.z[i - 1] - l.z[i - 2]) < -1e-7) turns++;
      assert.ok(turns < 6, `${n}: a line changes direction in depth ${turns} times`);
    }
});
