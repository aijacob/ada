import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import WebSocket from "ws";
import { ConfigStore } from "./config.js";
import { findAda } from "./mcp-server.js";

/**
 * `ada doctor`, `ada ask` and `ada mcp --print-config`: check the setup, talk to the running
 * ADA from a terminal, and print ready-made MCP settings for other agents.
 */

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
  fix?: string;
}

const found = (bin: string) =>
  new Promise<boolean>((ok) => execFile(process.platform === "win32" ? "where" : "which", [bin], { timeout: 4000, windowsHide: true }, (e) => ok(!e)));

export async function runDoctor(dataDir: string, root: string): Promise<Check[]> {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail: string, fix?: string) => checks.push({ name, ok, detail, ...(ok || !fix ? {} : { fix }) });
  const major = Number(process.versions.node.split(".")[0]);
  add("node", major >= 20, `Node ${process.versions.node}`, "Install Node 20.10 or newer from nodejs.org");
  add("web app", existsSync(join(root, "dist", "web", "index.html")), "built", "Run npm run build");
  add("data folder", true, dataDir);

  // what working on the screen needs on this system
  const os = process.platform;
  if (os === "win32") {
    add("screen control", await found("powershell.exe"), "PowerShell (clicks, typing, buttons by name)", "Windows PowerShell is missing; it ships with Windows 10 and 11");
  } else if (os === "darwin") {
    add("screen control", (await found("osascript")) && (await found("screencapture")), "osascript and screencapture", "These ship with macOS");
    add("mac permissions", true, "Allow ADA in System Settings › Privacy & Security › Accessibility, Screen Recording and Microphone");
  } else {
    const xdo = await found("xdotool");
    add("screen control", xdo, "xdotool (X11)", "Install xdotool (sudo apt install xdotool). Wayland sessions need an X11 session for clicking");
    let shot = "";
    for (const b of ["gnome-screenshot", "grim", "spectacle", "scrot", "import"]) if (await found(b)) (shot ||= b);
    add("screenshots", !!shot, shot || "no screenshot tool", "Install one: sudo apt install gnome-screenshot (or grim, scrot)");
    add("display", !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY), process.env.DISPLAY ? `DISPLAY=${process.env.DISPLAY}` : process.env.WAYLAND_DISPLAY ? "Wayland" : "none", "Run ADA inside your desktop session");
  }

  // brains, top to bottom
  const c = new ConfigStore(dataDir).get();
  for (const b of c.brains) {
    if (!ConfigStore.usable(b)) {
      add(`brain: ${b.label}`, true, b.enabled ? "no key yet" : "off");
      continue;
    }
    if (b.kind !== "openai") {
      add(`brain: ${b.label}`, true, "ready");
      continue;
    }
    try {
      const r = await fetch(b.baseUrl.replace(/\/+$/, "") + "/models", { headers: b.apiKey ? { authorization: `Bearer ${b.apiKey}` } : {}, signal: AbortSignal.timeout(5000) });
      add(`brain: ${b.label}`, r.ok, `answered ${r.status}`, "Check the key and address in Settings › Brains");
    } catch (e) {
      add(`brain: ${b.label}`, false, `unreachable (${(e as Error).message})`, "Start it, or turn it off in Settings › Brains");
    }
  }
  add("hands", c.hands.enabled, `${c.hands.access} access, ${Object.keys(c.hands.apps).length} apps, ${c.hands.mail.length} mail accounts`);

  // is an ADA running that `ada ask` and `ada mcp` can reach?
  const ep = findAda();
  try {
    const r = await fetch(`${ep.url}/api/health`, { headers: ep.token ? { authorization: `Bearer ${ep.token}` } : {}, signal: AbortSignal.timeout(2500) });
    const j = (await r.json().catch(() => ({}))) as { version?: string };
    add("running ADA", r.ok, `${ep.url} (version ${j.version ?? "?"})`, "Open the ADA app or run ada start");
  } catch {
    add("running ADA", false, `nothing at ${ep.url}`, "Open the ADA app or run ada start (needed for ada ask and ada mcp)");
  }
  return checks;
}

export function printDoctor(checks: Check[], json: boolean) {
  if (json) return console.log(JSON.stringify({ ok: checks.every((c) => c.ok), checks }, null, 2));
  console.log("ADA doctor\n");
  for (const c of checks) {
    console.log(`${c.ok ? "ok " : "-- "} ${c.name}: ${c.detail}`);
    if (c.fix) console.log(`     → ${c.fix}`);
  }
  const bad = checks.filter((c) => !c.ok).length;
  console.log(bad ? `\n${bad} thing${bad === 1 ? "" : "s"} to look at.` : "\nAll good.");
}

/** MCP settings for the common agents, pointing at this copy of ADA. */
export function mcpConfig(cliPath: string): string {
  const node = process.execPath;
  const json = JSON.stringify({ mcpServers: { ada: { command: node, args: [cliPath, "mcp"] } } }, null, 2);
  return `# Claude Code
claude mcp add ada -- "${node}" "${cliPath}" mcp

# Codex (~/.codex/config.toml)
[mcp_servers.ada]
command = "${node.replace(/\\/g, "\\\\")}"
args = ["${cliPath.replace(/\\/g, "\\\\")}", "mcp"]

# Cursor (.cursor/mcp.json), Claude Desktop and most other clients
${json}

# OpenCode (opencode.json)
${JSON.stringify({ mcp: { ada: { type: "local", command: [node, cliPath, "mcp"] } } }, null, 2)}
`;
}

/** Say something to the running ADA from a terminal and print what she answers. */
export async function ask(text: string, scene = "solo"): Promise<number> {
  const ep = findAda();
  const url = `${ep.url.replace(/^http/, "ws")}/ws?scene=${encodeURIComponent(scene)}${ep.token ? `&token=${encodeURIComponent(ep.token)}` : ""}`;
  return new Promise((done) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      console.error("No answer within 3 minutes.");
      ws.close();
      done(1);
    }, 180_000);
    let replied = false;
    ws.on("error", () => {
      clearTimeout(timer);
      console.error(`Couldn't reach ADA at ${ep.url}. Open the ADA app or run ada start.`);
      done(1);
    });
    ws.on("open", () => ws.send(JSON.stringify({ type: "say", sceneId: scene, text })));
    ws.on("message", (raw) => {
      let e: any;
      try {
        e = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (e.type === "tool") process.stderr.write(`· ${e.name}: ${String(e.result ?? "").split("\n")[0].slice(0, 120)}\n`);
      if (e.type === "approval") process.stderr.write(`? ${e.title} (answer in ADA's window)\n`);
      if (e.type === "reply") {
        replied = true;
        console.log(e.text);
      }
      if (e.type === "done" && replied) {
        clearTimeout(timer);
        ws.close();
        done(0);
      }
    });
  });
}
