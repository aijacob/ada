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
  ada doctor --json    the same, as JSON (for scripts and CI)
  ada ask "<request>"  say something to the running ADA and print her answer
  ada bench            time screen looks and stops on the running ADA (--json, --n 20)
  ada missed           what happened since you last asked (inbox, approvals, finished jobs)
  ada agents           the coding agents ADA can hand jobs to, and their latest jobs (--json)
  ada help [question]  how ADA's features work ("ada help headset buttons")
  ada mcp              let other agents (Claude Code, Cursor...) see and use the screen through ADA
  ada mcp --print-config   ready-made settings for Claude Code, Codex, Cursor and OpenCode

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

if (cmd === "version" || flag("version")) console.log("ada 1.11.0");
else if (cmd === "mcp" && flag("print-config")) {
  const { mcpConfig } = await import("./doctor.js");
  console.log(mcpConfig(fileURLToPath(import.meta.url)));
} else if (cmd === "mcp") {
  // ADA as an MCP server for other agents: stdout is the protocol, so nothing else is printed
  const { serveMcp } = await import("./mcp-server.js");
  serveMcp();
} else if (cmd === "ask") {
  const text = args.filter((a) => !a.startsWith("--")).join(" ").trim();
  if (!text) {
    console.error('Usage: ada ask "what\'s on my screen?"');
    process.exit(2);
  }
  const { ask } = await import("./doctor.js");
  process.exit(await ask(text, flag("scene") ?? "solo"));
} else if (cmd === "bench") {
  const { findAda } = await import("./mcp-server.js");
  const ep = findAda();
  try {
    const r = await fetch(`${ep.url}/api/pilot/bench`, { method: "POST", headers: { "content-type": "application/json", ...(ep.token ? { authorization: `Bearer ${ep.token}` } : {}) }, body: JSON.stringify({ n: Number(flag("n")) || 10 }) });
    const out = await r.json();
    if (flag("json")) console.log(JSON.stringify(out, null, 2));
    else {
      console.log("ADA bench (on the running ADA)\n");
      for (const [k, v] of Object.entries(out)) console.log(`  ${k.padEnd(16)} ${typeof v === "object" ? JSON.stringify(v) : v}`);
    }
  } catch {
    console.error(`Couldn't reach ADA at ${ep.url}. Open the ADA app or run ada start.`);
    process.exit(1);
  }
}
else if (cmd === "missed" || cmd === "agents") {
  const { findAda } = await import("./mcp-server.js");
  const ep = findAda();
  const headers = ep.token ? { authorization: `Bearer ${ep.token}` } : undefined;
  try {
    const r = await fetch(`${ep.url}/api/${cmd}`, { method: cmd === "missed" ? "POST" : "GET", headers: { ...(headers ?? {}), "content-type": "application/json" }, body: cmd === "missed" ? "{}" : undefined });
    const out: any = await r.json();
    if (flag("json")) console.log(JSON.stringify(out, null, 2));
    else if (cmd === "missed") console.log([out.say, ...(out.lines ?? []).map((l: string) => `  - ${l}`)].join("\n"));
    else {
      console.log(out.agents.length ? `Installed: ${out.agents.map((a: any) => `${a.label} (${a.path})`).join(", ")}` : "No coding agents found on PATH.");
      for (const j of out.jobs ?? []) console.log(`  ${j.id}  ${j.label.padEnd(12)} ${j.status.padEnd(8)} ${j.project}\n      ${j.task.slice(0, 100)}`);
    }
  } catch {
    if (cmd === "agents") {
      // ADA isn't running: still list what's installed
      const { detectAgents } = await import("./hands/agents.js");
      const cfg = new ConfigStore(dataDir).get();
      const found = detectAgents(cfg.platform.agents);
      console.log(found.length ? `Installed: ${found.map((a) => `${a.label} (${a.path})`).join(", ")}` : "No coding agents found on PATH.");
    } else {
      console.error(`Couldn't reach ADA at ${ep.url}. Open the ADA app or run ada start.`);
      process.exit(1);
    }
  }
}
else if (cmd === "help" && args[0]) {
  const { findHelp, HELP } = await import("./cortex/help.js");
  const q = args.join(" ");
  const page = findHelp(q);
  console.log(page ? `${page.title}\n\n${page.body}` : `No help page for "${q}". Pages: ${HELP.map((h) => h.title).join(", ")}`);
}
else if (cmd === "help" || flag("help")) help();
else if (cmd === "doctor") {
  const { runDoctor, printDoctor } = await import("./doctor.js");
  const checks = await runDoctor(dataDir, root);
  printDoctor(checks, flag("json") === "true");
  if (flag("json") && !checks.every((c) => c.ok)) process.exitCode = 1;
}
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
