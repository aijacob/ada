import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { ToolDef } from "../providers/types.js";
import { log, truncate } from "../util/misc.js";

export interface McpServerSpec {
  id: string;
  label: string;
  enabled: boolean;
  /** e.g. "npx" */
  command: string;
  /** e.g. ["-y", "@modelcontextprotocol/server-filesystem", "C:/Users/me/Documents"] */
  args: string[];
  env: Record<string, string>;
}

interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

const PROTOCOL = "2025-06-18";

/** One MCP server over stdio: newline-delimited JSON-RPC 2.0. */
class McpConnection {
  private child: ChildProcessWithoutNullStreams | null = null;
  private nextId = 1;
  private pending = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void; timer: NodeJS.Timeout }>();
  private buf = "";
  tools: McpTool[] = [];
  status: "starting" | "ready" | "error" | "stopped" = "stopped";
  detail = "";

  constructor(readonly spec: McpServerSpec) {}

  async start(): Promise<void> {
    this.status = "starting";
    try {
      this.child = spawn(this.spec.command, this.spec.args, { env: { ...process.env, ...this.spec.env }, shell: process.platform === "win32", windowsHide: true });
    } catch (e) {
      this.status = "error";
      this.detail = (e as Error).message;
      return;
    }
    this.child.stdout.on("data", (b: Buffer) => this.onData(b.toString("utf8")));
    this.child.stderr.on("data", (b: Buffer) => (this.detail = truncate(b.toString("utf8").trim(), 300)));
    this.child.on("error", (e) => ((this.status = "error"), (this.detail = e.message)));
    this.child.on("exit", (code) => {
      if (this.status !== "stopped") ((this.status = "error"), (this.detail = `exited with code ${code}`));
      for (const p of this.pending.values()) (clearTimeout(p.timer), p.fail(new Error("server exited")));
      this.pending.clear();
    });
    try {
      await this.request("initialize", { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "ada", version: "1.1.0" } }, 20_000);
      this.notify("notifications/initialized", {});
      const r = await this.request("tools/list", {}, 20_000);
      this.tools = Array.isArray(r?.tools) ? r.tools.slice(0, 64) : [];
      this.status = "ready";
      this.detail = `${this.tools.length} tools`;
    } catch (e) {
      this.status = "error";
      this.detail = (e as Error).message;
      this.stop(true);
    }
  }

  private onData(s: string) {
    this.buf += s;
    let i: number;
    while ((i = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, i).trim();
      this.buf = this.buf.slice(i + 1);
      if (!line) continue;
      let msg: any;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (typeof msg.id === "number" && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        msg.error ? p.fail(new Error(msg.error.message ?? "MCP error")) : p.ok(msg.result);
      }
    }
    if (this.buf.length > 5_000_000) this.buf = "";
  }

  private notify(method: string, params: unknown) {
    this.child?.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }

  request(method: string, params: unknown, timeoutMs = 60_000): Promise<any> {
    if (!this.child) return Promise.reject(new Error("not running"));
    const id = this.nextId++;
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => (this.pending.delete(id), fail(new Error(`${method} timed out`))), timeoutMs);
      this.pending.set(id, { ok, fail, timer });
      this.child!.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  async call(tool: string, args: Record<string, unknown>): Promise<string> {
    const r = await this.request("tools/call", { name: tool, arguments: args });
    const parts = Array.isArray(r?.content) ? r.content : [];
    const text = parts.map((p: any) => (p?.type === "text" ? p.text : p?.type ? `[${p.type}]` : "")).filter(Boolean).join("\n");
    return (r?.isError ? "Error: " : "") + (text || JSON.stringify(r?.structuredContent ?? r ?? {}));
  }

  stop(keepStatus = false) {
    if (!keepStatus) this.status = "stopped";
    this.child?.kill();
    this.child = null;
  }
}

/** Tool names are mcp__<server>__<tool>, trimmed to what model APIs accept. */
export const mcpToolName = (server: string, tool: string) => `mcp__${server}__${tool}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);

/** All configured MCP servers. Their tools join every character's toolbox. */
export class McpHub {
  private conns = new Map<string, McpConnection>();
  private byTool = new Map<string, { conn: McpConnection; tool: string }>();

  async sync(specs: McpServerSpec[]) {
    const want = new Map(specs.filter((s) => s.enabled && s.command).map((s) => [s.id, s]));
    for (const [id, c] of this.conns) {
      const s = want.get(id);
      if (!s || JSON.stringify(s) !== JSON.stringify(c.spec)) (c.stop(), this.conns.delete(id));
    }
    const starting: Promise<void>[] = [];
    for (const [id, s] of want) {
      if (this.conns.has(id)) continue;
      const c = new McpConnection(s);
      this.conns.set(id, c);
      starting.push(c.start().then(() => void log.info(`MCP ${s.label || id}: ${c.status} (${c.detail})`)));
    }
    await Promise.all(starting);
    this.byTool.clear();
    for (const c of this.conns.values()) if (c.status === "ready") for (const t of c.tools) this.byTool.set(mcpToolName(c.spec.id, t.name), { conn: c, tool: t.name });
  }

  defs(): ToolDef[] {
    const out: ToolDef[] = [];
    for (const [name, { conn, tool }] of this.byTool) {
      const t = conn.tools.find((x) => x.name === tool)!;
      out.push({
        name,
        description: truncate(`[${conn.spec.label || conn.spec.id}] ${t.description ?? tool}`, 900),
        parameters: (t.inputSchema && typeof t.inputSchema === "object" ? t.inputSchema : { type: "object", properties: {} }) as ToolDef["parameters"],
      });
    }
    return out;
  }

  has(name: string) {
    return this.byTool.has(name);
  }

  serverOf(name: string): string | undefined {
    return this.byTool.get(name)?.conn.spec.id;
  }

  async call(name: string, args: Record<string, unknown>): Promise<string> {
    const t = this.byTool.get(name);
    if (!t) return `No MCP tool called ${name}.`;
    try {
      return truncate(await t.conn.call(t.tool, args), 8000);
    } catch (e) {
      return `The ${t.conn.spec.label || t.conn.spec.id} server failed: ${(e as Error).message}`;
    }
  }

  status() {
    return [...this.conns.values()].map((c) => ({ id: c.spec.id, label: c.spec.label, status: c.status, detail: c.detail, tools: c.tools.map((t) => t.name) }));
  }

  stopAll() {
    for (const c of this.conns.values()) c.stop();
    this.conns.clear();
    this.byTool.clear();
  }
}
