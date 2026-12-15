import type { Provider } from "../providers/types.js";
import type { Turn } from "../types.js";
import { extractJson, truncate } from "../util/misc.js";

/**
 * Reflection runs after a reply has been spoken, off the critical path.
 * extract    pull lasting facts out of the latest exchange
 * summarize  fold old turns into a running summary so prompts stay small
 * insight    every N new memories, write a few higher-level observations
 */

export interface Extracted {
  text: string;
  importance: number;
}

const render = (turns: Turn[], names: Map<string, string>) =>
  turns.map((t) => `${t.speaker === "user" ? "User" : names.get(t.speaker) ?? t.speaker}: ${t.text}`).join("\n");

export async function extractFacts(p: Provider, model: string | undefined, turns: Turn[], names: Map<string, string>, known: string[]): Promise<Extracted[]> {
  const reply = await p.complete(
    [
      {
        role: "system",
        content:
          "You maintain the long-term memory of a companion app. From the exchange, extract only durable facts worth remembering for weeks: who the user is, their people, work, plans, preferences, important events, and promises made to them. Skip small talk, questions, moods of the moment and anything already known. Write each fact as one standalone third-person sentence (\"The user ...\"). Rate importance 1-10. Reply with JSON only: {\"facts\":[{\"text\":\"...\",\"importance\":5}]}. Return {\"facts\":[]} when nothing qualifies.",
      },
      {
        role: "user",
        content: `Already known:\n${known.map((k) => `- ${k}`).join("\n") || "(nothing)"}\n\nExchange:\n${render(turns, names)}`,
      },
    ],
    { model, temperature: 0.1, maxTokens: 400 },
  );
  const j = extractJson<{ facts?: Extracted[] }>(reply);
  return (j?.facts ?? [])
    .filter((f) => f && typeof f.text === "string" && f.text.length > 8)
    .slice(0, 5)
    .map((f) => ({ text: truncate(f.text.trim(), 300), importance: Math.max(1, Math.min(10, Math.round(Number(f.importance) || 5))) }));
}

export async function summarize(p: Provider, model: string | undefined, previous: string, turns: Turn[], names: Map<string, string>): Promise<string> {
  const reply = await p.complete(
    [
      {
        role: "system",
        content:
          "Update the running summary of a conversation. Keep names, decisions, open questions and emotional tone. Under 120 words, plain prose, no preamble.",
      },
      { role: "user", content: `Summary so far: ${previous || "(none)"}\n\nNew turns:\n${render(turns, names)}` },
    ],
    { model, temperature: 0.2, maxTokens: 300 },
  );
  return reply.trim();
}

/** Cheap fallback when no model is connected: keep the gist of the dropped turns. */
export function naiveSummary(previous: string, turns: Turn[], names: Map<string, string>): string {
  const bits = turns
    .filter((t) => t.speaker === "user")
    .map((t) => truncate(t.text, 80))
    .slice(-6);
  const s = [previous, bits.length ? `The user talked about: ${bits.join("; ")}.` : ""].filter(Boolean).join(" ");
  void names;
  return truncate(s, 700);
}

export async function insights(p: Provider, model: string | undefined, name: string, memories: string[]): Promise<Extracted[]> {
  const reply = await p.complete(
    [
      {
        role: "system",
        content: `You are ${name}'s reflective mind. Read the memories and write up to 3 higher-level insights about the user that would help you be a better ally: patterns, priorities, what they care about. Only what the memories support. JSON only: {"insights":[{"text":"...","importance":7}]}`,
      },
      { role: "user", content: memories.map((m) => `- ${m}`).join("\n") },
    ],
    { model, temperature: 0.4, maxTokens: 300 },
  );
  const j = extractJson<{ insights?: Extracted[] }>(reply);
  return (j?.insights ?? [])
    .filter((f) => f && typeof f.text === "string" && f.text.length > 8)
    .slice(0, 3)
    .map((f) => ({ text: truncate(f.text.trim(), 300), importance: Math.max(1, Math.min(10, Math.round(Number(f.importance) || 7))) }));
}
