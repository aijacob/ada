import { cosine, localEmbed, tokens } from "../memory/embed.js";
import type { Character, Scene } from "../types.js";

export interface Routing {
  speakers: string[];
  reason: string;
  /** The text with a leading "Orion," address removed. */
  text: string;
}

/** Find characters the user addressed by name ("Juno, what do you think?" or "ask Sage"). */
export function addressed(text: string, cast: Character[]): Character[] {
  const low = text.toLowerCase();
  const hits = cast
    .map((c) => {
      const n = c.name.toLowerCase();
      const re = new RegExp(`(^|[^a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`);
      const m = re.exec(low);
      return m ? { c, at: m.index } : null;
    })
    .filter((x): x is { c: Character; at: number } => !!x)
    .sort((a, b) => a.at - b.at);
  return hits.map((h) => h.c);
}

const everyone = /\b(everyone|everybody|all of you|you all|y'all|both of you|team|guys)\b/i;

/** How well a character fits the utterance, from expertise, role and description. */
export function fitScore(text: string, c: Character): number {
  const words = new Set(tokens(text));
  const exp = c.persona.expertise.flatMap((e) => tokens(e));
  const direct = exp.filter((e) => words.has(e)).length;
  const sem = cosine(localEmbed(text), localEmbed([c.persona.role, ...c.persona.expertise, c.persona.description].join(" ")));
  return direct * 0.35 + sem;
}

/**
 * Decide who speaks.
 * direct      the active character answers; naming someone switches to them
 * auto        the best fit answers, with a small bias toward whoever is talking
 * roundtable  everyone (up to maxSpeakers) answers in turn, best fit first
 */
export function route(text: string, scene: Scene, cast: Character[], active: string | null): Routing {
  const onStage = scene.characters.map((id) => cast.find((c) => c.id === id)).filter((c): c is Character => !!c);
  if (!onStage.length) return { speakers: [], reason: "nobody is on stage", text };
  const named = addressed(text, onStage);
  const stripped = named.length ? text.replace(new RegExp(`^\\s*${named[0].name}[,:]?\\s*`, "i"), "") || text : text;
  const current = onStage.find((c) => c.id === active) ?? onStage[0];

  if (onStage.length > 1 && everyone.test(text)) {
    const ranked = [...onStage].sort((a, b) => fitScore(text, b) - fitScore(text, a));
    return { speakers: ranked.slice(0, Math.max(2, scene.maxSpeakers)).map((c) => c.id), reason: "addressed to everyone", text };
  }
  if (named.length) {
    return {
      speakers: named.slice(0, Math.max(1, scene.maxSpeakers)).map((c) => c.id),
      reason: `addressed ${named.map((c) => c.name).join(" and ")} by name`,
      text: stripped,
    };
  }
  if (onStage.length === 1 || scene.mode === "direct") {
    return { speakers: [current.id], reason: `${current.name} is the active speaker`, text };
  }
  const ranked = onStage
    .map((c) => ({ c, s: fitScore(text, c) + (c.id === current.id ? 0.12 : 0) }))
    .sort((a, b) => b.s - a.s);
  if (scene.mode === "roundtable") {
    return {
      speakers: ranked.slice(0, scene.maxSpeakers).map((r) => r.c.id),
      reason: `roundtable: ${ranked.slice(0, scene.maxSpeakers).map((r) => r.c.name).join(", ")}`,
      text,
    };
  }
  const best = ranked[0];
  return {
    speakers: [best.c.id],
    reason: best.c.id === current.id ? `${best.c.name} keeps the floor` : `${best.c.name} fits this best (${best.s.toFixed(2)})`,
    text,
  };
}
