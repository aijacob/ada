#!/usr/bin/env node
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigStore } from "./config.js";
import { startServer } from "./server.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const cmd = args[0] && !args[0].startsWith("-") ? args.shift()! : "start";
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  return v && !v.startsWith("--") ? v : "true";
};

const dataDir = resolve(flag("data") ?? process.env.ADA_DATA ?? (existsSync(join(root, ".git")) ? join(root, "data") : join(homedir(), ".ada")));

function help() {
  console.log(`ADA · Adaptive Digital Ally

Usage
  ada [start]          start ADA and open it in your browser
  ada doctor           check your setup
  ada snapshot         back up your data folder (do this before upgrading)
  ada mcp              let other agents (Claude Code, Cursor...) see and use the screen through ADA

Options
  --port <n>           port (default 4317, or ADA_PORT)
  --host <addr>        bind address (default 127.0.0.1, or ADA_HOST)
  --token <secret>     require this access token (or ADA_TOKEN)
  --data <dir>         where memory and settings live (default ${dataDir})
  --no-open            do not open the browser

Models
  ADA tries a chain of brains: Ollama on this PC, Groq, OpenRouter, OpenAI, Anthropic,
  an open model running in the window, then the offline brain. Add keys in Settings or set
  GROQ_API_KEY, OPENROUTER_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, OLLAMA_HOST.`);
}

async function doctor() {
  const cfg = new ConfigStore(dataDir);
  const c = cfg.get();
  const ok = (b: boolean) => (b ? "ok " : "-- ");
  console.log(`ADA doctor\n`);
  console.log(`${ok(Number(process.versions.node.split(".")[0]) >= 20)} Node ${process.versions.node} (needs 20.10+)`);
  console.log(`${ok(existsSync(join(root, "dist", "web", "index.html")))} web app built`);
  console.log(`${ok(true)} data folder ${dataDir}`);
  console.log(`\nBrain chain (tried top to bottom):`);
  for (const b of c.brains) {
    if (!ConfigStore.usable(b)) {
      console.log(`   ${b.label}: ${b.enabled ? "no key" : "off"}`);
      continue;
    }
    if (b.kind !== "openai") {
      console.log(`${ok(true)} ${b.label}`);
      continue;
    }
    try {
      const r = await fetch(b.baseUrl.replace(/\/+$/, "") + "/models", { headers: b.apiKey ? { authorization: `Bearer ${b.apiKey}` } : {}, signal: AbortSignal.timeout(5000) });
      console.log(`${ok(r.ok)} ${b.label}: answered ${r.status}`);
    } catch (e) {
      console.log(`-- ${b.label}: unreachable (${(e as Error).message})`);
    }
  }
  console.log(`\n${ok(c.hands.enabled)} hands: ${c.hands.folders.length} folders, ${Object.keys(c.hands.apps).length} apps, ${c.hands.calendars.length} calendars, ${c.hands.mail.length} mail accounts`);
  console.log(`${ok(!!c.elevenlabs.apiKey)} ElevenLabs voices ${c.elevenlabs.apiKey ? "available" : "not set (browser voices still work)"}`);
}

if (cmd === "version" || flag("version")) console.log("ada 1.3.0");
else if (cmd === "mcp") {
  // ADA as an MCP server for other agents: stdout is the protocol, so nothing else is printed
  const { serveMcp } = await import("./mcp-server.js");
  serveMcp();
}
else if (cmd === "help" || flag("help")) help();
else if (cmd === "doctor") await doctor();
else if (cmd === "snapshot") {
  const { snapshot } = await import("./server.js");
  mkdirSync(dataDir, { recursive: true });
  console.log(`Snapshot saved to ${snapshot(dataDir)}`);
}
else if (cmd === "start") {
  const port = Number(flag("port") ?? process.env.ADA_PORT ?? 4317);
  const host = flag("host") ?? process.env.ADA_HOST ?? "127.0.0.1";
  const token = flag("token") ?? process.env.ADA_TOKEN;
  const app = startServer({ host, port, dataDir, rootDir: root, token });
  if (flag("no-open") === undefined && flag("dev") === undefined && !process.env.CI) {
    app.server.once("listening", async () => {
      const url = `http://localhost:${port}/${token ? `?token=${token}` : ""}`;
      const { spawn } = await import("node:child_process");
      const opener = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
      try {
        spawn(opener[0] as string, opener[1] as string[], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
      } catch {
        /* no browser available */
      }
    });
  }
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => (app.shutdown(), process.exit(0)));
} else {
  help();
  process.exitCode = 1;
}
