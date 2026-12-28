import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tokens } from "../memory/embed.js";
import { JsonFile } from "../util/json-store.js";

export interface Skill {
  name: string;
  /** how it's called on the screen */
  title: string;
  description: string;
  category: string;
  /** things people say when they want it */
  triggers: string[];
  body: string;
  origin: "bundled" | "yours" | "brought";
  /** where a brought one came from */
  source?: string;
  path: string;
  on: boolean;
  used: number;
}

/** Read the lines between the two `---` at the top of a SKILL.md. */
export function frontMatter(src: string): { meta: Record<string, string>; body: string } {
  const m = /^\ufeff?---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/.exec(src.replace(/\r\n/g, "\n"));
  if (!m) return { meta: {}, body: src };
  const meta: Record<string, string> = {};
  let last = "";
  for (const line of m[1].split("\n")) {
    const kv = /^([a-zA-Z_-]+)\s*:\s*(.*)$/.exec(line);
    if (kv) meta[(last = kv[1].toLowerCase())] = kv[2].replace(/^(?:[>|][+-]?)$/, "").replace(/^["']|["']$/g, "").trim();
    // a value that goes on, on lines of its own
    else if (last && /^\s+\S/.test(line)) meta[last] = `${meta[last]} ${line.trim().replace(/^-\s*/, meta[last] ? "; " : "")}`.trim();
  }
  return { meta, body: src.replace(/\r\n/g, "\n").slice(m[0].length) };
}
export const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);

export function parseSkill(src: string, fallback = ""): Omit<Skill, "origin" | "path" | "on" | "used"> | null {
  const { meta, body } = frontMatter(src.slice(0, 60_000)), name = slug(meta.name || fallback);
  if (!name || body.trim().length < 20) return null;
  const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim();
  return { name, title: (meta.title || heading || name.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())).slice(0, 80), description: (meta.description || body.split("\n").find((l) => l.trim() && !l.startsWith("#")) || "").slice(0, 400), category: (meta.category || "Other").slice(0, 40), triggers: (meta.triggers ?? "").split(/;\s*/).map((t) => t.trim()).filter(Boolean).slice(0, 20), body: body.trim(), ...(meta.source ? { source: meta.source.slice(0, 300) } : {}) };
}

/**
 * The skill library. A skill is a folder with a SKILL.md: how to do one kind of thing well. ADA comes with
 * fifty, you can write your own (or ask her to write one from what you just did together), and bring in
 * others made in the same form. Only the words are used: nothing in a skill can run by itself, and it can't
 * let her do anything your permissions don't.
 */
export class SkillLibrary {
  private all: Skill[] = [];
  private kept: JsonFile<{ off: string[]; used: Record<string, number> }>;
  /** meanings of the skills, once her language model is awake */
  private meanings = new Map<string, Float32Array>();

  constructor(private rootDir: string, private dataDir: string) {
    this.kept = new JsonFile(join(dataDir, "skills.json"), { off: [], used: {} });
    this.reload();
  }
  reload(): Skill[] {
    const found = new Map<string, Skill>(), { off, used } = this.kept.value;
    for (const [dir, origin] of [[join(this.rootDir, "skills"), "bundled"], [join(this.dataDir, "skills"), "yours"]] as const) {
      if (!existsSync(dir)) continue;
      for (const name of readdirSync(dir)) {
        const p = join(dir, name, "SKILL.md");
        if (!existsSync(p) || !statSync(p).isFile()) continue;
        const s = parseSkill(readFileSync(p, "utf8"), name);
        // yours win when the names clash
        if (s) found.set(s.name, { ...s, origin: s.source ? "brought" : origin, path: p, on: !off.includes(s.name), used: used[s.name] ?? 0 });
      }
    }
    this.all = [...found.values()].sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title));
    this.meanings.clear();
    return this.all;
  }
  get list() {
    return this.all;
  }
  get active() {
    return this.all.filter((s) => s.on);
  }
  get(name: string): Skill | undefined {
    const want = slug(name);
    return this.active.find((s) => s.name === want) ?? this.active.find((s) => slug(s.title) === want);
  }

  /** Give the skills their meanings, so one is found however it is asked for. */
  async understand(of: (texts: string[]) => Promise<Float32Array[]>) {
    const need = this.active.filter((s) => !this.meanings.has(s.name)), texts = need.map((s) => `${s.title}. ${s.triggers.slice(0, 5).join(". ")}. ${s.description.slice(0, 160)}`);
    if (!need.length) return;
    const v = await of(texts);
    need.forEach((s, i) => this.meanings.set(s.name, v[i]));
  }
  /** The skills this sounds like, surest first (0 to 1). */
  match(text: string, meaning?: ArrayLike<number> | null, k = 3): { skill: Skill; score: number }[] {
    const said = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ")} `, words = new Set(tokens(text)), out: { skill: Skill; score: number }[] = [];
    if (words.size < 1) return [];
    for (const s of this.active) {
      let score = 0;
      for (const t of [s.title, ...s.triggers]) {
        const p = t.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim();
        if (p.length > 5 && said.includes(` ${p} `)) score = Math.max(score, 0.82 + Math.min(0.15, p.split(" ").length * 0.03));
        const w = tokens(t);
        if (w.length > 1) score = Math.max(score, (w.filter((x) => words.has(x)).length / w.length) * 0.62);
      }
      const v = this.meanings.get(s.name);
      if (meaning && v) {
        let d = 0;
        for (let i = 0; i < v.length; i++) d += v[i] * meaning[i];
        score = Math.max(score, Math.min(0.95, (d - 0.5) / 0.38));
      }
      if (score > 0.3) out.push({ skill: s, score });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, k);
  }
  use(name: string) {
    this.kept.value.used[name] = (this.kept.value.used[name] ?? 0) + 1;
    this.kept.touch();
    const s = this.all.find((x) => x.name === name);
    if (s) s.used++;
  }
  toggle(name: string, on: boolean) {
    const off = new Set(this.kept.value.off);
    on ? off.delete(name) : off.add(name);
    this.kept.value.off = [...off];
    this.kept.touch();
    const s = this.all.find((x) => x.name === name);
    if (s) s.on = on;
  }
  /** Write one: yours, or brought from somewhere (`source`). */
  save(x: { name?: string; title: string; description: string; category?: string; triggers?: string[]; body: string; source?: string }): Skill {
    const name = slug(x.name || x.title), one = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();
    if (!name) throw Object.assign(new Error("A skill needs a name."), { status: 400 });
    if (x.body.trim().length < 20) throw Object.assign(new Error("A skill needs a few lines of what to do."), { status: 400 });
    const dir = join(this.dataDir, "skills", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ntitle: ${one(x.title).slice(0, 80)}\ndescription: ${one(x.description).slice(0, 400)}\ncategory: ${one(x.category || "Yours").slice(0, 40)}\ntriggers: ${(x.triggers ?? []).map(one).join("; ")}\n${x.source ? `source: ${one(x.source)}\n` : ""}---\n\n${x.body.trim()}\n`);
    this.toggle(name, true);
    this.reload();
    return this.all.find((s) => s.name === name)!;
  }
  remove(name: string): boolean {
    const s = this.all.find((x) => x.name === name);
    if (!s || s.origin === "bundled") return false;
    rmSync(join(this.dataDir, "skills", slug(name)), { recursive: true, force: true });
    this.reload();
    return true;
  }
  categories() {
    const m = new Map<string, number>();
    for (const s of this.all) m.set(s.category, (m.get(s.category) ?? 0) + 1);
    return [...m].map(([name, n]) => ({ name, n }));
  }
  flush() {
    this.kept.flush();
  }
}

/** The old way in, for anything that only wants the list. */
export function loadSkills(rootDir: string, dataDir: string): Skill[] {
  return new SkillLibrary(rootDir, dataDir).list;
}
