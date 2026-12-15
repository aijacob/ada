import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

/**
 * Discover the apps installed on this computer so the user can pick the
 * exact one for each spoken name (no more "open WhatsApp" launching Chrome).
 *   Windows  every Start menu entry, including Microsoft Store apps (Get-StartApps)
 *   macOS    /Applications, /System/Applications and ~/Applications
 *   Linux    .desktop entries
 */
export interface InstalledApp {
  name: string;
  /** What ADA stores and launches. */
  command: string;
  source: string;
}

function run(cmd: string, args: string[], timeout = 15000): Promise<string> {
  return new Promise((ok) => {
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => ok(err ? "" : String(stdout)));
  });
}

async function windowsApps(): Promise<InstalledApp[]> {
  const out = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress"]);
  let list: { Name: string; AppID: string }[] = [];
  try {
    const j = JSON.parse(out || "[]");
    list = Array.isArray(j) ? j : [j];
  } catch {
    /* PowerShell unavailable */
  }
  return list
    .filter((a) => a?.Name && a?.AppID && !/uninstall|readme|help|documentation|release notes/i.test(a.Name))
    .map((a) => ({ name: a.Name, command: `shell:AppsFolder\\${a.AppID}`, source: a.AppID.includes("!") ? "Microsoft Store" : "Start menu" }));
}

function macApps(): InstalledApp[] {
  const dirs = ["/Applications", "/System/Applications", "/System/Applications/Utilities", join(homedir(), "Applications")];
  const out: InstalledApp[] = [];
  for (const d of dirs) {
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) if (f.endsWith(".app")) out.push({ name: f.replace(/\.app$/, ""), command: f.replace(/\.app$/, ""), source: d });
  }
  return out;
}

function linuxApps(): InstalledApp[] {
  const dirs = ["/usr/share/applications", "/usr/local/share/applications", join(homedir(), ".local/share/applications"), "/var/lib/flatpak/exports/share/applications", "/var/lib/snapd/desktop/applications"];
  const out: InstalledApp[] = [];
  for (const d of dirs) {
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).filter((f) => f.endsWith(".desktop"))) {
      try {
        const txt = readFileSync(join(d, f), "utf8");
        if (/^NoDisplay=true/m.test(txt)) continue;
        const name = txt.match(/^Name=(.+)$/m)?.[1];
        if (name) out.push({ name, command: `gtk-launch ${basename(f, ".desktop")}`, source: d });
      } catch {
        /* unreadable */
      }
    }
  }
  return out;
}

let cache: { at: number; apps: InstalledApp[] } | null = null;

export async function installedApps(refresh = false): Promise<InstalledApp[]> {
  if (cache && !refresh && Date.now() - cache.at < 10 * 60_000) return cache.apps;
  const apps = process.platform === "win32" ? await windowsApps() : process.platform === "darwin" ? macApps() : linuxApps();
  const seen = new Set<string>();
  const unique = apps
    .filter((a) => {
      const k = a.name.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  cache = { at: Date.now(), apps: unique };
  return unique;
}
