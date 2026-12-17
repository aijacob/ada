import { spawn } from "node:child_process";

/** Characters that could change the meaning of a command line. Targets with them are refused. */
const UNSAFE = /[&|<>^"%`$;\r\n]/;

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((ok, fail) => {
    try {
      // Only a console helper (cmd.exe) is hidden. Hiding Explorer or an app would hand the
      // hidden flag to the very window the user asked for, so it would open invisibly.
      const hide = /(^|[\\/])cmd(\.exe)?$/i.test(cmd);
      const child = spawn(cmd, args, { stdio: "ignore", detached: true, windowsHide: hide, shell: false });
      child.once("error", fail);
      child.once("spawn", () => {
        child.unref();
        ok();
      });
    } catch (e) {
      fail(e as Error);
    }
  });
}

/** Open a file, folder, http(s) URL or app link (whatsapp:, spotify:) with the system default handler. */
export async function openWithSystem(target: string): Promise<void> {
  // Links are passed straight to the OS opener with no shell, so only quotes and line breaks matter.
  const isLink = /^[a-z][a-z0-9+.-]{1,30}:(?!\\)/i.test(target) && !/^[a-z]:[\\/]/i.test(target);
  if (isLink ? /["'\s<>`]/.test(target) : UNSAFE.test(target)) throw new Error("that has characters I won't pass to the system");
  if (process.platform === "win32") return run("explorer.exe", [target]);
  if (process.platform === "darwin") return run("open", [target]);
  return run("xdg-open", [target]);
}

/**
 * Launch an app from the user's allowlist. A command can be:
 *   shell:AppsFolder\<AppID>   a Windows Start menu or Store app (from the app picker)
 *   whatsapp: / spotify:       an app link handled by the OS
 *   notepad.exe / chrome       a program name or path
 *   WhatsApp                   (macOS) an app name for `open -a`
 *   gtk-launch org.app         (Linux) a desktop entry
 */
export async function launchApp(command: string): Promise<void> {
  if (UNSAFE.test(command)) throw new Error("that app command is not allowed");
  // shell: locations (an installed app, This PC, the Recycle Bin) open through Explorer
  if (/^shell:[A-Za-z]+(\\.*)?$/i.test(command)) return run("explorer.exe", [command]);
  if (/^[a-z][a-z0-9+.-]{1,30}:(\/\/)?[^\s]*$/i.test(command) && !/^[a-z]:\\/i.test(command)) return openWithSystem(command);
  if (process.platform === "win32") return run("cmd.exe", ["/d", "/c", "start", "", command]);
  if (process.platform === "darwin") return run("open", ["-a", command]);
  const [bin, ...rest] = command.split(/\s+/);
  return run(bin, rest);
}

/**
 * Press Enter in the focused WhatsApp window after the chat has opened with the
 * message typed in. Opt-in (Settings → Hands → WhatsApp → Send automatically).
 */
export async function pressSendInWhatsApp(delayMs = 3500): Promise<void> {
  await new Promise((r) => setTimeout(r, delayMs));
  if (process.platform === "win32") {
    const ps = "$w = New-Object -ComObject WScript.Shell; if ($w.AppActivate('WhatsApp')) { Start-Sleep -Milliseconds 400; $w.SendKeys('~') }";
    return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps]);
  }
  if (process.platform === "darwin") {
    return run("osascript", ["-e", 'tell application "WhatsApp" to activate', "-e", "delay 0.4", "-e", 'tell application "System Events" to key code 36']);
  }
  throw new Error("automatic sending isn't supported on this system; press Enter in WhatsApp");
}

/** Look an installed app up by name when it isn't in the allowlist. Returns a launch command or null. */
export async function findInstalledApp(name: string): Promise<{ label: string; command: string } | null> {
  const want = name.toLowerCase().trim();
  if (!want || UNSAFE.test(want)) return null;
  const { execFile } = await import("node:child_process");
  const out = (cmd: string, args: string[], env: Record<string, string> = {}) =>
    new Promise<string>((ok) => execFile(cmd, args, { env: { ...process.env, ...env }, windowsHide: true, timeout: 15000 }, (_e, stdout) => ok(String(stdout ?? ""))));
  if (process.platform === "win32") {
    const lines = (await out("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-StartApps | ForEach-Object { \"$($_.Name)`t$($_.AppID)\" }"])).split(/\r?\n/).filter(Boolean);
    const apps = lines.map((l) => l.split("\t")).filter((p) => p.length === 2);
    const hit = apps.find(([n]) => n.toLowerCase() === want) ?? apps.find(([n]) => n.toLowerCase().startsWith(want)) ?? apps.find(([n]) => n.toLowerCase().includes(want));
    return hit && !UNSAFE.test(hit[1]) ? { label: hit[0], command: `shell:AppsFolder\\${hit[1]}` } : null;
  }
  if (process.platform === "darwin") {
    const found = (await out("mdfind", ["kMDItemContentType == 'com.apple.application-bundle'"])).split("\n").filter(Boolean);
    const base = (p: string) => p.split("/").pop()!.replace(/\.app$/, "");
    const hit = found.find((p) => base(p).toLowerCase() === want) ?? found.find((p) => base(p).toLowerCase().includes(want));
    return hit && !UNSAFE.test(hit) ? { label: base(hit), command: base(hit) } : null;
  }
  const { readdirSync, readFileSync } = await import("node:fs");
  const { homedir } = await import("node:os");
  for (const dir of ["/usr/share/applications", `${homedir()}/.local/share/applications`, "/var/lib/flatpak/exports/share/applications"]) {
    let files: string[] = [];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".desktop"));
    } catch {
      continue;
    }
    for (const f of files) {
      const label = /^Name=(.*)$/m.exec(readFileSync(`${dir}/${f}`, "utf8"))?.[1] ?? "";
      if (label.toLowerCase().includes(want)) return { label, command: `gtk-launch ${f.replace(/\.desktop$/, "")}` };
    }
  }
  return null;
}
