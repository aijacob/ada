import { existsSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type { Appearance, Character, ConductorMode, Scene } from "./types.js";
import { readJson, writeJsonAtomic } from "./util/json-store.js";
import { clamp, isSlug, slugify } from "./util/misc.js";

const HEX = /^#[0-9a-fA-F]{6}$/;
import { HAND_NAMES } from "./hands/index.js";

export const TOOLS = ["remember", "recall", "forget", "handoff", "consult", "get_time", ...HAND_NAMES];

export const DEFAULT_APPEARANCE: Appearance = {
  build: "feminine",
  hair: "long",
  hairLength: 0.8,
  hairVolume: 0.5,
  shoulderWidth: 0.55,
  headSize: 0.5,
  halo: false,
  palette: { core: "#fff6ff", primary: "#9b5cff", accent: "#ffb347", background: "#0a0414" },
  glow: 0.7,
  wind: 0.5,
  dust: 0.6,
};

const str = (v: unknown, d: string, max = 2000) => (typeof v === "string" ? v.slice(0, max) : d);
const num = (v: unknown, d: number, lo = 0, hi = 1) => (typeof v === "number" && isFinite(v) ? clamp(v, lo, hi) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const strs = (v: unknown, d: string[], max = 24) =>
  Array.isArray(v) ? v.filter((x) => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, max) : d;
const oneOf = <T extends string>(v: unknown, options: readonly T[], d: T): T => (options.includes(v as T) ? (v as T) : d);

/** Fill defaults and clamp every field so a hand-edited file can never break the app. */
export function normalizeCharacter(raw: any, fallbackId?: string): Character {
  const a = raw?.appearance ?? {};
  const p = a.palette ?? {};
  const da = DEFAULT_APPEARANCE;
  const id = isSlug(raw?.id) ? raw.id : slugify(str(raw?.name, fallbackId ?? "character"));
  return {
    id,
    name: str(raw?.name, id.toUpperCase(), 40),
    tagline: str(raw?.tagline, "", 140),
    persona: {
      role: str(raw?.persona?.role, "companion", 120),
      description: str(raw?.persona?.description, ""),
      traits: strs(raw?.persona?.traits, []),
      speakingStyle: str(raw?.persona?.speakingStyle, "Warm, natural and brief.", 600),
      expertise: strs(raw?.persona?.expertise, []),
      boundaries: str(raw?.persona?.boundaries, "", 1200),
      greeting: str(raw?.persona?.greeting, "Hello. I'm here.", 400),
      about: Array.isArray(raw?.persona?.about) ? raw.persona.about.filter((x: unknown) => typeof x === "string" && x.trim()).map((x: string) => x.trim().slice(0, 240)).slice(0, 12) : undefined,
    },
    voice: {
      engine: oneOf(raw?.voice?.engine, ["kokoro", "lively", "browser", "openai", "elevenlabs"] as const, "browser"),
      voice: str(raw?.voice?.voice, "", 80),
      fallback: str(raw?.voice?.fallback, "", 120),
      rate: num(raw?.voice?.rate, 1, 0.5, 2),
      pitch: num(raw?.voice?.pitch, 1, 0, 2),
      manner: oneOf(raw?.voice?.manner, ["steady", "lively", "warm"] as const, "warm"),
    },
    model:
      raw?.model && typeof raw.model === "object"
        ? {
            provider: typeof raw.model.provider === "string" ? raw.model.provider.slice(0, 20) : undefined,
            model: typeof raw.model.model === "string" ? raw.model.model.slice(0, 80) : undefined,
            temperature: typeof raw.model.temperature === "number" ? clamp(raw.model.temperature, 0, 2) : undefined,
          }
        : undefined,
    appearance: {
      build: oneOf(a.build, ["feminine", "masculine", "neutral"] as const, da.build),
      hair: oneOf(a.hair, ["long", "flow", "bob", "short", "bun", "none"] as const, da.hair),
      hairLength: num(a.hairLength, da.hairLength),
      hairVolume: num(a.hairVolume, da.hairVolume),
      shoulderWidth: num(a.shoulderWidth, da.shoulderWidth),
      headSize: num(a.headSize, da.headSize),
      halo: bool(a.halo, da.halo),
      palette: {
        core: HEX.test(p.core) ? p.core : da.palette.core,
        primary: HEX.test(p.primary) ? p.primary : da.palette.primary,
        accent: HEX.test(p.accent) ? p.accent : da.palette.accent,
        background: HEX.test(p.background) ? p.background : da.palette.background,
      },
      glow: num(a.glow, da.glow),
      wind: num(a.wind, da.wind),
      dust: num(a.dust, da.dust),
      svgPaths: Array.isArray(a.svgPaths)
        ? a.svgPaths.filter((d: unknown) => typeof d === "string" && /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/.test(d)).slice(0, 200).map((d: string) => d.slice(0, 20000))
        : undefined,
    },
    memory: { enabled: bool(raw?.memory?.enabled, true), shareWithScene: bool(raw?.memory?.shareWithScene, true) },
    tools: strs(raw?.tools, TOOLS, 80).filter((t) => TOOLS.includes(t)),
  };
}

export function normalizeScene(raw: any, known: Set<string>): Scene | null {
  if (!raw || typeof raw !== "object") return null;
  const id = isSlug(raw.id) ? raw.id : slugify(str(raw.name, "scene"));
  const characters = strs(raw.characters, [], 4).filter((c) => known.has(c));
  if (!characters.length) return null;
  return {
    id,
    name: str(raw.name, id, 60),
    characters,
    mode: oneOf<ConductorMode>(raw.mode, ["direct", "auto", "roundtable"], "direct"),
    maxSpeakers: num(raw.maxSpeakers, 2, 1, 4),
  };
}

/**
 * Bundled characters live in ./characters and are never modified.
 * Edits and new characters are written to data/characters and win over the bundled copy.
 */
export class CharacterStore {
  private userDir: string;
  private map = new Map<string, Character>();
  private bundled = new Set<string>();
  private scenesPath: string;
  private presetScenesDir: string;
  scenes: Scene[] = [];

  constructor(private presetDir: string, dataDir: string, presetScenesDir: string) {
    this.userDir = join(dataDir, "characters");
    this.scenesPath = join(dataDir, "scenes.json");
    this.presetScenesDir = presetScenesDir;
    mkdirSync(this.userDir, { recursive: true });
    this.load();
  }

  load() {
    this.map.clear();
    for (const dir of [this.presetDir, this.userDir]) {
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
        const c = normalizeCharacter(readJson(join(dir, f), null), f.replace(/\.json$/, ""));
        if (dir === this.presetDir) this.bundled.add(c.id);
        this.map.set(c.id, c);
      }
    }
    const known = new Set(this.map.keys());
    const presets: Scene[] = existsSync(this.presetScenesDir)
      ? readdirSync(this.presetScenesDir)
          .filter((f) => f.endsWith(".json"))
          .sort()
          .map((f) => normalizeScene(readJson(join(this.presetScenesDir, f), null), known))
          .filter((s): s is Scene => !!s)
      : [];
    const saved = (readJson<any[]>(this.scenesPath, []) || []).map((s) => normalizeScene(s, known)).filter((s): s is Scene => !!s);
    const byId = new Map<string, Scene>();
    for (const s of [...presets, ...saved]) byId.set(s.id, s);
    this.scenes = [...byId.values()];
    if (!this.scenes.length && this.map.size) {
      const first = [...this.map.keys()][0];
      this.scenes = [{ id: "solo", name: "Solo", characters: [first], mode: "direct", maxSpeakers: 1 }];
    }
  }

  all(): Character[] {
    return [...this.map.values()];
  }

  get(id: string): Character | undefined {
    return this.map.get(id);
  }

  isBundled(id: string) {
    return this.bundled.has(id);
  }

  save(raw: unknown): Character {
    const c = normalizeCharacter(raw);
    this.map.set(c.id, c);
    writeJsonAtomic(join(this.userDir, `${c.id}.json`), c);
    return c;
  }

  /** Delete a user character, or reset a bundled one to its original file. */
  remove(id: string): "deleted" | "reset" | "missing" {
    if (!isSlug(id)) return "missing";
    const p = join(this.userDir, `${id}.json`);
    const had = existsSync(p);
    if (had) unlinkSync(p);
    this.load();
    if (this.bundled.has(id)) return had ? "reset" : "missing";
    return had ? "deleted" : "missing";
  }

  scene(id: string): Scene | undefined {
    return this.scenes.find((s) => s.id === id);
  }

  saveScene(raw: unknown): Scene | null {
    const s = normalizeScene(raw, new Set(this.map.keys()));
    if (!s) return null;
    const i = this.scenes.findIndex((x) => x.id === s.id);
    if (i >= 0) this.scenes[i] = s;
    else this.scenes.push(s);
    writeJsonAtomic(this.scenesPath, this.scenes);
    return s;
  }

  removeScene(id: string): boolean {
    const before = this.scenes.length;
    this.scenes = this.scenes.filter((s) => s.id !== id);
    writeJsonAtomic(this.scenesPath, this.scenes);
    return this.scenes.length < before;
  }
}
