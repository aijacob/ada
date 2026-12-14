import { spawn } from "node:child_process";

/** Characters that could change the meaning of a command line. Targets with them are refused. */
const UNSAFE = /[&|<>^"%`$;\r\n]/;

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((ok, fail) => {
    try {
      const child = spawn(cmd, args, { stdio: "ignore", detached: true, windowsHide: true, shell: false });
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
  if (/^shell:AppsFolder\\/i.test(command)) return run("explorer.exe", [command]);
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
