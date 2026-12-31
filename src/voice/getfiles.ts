import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/** One file of a model: its place, its exact size and, for the ones that matter, its published checksum. */
export interface ModelFile { name: string; size: number; sha256?: string }

export const sizeOf = (files: ModelFile[]) => files.reduce((n, f) => n + f.size, 0);

/** Is every file here at its right size? (Contents are checked when they arrive.) */
export function haveAll(dir: string, files: ModelFile[]): boolean {
  return files.every((f) => {
    try {
      return statSync(join(dir, f.name)).size === f.size;
    } catch {
      return false;
    }
  });
}

/**
 * Gets a model's files, checked against their sizes and checksums. A download that breaks off goes on where it
 * stopped, also after a restart. `tell` hears how many bytes are here so far.
 */
export async function getFiles(o: { files: ModelFile[]; dir: string; base: string; signal: AbortSignal; fetch?: typeof fetch; tell: (bytes: number) => void }): Promise<void> {
  const get = o.fetch ?? fetch;
  let had = 0;
  for (const f of o.files) {
    const file = join(o.dir, f.name);
    mkdirSync(dirname(file), { recursive: true });
    if (existsSync(file) && statSync(file).size === f.size) {
      had += f.size;
      continue;
    }
    const part = `${file}.part`;
    for (let tries = 1; ; tries++) {
      try {
        let at = existsSync(part) ? statSync(part).size : 0;
        if (at > f.size) rmSync(part), (at = 0);
        if (at < f.size) {
          const r = await get(`${o.base}/${f.name}`, { headers: at ? { range: `bytes=${at}-` } : {}, signal: o.signal });
          if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
          if (at && r.status !== 206) at = 0;
          let n = at;
          o.tell(had + n);
          const body = Readable.fromWeb(r.body as never);
          body.on("data", (b: Buffer) => o.tell(had + (n += b.length)));
          await pipeline(body, createWriteStream(part, { flags: at ? "a" : "w" }), { signal: o.signal });
        }
        if (statSync(part).size !== f.size) throw new Error("the download was cut short");
        if (f.sha256 && (await sha(part)) !== f.sha256) {
          rmSync(part, { force: true });
          throw new Error("a file didn't match its checksum");
        }
        renameSync(part, file);
        break;
      } catch (e) {
        if (o.signal.aborted) throw Object.assign(new Error("cancelled"), { name: "AbortError" });
        if (tries >= 5) throw e;
        await new Promise((r) => setTimeout(r, 2000 * tries));
      }
    }
    had += f.size;
  }
}

function sha(file: string): Promise<string> {
  return new Promise((ok, no) => {
    const h = createHash("sha256");
    createReadStream(file).on("data", (d) => h.update(d)).on("end", () => ok(h.digest("hex"))).on("error", no);
  });
}
