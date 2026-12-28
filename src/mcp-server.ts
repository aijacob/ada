import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

/**
 * `ada mcp`: ADA as an MCP server (stdio), so other agents (Claude Code, Cursor, your own)
 * can see the screen and act through ADA. Everything goes through the ADA that is running,
 * with its permissions, approvals, countdowns, step log and audit trail. Nothing here
 * bypasses what the user allowed.
 */

const VERSION = "1.10.0";

interface Endpoint {
  url: string;
  token: string;
}

/** Find the running ADA: ADA_URL/ADA_TOKEN, else the newest endpoint file the desktop app or `ada start` wrote. */
export function findAda(env = process.env): Endpoint {
  if (env.ADA_URL) return { url: env.ADA_URL.replace(/\/+$/, ""), token: env.ADA_TOKEN ?? "" };
  const home = homedir();
  const candidates = [
    env.ADA_DATA && join(env.ADA_DATA, "endpoint.json"),
    join(home, ".ada", "endpoint.json"),
    env.APPDATA && join(env.APPDATA, "ADA", "data", "endpoint.json"),
    join(home, "Library", "Application Support", "ADA", "data", "endpoint.json"),
    join(home, ".config", "ADA", "data", "endpoint.json"),
  ].filter((p): p is string => !!p && existsSync(p));
  candidates.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  for (const p of candidates) {
    try {
      const e = JSON.parse(readFileSync(p, "utf8"));
      if (typeof e.url === "string") return { url: e.url, token: String(e.token ?? "") };
    } catch {
      /* try the next one */
    }
  }
  return { url: "http://127.0.0.1:4317", token: "" };
}

const TOOLS = [
  {
    name: "ada_observe",
    description: "See the user's screen through ADA. Returns a picture (positions in it are what ada_act click uses) and, on Windows, the labelled buttons in the window in front. Asks the user unless they always allow it.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ada_act",
    description:
      "Do one thing on the user's screen through ADA: click_on {name}, click {x,y}, type_text {text, enter}, press_keys {keys}, scroll {direction}, drag {x1,y1,x2,y2}, switch_to_window {title}, list_windows, inspect_screen {x,y,width,height}, wait_for_change {seconds}, wait {seconds}, annotate {marks:[{shape,x,y,w,h,x2,y2,text}]}, take_screenshot. Each result says which window is in front afterwards. ADA applies the user's permissions, approvals and countdowns.",
    inputSchema: {
      type: "object",
      properties: { tool: { type: "string" }, args: { type: "object" } },
      required: ["tool"],
    },
  },
  {
    name: "ada_point",
    description: "Point at something on the screen without touching it (x, y from the last observe, or a label). ADA's companion flies there and shows a note.",
    inputSchema: { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, label: { type: "string" }, note: { type: "string" } } },
  },
  {
    name: "ada_stop",
    description: "Stop everything ADA is doing on the screen right now.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ada_status",
    description: "ADA's screen modes (background or drive, dry run, guide, private app, countdown) and whether she is stopped.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ada_set_mode",
    description: "Change how ADA works on the screen: mode (background|drive), dryRun, guide, live (booleans), privateApp (string, blank for the whole screen).",
    inputSchema: {
      type: "object",
      properties: { mode: { type: "string", enum: ["background", "drive"] }, dryRun: { type: "boolean" }, guide: { type: "boolean" }, live: { type: "boolean" }, privateApp: { type: "string" } },
    },
  },
];

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

export async function callTool(ep: Endpoint, name: string, args: Record<string, any>, f: typeof fetch = fetch): Promise<{ content: Content[]; isError?: boolean }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (ep.token) headers.authorization = `Bearer ${ep.token}`;
  const call = async (path: string, method: string, body?: unknown) => {
    const r = await f(`${ep.url}/api/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as any;
    if (!r.ok) throw new Error(j.error ?? `ADA answered ${r.status}`);
    return j;
  };
  const act = async (tool: string, a: Record<string, unknown>) => {
    const out = await call("pilot/act", "POST", { tool, args: a });
    const content: Content[] = [{ type: "text", text: out.text || "(done)" }];
    for (const i of out.images ?? []) content.push({ type: "image", data: i.data, mimeType: i.mime });
    return { content, isError: /^(failed|the user said no|ada's user has not)/i.test(out.text ?? "") };
  };
  try {
    switch (name) {
      case "ada_observe":
        return await act("look_at_screen", {});
      case "ada_act":
        return await act(String(args.tool ?? ""), (args.args ?? {}) as Record<string, unknown>);
      case "ada_point":
        return await act("point_at", args);
      case "ada_stop":
        await call("pilot/stop", "POST", {});
        return { content: [{ type: "text", text: "Stopped." }] };
      case "ada_status": {
        const s = await call("pilot", "GET");
        return { content: [{ type: "text", text: JSON.stringify(s, null, 2) }] };
      }
      case "ada_set_mode": {
        const patch: Record<string, unknown> = {};
        for (const k of ["mode", "dryRun", "guide", "live", "privateApp"]) if (k in args) patch[k] = args[k];
        const s = await call("pilot", "PUT", patch);
        return { content: [{ type: "text", text: JSON.stringify(s.pilot, null, 2) }] };
      }
      default:
        return { content: [{ type: "text", text: `Unknown tool ${name}` }], isError: true };
    }
  } catch (e) {
    const msg = (e as Error).message;
    const hint = /fetch failed|ECONNREFUSED/.test(msg) ? " Is ADA running? Open the ADA app (or run `ada start`)." : "";
    return { content: [{ type: "text", text: `${msg}${hint}` }], isError: true };
  }
}

/** Speak MCP over stdin/stdout: one JSON-RPC message per line. */
export function serveMcp(input = process.stdin, output = process.stdout) {
  const ep = findAda();
  const send = (m: unknown) => output.write(JSON.stringify(m) + "\n");
  const rl = createInterface({ input });
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
    const { id, method, params } = msg;
    if (id === undefined || id === null) return; // notifications need no answer
    try {
      switch (method) {
        case "initialize":
          return send({
            jsonrpc: "2.0",
            id,
            result: {
              protocolVersion: params?.protocolVersion ?? "2025-06-18",
              capabilities: { tools: {} },
              serverInfo: { name: "ada", version: VERSION },
              instructions: "ADA's eyes and hands on the user's computer. Observe first, act one step at a time, observe again. The user approves what ADA's settings say to ask about.",
            },
          });
        case "ping":
          return send({ jsonrpc: "2.0", id, result: {} });
        case "tools/list":
          return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
        case "tools/call":
          return send({ jsonrpc: "2.0", id, result: await callTool(ep, String(params?.name ?? ""), params?.arguments ?? {}) });
        default:
          return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
      }
    } catch (e) {
      send({ jsonrpc: "2.0", id, error: { code: -32603, message: (e as Error).message } });
    }
  });
}
