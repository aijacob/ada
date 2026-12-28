import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { newId } from "../util/misc.js";
import { moveItem, trashItem } from "./files.js";

/**
 * "Undo that": the last file things ADA did can be put back. A new file goes to the bin, a move
 * goes back where it was, a replaced file gets its old contents, a binned file comes out again.
 * If you've worked on the file since, it's left alone.
 */
type Done =
  | { kind: "created"; path: string; stamp: string }
  | { kind: "folder"; path: string }
  | { kind: "moved"; from: string; to: string }
  | { kind: "copied"; path: string; stamp: string }
  | { kind: "replaced"; path: string; backup: string; stamp: string }
  | { kind: "binned"; path: string };

const stack: (Done & { ts: number })[] = [];
let backups = "";

/** Where the old contents of a replaced file wait. Leftovers from an earlier run are cleared. */
export function configureUndo(dataDir: string) {
  backups = join(dataDir, "undo");
  try {
    for (const f of existsSync(backups) ? readdirSync(backups) : []) rmSync(join(backups, f), { force: true });
  } catch {
    /* tried again next time */
  }
}

const stampOf = (p: string) => {
  try {
    const s = statSync(p);
    return s.isDirectory() ? "folder" : `${s.size}:${Math.round(s.mtimeMs)}`;
  } catch {
    return "";
  }
};

function push(d: Done) {
  stack.push({ ...d, ts: Date.now() });
  while (stack.length > 20) {
    const old = stack.shift()!;
    if (old.kind === "replaced") rmSync(old.backup, { force: true });
  }
}

/** Keep a file's contents before it's replaced (up to 50 MB). */
export function keepOld(path: string): string | null {
  try {
    if (!backups || statSync(path).size > 50_000_000) return null;
    mkdirSync(backups, { recursive: true });
    const b = join(backups, newId("u_"));
    copyFileSync(path, b);
    return b;
  } catch {
    return null;
  }
}

export const did = {
  created: (path: string) => push({ kind: "created", path, stamp: stampOf(path) }),
  folder: (path: string) => push({ kind: "folder", path }),
  moved: (from: string, to: string) => push({ kind: "moved", from, to }),
  copied: (path: string) => push({ kind: "copied", path, stamp: stampOf(path) }),
  replaced: (path: string, backup: string) => push({ kind: "replaced", path, backup, stamp: stampOf(path) }),
  binned: (path: string) => push({ kind: "binned", path }),
};

/** When the last thing that can be undone happened (0: nothing). */
export const lastUndoable = (): number => stack[stack.length - 1]?.ts ?? 0;
export const clearUndo = () => void (stack.length = 0);

const bin = process.platform === "darwin" ? "Trash" : "Recycle Bin";

export async function undoLast(): Promise<string> {
  const d = stack.pop();
  if (!d) return "There's nothing of mine to undo.";
  const name = basename("path" in d ? d.path : d.to);
  const changed = "You've changed it since, so I left it alone.";
  switch (d.kind) {
    case "created":
    case "copied":
      if (!existsSync(d.path)) return `${name} is already gone.`;
      if (stampOf(d.path) !== d.stamp) return `${name}: ${changed}`;
      await trashItem(d.path);
      return `Undone. ${name} is in the ${bin}.`;
    case "folder":
      try {
        rmdirSync(d.path); // only ever removes an empty folder
        return `Undone. The folder ${name} is gone.`;
      } catch {
        return existsSync(d.path) ? `The folder ${name} isn't empty any more, so I left it.` : `The folder ${name} is already gone.`;
      }
    case "moved":
      if (!existsSync(d.to)) return `${name} isn't where I put it any more, so I can't move it back.`;
      if (existsSync(d.from)) return `There's something else at ${d.from} now, so I left ${name} where it is.`;
      moveItem(d.to, d.from, false);
      return `Undone. ${basename(d.from)} is back in ${basename(dirname(d.from)) || dirname(d.from)}.`;
    case "replaced":
      if (stampOf(d.path) !== d.stamp) return `${name}: ${changed}`;
      try {
        renameSync(d.backup, d.path);
      } catch {
        copyFileSync(d.backup, d.path);
        rmSync(d.backup, { force: true });
      }
      return `Undone. ${name} is back to how it was.`;
    case "binned":
      if (existsSync(d.path)) return `There's already a ${name} in that place, so I left the old one in the ${bin}.`;
      await restore(d.path).catch(() => {});
      return existsSync(d.path) ? `Undone. ${name} is back where it was.` : `${name} is still in the ${bin}; I couldn't take it out myself. Say "open the ${bin.toLowerCase()}" to get it.`;
  }
}

/** Take something back out of the bin, to where it was. */
async function restore(path: string): Promise<void> {
  const { spawn } = await import("node:child_process");
  const run = (cmd: string, args: string[], env: Record<string, string> = {}) =>
    new Promise<void>((ok, no) => {
      const c = spawn(cmd, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: "ignore", timeout: 20_000 });
      c.once("error", no);
      c.once("close", (code) => (code === 0 ? ok() : no(new Error(`exit ${code}`))));
    });
  if (process.platform === "win32")
    // the bin knows where each thing came from; the newest one from this place goes back
    return run(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$b = (New-Object -ComObject Shell.Application).Namespace(10); $dir = Split-Path $env:ADA_PATH; $leaf = Split-Path $env:ADA_PATH -Leaf; $i = @($b.Items() | Where-Object { $_.ExtendedProperty('System.Recycle.DeletedFrom') -eq $dir -and ($_.Name -eq $leaf -or $_.Name -eq [IO.Path]::GetFileNameWithoutExtension($leaf)) } | Sort-Object { $_.ExtendedProperty('System.Recycle.DateDeleted') } -Descending)[0]; if (-not $i) { exit 2 }; $i.InvokeVerb('undelete'); for ($n = 0; $n -lt 20 -and -not (Test-Path -LiteralPath $env:ADA_PATH); $n++) { Start-Sleep -Milliseconds 150 }",
      ],
      { ADA_PATH: path },
    );
  if (process.platform === "darwin")
    return run("osascript", ["-e", "on run argv", "-e", 'tell application "Finder" to move (item (item 1 of argv) of trash) to (POSIX file (item 2 of argv) as alias)', "-e", "end run", basename(path), dirname(path)]);
  return run("gio", ["trash", "--restore", `trash:///${encodeURIComponent(basename(path))}`]);
}

/** "file": clearly about what ADA did with a file. "maybe": "undo that", which could also mean Ctrl+Z. */
export function undoAsk(text: string): "file" | "maybe" | null {
  const t = text.toLowerCase().trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you )*/, "").replace(/[.!?]+$/, "").trim();
  if (/^undo (?:the )?(?:last (?:thing|action|move|file|step)|move|deletion|delete|copy|new (?:file|folder)|what you (?:just )?did)(?: you did)?$|^(?:put|move) (?:it|that|them|the file|the folder) back(?: where (?:it|they) (?:was|were))?$|^(?:restore|bring back) (?:it|that|the file|the folder)$|^take (?:it|that) back$/.test(t)) return "file";
  return /^undo(?: (?:that|this|it))?$/.test(t) ? "maybe" : null;
}
