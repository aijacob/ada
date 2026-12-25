export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema object
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string; images?: { mime: string; data: string }[] };

/** Models that can look at pictures, by name. Others are told a picture was taken but can't see it. */
export const seesImages = (model: string) =>
  /(gpt-4o|gpt-4\.1|gpt-5|\bo[34]\b|o4-mini|vision|llava|[-_.]vl\b|vl[-:]|qwen2\.5-?vl|qwen3-vl|gemma-?3|llama-4|pixtral|gemini|claude|minicpm-v|moondream|mistral-small-3|mistral-medium|grok-(2-vision|4))/i.test(model);

export interface GenOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  tools?: ToolDef[];
  signal?: AbortSignal;
}

export interface GenResult {
  text: string;
  toolCalls: ToolCall[];
  /** tokens read (without cache), written, and read from or written to the prompt cache */
  usage?: { input: number; output: number; cacheRead?: number; cacheWrite?: number };
}

export interface Provider {
  id: string;
  label: string;
  /** Stream a reply. `onText` receives visible text deltas as they arrive. */
  stream(messages: ChatMessage[], opts: GenOptions, onText: (delta: string) => void): Promise<GenResult>;
  /** Cheaper non-streaming call used by reflection and routing. */
  complete(messages: ChatMessage[], opts: GenOptions): Promise<string>;
  embed?(texts: string[]): Promise<number[][]>;
}

/** Merge consecutive messages with the same role (some APIs require strict alternation). */
export function mergeRuns(messages: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of messages) {
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.role === m.role &&
      (m.role === "user" || (m.role === "assistant" && !(m as any).toolCalls && !(prev as any).toolCalls))
    ) {
      (prev as any).content = `${(prev as any).content}\n\n${m.content}`;
    } else out.push({ ...m } as ChatMessage);
  }
  return out;
}
