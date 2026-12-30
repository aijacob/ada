import { HAND_TOOLS, runHand, type HandContext } from "../hands/index.js";
import type { MemoryStore } from "../memory/store.js";
import type { ToolDef } from "../providers/types.js";
import type { Character, MemoryItem } from "../types.js";
import { truncate } from "../util/misc.js";

export const TOOL_DEFS: Record<string, ToolDef> = {
  remember: {
    name: "remember",
    description:
      "Save a lasting fact to long-term memory: something about the user, their people, plans, preferences or important events. Write it as a standalone sentence in third person, e.g. 'The user's sister Neha is studying law.'",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "The fact, as one standalone sentence." },
        importance: { type: "integer", minimum: 1, maximum: 10, description: "1 = trivia, 10 = life-defining." },
        private: { type: "boolean", description: "True to keep it to yourself instead of sharing with the others on stage." },
      },
      required: ["text"],
    },
  },
  recall: {
    name: "recall",
    description: "Search long-term memory for anything related to a query. Use when the user asks what you remember or refers to something from before.",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  forget: {
    name: "forget",
    description: "Delete the memory that best matches the description, when the user asks you to forget something.",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  handoff: {
    name: "handoff",
    description: "Pass the floor to another character on stage who is better suited. Say a short line first, then they answer the user.",
    parameters: {
      type: "object",
      properties: { to: { type: "string", description: "Character id." }, reason: { type: "string" } },
      required: ["to"],
    },
  },
  consult: {
    name: "consult",
    description: "Privately ask another character on stage a question and get their answer before you reply. The user does not hear it.",
    parameters: {
      type: "object",
      properties: { to: { type: "string", description: "Character id." }, question: { type: "string" } },
      required: ["to", "question"],
    },
  },
  get_time: {
    name: "get_time",
    description: "Get the current local date and time.",
    parameters: { type: "object", properties: {} },
  },
  ...HAND_TOOLS,
};

export interface ToolContext {
  me: Character;
  scopes: string[];
  myScope: string;
  sharedScope: string;
  onStage: Character[];
  memory: MemoryStore;
  memoryEnabled: boolean;
  remembered: (items: MemoryItem[]) => void;
  handoff: (to: string, reason: string) => boolean;
  consult: (to: string, question: string) => Promise<string>;
  hands: HandContext;
}

export function toolsFor(me: Character, onStage: Character[], memoryEnabled: boolean, handsEnabled = true): ToolDef[] {
  // whoever can tell the time can tell the weather (characters saved before it existed too)
  const names = me.tools.includes("get_time") && !me.tools.includes("get_weather") ? [...me.tools, "get_weather"] : [...me.tools];
  // and whoever can turn the music up can turn the computer's volume to 40
  if (names.includes("media_control") && !names.includes("pc_control")) names.push("pc_control");
  // and whoever can open Chrome can open it as one of your profiles
  if (names.includes("open_app") && !names.includes("open_browser_profile")) names.push("open_browser_profile");
  return names
    .filter((t) => (t in HAND_TOOLS ? handsEnabled : true))
    .filter((t) => (t === "handoff" || t === "consult" ? onStage.length > 1 : true))
    .filter((t) => (["remember", "recall", "forget"].includes(t) ? memoryEnabled : true))
    .map((t) => TOOL_DEFS[t])
    .filter(Boolean);
}

export async function runTool(name: string, args: Record<string, any>, ctx: ToolContext): Promise<string> {
  switch (name) {
    case "remember": {
      if (!ctx.memoryEnabled) return "Memory is switched off.";
      const text = String(args.text ?? "").trim();
      if (text.length < 3) return "Nothing to remember.";
      const scope = args.private || !ctx.me.memory.shareWithScene ? ctx.myScope : ctx.sharedScope;
      const { item, merged } = await ctx.memory.add({ text, scope, importance: Number(args.importance) || 5, kind: "fact", source: ctx.me.id });
      ctx.remembered([item]);
      return merged ? `Updated an existing memory: ${item.text}` : `Saved: ${item.text}`;
    }
    case "recall": {
      if (!ctx.memoryEnabled) return "Memory is switched off.";
      let found = await ctx.memory.recall(String(args.query ?? ""), { scopes: ctx.scopes, k: 6, minRelevance: 0.12 });
      // Broad questions ("what do you know about me?") match nothing lexically: fall back to what matters most.
      if (!found.length) found = await ctx.memory.recall("", { scopes: ctx.scopes, k: 6, weights: { relevance: 0, recency: 0.4, importance: 1 } });
      if (!found.length) return "No memories found.";
      return "Memories:\n" + found.map((m) => `- ${m.text}`).join("\n");
    }
    case "forget": {
      if (!ctx.memoryEnabled) return "Memory is switched off.";
      const gone = await ctx.memory.forgetMatching(String(args.query ?? ""), ctx.scopes);
      return gone ? `Forgot: ${gone.text}` : "No matching memory found.";
    }
    case "handoff": {
      const to = String(args.to ?? "").toLowerCase();
      const target = ctx.onStage.find((c) => c.id === to || c.name.toLowerCase() === to);
      if (!target || target.id === ctx.me.id) return `No one called ${to} is on stage.`;
      ctx.handoff(target.id, String(args.reason ?? "they know this best"));
      return `Handing off to ${target.id} (${target.name}). Say one short line to introduce them; they will answer next.`;
    }
    case "consult": {
      const to = String(args.to ?? "").toLowerCase();
      const target = ctx.onStage.find((c) => c.id === to || c.name.toLowerCase() === to);
      if (!target || target.id === ctx.me.id) return `No one called ${to} is on stage.`;
      const answer = await ctx.consult(target.id, String(args.question ?? ""));
      return `${target.name} says: ${truncate(answer, 800)}`;
    }
    case "get_time": {
      return new Date().toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
    }
    default:
      if (name in HAND_TOOLS) return runHand(name, args, ctx.hands);
      return `Unknown tool ${name}.`;
  }
}
