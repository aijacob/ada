import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export interface Skill {
  name: string;
  description: string;
  body: string;
  origin: "bundled" | "yours";
  path: string;
}

/** Read `name:` and `description:` from a SKILL.md front matter block. */
function frontMatter(src: string): { meta: Record<string, string>; body: string } {
  const m = /^---\s*\n([\s\S]*?)\n---\s*\n?/.exec(src);
  if (!m) return { meta: {}, body: src };
  const meta: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([a-zA-Z_-]+)\s*:\s*(.*)$/.exec(line.trim());
    if (kv) meta[kv[1].toLowerCase()] = kv[2].replace(/^["']|["']$/g, "").trim();
  }
  return { meta, body: src.slice(m[0].length) };
}

/**
 * Skills are folders with a SKILL.md: instructions a character loads when a task
 * calls for them. Bundled skills live in skills/, your own in <data>/skills/.
 * Yours win when the names clash.
 */
export function loadSkills(rootDir: string, dataDir: string): Skill[] {
  const found = new Map<string, Skill>();
  for (const [dir, origin] of [
    [join(rootDir, "skills"), "bundled"],
    [join(dataDir, "skills"), "yours"],
  ] as const) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      const p = join(dir, name, "SKILL.md");
      if (!existsSync(p) || !statSync(p).isFile()) continue;
      const src = readFileSync(p, "utf8").slice(0, 40_000);
      const { meta, body } = frontMatter(src);
      const id = (meta.name || name).toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 40);
      if (!id) continue;
      found.set(id, { name: id, description: (meta.description || body.split("\n").find((l) => l.trim()) || "").slice(0, 300), body: body.trim(), origin, path: p });
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}
