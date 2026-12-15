// Copies ADA's built server, web app and presets into desktop/bundle and installs
// only the runtime dependencies, so the installer stays small.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const out = resolve(here, "..", "bundle");

if (!existsSync(join(root, "dist", "web", "index.html"))) {
  console.log("Building ADA first…");
  execSync("npm run build", { cwd: root, stdio: "inherit" });
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const d of ["dist", "characters", "scenes", "skills"]) cpSync(join(root, d), join(out, d), { recursive: true });
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
writeFileSync(join(out, "package.json"), JSON.stringify({ name: pkg.name, version: pkg.version, type: "module", dependencies: pkg.dependencies }, null, 2));
execSync("npm install --omit=dev --no-audit --no-fund", { cwd: out, stdio: "inherit" });
console.log(`Bundle ready in ${out}`);
