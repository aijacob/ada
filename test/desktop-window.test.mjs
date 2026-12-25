import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");

test("only ADA's own address counts as ADA's page in the desktop window", () => {
  const src = /const ours = ([\s\S]*?\n\});/.exec(main)[1];
  const ours = new Function("origin", `return ${src.replace(/;$/, "")}`)("http://127.0.0.1:7890");
  assert.equal(ours("http://127.0.0.1:7890/?token=x"), true);
  for (const url of ["http://127.0.0.1:7890@evil.example/", "http://127.0.0.1:78901/", "https://127.0.0.1:7890/", "http://127.0.0.1/", "about:blank", ""]) assert.equal(ours(url), false, url);
  assert.doesNotMatch(main, /startsWith\(origin\)/);
});

test("the 3D view still works without a graphics card", () => {
  assert.match(main, /appendSwitch\("enable-unsafe-swiftshader"\)/);
});
