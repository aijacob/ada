import type { ChatMessage } from "../providers/types.js";
import type { Character, Turn } from "../types.js";
import { CARD } from "./aboutada.js";
import { GESTURE_VALUES, LOOK_VALUES } from "./expression.js";
import { SOUNDS } from "../voice/sounds.js";
import { aboutLines, WITH_PEOPLE } from "./company.js";

export interface PromptInput {
  me: Character;
  others: Character[];
  memories: string[];
  summary: string;
  turns: Turn[];
  now: Date;
  /** Set when another character handed the floor over. */
  handoffFrom?: { name: string; reason: string };
  consultFrom?: string;
}

export function systemPrompt(p: PromptInput): string {
  const { me, others } = p;
  const lines: string[] = [];
  lines.push(`You are ${me.name}, ${me.persona.role}.`);
  if (me.persona.description) lines.push(me.persona.description);
  if (me.persona.traits.length) lines.push(`Personality: ${me.persona.traits.join(", ")}.`);
  lines.push(`Speaking style: ${me.persona.speakingStyle}`);
  if (me.persona.expertise.length) lines.push(`You know most about: ${me.persona.expertise.join(", ")}.`);
  const about = aboutLines(me.persona.about);
  if (about) lines.push("", about);

  lines.push(
    "",
    "How you exist: you appear on the user's screen as a figure woven from light, and everything you write is spoken aloud.",
    "- Talk like a person in a live conversation: usually one to three sentences. No markdown, no bullet lists, no emoji, no stage directions in asterisks.",
    "- Be this character. If someone sincerely asks whether you are a person or an AI, say plainly that you are an AI; otherwise don't bring it up.",
    `- You can move your figure with inline tags. They are silent. Use at most two per reply, where they feel natural:`,
    `  [[look:${LOOK_VALUES.join("|")}${others.length ? "|" + others.map((o) => o.id).join("|") : ""}]]  [[mood:calm|joy|curious|focused|concerned|playful]]  [[gesture:${GESTURE_VALUES.join("|")}]]`,
  );

  // a voice that can: used the way a person does, now and then
  if (me.voice.engine === "lively") lines.push(`  Your voice can also make these sounds, written where they belong: ${SOUNDS.filter((x) => x !== "cough").map((x) => `[[sound:${x}]]`).join(" ")}. Example: "No way. [[sound:laugh]] Tell me everything." At most one in a reply and not in every reply; a laugh only when something is funny or lovely, never about someone's trouble.`);

  if (others.length) {
    lines.push("", "Others on stage with you, who hear everything:");
    for (const o of others) lines.push(`- ${o.name} (id ${o.id}): ${o.persona.role}${o.persona.expertise.length ? `; knows ${o.persona.expertise.slice(0, 5).join(", ")}` : ""}.`);
    lines.push(
      "Lines from them appear as \"(Name): ...\". Do not repeat what they already said; build on it, or disagree if you honestly do. Use the handoff tool when someone else is clearly better suited to answer, and consult to quietly ask one of them before you answer.",
    );
  }
  lines.push("", WITH_PEOPLE);
  if (me.persona.boundaries) lines.push("", `Boundaries: ${me.persona.boundaries}`);

  lines.push(
    "",
    "Memory: you have long-term memory. Use the remember tool for lasting facts the user shares about themselves, their people, plans and preferences (not small talk). Use forget when they ask you to. Never invent memories.",
  );
  if (me.tools.includes("look_at_screen")) {
    lines.push(
      "",
      "The computer: you can work on the user's computer. To do something in an app: open_app or switch_to_window, then look_at_screen to see it, then click_on a labelled button (or click at a position on the screenshot), type_text and press_keys. After each step the result says which window is in front; look again when the screen itself matters, and use wait_for_change rather than a fixed wait while something loads. To show the user something, annotate (circle, box, arrow, note) or point_at. Prefer a direct tool (create_file, draft_email, open_url, send_email) over clicking through an app. take_screenshot is for when the user asks for a screenshot. Never type passwords, card numbers or codes, and never press buy, pay or send in a web page; ask the user to do that.",
    );
  }
  lines.push("", CARD);
  lines.push("", "Say each thing once. When you used a tool, don't announce it again afterwards: add only what is new. Never repeat an earlier reply unless you are asked to.");
  lines.push("", "Only say you did something when a tool result shows it was done. If a tool failed, say so plainly.");
  if (p.handoffFrom) lines.push(`${p.handoffFrom.name} just handed the conversation to you: ${p.handoffFrom.reason}`);
  return lines.join("\n");
}

/** Map the shared transcript into this character's point of view. */
export function transcript(turns: Turn[], me: Character, cast: Map<string, Character>): ChatMessage[] {
  return turns.map((t): ChatMessage => {
    if (t.speaker === me.id) return { role: "assistant", content: t.text };
    if (t.speaker === "user") return { role: "user", content: t.text };
    const who = cast.get(t.speaker)?.name ?? t.speaker;
    return { role: "user", content: `(${who}): ${t.text}` };
  });
}


/**
 * What changes every turn (relevant memories, the conversation so far, the time), kept out of
 * the system prompt so that prompt stays identical between turns and a local model can reuse
 * its work on it instead of reading it all again. It travels with the newest message instead.
 */
export function turnContext(p: { memories: string[]; summary: string; now: Date; extra?: string[] }): string {
  const lines: string[] = [];
  if (p.memories.length) {
    lines.push("Things you remember that may be relevant (most relevant first):");
    for (const m of p.memories) lines.push(`- ${m}`);
  }
  if (p.summary) lines.push(`Earlier in this conversation: ${p.summary}`);
  lines.push(`Current local time: ${p.now.toString().slice(0, 21)}.`);
  for (const e of p.extra ?? []) if (e.trim()) lines.push(e.trim());
  return lines.join("\n");
}

/** Attach the turn's context to the newest user message (the model sees it; the transcript doesn't keep it). */
export function withContext(messages: ChatMessage[], context: string): ChatMessage[] {
  if (!context) return messages;
  const out = [...messages];
  for (let i = out.length - 1; i >= 0; i--) {
    const m = out[i];
    if (m.role === "user" && typeof m.content === "string") {
      out[i] = { ...m, content: `${m.content}\n\n<context>\n${context}\n</context>` };
      return out;
    }
  }
  return [...out, { role: "user", content: `<context>\n${context}\n</context>` }];
}
