import { EXPRESSIONS, type Expression } from "./sight.js";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { CharacterStore } from "./characters.js";
import { ConfigStore } from "./config.js";
import { Cortex } from "./cortex/index.js";
import { matchCommand } from "./cortex/user-commands.js";
import { getEvents } from "./hands/calendar.js";
import { installedApps } from "./hands/apps.js";
import { listMail } from "./hands/mail.js";
import { launchApp } from "./hands/os.js";
import { MemoryStore } from "./memory/store.js";
import { BrowserBridge } from "./providers/browser.js";
import { usage, UsageLog } from "./providers/usage.js";
import { weatherFor } from "./hands/weather.js";
import type { CortexEvent } from "./types.js";
import { isSlug, log } from "./util/misc.js";
import { synthesize, transcribe } from "./voice/index.js";
import { fixFilenames, namesFor, promptFrom } from "./voice/hints.js";
import { langInfo } from "./voice/i18n.js";
import { Ducker } from "./hands/duck.js";
import { detectAgents } from "./hands/agents.js";
import { HELP, findHelp } from "./cortex/help.js";
import { detectMailServers } from "./hands/mailsetup.js";
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { Archive } from "./platform/archive.js";
import { AuditLog } from "./platform/audit.js";
import { Automation, describeSchedule } from "./platform/automation.js";
import { Inbox } from "./platform/inbox.js";
import { Knowledge } from "./platform/knowledge.js";
import { McpHub } from "./platform/mcp.js";
import { runShell, screenCommand } from "./platform/screen.js";
import { loadSkills, type Skill } from "./platform/skills.js";
import { readText } from "./hands/files.js";
import { ensureLocalBrain, type SetupStatus } from "./hands/localbrain.js";
import { report as healthReport, runChecks, summary as healthSummary, type Check } from "./platform/health.js";
import { psHost, psPing, psRestart, screenContext, beginRun } from "./hands/desktop.js";
import { warmUp } from "./hands/desktop.js";
import { bench, configureDesktop, isStopped, prefetch, recentlyLooked, shotBytes, typeText, type DesktopHooks } from "./hands/desktop.js";

export const VERSION = "1.9.1";

/** Copy the data folder (everything but earlier snapshots) to snapshots/<timestamp>. */
export function snapshot(dataDir: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dest = join(dataDir, "snapshots", stamp);
  mkdirSync(dest, { recursive: true });
  for (const name of readdirSync(dataDir)) if (name !== "snapshots") cpSync(join(dataDir, name), join(dest, name), { recursive: true });
  return dest;
}

export interface ServerOptions {
  host: string;
  port: number;
  dataDir: string;
  rootDir: string; // package root (characters/, scenes/, dist/web)
  token?: string;
  /** The desktop app hands these over: capture the screen, step out of the way before clicking. */
  desktop?: DesktopHooks;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".onnx": "application/octet-stream",
  ".bin": "application/octet-stream",
  ".txt": "text/plain; charset=utf-8",
};

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  // in-window models and Whisper download their weights from Hugging Face; WebLLM's runtime from GitHub
  "connect-src 'self' ws: wss: https://cdn.jsdelivr.net https://storage.googleapis.com https://huggingface.co https://*.huggingface.co https://*.hf.co https://raw.githubusercontent.com",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

const isLoopback = (h: string) => ["127.0.0.1", "localhost", "::1"].includes(h);

/** What other agents may ask ADA to do on the screen. */
const PILOT_TOOLS = new Set(["look_at_screen", "inspect_screen", "take_screenshot", "click", "click_on", "type_text", "press_keys", "scroll", "drag", "point_at", "list_windows", "switch_to_window", "wait", "wait_for_change", "annotate"]);

export function startServer(o: ServerOptions) {
  if (!isLoopback(o.host) && !o.token) {
    o.token = randomBytes(18).toString("base64url");
    log.warn("Listening beyond this machine, so an access token was generated. Open the printed link to sign in.");
  }
  const config = new ConfigStore(o.dataDir);
  // token usage per brain and day, for the meter in ADA's window
  usage.log = new UsageLog(o.dataDir);
  usage.log.limit = Math.max(0, Number(config.get().brain.dailyTokenLimit) || 0);
  configureDesktop({ shotDir: join(o.dataDir, "shots"), hooks: o.desktop ?? {} });
  // the desktop app keeps one PowerShell warm, so actions on Windows are quick from the start
  if (o.desktop) warmUp();
  const characters = new CharacterStore(join(o.rootDir, "characters"), o.dataDir, join(o.rootDir, "scenes"));
  const memory = new MemoryStore(o.dataDir);
  const bridge = new BrowserBridge();
  const cortex = new Cortex(config, characters, memory, bridge, o.dataDir);
  // music ducking: lowered while ADA listens or speaks, restored after (and after a crash)
  const ducker = new Ducker(o.dataDir);
  void ducker.restoreSaved().catch(() => 0);
  const ducking = new Set<string>();
  let duckTimer: ReturnType<typeof setTimeout> | null = null;
  const setDuck = (who: string, on: boolean) => {
    const v = config.get().voice;
    if (on && v.duck.enabled && config.get().hands.enabled) ducking.add(who);
    else ducking.delete(who);
    if (duckTimer) clearTimeout(duckTimer);
    if (ducking.size) void ducker.duck(v.duck.level).catch(() => {});
    // a short grace so back-to-back sentences don't pump the music up and down
    else duckTimer = setTimeout(() => void ducker.restore().catch(() => {}), 700);
  };
  const sttHints = () => {
    const c = config.get();
    if (!c.voice.filenameHints || !c.hands.enabled) return [];
    return namesFor([...c.platform.agents.projectRoots, ...c.hands.folders]);
  };
  const webDir = join(o.rootDir, "dist", "web");
  const sockets = new Map<WebSocket, { sceneId: string }>();
  const started = Date.now();

  // ---- the agent platform ----
  const audit = new AuditLog(o.dataDir);
  const archive = new Archive(o.dataDir);
  const knowledge = new Knowledge(o.dataDir, (t) => memory.embedTexts(t));
  const inbox = new Inbox(o.dataDir, (unread) => broadcastAll({ type: "inbox", unread }));
  const mcp = new McpHub();
  let skills: Skill[] = loadSkills(o.rootDir, o.dataDir);
  const automation = new Automation(
    o.dataDir,
    {
      prompt: (id, text, label) => cortex.runHeadless(id, text, label),
      workflow: (id, steps, label) => cortex.runWorkflow(id, steps, label),
      deliver: (x) => {
        if (x.inbox) inbox.add({ source: x.source, title: x.title, body: x.body, characterId: x.characterId });
        broadcastAll({ type: "notice", characterId: x.characterId, title: x.title, text: x.body, speak: x.speak });
      },
      audit: (name, args, result, ok) => audit.record({ kind: "automation", actor: "scheduler", name, args, result, ok }),
    },
    () => config.get().platform.automation,
  );
  cortex.attach({ audit, archive, knowledge, inbox, mcp, skills: () => skills, automation, broadcastAll: (e) => broadcastAll(e) });
  const syncPlatform = () => {
    void mcp.sync(config.get().platform.mcp).catch((e) => log.warn("mcp:", e.message));
    void knowledge.reindex(memory.embedderId).catch(() => 0);
    if (config.get().platform.automation) automation.start();
  };
  syncPlatform();

  /** The request target is whatever the client typed. Anything that isn't a plain path is refused, never thrown. */
  const parseTarget = (req: IncomingMessage): URL | null => {
    if (!/^\/(?!\/)/.test(req.url ?? "")) return null;
    try {
      return new URL(req.url as string, "http://localhost");
    } catch {
      return null;
    }
  };
  const decoded = (s: string): string => {
    try {
      return decodeURIComponent(s);
    } catch {
      return "";
    }
  };

  const tokenOk = (req: IncomingMessage): boolean => {
    if (!o.token) return true;
    const want = Buffer.from(o.token);
    const url = parseTarget(req);
    if (!url) return false;
    const cookie = /(?:^|;\s*)ada_token=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    for (const got of [bearer, cookie, url.searchParams.get("token")]) {
      if (!got) continue;
      const g = Buffer.from(decoded(got));
      if (g.length === want.length && timingSafeEqual(g, want)) return true;
    }
    return false;
  };

  /**
   * Without a token, only this computer may talk to ADA, and by its own name. A website can point its
   * domain at 127.0.0.1 (DNS rebinding); its pages then count as same-origin, and the Host header is
   * the one thing that still gives them away.
   */
  const LOCAL_NAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const hostOk = (req: IncomingMessage): boolean => {
    if (o.token) return true;
    const name = String(req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "");
    return LOCAL_NAMES.has(name) || name === o.host.toLowerCase();
  };

  /** Reject cross-site requests: browsers always send Origin on these. */
  const originOk = (req: IncomingMessage): boolean => {
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      return new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  };

  const broadcast = (sceneId: string) => (e: CortexEvent) => {
    const msg = JSON.stringify(e);
    for (const [ws, meta] of sockets) if (meta.sceneId === sceneId && ws.readyState === 1) ws.send(msg);
  };

  const broadcastAll = (e: unknown) => {
    const msg = JSON.stringify(e);
    for (const ws of sockets.keys()) if (ws.readyState === 1) ws.send(msg);
  };
  // open windows hear about new token usage (at most twice a second)
  let usageTimer: NodeJS.Timeout | null = null;
  usage.log.onChange(() => {
    usageTimer ??= setTimeout(() => {
      usageTimer = null;
      usage.log.limit = Math.max(0, Number(config.get().brain.dailyTokenLimit) || 0);
      broadcastAll({ type: "usage", usage: usage.log.summary() });
    }, 500);
  });

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };

  const readBody = (req: IncomingMessage, limit: number): Promise<Buffer> =>
    new Promise((ok, fail) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > limit) {
          fail(new Error("payload too large"));
          req.destroy();
        } else chunks.push(c);
      });
      req.on("end", () => ok(Buffer.concat(chunks)));
      req.on("error", fail);
    });

  const json = async (req: IncomingMessage): Promise<any> => {
    if (!/application\/json/.test(req.headers["content-type"] ?? "")) throw Object.assign(new Error("expected JSON"), { status: 415 });
    const buf = await readBody(req, 2_000_000);
    try {
      return JSON.parse(buf.toString("utf8") || "{}");
    } catch {
      throw Object.assign(new Error("invalid JSON"), { status: 400 });
    }
  };

  const state = async () => (await cortex.brain().preflight(), {
    characters: characters.all().map((c) => ({ ...c, bundled: characters.isBundled(c.id) })),
    scenes: characters.scenes,
    config: config.redacted(),
    brain: cortex.brain().label,
    browserModel: bridge.status(),
    platform: process.platform,
    memoryCount: memory.items.length,
    unread: inbox.unread(),
  });

  async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
    const method = req.method ?? "GET";
    const parts = url.pathname.split("/").filter(Boolean).slice(1); // drop "api"
    const [area, id] = parts;

    if (area === "health") return send(res, 200, { ok: true, version: VERSION });

    // troubleshoot: run the checks, fix one thing or everything, a report, a diagnosis
    if (area === "troubleshoot") {
      if (!id && method === "GET") return send(res, 200, { checks: await runChecks(healthDeps()) });
      if (id === "fix" && method === "POST") {
        const b = await json(req);
        const r = repairs[String(b?.id ?? "")];
        if (!r) return send(res, 404, { error: "unknown repair" });
        await r.run();
        return send(res, 200, { done: r.label, checks: await runChecks(healthDeps()) });
      }
      if (id === "fixall" && method === "POST") return send(res, 200, await healAll());
      if (id === "report" && method === "GET") {
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
        return res.end(healthReport(await runChecks(healthDeps()), { version: VERSION, platform: `${process.platform} ${process.arch}`, logFile: process.env.ADA_LOG_FILE }));
      }
      if (id === "diagnose" && method === "POST") {
        const text = healthReport(await runChecks(healthDeps()), { version: VERSION, platform: `${process.platform} ${process.arch}`, logFile: process.env.ADA_LOG_FILE });
        const answer = await cortex
          .brain()
          .complete(
            [
              { role: "system", content: "You are ADA's repair assistant. ADA is a desktop assistant app (Electron, a local Ollama brain, built-in speech, PowerShell for screen and keyboard on Windows). Read the health report and recent log lines. Say what is most likely wrong, in plain words, and give the user up to five concrete steps to fix it, most likely first. Mention ADA's own buttons (Troubleshoot › Fix everything, Settings › Brains, Settings › Hands, Run setup again) where they help. No preamble." },
              { role: "user", content: text.slice(0, 12000) },
            ],
            { maxTokens: 700, temperature: 0.2 },
          )
          .catch(() => "");
        return send(res, 200, { answer: answer || "No brain could look at it right now. Use Fix everything, or send the report.", report: text });
      }
    }

    // the local brain's setup: where it is, and try again
    if (area === "setup" && method === "GET") return send(res, 200, setupStatus);
    if (area === "setup" && id === "retry" && method === "POST") {
      void setUpLocalBrain(true);
      return send(res, 200, { ok: true });
    }

    // "what did I miss": GET peeks, POST also marks it heard
    if (area === "missed" && (method === "GET" || method === "POST")) return send(res, 200, cortex.missed(method === "GET"));

    if (area === "agents" && method === "GET") {
      const found = detectAgents(config.get().platform.agents).map((a) => ({ id: a.id, label: a.label, path: a.path }));
      const jobs = cortex.agentJobs.jobs.map((j) => ({ id: j.id, agent: j.agent, label: j.label, project: j.project, task: j.task, status: j.status, started: j.started, ended: j.ended, file: j.file }));
      return send(res, 200, { agents: found, jobs });
    }

    // email setup from just the address: which servers, and where to make the app password
    if (area === "mail" && id === "detect" && method === "POST") {
      const b = await json(req);
      const found = await detectMailServers(String(b?.address ?? "").slice(0, 200));
      return send(res, 200, { found });
    }

    if (area === "help" && method === "GET") {
      const q = url.searchParams.get("q") ?? "";
      const page = q ? findHelp(q) : null;
      return send(res, 200, q ? { page } : { pages: HELP.map((h) => ({ id: h.id, title: h.title })) });
    }

    // screenshots ADA took, shown in the window
    if (area === "shot" && method === "GET") {
      const shot = id ? shotBytes(id) : null;
      if (!shot) return send(res, 404, { error: "not found" });
      res.writeHead(200, { "content-type": shot.mime, "cache-control": "private, no-store" });
      return res.end(shot.buf);
    }

    // the screen pilot: modes, and a stop button for everything ADA is doing
    if (area === "pilot") {
      if (method === "GET" && !id) return send(res, 200, { pilot: config.get().hands.pilot, stopped: isStopped() });
      if (method === "PUT" && !id) {
        const body = await json(req);
        config.update({ hands: { ...config.get().hands, pilot: { ...config.get().hands.pilot, ...(body ?? {}) } } } as any);
        return send(res, 200, { pilot: config.get().hands.pilot });
      }
      // the user started talking: take the first look at the screen now, so it's ready
      if (method === "POST" && id === "prefetch") {
        const cfg = config.get();
        const go = cfg.hands.enabled && (recentlyLooked() || cfg.hands.pilot.live) && prefetch();
        return send(res, 200, { warming: !!go });
      }
      // how fast this computer captures the screen (ada bench)
      if (method === "POST" && id === "bench") {
        const body = await json(req);
        return send(res, 200, await bench(Math.max(3, Math.min(30, Number(body.n) || 10))));
      }
      if (method === "POST" && id === "stop") {
        cortex.stopAll("Stopped.");
        return send(res, 200, { ok: true });
      }
      // other agents (through `ada mcp`) use ADA's hands, with ADA's permissions and approvals
      if (method === "POST" && id === "act") {
        const body = await json(req);
        const tool = String(body.tool ?? "");
        if (!PILOT_TOOLS.has(tool)) return send(res, 400, { error: `not a screen tool: ${tool}` });
        const out = await cortex.externalTool(tool, (body.args ?? {}) as Record<string, unknown>, broadcastAll as any);
        return send(res, 200, out);
      }
    }

    // dictation: what the user says is typed into the app in front
    if (area === "dictate" && method === "POST") {
      const body = await json(req);
      const text = String(body.text ?? "").slice(0, 4000);
      if (!config.get().hands.enabled) return send(res, 403, { error: "access to the computer is switched off" });
      if (!text.trim() && !body.enter) return send(res, 400, { error: "nothing to type" });
      try {
        await typeText(text, body.enter === true);
        return send(res, 200, { ok: true });
      } catch (e) {
        return send(res, 500, { error: (e as Error).message });
      }
    }

    /* ---- console: one view of everything that is running ---- */
    if (area === "console" && method === "GET") {
      const cfg = config.get();
      await cortex.brain().preflight();
      return send(res, 200, {
        version: VERSION,
        uptime: Math.round((Date.now() - started) / 1000),
        platform: process.platform,
        brain: cortex.brain().label,
        brains: cfg.brains.map((b) => ({ id: b.id, label: b.label, enabled: b.enabled, usable: ConfigStore.usable(b) })),
        memory: memory.items.length,
        knowledge: knowledge.count,
        inbox: { unread: inbox.unread(), total: inbox.items.length },
        automation: { ...automation.status(), enabled: cfg.platform.automation },
        mcp: mcp.status(),
        skills: skills.map((k) => ({ name: k.name, description: k.description, origin: k.origin })),
        shell: { enabled: cfg.platform.shell.enabled, folder: cfg.platform.shell.folder },
        sessions: archive.sessions().slice(0, 20),
        windows: sockets.size,
      });
    }

    if (area === "weather" && method === "GET") {
      const city = config.get().home.city;
      if (!city) return send(res, 200, { city: "" });
      try {
        return send(res, 200, { city, weather: await weatherFor(city) });
      } catch (e) {
        return send(res, 200, { city, error: (e as Error).message });
      }
    }

    if (area === "usage" && method === "GET") {
      usage.log.limit = Math.max(0, Number(config.get().brain.dailyTokenLimit) || 0);
      return send(res, 200, usage.log.summary());
    }

    if (area === "audit" && method === "GET")
      return send(res, 200, audit.list({ limit: Math.min(500, Number(url.searchParams.get("limit")) || 200), q: url.searchParams.get("q") || undefined, kind: url.searchParams.get("kind") || undefined }));

    if (area === "transcripts" && method === "GET") {
      if (id === "search") return send(res, 200, archive.search(String(url.searchParams.get("q") ?? ""), 40));
      if (id && isSlug(id)) return send(res, 200, archive.read(id, Math.min(2000, Number(url.searchParams.get("limit")) || 300)));
      return send(res, 200, archive.sessions());
    }

    if (area === "inbox") {
      if (method === "GET") return send(res, 200, { unread: inbox.unread(), items: inbox.items });
      if (id === "done" && method === "DELETE") return send(res, 200, { removed: inbox.clearDone() });
      if (id && method === "PATCH") {
        const it = inbox.update(id, await json(req));
        return it ? send(res, 200, it) : send(res, 404, { error: "not found" });
      }
      if (id && method === "DELETE") return send(res, inbox.remove(id) ? 200 : 404, { ok: true });
      if (id === "refresh" && method === "POST") {
        // pull in what needs attention from mail and the calendar
        const cfg = config.get();
        let added = 0;
        const have = new Set(inbox.items.map((i) => i.title));
        const acc = cfg.hands.mail[0];
        if (acc) {
          try {
            for (const m of (await listMail(acc, { unreadOnly: true, limit: 8 })) as any[]) {
              const title = `Unread: ${m.subject ?? "(no subject)"} · ${m.from ?? ""}`.slice(0, 160);
              if (!have.has(title)) (inbox.add({ source: "mail", title, body: String(m.preview ?? m.snippet ?? "") }), added++);
            }
          } catch (e) {
            log.warn("inbox mail:", (e as Error).message);
          }
        }
        if (cfg.hands.calendars.length) {
          try {
            const r = await getEvents(cfg.hands.calendars, "today");
            for (const ev of r.events as any[]) {
              const title = `Today: ${ev.title ?? ev.summary ?? "event"} at ${new Date(ev.start).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
              if (!have.has(title)) (inbox.add({ source: "calendar", title, body: String(ev.location ?? "") }), added++);
            }
          } catch (e) {
            log.warn("inbox calendar:", (e as Error).message);
          }
        }
        return send(res, 200, { added, unread: inbox.unread() });
      }
    }

    if (area === "knowledge") {
      if (method === "GET" && !id) return send(res, 200, knowledge.list());
      if (id === "search" && method === "POST") {
        const b = await json(req);
        return send(res, 200, await knowledge.search(String(b.query ?? ""), 8, 0.05));
      }
      if (method === "POST" && !id) {
        const b = await json(req);
        if (typeof b.path === "string" && b.path) {
          // a file from one of the allowed folders
          let text: string;
          try {
            text = await readText(b.path, config.get().hands.folders, 2_000_000);
          } catch (e) {
            return send(res, 400, { error: (e as Error).message });
          }
          return send(res, 200, await knowledge.add({ title: String(b.title || b.path.split(/[\\/]/).pop()), text, source: b.path, kind: b.path.split(".").pop() }));
        }
        return send(res, 200, await knowledge.add({ title: String(b.title ?? ""), text: String(b.text ?? ""), source: String(b.source ?? "pasted"), kind: String(b.kind ?? "") }));
      }
      if (method === "DELETE" && id) return send(res, knowledge.remove(id) ? 200 : 404, { ok: true });
    }

    if (area === "automation") {
      const sub = parts[2];
      if (method === "GET" && !id)
        return send(res, 200, { status: automation.status(), tasks: automation.tasks.map((t) => ({ ...t, when: describeSchedule(t.schedule) })), loops: automation.loops });
      if (id === "tasks") {
        if (method === "POST" && !sub) {
          const t = automation.saveTask(await json(req));
          if (t) audit.record({ kind: "automation", actor: "user", name: "save task", args: { name: t.name, when: describeSchedule(t.schedule) }, ok: true });
          return t ? send(res, 200, t) : send(res, 400, { error: "a task needs a valid schedule and something to do" });
        }
        if (method === "DELETE" && sub) return send(res, automation.removeTask(sub) ? 200 : 404, { ok: true });
        if (method === "POST" && sub && parts[3] === "run") return send(res, 200, { result: await automation.runTaskNow(sub) });
      }
      if (id === "loops") {
        if (method === "POST" && !sub) {
          const b = await json(req);
          const goal = String(b.goal ?? "").trim();
          if (goal.length < 8) return send(res, 400, { error: "describe the goal" });
          return send(res, 200, automation.startLoop({ goal, characterId: String(b.characterId ?? "ada"), everyMinutes: Number(b.everyMinutes), maxRuns: Number(b.maxRuns) }));
        }
        if (method === "PATCH" && sub) {
          const l = automation.setLoop(sub, (await json(req)).status);
          return l ? send(res, 200, l) : send(res, 400, { error: "unknown loop or status" });
        }
        if (method === "DELETE" && sub) return send(res, automation.removeLoop(sub) ? 200 : 404, { ok: true });
      }
    }

    if (area === "skills") {
      if (method === "GET") return send(res, 200, skills.map((k) => ({ name: k.name, description: k.description, origin: k.origin, body: k.body })));
      if (method === "POST" && id === "reload") return send(res, 200, (skills = loadSkills(o.rootDir, o.dataDir)).map((k) => k.name));
    }

    if (area === "mcp") {
      if (method === "GET") return send(res, 200, mcp.status());
      if (method === "POST" && id === "restart") {
        mcp.stopAll();
        await mcp.sync(config.get().platform.mcp);
        return send(res, 200, mcp.status());
      }
    }

    if (area === "terminal" && method === "POST") {
      const cfg = config.get().platform.shell;
      if (!cfg.enabled) return send(res, 403, { error: "The terminal is switched off. Turn it on in Settings, Platform." });
      const cmd = String((await json(req)).command ?? "");
      const v = screenCommand(cmd);
      if (!v.ok) {
        audit.record({ kind: "terminal", actor: "user", name: "screen", args: { command: cmd }, result: v.reason, ok: false });
        return send(res, 200, { ok: false, out: `Refused: ${v.reason}.` });
      }
      if (!existsSync(cfg.folder)) return send(res, 400, { error: `${cfg.folder} does not exist` });
      const r = await runShell(cmd, cfg.folder, cfg.timeoutSeconds * 1000);
      audit.record({ kind: "terminal", actor: "user", name: "run", args: { command: cmd }, result: r.out, ok: r.code === 0 });
      return send(res, 200, { ok: r.code === 0, code: r.code, out: r.out, timedOut: r.timedOut });
    }

    if (area === "snapshot" && method === "POST") {
      memory.flush();
      inbox.flush();
      knowledge.flush();
      automation.flush();
      const dest = snapshot(o.dataDir);
      audit.record({ kind: "system", actor: "user", name: "snapshot", result: dest, ok: true });
      return send(res, 200, { path: dest });
    }
    if (area === "state" && method === "GET") return send(res, 200, await state());

    if (area === "characters") {
      if (method === "GET") return send(res, 200, characters.all());
      if (method === "POST" || method === "PUT") {
        const body = await json(req);
        if (id && body.id && body.id !== id) return send(res, 400, { error: "id mismatch" });
        const saved = characters.save({ ...body, id: id ?? body.id });
        cortex.refresh();
        return send(res, 200, saved);
      }
      if (method === "DELETE" && id) {
        const r = characters.remove(id);
        for (const sc of characters.scenes.filter((s) => s.characters.includes(id) && !characters.get(id))) characters.removeScene(sc.id);
        return send(res, r === "missing" ? 404 : 200, { result: r, state: await state() });
      }
    }

    if (area === "scenes") {
      if (method === "POST") {
        const s = characters.saveScene(await json(req));
        return s ? send(res, 200, s) : send(res, 400, { error: "a scene needs at least one known character" });
      }
      if (method === "DELETE" && id) return send(res, 200, { removed: characters.removeScene(id) });
    }

    if (area === "session" && id && isSlug(id)) {
      if (method === "GET") return send(res, 200, cortex.session(id));
      if (method === "DELETE") {
        cortex.clearSession(id);
        return send(res, 200, { ok: true });
      }
    }

    if (area === "memory") {
      if (id === "export" && method === "GET") {
        res.writeHead(200, { "content-type": "application/json", "content-disposition": 'attachment; filename="ada-memory.json"' });
        return res.end(JSON.stringify(memory.export(), null, 2));
      }
      if (id === "import" && method === "POST") return send(res, 200, { imported: await memory.import(await json(req)) });
      if (id === "search" && method === "POST") {
        const b = await json(req);
        const scopes = Array.isArray(b.scopes) ? b.scopes.filter((s: unknown) => typeof s === "string") : ["shared"];
        const found = await memory.recall(String(b.query ?? ""), { scopes, k: 10, touch: false });
        return send(res, 200, found.map(({ embedding, ...m }) => m));
      }
      if (!id && method === "GET") {
        const items = memory
          .list({ scope: url.searchParams.get("scope") || undefined, q: url.searchParams.get("q") || undefined, kind: url.searchParams.get("kind") || undefined })
          .map(({ embedding, ...m }) => m);
        return send(res, 200, items);
      }
      if (!id && method === "POST") {
        const b = await json(req);
        if (typeof b.text !== "string" || !b.text.trim()) return send(res, 400, { error: "text required" });
        const scope = typeof b.scope === "string" && /^(shared|character:[a-z0-9-]+)$/.test(b.scope) ? b.scope : "shared";
        const { item } = await memory.add({ text: b.text, scope, kind: b.kind === "pinned" ? "pinned" : "fact", importance: Number(b.importance) || 6, source: "user" });
        const { embedding, ...m } = item;
        return send(res, 200, m);
      }
      if (!id && method === "DELETE") return send(res, 200, { removed: memory.clear(url.searchParams.get("scope") || undefined) });
      if (id && method === "PATCH") {
        const m = await memory.update(id, await json(req));
        if (!m) return send(res, 404, { error: "not found" });
        const { embedding, ...rest } = m;
        return send(res, 200, rest);
      }
      if (id && method === "DELETE") return send(res, memory.remove(id) ? 200 : 404, { ok: true });
    }

    if (area === "config") {
      if (method === "GET") return send(res, 200, config.redacted());
      if (method === "PUT") {
        config.update(await json(req));
        cortex.refresh();
        syncPlatform();
        if (!config.get().platform.automation) automation.stop();
        return send(res, 200, { config: config.redacted(), brain: cortex.brain().label });
      }
    }

    if (area === "brains" && id === "test" && method === "POST") {
      const b = await json(req);
      const spec = config.get().brains.find((x) => x.id === b.id);
      if (!spec) return send(res, 404, { error: "unknown brain" });
      if (spec.kind === "offline") return send(res, 200, { ok: true, detail: "always available" });
      if (spec.kind === "browser") return send(res, 200, { ok: bridge.status().loaded, detail: bridge.status().loaded ? `loaded: ${bridge.status().model}` : "not loaded in any window" });
      const started = Date.now();
      try {
        const url = spec.kind === "anthropic" ? "https://api.anthropic.com/v1/models" : spec.baseUrl.replace(/\/+$/, "") + "/models";
        const headers: Record<string, string> = spec.kind === "anthropic" ? { "x-api-key": spec.apiKey, "anthropic-version": "2023-06-01" } : spec.apiKey ? { authorization: `Bearer ${spec.apiKey}` } : {};
        const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
        const j: any = await r.json().catch(() => ({}));
        const models = (j.data ?? j.models ?? []).map((m: any) => m.id ?? m.name).filter(Boolean).slice(0, 50);
        return send(res, 200, { ok: r.ok, detail: r.ok ? `answered in ${Date.now() - started} ms` : `HTTP ${r.status}`, models });
      } catch (e) {
        return send(res, 200, { ok: false, detail: (e as Error).message });
      }
    }

    if (area === "hands" && id === "apps" && method === "GET") {
      return send(res, 200, { platform: process.platform, apps: await installedApps(url.searchParams.get("refresh") === "1") });
    }

    if (area === "hands" && id === "launch" && method === "POST") {
      const b = await json(req);
      const apps = config.get().hands.apps;
      const cmd = typeof b.command === "string" ? b.command : apps[String(b.name ?? "").toLowerCase()];
      if (!cmd) return send(res, 404, { error: "unknown app" });
      // Only launch things that are in the allowlist or the discovered app list.
      const known = Object.values(apps).includes(cmd) || (await installedApps()).some((a) => a.command === cmd);
      if (!known) return send(res, 403, { error: "not an installed or allowed app" });
      try {
        await launchApp(cmd);
        return send(res, 200, { ok: true });
      } catch (e) {
        return send(res, 200, { ok: false, detail: (e as Error).message });
      }
    }

    if (area === "commands" && id === "test" && method === "POST") {
      const b = await json(req);
      const m = matchCommand(String(b.text ?? ""), config.get().commands);
      return send(res, 200, m ? { matched: true, id: m.command.id, phrase: m.phrase, slots: m.slots } : { matched: false });
    }

    if (area === "hands" && id === "test" && method === "POST") {
      const b = await json(req);
      const cfg = config.get();
      try {
        if (b.kind === "calendar") {
          const r = await getEvents(cfg.hands.calendars, "week");
          return send(res, 200, { ok: !r.errors.length, detail: r.errors.length ? r.errors.join("; ") : `${r.events.length} events in the next 7 days` });
        }
        if (b.kind === "mail") {
          const acc = cfg.hands.mail.find((m) => m.id === b.id) ?? cfg.hands.mail[0];
          if (!acc) return send(res, 200, { ok: false, detail: "no account" });
          const r = await listMail(acc, { unreadOnly: true, limit: 3 });
          return send(res, 200, { ok: true, detail: `connected · ${r.length ? `${r.length}+ unread` : "no unread mail"}` });
        }
      } catch (e) {
        return send(res, 200, { ok: false, detail: (e as Error).message });
      }
      return send(res, 400, { error: "unknown test" });
    }

    if (area === "tts" && method === "POST") {
      const b = await json(req);
      const c = characters.get(String(b.characterId));
      if (!c) return send(res, 404, { error: "unknown character" });
      const { audio, type } = await synthesize(config.get(), c, String(b.text ?? ""));
      res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
      return res.end(Buffer.from(audio));
    }

    if (area === "stt" && method === "POST") {
      const mime = String(req.headers["content-type"] ?? "audio/webm");
      if (!mime.startsWith("audio/")) return send(res, 415, { error: "expected audio" });
      const c = config.get();
      const names = sttHints();
      const raw = await transcribe(c, await readBody(req, 15_000_000), mime, { hints: promptFrom(names), language: langInfo(c.voice.language).whisper });
      return send(res, 200, { text: fixFilenames(raw, names) });
    }

    return send(res, 404, { error: "not found" });
  }

  function serveStatic(req: IncomingMessage, res: ServerResponse, url: URL) {
    let p = decodeURIComponent(url.pathname);
    if (p === "/") p = "/index.html";
    const file = normalize(join(webDir, p));
    const safe = file.startsWith(resolve(webDir) + sep);
    const exists = safe && existsSync(file) && statSync(file).isFile();
    // models and the model runtime are real files or nothing: never the app page in their place
    if (!exists && /^\/(models|ort|vision)\//.test(p)) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("not shipped with this build");
    }
    const target = exists ? file : join(webDir, "index.html");
    if (!existsSync(target)) {
      res.writeHead(503, { "content-type": "text/plain" });
      return res.end("The web app is not built yet. Run: npm run build");
    }
    const ext = extname(target);
    const size = statSync(target).size;
    res.writeHead(200, {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "content-length": size,
      "cache-control": target.includes(`${join("web", "assets")}`) || /^\/(models|ort|vision)\//.test(p) ? "public, max-age=31536000, immutable" : "no-cache",
      // cross-origin isolation lets the speech models use several CPU threads
      "cross-origin-opener-policy": "same-origin",
      "cross-origin-embedder-policy": "credentialless",
      "cross-origin-resource-policy": "same-origin",
    });
    if (req.method === "HEAD") return res.end();
    // big files (the speech models) stream instead of loading whole into memory
    if (size > 2_000_000) return void createReadStream(target).pipe(res);
    res.end(readFileSync(target));
  }


  const server = createServer(async (req, res) => {
    res.setHeader("content-security-policy", CSP);
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("permissions-policy", "camera=(self), microphone=(self), geolocation=()");
    res.setHeader("cross-origin-opener-policy", "same-origin");
    const url = parseTarget(req);
    if (!url) return send(res, 400, { error: "bad request" });
    if (!hostOk(req)) return send(res, 421, { error: "Open ADA at http://localhost, or start it with --token to use another name." });
    try {
      if (o.token && url.searchParams.get("token") && tokenOk(req)) {
        res.writeHead(302, {
          "set-cookie": `ada_token=${encodeURIComponent(o.token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`,
          location: "/",
        });
        return res.end();
      }
      if (url.pathname.startsWith("/api/")) {
        if (!tokenOk(req)) return send(res, 401, { error: "access token required" });
        if (req.method !== "GET" && !originOk(req)) return send(res, 403, { error: "cross-site request blocked" });
        return await api(req, res, url);
      }
      if (!tokenOk(req)) {
        res.writeHead(401, { "content-type": "text/plain; charset=utf-8" });
        return res.end("ADA is locked. Open the link with ?token=… printed in the terminal.");
      }
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "method not allowed" });
      return serveStatic(req, res, url);
    } catch (err) {
      const e = err as Error & { status?: number };
      log.warn(`${req.method} ${url.pathname}: ${e.message}`);
      if (!res.headersSent) send(res, e.status ?? 500, { error: e.message });
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  server.on("upgrade", (req, socket, head) => {
    if (parseTarget(req)?.pathname !== "/ws" || !hostOk(req) || !tokenOk(req) || !originOk(req)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  wss.on("connection", (ws: WebSocket) => {
    const meta = { sceneId: characters.scenes[0]?.id ?? "solo" };
    sockets.set(ws, meta);
    // a window that opens mid-setup sees where it is
    if (setupStatus.state !== "idle" && setupStatus.state !== "off") ws.send(JSON.stringify({ type: "setup", ...setupStatus }));
    ws.on("message", (raw) => {
      let m: any;
      try {
        m = JSON.parse(String(raw));
      } catch {
        return;
      }
      // no field here may be an object: turning a crafted one into text throws, and would end the server
      if (!m || typeof m !== "object" || (m.who !== undefined && typeof m.who !== "string")) return;
      if (typeof m?.sceneId === "string" && isSlug(m.sceneId)) meta.sceneId = m.sceneId;
      const emit = broadcast(meta.sceneId);
      switch (m?.type) {
        case "join":
          break;
        case "say":
          // one word about their face, only when they chose to share it (Camera › Tell her brain)
          cortex.onFace = EXPRESSIONS.includes(m.seen as Expression) && m.seen !== "neutral" ? (m.seen as Expression) : undefined;
          if (typeof m.text === "string") void cortex.handle(meta.sceneId, m.text, emit, typeof m.target === "string" ? m.target : undefined);
          break;
        case "greet":
          if (typeof m.characterId === "string") void cortex.greet(meta.sceneId, m.characterId, emit);
          break;
        case "interrupt":
          cortex.interrupt(meta.sceneId);
          break;
        case "stop-all":
          cortex.stopAll("Stopped.");
          break;
        case "approve":
          // the card's buttons are a click; anything else is weighed against the approval's level
          if (typeof m.id === "string") {
            if (m.source === "button" || m.source === "voice") cortex.answerApproval(m.id, { kind: m.ok === true ? "yes" : "no" }, m.source);
            else cortex.resolveApproval(m.id, m.ok === true, m.always === true);
          }
          break;
        case "remote":
          // a headset or media-key gesture that ADA's window passed on
          if (m.action === "allow" || m.action === "deny") cortex.remoteAnswer(meta.sceneId, m.action === "allow", emit);
          break;
        case "duck":
          setDuck(String(m.who ?? "window").slice(0, 20), m.on === true);
          break;
        case "webllm":
          bridge.register(ws, typeof m.model === "string" ? m.model.slice(0, 120) : null);
          broadcastAll({ type: "browser-model", ...bridge.status() });
          break;
        case "gen-delta":
        case "gen-done":
        case "gen-error":
          bridge.handle(m);
          break;
      }
    });
    ws.on("close", () => {
      sockets.delete(ws);
      bridge.drop(ws);
    });
  });

  /* ---------------- the local brain sets itself up (desktop app) ---------------- */
  let setupStatus: SetupStatus = { state: "idle", text: "" };
  async function setUpLocalBrain(force = false) {
    const c = config.get();
    const spec = c.brains.find((b) => b.id === "ollama");
    if (!spec || !spec.enabled || (!force && !c.brain.autoSetup) || process.env.ADA_SMOKE) return;
    // the Microsoft Store edition downloads Ollama only once the setup's Brain step has said so
    if (!force && process.env.ADA_STORE === "1" && !c.setupDone) return;
    const st = await ensureLocalBrain({
      baseUrl: spec.baseUrl,
      model: spec.model,
      install: true,
      onStatus: (x) => {
        setupStatus = x;
        broadcastAll({ type: "setup", ...x });
      },
    });
    if (st.state !== "ready") return;
    if (st.model && st.model !== spec.model) {
      // use the model that was set up (masked keys mean "unchanged", so no key is written to disk)
      const brains = ((config.redacted() as any).brains as any[]).map((b) => (b.id === "ollama" ? { ...b, model: st.model } : b));
      config.update({ brains });
    }
    // forget that the local brain was unreachable a moment ago
    cortex.refresh();
    broadcastAll({ type: "brain-ready", model: st.model });
  }
  if (o.desktop) setTimeout(() => void setUpLocalBrain().catch((e) => log.warn("local brain setup failed", e.message)), 2500);

  /* ---------------- troubleshoot: checks, repairs, and healing by itself ---------------- */
  const healthDeps = () => ({
    brains: () => config.get().brains.map((b) => ({ id: b.id, kind: b.kind, label: b.label, enabled: b.enabled, baseUrl: b.baseUrl, model: b.model, usable: ConfigStore.usable(b) })),
    brainNow: () => ({ label: cortex.brain().label, offline: cortex.brain().offline }),
    webDir,
    desktop: !!o.desktop,
    ps: process.platform === "win32" && o.desktop ? { alive: psHost.alive, broken: psHost.broken, started: psHost.started, served: psHost.served, ping: psPing } : undefined,
    screen: o.desktop && config.get().hands.enabled ? async () => { const t = performance.now(); await screenContext(0); return Math.round(performance.now() - t); } : undefined,
    mailAccounts: () => config.get().hands.mail.length,
    setup: () => setupStatus,
    logFile: process.env.ADA_LOG_FILE,
  });
  const repairs: Record<string, { label: string; run: () => Promise<void> }> = {
    "ps-restart": { label: "restarted the screen helper", run: async () => psRestart() },
    "brain-restart": { label: "restarted the brain", run: async () => { cortex.refresh(); await setUpLocalBrain(true).catch(() => {}); cortex.refresh(); } },
    "brain-setup": { label: "set up the local brain", run: async () => { await setUpLocalBrain(true).catch(() => {}); } },
    unstick: { label: "cleared a stuck task", run: async () => { cortex.stopAll("Reset."); beginRun(); } },
  };
  /** Check, fix everything fixable, check again. */
  async function healAll(): Promise<{ checks: Check[]; fixed: string[]; say: string }> {
    let checks = await runChecks(healthDeps());
    const fixed: string[] = [];
    const todo = [...new Set(checks.filter((c) => c.state === "fail" && c.fix).map((c) => c.fix!.id))];
    for (const id of todo) {
      const r = repairs[id];
      if (!r) continue;
      try {
        await r.run();
        fixed.push(r.label);
      } catch (e) {
        log.warn(`repair ${id} failed: ${(e as Error).message}`);
      }
    }
    if (fixed.length) checks = await runChecks(healthDeps());
    return { checks, fixed, say: healthSummary(checks, fixed) };
  }
  cortex.troubleshoot = async () => (await healAll()).say;
  // every few minutes, quietly: if the brain or the screen helper has fallen over, bring it back
  if (o.desktop) {
    const watch = setInterval(async () => {
      try {
        if (process.platform === "win32" && psHost.broken > 0) (psRestart(), log.info("healed: screen helper restarted"));
        if (cortex.brain().offline && config.get().brains.some((b) => b.id === "ollama" && b.enabled)) {
          cortex.refresh();
          await setUpLocalBrain(true).catch(() => {});
          log.info("healed: local brain restarted");
        }
      } catch {
        /* the watchdog never takes ADA down */
      }
    }, 3 * 60_000);
    watch.unref?.();
  }

  server.listen(o.port, o.host, () => {
    const shown = isLoopback(o.host) ? "localhost" : o.host;
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : o.port;
    const link = `http://${shown}:${port}/${o.token ? `?token=${o.token}` : ""}`;
    log.info(`ADA is awake at ${link}`);
    // so `ada mcp` (and other local tools) can find this ADA: only readable by you
    try {
      writeFileSync(join(o.dataDir, "endpoint.json"), JSON.stringify({ url: `http://127.0.0.1:${port}`, token: o.token ?? "", pid: process.pid }), { mode: 0o600 });
    } catch {
      /* not fatal */
    }
    log.info(`brain chain starts with: ${cortex.brain().label} · memories: ${memory.items.length} · characters: ${characters.all().length}`);
  });

  const shutdown = () => {
    void ducker.restore().catch(() => {});
    cortex.agentJobs.stopAll();
    memory.flush();
    usage.log.flush();
    inbox.flush();
    knowledge.flush();
    automation.flush();
    automation.stop();
    mcp.stopAll();
    server.close();
  };
  return { server, cortex, memory, characters, config, bridge, audit, archive, knowledge, inbox, automation, mcp, shutdown, get url() {
    const addr = server.address();
    return typeof addr === "object" && addr ? `http://127.0.0.1:${addr.port}` : "";
  } };
}

// for the desktop app: the headset remote's gesture logic and the media keys it passes on
export { PressCounter, actionFor, passThroughKey } from "./hands/remote.js";
export { media as sendMediaKey } from "./hands/desktop.js";
export { handsCheck, focusWindow as focusWindowFor } from "./hands/desktop.js";
