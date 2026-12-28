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

test("“start with my computer” stays the way you set it", () => {
  // two functions with the same name: the second one quietly wins, and the setting was never read back
  const names = [...main.matchAll(/^(?:async )?function (\w+)\(/gm)].map((m) => m[1]);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
  const src = /function prefs\(\) \{[\s\S]*?\n\}\nfunction savePrefs\(p\) \{[\s\S]*?\n\}/.exec(main)[0];
  let file = "";
  const { prefs, savePrefs } = new Function("fs", "prefsFile", `${src}; return { prefs, savePrefs };`)({ readFileSync: () => file, writeFileSync: (_p, s) => (file = s) }, () => "desktop.json");
  assert.equal(prefs().startAtLogin, undefined, "never asked");
  savePrefs({ startAtLogin: false });
  savePrefs({ other: 1 });
  assert.equal(prefs().startAtLogin, false, "switched off stays off");
});

test("quitting quits: the window doesn't just hide", () => {
  assert.match(main, /app\.on\("before-quit", \(\) => \(quitting = true\)\)/);
  assert.match(main, /if \(!quitting\) \{\s*e\.preventDefault\(\);\s*win\.hide\(\)/, "closing the window still only hides it");
});

test("the computer's sound is only for meeting notes, and only for ADA's own page", () => {
  const handler = /setDisplayMediaRequestHandler\(async \(request, callback\) => \{[\s\S]*?\n {2}\}\);/.exec(main)[0];
  assert.match(handler, /if \(!ours\(page\) \|\| !soundAsked\(\)\) return refuse\(\)/);
  assert.match(handler, /soundUntil = 0/, "one use for each time it's asked for");
  assert.match(main, /permission === "display-capture"\) return cb\(ours\(wc\.getURL\(\)\) && soundAsked\(\)\)/);
  assert.match(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"), /NSAudioCaptureUsageDescription/);
});
