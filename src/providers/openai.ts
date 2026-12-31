import { sseData } from "../util/misc.js";
import { seesImages, type ChatMessage, type GenOptions, type GenResult, type Provider, type ToolCall } from "./types.js";

export interface OpenAIOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  embeddingModel?: string;
}

function toWire(messages: ChatMessage[], vision: boolean) {
  const out: any[] = [];
  // pictures can't ride on tool messages, so they follow as one user message after the tool results
  let pending: { mime: string; data: string }[] = [];
  const flush = () => {
    if (!pending.length) return;
    out.push({ role: "user", content: [{ type: "text", text: "(The screen, as captured by the tool above.)" }, ...pending.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.data}` } }))] });
    pending = [];
  };
  for (const m of messages) {
    if (m.role !== "tool") flush();
    if (m.role === "tool") {
      const blind = m.images?.length && !vision ? "\n(A picture was taken, but this brain can't see images: rely on the list of items and labels instead.)" : "";
      out.push({ role: "tool", tool_call_id: m.toolCallId, content: m.content + blind });
      if (vision && m.images?.length) pending.push(...m.images);
    } else if (m.role === "assistant" && m.toolCalls?.length)
      out.push({
        role: "assistant",
        content: m.content || null,
        tool_calls: m.toolCalls.map((c) => ({
          id: c.id,
          type: "function",
          function: { name: c.name, arguments: JSON.stringify(c.args) },
        })),
      });
    else out.push({ role: m.role, content: m.content });
  }
  flush();
  return out;
}

/** Works with OpenAI and every OpenAI-compatible server: Ollama, LM Studio, vLLM, OpenRouter, Groq, Together. */
export class OpenAIProvider implements Provider {
  id = "openai";
  label: string;

  constructor(private o: OpenAIOptions) {
    const host = (() => {
      try {
        return new URL(o.baseUrl).host;
      } catch {
        return o.baseUrl;
      }
    })();
    this.label = /api\.openai\.com/.test(o.baseUrl) ? `OpenAI · ${o.model}` : `${host} · ${o.model}`;
  }

  private headers() {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (this.o.apiKey) h.authorization = `Bearer ${this.o.apiKey}`;
    return h;
  }

  /** Models on this computer that would think at length before every word: they are asked to answer straight away. */
  private get straight() {
    return /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):11434\b/.test(this.o.baseUrl) && /^(?:ada-(?:brain|tasks)|qwen3\.\d|qwen4)\b/i.test(this.o.model);
  }

  private url(path: string) {
    return this.o.baseUrl.replace(/\/+$/, "") + path;
  }

  async stream(messages: ChatMessage[], opts: GenOptions, onText: (d: string) => void): Promise<GenResult> {
    const body: Record<string, unknown> = {
      model: opts.model || this.o.model,
      messages: toWire(messages, seesImages(opts.model || this.o.model)),
      temperature: opts.temperature ?? 0.8,
      stream: true,
      stream_options: { include_usage: true },
    };
    if (opts.maxTokens) body.max_tokens = opts.maxTokens;
    if (opts.tools?.length)
      body.tools = opts.tools.map((t) => ({
        type: "function",
        function: { name: t.name, description: t.description, parameters: t.parameters },
      }));

    if (this.straight) body.reasoning_effort = "none";
    // online models that think first: briefly, or the answer to "hello" is all thinking and no words
    else if (/gpt-oss|^gemini-(?:3|4|flash)/i.test(String(body.model))) body.reasoning_effort = "low";
    const send = () => fetch(this.url("/chat/completions"), { method: "POST", headers: this.headers(), body: JSON.stringify(body), signal: opts.signal });
    let res = await send();
    // a server that doesn't know the word gets it without
    if (res.status === 400 && body.reasoning_effort) (delete body.reasoning_effort, (res = await send()));
    if (!res.ok || !res.body) throw new Error(`model request failed (${res.status}): ${(await res.text()).slice(0, 300)}`);

    let text = "";
    // models that think out loud (<think>…</think>) keep that to themselves
    const think = new ThinkFilter();
    const partial: { id: string; name: string; args: string }[] = [];
    let usage: GenResult["usage"];
    for await (const data of sseData(res.body)) {
      if (data === "[DONE]") break;
      let chunk: any;
      try {
        chunk = JSON.parse(data);
      } catch {
        continue;
      }
      if (chunk.usage) usage = openaiUsage(chunk.usage);
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;
      if (typeof delta.content === "string" && delta.content) {
        const said = think.push(delta.content);
        if (said) {
          text += said;
          onText(said);
        }
      }
      for (const tc of delta.tool_calls ?? []) {
        const i = tc.index ?? partial.length;
        partial[i] ??= { id: "", name: "", args: "" };
        if (tc.id) partial[i].id = tc.id;
        if (tc.function?.name) partial[i].name += tc.function.name;
        if (tc.function?.arguments) partial[i].args += tc.function.arguments;
      }
    }
    const toolCalls: ToolCall[] = partial
      .filter((p) => p && p.name)
      .map((p, i) => {
        let args: Record<string, unknown> = {};
        try {
          args = p.args ? JSON.parse(p.args) : {};
        } catch {
          /* model produced broken JSON; run the tool with no args */
        }
        return { id: p.id || `call_${i}`, name: p.name, args };
      });
    return { text, toolCalls, usage };
  }

  async complete(messages: ChatMessage[], opts: GenOptions): Promise<string> {
    const res = await fetch(this.url("/chat/completions"), {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        model: opts.model || this.o.model,
        messages: toWire(messages, seesImages(opts.model || this.o.model)),
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 600,
        ...(this.straight ? { reasoning_effort: "none" } : {}),
      }),
      signal: opts.signal,
    });
    if (!res.ok) throw new Error(`model request failed (${res.status})`);
    const j: any = await res.json();
    this.lastUsage = j.usage ? openaiUsage(j.usage) : undefined;
    return j.choices?.[0]?.message?.content ?? "";
  }
  /** Tokens used by the last complete() call. */
  lastUsage: GenResult["usage"];

  async embed(texts: string[]): Promise<number[][]> {
    const res = await fetch(this.url("/embeddings"), {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ model: this.o.embeddingModel || "text-embedding-3-small", input: texts }),
    });
    if (!res.ok) throw new Error(`embedding request failed (${res.status})`);
    const j: any = await res.json();
    return (j.data as any[]).sort((a, b) => a.index - b.index).map((d) => d.embedding as number[]);
  }
}


/** Drops <think>…</think> from a stream, even when the tags arrive split across chunks. */
export class ThinkFilter {
  private inside = false;
  private carry = "";

  push(chunk: string): string {
    let s = this.carry + chunk;
    this.carry = "";
    let out = "";
    for (;;) {
      if (this.inside) {
        const end = s.indexOf("</think>");
        if (end < 0) {
          // keep a possible partial closing tag for the next chunk
          this.carry = s.slice(-7);
          return out;
        }
        s = s.slice(end + 8).replace(/^\s+/, "");
        this.inside = false;
      }
      const start = s.indexOf("<think>");
      if (start < 0) {
        // hold back a possible partial opening tag
        const lt = s.lastIndexOf("<");
        if (lt >= 0 && lt > s.length - 7 && "<think>".startsWith(s.slice(lt))) {
          this.carry = s.slice(lt);
          return out + s.slice(0, lt);
        }
        return out + s;
      }
      out += s.slice(0, start);
      s = s.slice(start + 7);
      this.inside = true;
    }
  }
}

/** An OpenAI-style usage block: prompt tokens include the cached part, which is counted apart. */
export function openaiUsage(u: any): NonNullable<GenResult["usage"]> {
  const cached = u?.prompt_tokens_details?.cached_tokens ?? u?.prompt_cache_hit_tokens ?? 0;
  return { input: Math.max(0, (u?.prompt_tokens ?? 0) - cached), output: u?.completion_tokens ?? 0, cacheRead: cached };
}
