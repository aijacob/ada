import { sseData } from "../util/misc.js";
import type { ChatMessage, GenOptions, GenResult, Provider, ToolCall } from "./types.js";

export interface OpenAIOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  embeddingModel?: string;
}

function toWire(messages: ChatMessage[]) {
  return messages.map((m) => {
    if (m.role === "tool") return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    if (m.role === "assistant" && m.toolCalls?.length)
      return {
        role: "assistant",
        content: m.content || null,
        tool_calls: m.toolCalls.map((c) => ({
          id: c.id,
          type: "function",
          function: { name: c.name, arguments: JSON.stringify(c.args) },
        })),
      };
    return { role: m.role, content: m.content };
  });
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

  private url(path: string) {
    return this.o.baseUrl.replace(/\/+$/, "") + path;
  }

  async stream(messages: ChatMessage[], opts: GenOptions, onText: (d: string) => void): Promise<GenResult> {
    const body: Record<string, unknown> = {
      model: opts.model || this.o.model,
      messages: toWire(messages),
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

    const res = await fetch(this.url("/chat/completions"), {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
      signal: opts.signal,
    });
    if (!res.ok || !res.body) throw new Error(`model request failed (${res.status}): ${(await res.text()).slice(0, 300)}`);

    let text = "";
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
      if (chunk.usage) usage = { input: chunk.usage.prompt_tokens ?? 0, output: chunk.usage.completion_tokens ?? 0 };
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;
      if (typeof delta.content === "string" && delta.content) {
        text += delta.content;
        onText(delta.content);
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
        messages: toWire(messages),
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 600,
      }),
      signal: opts.signal,
    });
    if (!res.ok) throw new Error(`model request failed (${res.status})`);
    const j: any = await res.json();
    return j.choices?.[0]?.message?.content ?? "";
  }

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
