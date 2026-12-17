/**
 * Speech recognition hears "auth middleware dot pie" when you mean auth_middleware.py.
 * ADA gives the transcriber a short list of the file and project names around you (so it
 * spells them right more often), then fixes what still comes out spoken-style by matching
 * against that same list.
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SKIP = /^(\.|node_modules$|__pycache__$|dist$|build$|out$|target$|vendor$|venv$|\.venv$)/;
const CODEISH = /\.(py|ts|tsx|js|jsx|mjs|cjs|json|md|yml|yaml|toml|rs|go|java|kt|swift|rb|php|cs|cpp|c|h|hpp|css|scss|html|sql|sh|ps1|txt|csv|xlsx|docx|pdf|pptx)$/i;

/** File and folder names worth knowing, newest first, from a few levels of the given folders. */
export function gatherNames(roots: string[], o: { depth?: number; max?: number } = {}): string[] {
  const depth = o.depth ?? 2;
  const max = o.max ?? 400;
  const found: { name: string; t: number }[] = [];
  const walk = (dir: string, d: number) => {
    if (found.length > max * 4) return;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const e of entries) {
      if (SKIP.test(e)) continue;
      const p = join(dir, e);
      let st;
      try {
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        found.push({ name: e, t: st.mtimeMs });
        if (d < depth) walk(p, d + 1);
      } else if (CODEISH.test(e)) found.push({ name: e, t: st.mtimeMs });
    }
  };
  for (const r of roots) walk(r, 0);
  const seen = new Set<string>();
  return found
    .sort((a, b) => b.t - a.t)
    .map((f) => f.name)
    .filter((n) => n.length >= 3 && n.length <= 60 && !seen.has(n) && (seen.add(n), true))
    .slice(0, max);
}

/** The prompt a Whisper-style transcriber accepts: a short run of names, under its length limit. */
export function promptFrom(names: string[], maxChars = 600): string {
  let out = "";
  for (const n of names) {
    if (out.length + n.length + 2 > maxChars) break;
    out += (out ? ", " : "") + n;
  }
  return out;
}

/** How a name sounds as plain words: auth_middleware.py -> "auth middleware dot py". */
export function spokenForm(name: string): string {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_\-]+/g, " ")
    .replace(/\./g, " dot ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const SAY_EXT: Record<string, string> = { "pie thon": "py", python: "py", pie: "py", pi: "py", "tee ess": "ts", "type script": "ts", typescript: "ts", "jay ess": "js", "java script": "js", javascript: "js", "jay son": "json", jason: "json", "mark down": "md", markdown: "md", yamel: "yaml" };

function normSpoken(s: string): string {
  let x = ` ${s.toLowerCase().replace(/[,]/g, " ").replace(/\s+/g, " ").trim()} `;
  x = x.replace(/ (underscore|under score) /g, " ").replace(/ (dash|hyphen|minus) /g, " ").replace(/ (period|point) /g, " dot ");
  for (const [k, v] of Object.entries(SAY_EXT)) x = x.replace(new RegExp(` dot ${k} `, "g"), ` dot ${v} `);
  return x.trim();
}

/**
 * Replace spoken-style file names in a transcript with the real ones.
 * Only whole runs of words that match a known name are changed; everything else is left alone.
 */
export function fixFilenames(text: string, names: string[]): string {
  if (!names.length || !text) return text;
  const forms = names
    .map((n) => ({ n, f: spokenForm(n) }))
    .filter((x) => x.f.split(" ").length >= 2) // single plain words are left to the transcriber
    .sort((a, b) => b.f.length - a.f.length);
  const words = text.split(/(\s+)/); // keep spacing
  const plain = words.filter((_, i) => i % 2 === 0);
  const out: string[] = [];
  let i = 0;
  while (i < plain.length) {
    let hit: { n: string; len: number } | null = null;
    for (const { n, f } of forms) {
      const len = f.split(" ").length;
      // the spoken run may be a word or two longer ("dot pie thon"), so try a small window
      for (let extra = 0; extra <= 2 && !hit; extra++) {
        const run = plain.slice(i, i + len + extra);
        if (run.length < len) break;
        const said = normSpoken(run.join(" ").replace(/[.!?]+$/, ""));
        if (said === f) hit = { n, len: run.length };
      }
      if (hit) break;
    }
    if (hit) {
      const lastWord = plain[i + hit.len - 1];
      const trail = /[.!?,]+$/.exec(lastWord)?.[0] ?? "";
      out.push(hit.n + trail);
      i += hit.len;
    } else {
      out.push(plain[i]);
      i += 1;
    }
  }
  return out.join(" ");
}

/** A tiny cache so the folder walk runs at most once a minute. */
let cache: { at: number; key: string; names: string[] } | null = null;
export function namesFor(roots: string[]): string[] {
  const key = roots.join("|");
  if (cache && cache.key === key && Date.now() - cache.at < 60_000) return cache.names;
  const names = gatherNames(roots);
  cache = { at: Date.now(), key, names };
  return names;
}

export const _test = { normSpoken };
