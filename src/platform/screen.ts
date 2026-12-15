import { spawn } from "node:child_process";
import { truncate } from "../util/misc.js";

/**
 * Command screening for the terminal. Some commands are refused outright, whatever
 * anyone approves: they wipe disks, take the machine down, pipe the internet into a
 * shell, or reach for credentials. Everything else still needs a yes.
 */
const BLOCK: [RegExp, string][] = [
  [/\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)[a-z]*\s+(\/|~|\*|\$home|%userprofile%)(\s|$)/i, "deletes everything under a root or home folder"],
  [/\brm\s+-[a-z]*r[a-z]*\s+\/(\s|$)/i, "deletes the root folder"],
  [/\b(mkfs(\.\w+)?|diskpart|fdisk|parted|wipefs)\b|\bformat(\.com)?\s+[a-z]:/i, "formats or repartitions a disk"],
  [/\bdd\b[^|]*\bof=\/dev\//i, "writes raw bytes to a device"],
  [/:\(\)\s*\{\s*:\|:&\s*\};\s*:/, "is a fork bomb"],
  [/\b(shutdown|reboot|halt|poweroff|init\s+0|stop-computer|restart-computer)\b/i, "shuts down or restarts the computer"],
  [/\b(curl|wget|iwr|invoke-webrequest|irm|invoke-restmethod)\b[^|]*\|\s*(sudo\s+)?(sh|bash|zsh|python\d?|node|iex|invoke-expression|powershell|pwsh)\b/i, "runs a script straight from the internet"],
  [/\b(iex|invoke-expression)\b/i, "evaluates arbitrary code"],
  [/\bdel\s+\/[sq].*\b[a-z]:\\(\s|$)/i, "deletes a whole drive"],
  [/\brd\s+\/s\s+\/q\s+[a-z]:\\(\s|$)/i, "deletes a whole drive"],
  [/\b(reg(\.exe)?\s+delete|bcdedit|vssadmin\s+delete|wbadmin\s+delete|cipher\s+\/w)\b/i, "changes system boot, registry or backup state"],
  [/\bchmod\s+(-r\s+)?[0-7]*777\s+\/(\s|$)/i, "opens up permissions on the whole system"],
  [/\b(chown|chmod)\s+-r\b.*\s\/(\s|$)/i, "changes ownership of the whole system"],
  [/(\.ssh\/id_|\.aws\/credentials|\.netrc|\/etc\/shadow|login data|keychain|credential manager|\.gnupg)/i, "touches stored credentials"],
  [/\b(sudo|runas|doas)\b/i, "asks for administrator rights"],
  [/\bhistory\s+-c\b|\bclear-history\b|\bunset\s+histfile\b/i, "erases the command history"],
];

export function screenCommand(cmd: string): { ok: true } | { ok: false; reason: string } {
  const c = cmd.trim();
  if (!c) return { ok: false, reason: "the command is empty" };
  if (c.length > 2000) return { ok: false, reason: "the command is too long" };
  if (/[\u0000-\u0008\u000e-\u001f]/.test(c)) return { ok: false, reason: "the command contains control characters" };
  for (const [re, why] of BLOCK) if (re.test(c)) return { ok: false, reason: `refused: it ${why}` };
  return { ok: true };
}

/** Run a screened command in a folder, with a time limit and capped output. */
export function runShell(cmd: string, cwd: string, timeoutMs = 30_000): Promise<{ code: number | null; out: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const win = process.platform === "win32";
    const child = spawn(win ? "powershell.exe" : "/bin/sh", win ? ["-NoProfile", "-NonInteractive", "-Command", cmd] : ["-c", cmd], { cwd, env: { ...process.env, ADA: "1" }, windowsHide: true });
    let out = "";
    let timedOut = false;
    const add = (b: Buffer) => {
      if (out.length < 200_000) out += b.toString("utf8");
    };
    child.stdout.on("data", add);
    child.stderr.on("data", add);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, out: truncate(out.trim(), 12_000), timedOut });
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ code: -1, out: e.message, timedOut });
    });
  });
}
