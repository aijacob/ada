import { sseData } from "../util/misc.js";
import { mergeRuns, type ChatMessage, type GenOptions, type GenResult, type Provider, type ToolCall } from "./types.js";

const API = "https://api.anthropic.com/v1/messages";

function toWire(messages: ChatMessage[]) {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const out: any[] = [];
  for (const m of mergeRuns(messages.filter((m) => m.role !== "system"))) {
    if (m.role === "tool") {
      const block = m.images?.length
        ? { type: "tool_result", tool_use_id: m.toolCallId, content: [{ type: "text", text: m.content || "(done)" }, ...m.images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime, data: i.data } }))] }
        : { type: "tool_result", tool_use_id: m.toolCallId, content: m.content };
      const prev = out[out.length - 1];
      if (prev?.role === "user" && Array.isArray(prev.content) && prev.content[0]?.type === "tool_result")
        prev.content.push(block);
      else out.push({ role: "user", content: [block] });
    } else if (m.role === "assistant") {
      const content: any[] = [];
      if (m.content) content.push({ type: "text", text: m.content });
      for (const c of m.toolCalls ?? []) content.push({ type: "tool_use", id: c.id, name: c.name, input: c.args });
      out.push({ role: "assistant", content: content.length ? content : [{ type: "text", text: "…" }] });
    } else {
      out.push({ role: "user", content: m.content });
    }
  }
  if (out[0]?.role !== "user") out.unshift({ role: "user", content: "(the conversation begins)" });
  return { system, messages: out };
}

/**
 * Mark the end of the conversation for caching, so the next turn reads everything up to here
 * from the cache. (The newest message carries this turn's context; the turn after reuses it.)
 */
function cacheLast(wire: any[]) {
  const last = wire[wire.length - 1];
  if (!last) return;
  if (typeof last.content === "string") last.content = [{ type: "text", text: last.content || "…" }];
  const block = Array.isArray(last.content) ? last.content[last.content.length - 1] : null;
  if (block) block.cache_control = { type: "ephemeral" };
}

export class AnthropicProvider implements Provider {
  id = "anthropic";
  label: string;

  constructor(private o: { apiKey: string; model: string }) {
    this.label = `Anthropic · ${o.model}`;
  }

  private headers() {
    return {
      "content-type": "application/json",
      "x-api-key": this.o.apiKey,
      "anthropic-version": "2023-06-01",
    };
  }

  async stream(messages: ChatMessage[], opts: GenOptions, onText: (d: string) => void): Promise<GenResult> {
    const { system, messages: wire } = toWire(messages);
    cacheLast(wire);
    const body: Record<string, unknown> = {
      model: opts.model || this.o.model,
      // cached: ADA's instructions and tools are the same every turn, so Claude reads them once
      // and answers from the cache afterwards (much quicker to the first word, and cheaper)
      system: system ? [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] : undefined,
      messages: wire,
      max_tokens: opts.maxTokens ?? 1024,
      temperature: opts.temperature ?? 0.8,
      stream: true,
    };
    if (opts.tools?.length) {
      const tools: any[] = opts.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
      tools[tools.length - 1].cache_control = { type: "ephemeral" };
      body.tools = tools;
    }

    const res = await fetch(API, { method: "POST", headers: this.headers(), body: JSON.stringify(body), signal: opts.signal });
    if (!res.ok || !res.body) throw new Error(`model request failed (${res.status}): ${(await res.text()).slice(0, 300)}`);

    let text = "";
    const blocks: Record<number, { kind: string; id?: string; name?: string; json: string }> = {};
    const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    for await (const data of sseData(res.body)) {
      let ev: any;
      try {
        ev = JSON.parse(data);
      } catch {
        continue;
      }
      switch (ev.type) {
        case "message_start":
          Object.assign(usage, anthropicUsage(ev.message?.usage), { output: usage.output });
          break;
        case "content_block_start":
          blocks[ev.index] = { kind: ev.content_block.type, id: ev.content_block.id, name: ev.content_block.name, json: "" };
          break;
        case "content_block_delta":
          if (ev.delta.type === "text_delta") {
            text += ev.delta.text;
            onText(ev.delta.text);
          } else if (ev.delta.type === "input_json_delta" && blocks[ev.index]) blocks[ev.index].json += ev.delta.partial_json;
          break;
        case "message_delta":
          usage.output = ev.usage?.output_tokens ?? usage.output;
          // the final count can also update the prompt side
          if (ev.usage?.input_tokens != null) Object.assign(usage, anthropicUsage(ev.usage), { output: usage.output });
          break;
        case "error":
          throw new Error(ev.error?.message || "model stream error");
      }
    }
    const toolCalls: ToolCall[] = Object.values(blocks)
      .filter((b) => b.kind === "tool_use" && b.name)
      .map((b) => {
        let args: Record<string, unknown> = {};
        try {
          args = b.json ? JSON.parse(b.json) : {};
        } catch {
          /* ignore malformed tool input */
        }
        return { id: b.id!, name: b.name!, args };
      });
    return { text, toolCalls, usage };
  }

  /** Tokens used by the last complete() call. */
  lastUsage: GenResult["usage"];

  async complete(messages: ChatMessage[], opts: GenOptions): Promise<string> {
    const { system, messages: wire } = toWire(messages);
    const res = await fetch(API, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        model: opts.model || this.o.model,
        system,
        messages: wire,
        max_tokens: opts.maxTokens ?? 600,
        temperature: opts.temperature ?? 0.3,
      }),
      signal: opts.signal,
    });
    if (!res.ok) throw new Error(`model request failed (${res.status})`);
    const j: any = await res.json();
    this.lastUsage = j.usage ? { ...anthropicUsage(j.usage), output: j.usage.output_tokens ?? 0 } : undefined;
    return (j.content as any[]).filter((b) => b.type === "text").map((b) => b.text).join("");
  }
}

/** Anthropic's usage block: the uncached prompt, plus what was read from and written to the cache. */
export function anthropicUsage(u: any): { input: number; output: number; cacheRead: number; cacheWrite: number } {
  return { input: u?.input_tokens ?? 0, output: u?.output_tokens ?? 0, cacheRead: u?.cache_read_input_tokens ?? 0, cacheWrite: u?.cache_creation_input_tokens ?? 0 };
}
