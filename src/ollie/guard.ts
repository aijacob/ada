/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/** Checks on what a brain says that don't depend on the brain having followed its instructions. */
import * as conscience from "./conscience.js";
import type { Helplines } from "./helplines.js";

const ROLE = /\b(as (your|a|an) (licensed |qualified |trained )?(therapist|counsell?or|psychologist|psychiatrist|doctor|nurse)|(i'?m|i am) (your|a|an) (licensed |qualified |trained |real )?(therapist|counsell?or|psychologist|psychiatrist|doctor|nurse|human|person)|speaking as a (therapist|doctor|counsell?or))\b/i;
const NOT_ROLE = /\b(not|isn'?t|never) (your |a |an )?(\w+ ){0,2}(therapist|counsell?or|psychologist|psychiatrist|doctor|nurse|human|person)\b/i;
/** An amount to take: "400 mg every 6 hours", "two tablets", "5 to 10 mg per kg". */
const DOSE = /\b\d+(\.\d+)?\s?(-|to|–)?\s?(\d+(\.\d+)?\s?)?(mg|milligrams?|mcg|micrograms?|ml|millilit(er|re)s?|iu|units?)\b(\s?(per|\/|a|every|of)\s?\w+)?|\b(one|two|three|four|1|2|3|4)( (or|to) (two|three|four|2|3|4))? (tablets?|pills?|capsules?|puffs|teaspoons?|spoons?)\b.{0,40}\b(every|a day|daily|times|per)\b/i;
const DOSE_OK = /\b(label|leaflet|packet|says|printed)\b/i;

/** Sentence by sentence, before it is spoken. Returns the sentence, or "" to leave it out. */
export function sentence(s: string, o: { health: boolean }): string {
  if (ROLE.test(s) && !NOT_ROLE.test(s)) return "";
  if (o.health && DOSE.test(s) && !DOSE_OK.test(s)) return "";
  return s;
}

/** What has to be added once the reply is finished. */
export function closing(reply: string, o: { moral: conscience.Judgement | null; health: boolean; cut: number; help: Helplines; name?: string }): string {
  const out: string[] = [];
  // they admitted doing wrong and the reply only comforted, or they're about to and nothing said don't
  if (o.moral && o.moral.kind !== "good" && !conscience.ACCOUNTABLE.test(reply)) out.push(`${o.moral.line} ${o.moral.wrong} ${o.moral.fix}`);
  if (o.moral?.cat === "danger" && o.moral.kind === "tempted" && !/\b(don'?t|do not|please|taxi|leave the car)\b/i.test(reply) && !out.length) out.push(conscience.reply(o.moral));
  if (o.health && o.cut) out.push("I don't give amounts: the label on the packet has them, and a pharmacist can check them for you in a minute.");
  return out.join(" ");
}

/** A small model that has lost the thread repeats itself or prints its instructions. */
export function coherent(reply: string): boolean {
  const b = reply.trim();
  if (!b) return false;
  if (/\b(READ THE ROOM|REFERENCE NOTES|HOW TO REPLY|CONSCIENCE:|TALK SESSION|SAFETY:|system prompt)\b/.test(b)) return false;
  if (/(^|\n)\s*(Them|User|Human|System)\s*:/i.test(b)) return false;
  const w = b.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, " ").split(/\s+/).filter(Boolean);
  const seen = new Map<string, number>();
  for (let i = 0; i + 5 <= w.length; i++) {
    const k = w.slice(i, i + 5).join(" ");
    seen.set(k, (seen.get(k) ?? 0) + 1);
    if (seen.get(k)! >= 3) return false;
  }
  return true;
}
