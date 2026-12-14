import type { WebSocket } from "ws";
import { newId } from "../util/misc.js";
import type { ChatMessage, GenOptions, GenResult, Provider } from "./types.js";

/**
 * Runs generation on an open model loaded inside an ADA window (WebLLM on
 * WebGPU). The server sends the prompt over the WebSocket; the window streams
 * tokens back. Nothing leaves the machine and no key is needed.
 */
interface Pending {
  onText: (d: string) => void;
  resolve: (r: GenResult) => void;
  reject: (e: Error) => void;
  text: string;
}

export class BrowserBridge {
  private hosts = new Map<WebSocket, string>(); // socket -> loaded model id
  private pending = new Map<string, Pending>();

  register(ws: WebSocket, model: string | null) {
    if (model) this.hosts.set(ws, model);
    else this.hosts.delete(ws);
  }

  drop(ws: WebSocket) {
    this.hosts.delete(ws);
  }

  available(): { ws: WebSocket; model: string } | null {
    for (const [ws, model] of this.hosts) if (ws.readyState === 1) return { ws, model };
    return null;
  }

  status() {
    const a = this.available();
    return a ? { loaded: true, model: a.model } : { loaded: false, model: null };
  }

  /** Messages coming back from a window. */
  handle(msg: any) {
    const p = this.pending.get(msg?.id);
    if (!p) return;
    if (msg.type === "gen-delta" && typeof msg.text === "string") {
      p.text += msg.text;
      p.onText(msg.text);
    } else if (msg.type === "gen-done") {
      this.pending.delete(msg.id);
      p.resolve({ text: p.text, toolCalls: [] });
    } else if (msg.type === "gen-error") {
      this.pending.delete(msg.id);
      p.reject(new Error(String(msg.error || "in-window model failed")));
    }
  }

  generate(messages: ChatMessage[], opts: GenOptions, onText: (d: string) => void): Promise<GenResult> {
    const host = this.available();
    if (!host) return Promise.reject(new Error("no in-window model is loaded"));
    const id = newId("g_");
    const wire = messages
      .filter((m) => m.role !== "tool")
      .map((m) => ({ role: m.role, content: m.content || "" }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { onText, resolve, reject, text: "" });
      opts.signal?.addEventListener("abort", () => {
        if (this.pending.delete(id)) {
          host.ws.send(JSON.stringify({ type: "gen-abort", id }));
          reject(new Error("aborted"));
        }
      });
      host.ws.send(JSON.stringify({ type: "gen", id, messages: wire, temperature: opts.temperature ?? 0.8, maxTokens: opts.maxTokens ?? 512 }));
    });
  }
}

export class BrowserProvider implements Provider {
  id = "browser";
  constructor(private bridge: BrowserBridge, private wanted: string) {}

  get label() {
    return `In-window · ${this.bridge.available()?.model ?? this.wanted}`;
  }

  stream(messages: ChatMessage[], opts: GenOptions, onText: (d: string) => void) {
    return this.bridge.generate(messages, opts, onText);
  }

  async complete(messages: ChatMessage[], opts: GenOptions) {
    return (await this.bridge.generate(messages, opts, () => {})).text;
  }
}
