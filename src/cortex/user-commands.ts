import type { UserCommand } from "../config.js";

/**
 * Custom voice commands from Settings → Commands. Phrases are plain words with
 * {slots}: "message {name} on whatsapp saying {text}". Matching is exact and
 * runs before any model, so a command always does the same thing.
 */
export interface CommandMatch {
  command: UserCommand;
  slots: Record<string, string>;
  phrase: string;
}

const FILLER = /^(?:(?:hey|hi|ok|okay)\s+)?(?:ada[,\s]+)?(?:please\s+|can you\s+|could you\s+|would you\s+)?/i;

function clean(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”"]/g, "")
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(FILLER, "")
    .replace(/\s+please$/, "")
    .trim();
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function compile(phrase: string): { re: RegExp; slots: string[] } {
  const slots: string[] = [];
  const body = phrase
    .toLowerCase()
    .trim()
    .split(/(\{[a-z_][a-z0-9_]*\})/i)
    .map((part) => {
      const m = part.match(/^\{([a-z_][a-z0-9_]*)\}$/i);
      if (m) {
        slots.push(m[1]);
        return "(.+?)";
      }
      return esc(part).replace(/\s+/g, "\\s+");
    })
    .join("");
  return { re: new RegExp(`^${body}$`, "i"), slots };
}

export function matchCommand(text: string, commands: UserCommand[]): CommandMatch | null {
  const t = clean(text);
  // Keep the original casing for slot values (names, message text).
  const original = text.trim().replace(/[.!?]+$/, "").replace(FILLER, "").replace(/\s+please$/i, "").trim();
  let best: CommandMatch | null = null;
  for (const command of commands) {
    if (!command.enabled) continue;
    for (const phrase of command.phrases) {
      const { re, slots } = compile(phrase);
      const m = t.match(re);
      if (!m) continue;
      const om = original.match(re);
      const values: Record<string, string> = {};
      slots.forEach((name, i) => (values[name] = (om?.[i + 1] ?? m[i + 1]).trim()));
      // Prefer the most specific phrase (fewest slots, then longest literal text).
      const literal = phrase.replace(/\{[^}]+\}/g, "").length;
      const score = literal - slots.length * 5;
      const bestScore = best ? best.phrase.replace(/\{[^}]+\}/g, "").length - Object.keys(best.slots).length * 5 : -Infinity;
      if (score > bestScore) best = { command, slots: values, phrase };
    }
  }
  return best;
}

export function fill(template: string, slots: Record<string, string>): string {
  return template.replace(/\{([a-z_][a-z0-9_]*)\}/gi, (_m, k) => slots[k] ?? "");
}
