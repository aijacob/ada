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
  | { role: "tool"; toolCallId: string; name: string; content: string };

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
  usage?: { input: number; output: number };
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
