import { cpSync, existsSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { docx } from "./docx.js";

/** Never read or open these, even inside an allowed folder. */
const SECRET =
  /(^|[\\/])(\.env(\.[\w.-]+)?|[^\\/]*\.(pem|key|p12|pfx|kdbx|keychain|ovpn|ppk)|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.docker|credentials(\.json)?|[^\\/]*(password|passwd|secret|token)[^\\/]*|wallet\.dat|Login Data|Cookies)($|[\\/])/i;

const TEXT_EXT = new Set(
  ".txt .md .markdown .csv .tsv .json .jsonl .yaml .yml .toml .ini .log .xml .html .htm .css .js .mjs .cjs .ts .tsx .jsx .py .rb .go .rs .java .kt .c .h .cpp .cs .php .sql .sh .ps1 .bat .srt .vtt .tex .rtf".split(" "),
);

/** Folders a search never walks into: app data, caches, build output. */
const SKIP_DIRS = new Set(["node_modules", "$RECYCLE.BIN", "AppData", "Library", "Application Data", "Local Settings", "__pycache__", "venv", ".venv", "dist", "build", "target", "Windows", "Program Files", "Program Files (x86)", "ProgramData"]);

export interface Found {
  path: string;
  name: string;
  folder: boolean;
  size: number;
  modified: number;
}

export function expand(p: string): string {
  const t = p.trim().replace(/^["']|["']$/g, "");
  if (t === "~") return homedir();
  if (t.startsWith("~/") || t.startsWith("~\\")) return join(homedir(), t.slice(2));
  return t;
}

const norm = (p: string) => (process.platform === "win32" ? p.toLowerCase() : p);

/** Resolve a path and confirm it sits inside one of the allowed folders. */
export function allowed(p: string, roots: string[]): string {
  const abs = resolve(expand(p));
  if (!existsSync(abs)) throw new Error(`I can't find ${p}`);
  const real = realpathSync(abs);
  if (SECRET.test(real)) throw new Error("that looks like a secrets file, so I won't touch it");
  const ok = roots
    .map((r) => {
      try {
        return realpathSync(resolve(expand(r)));
      } catch {
        return null;
      }
    })
    .filter((r): r is string => !!r)
    .some((r) => norm(real) === norm(r) || norm(real).startsWith(norm(r.endsWith(sep) ? r : r + sep)));
  if (!ok) throw new Error("that is outside the folders you've let me use (Settings → Hands)");
  return real;
}

export function findFiles(query: string, roots: string[], opts: { limit?: number; folderHint?: string } = {}): Found[] {
  const words = query
    .toLowerCase()
    .replace(/\b(the|my|a|an|file|files|document|folder|called|named)\b/g, " ")
    .split(/[^\p{L}\p{N}.]+/u)
    .filter((w) => w.length > 1);
  if (!words.length) return [];
  const starts = opts.folderHint ? roots.filter((r) => basename(r).toLowerCase().includes(opts.folderHint!.toLowerCase())) : roots;
  const queue: { dir: string; depth: number }[] = (starts.length ? starts : roots).map((r) => ({ dir: resolve(expand(r)), depth: 0 }));
  const hits: (Found & { score: number })[] = [];
  let scanned = 0;
  while (queue.length && scanned < 25000) {
    const { dir, depth } = queue.shift()!;
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      scanned++;
      if (e.name.startsWith(".") || SKIP_DIRS.has(e.name)) continue;
      const full = join(dir, e.name);
      if (SECRET.test(full)) continue;
      const name = e.name.toLowerCase();
      const matched = words.filter((w) => name.includes(w)).length;
      if (matched === words.length || (words.length > 2 && matched >= words.length - 1)) {
        try {
          const st = statSync(full);
          const exact = name.replace(extname(name), "") === words.join(" ") ? 2 : 0;
          hits.push({ path: full, name: e.name, folder: e.isDirectory(), size: st.size, modified: st.mtimeMs, score: matched + exact + st.mtimeMs / 1e14 });
        } catch {
          /* unreadable */
        }
      }
      if (e.isDirectory() && depth < 6) queue.push({ dir: full, depth: depth + 1 });
    }
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.limit ?? 8)
    .map(({ score, ...f }) => f);
}

export function listFolder(p: string, roots: string[]): Found[] {
  const dir = allowed(p, roots);
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && !SECRET.test(join(dir, e.name)))
    .map((e) => {
      const full = join(dir, e.name);
      let st = { size: 0, mtimeMs: 0 };
      try {
        st = statSync(full);
      } catch {
        /* ignore */
      }
      return { path: full, name: e.name, folder: e.isDirectory(), size: st.size, modified: st.mtimeMs };
    })
    .sort((a, b) => b.modified - a.modified)
    .slice(0, 40);
}

export async function readText(p: string, roots: string[], max = 6000): Promise<string> {
  const file = allowed(p, roots);
  const ext = extname(file).toLowerCase();
  if (!TEXT_EXT.has(ext)) throw new Error(`I can open ${ext || "that"} files but I can't read them aloud yet`);
  const st = statSync(file);
  if (st.size > 2_000_000) throw new Error("that file is too large to read");
  const text = await readFile(file, "utf8");
  return text.length > max ? text.slice(0, max) + `\n… (${Math.round(text.length / 1000)}k characters in total)` : text;
}

export const human = (f: Found) => {
  const when = new Date(f.modified).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const size = f.folder ? "folder" : f.size > 1e6 ? `${(f.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1e3))} KB`;
  return `${f.name} (${size}, ${when}) at ${f.path}`;
};

// ---------------------------------------------------------------- how far ADA may reach

export type Access = "folders" | "home" | "everything";

/** The roots ADA may use for a given access level. Secrets stay off-limits at every level. */
export function accessRoots(access: Access, folders: string[]): string[] {
  if (access === "folders") return folders;
  if (access === "home") return [homedir(), ...folders];
  if (process.platform === "win32") {
    const drives = "CDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((d) => `${d}:\\`).filter((d) => existsSync(d));
    return [...drives, ...folders];
  }
  return ["/", ...folders];
}

/** Where file searches start: the user's own folders first, never the whole disk. */
export function searchRoots(access: Access, folders: string[]): string[] {
  if (access === "folders") return folders;
  const extra = ["OneDrive", "Dropbox", "iCloud Drive", "Google Drive"].map((f) => join(homedir(), f)).filter((f) => existsSync(f));
  // with access to the whole computer, other drives (D:, E:, external disks) are searched too, after your own folders
  const drives =
    access === "everything"
      ? process.platform === "win32"
        ? "DEFGHIJKLMNOPQRSTUVWXYZ".split("").map((d) => `${d}:\\`).filter((d) => existsSync(d))
        : process.platform === "darwin"
          ? (() => {
              try {
                return readdirSync("/Volumes").map((v) => join("/Volumes", v)).filter((v) => v !== "/Volumes/Macintosh HD");
              } catch {
                return [];
              }
            })()
          : []
      : [];
  return [...new Set([...folders, ...extra, homedir(), ...drives])];
}

/** System folders: ADA reads them when allowed, but never writes, moves or deletes there. */
const SYSTEM =
  process.platform === "win32"
    ? /^[a-z]:\\(windows|program files( \(x86\))?|programdata|\$recycle\.bin|system volume information|recovery|boot)(\\|$)/i
    : /^\/(system|library|usr|bin|sbin|etc|boot|proc|sys|dev|var|lib|lib64|opt|private|cores|snap|run)(\/|$)/;

/** Temporary folders inside those (a Mac keeps per-user temp files under /private/var/folders). */
const TEMP = /^\/(private\/)?(var\/folders|tmp|var\/tmp)\//;

const KNOWN = ["Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos", "Movies", "OneDrive"];

/** Turn "notes.txt", "Desktop/plan.md" or "~/Documents/x" into a full path (bare names land in Documents). */
export function placePath(p: string): string {
  const t = expand(String(p ?? ""));
  if (!t.trim()) throw new Error("no file name given");
  if (/^([a-z]:[\\/]|\/|\\\\)/i.test(t)) return resolve(t);
  const first = t.split(/[\\/]/)[0];
  const known = KNOWN.find((k) => k.toLowerCase() === first.toLowerCase());
  if (known) return resolve(join(homedir(), known, t.slice(first.length + 1)));
  const docs = join(homedir(), "Documents");
  return resolve(join(existsSync(docs) ? docs : homedir(), t));
}

/** Check a path ADA is about to create or change: inside the roots, not a secret, not a system folder. */
export function writable(p: string, roots: string[]): string {
  const abs = placePath(p);
  if (SECRET.test(abs)) throw new Error("that looks like a secrets file, so I won't touch it");
  if (SYSTEM.test(abs) && !TEMP.test(abs)) throw new Error("that is a system folder, so I won't change anything there");
  // the nearest folder that already exists must be one ADA may use
  let probe = abs;
  while (!existsSync(probe)) {
    const up = dirname(probe);
    if (up === probe) break;
    probe = up;
  }
  allowed(probe, roots);
  return abs;
}

const TEXT_WRITE = new Set([...TEXT_EXT, ""]);

/** Create (or, when allowed, replace) a file. Text formats are written as-is; .docx becomes a Word document. */
export function writeDocument(path: string, content: string, overwrite: boolean): { path: string; replaced: boolean } {
  const ext = extname(path).toLowerCase();
  const replaced = existsSync(path);
  if (replaced && !overwrite) throw new Error(`${basename(path)} already exists`);
  if (replaced && statSync(path).isDirectory()) throw new Error(`${basename(path)} is a folder`);
  mkdirSync(dirname(path), { recursive: true });
  if (ext === ".docx") writeFileSync(path, docx(content, basename(path, ext)));
  else if (TEXT_WRITE.has(ext)) writeFileSync(path, content, "utf8");
  else throw new Error(`I can write text files (.txt, .md, .csv, .json, .html...) and Word documents (.docx), not ${ext}`);
  return { path, replaced };
}

export function makeFolder(path: string): string {
  mkdirSync(path, { recursive: true });
  return path;
}

export function moveItem(from: string, to: string, copy: boolean): string {
  let dest = to;
  if (existsSync(dest) && statSync(dest).isDirectory()) dest = join(dest, basename(from));
  if (existsSync(dest)) throw new Error(`${dest} already exists`);
  mkdirSync(dirname(dest), { recursive: true });
  if (copy) cpSync(from, dest, { recursive: true, errorOnExist: true });
  else {
    try {
      renameSync(from, dest);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
      cpSync(from, dest, { recursive: true, errorOnExist: true });
      rmSync(from, { recursive: true });
    }
  }
  return dest;
}

/** Move to the Recycle Bin / Trash. Never a permanent delete. */
export async function trashItem(path: string): Promise<void> {
  const { spawn } = await import("node:child_process");
  const run = (cmd: string, args: string[], env: Record<string, string> = {}) =>
    new Promise<void>((ok, fail) => {
      const c = spawn(cmd, args, { env: { ...process.env, ...env }, windowsHide: true, shell: false });
      let err = "";
      c.stderr.on("data", (d) => (err += d));
      c.once("error", fail);
      c.once("close", (code) => (code === 0 ? ok() : fail(new Error(err.trim().slice(0, 200) || `couldn't move it to the bin`))));
    });
  const folder = statSync(path).isDirectory();
  if (process.platform === "win32")
    return run(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::${folder ? "DeleteDirectory" : "DeleteFile"}($env:ADA_PATH, 'OnlyErrorDialogs', 'SendToRecycleBin')`,
      ],
      { ADA_PATH: path },
    );
  if (process.platform === "darwin") return run("osascript", ["-e", "on run argv", "-e", 'tell application "Finder" to delete (POSIX file (item 1 of argv))', "-e", "end run", path]);
  return run("gio", ["trash", path]);
}
