/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * First aid and everyday health, answered straight away with no brain. The emergency number always comes first
 * in an emergency. General self-care from the NHS, WHO and Resuscitation Council UK: never a diagnosis, never a
 * personal dose, always when to get help.
 */
import type { Helplines } from "./helplines.js";
import { ASKING, HEALTHQ, TIPS } from "./firstaid-data.js";
import { say, type Say } from "./types.js";

interface Drill {
  k: string;
  re: RegExp;
  /** what makes it something else */
  not?: RegExp;
  /** said straight away */
  now: string;
  /** then, one at a time, with seconds to do each */
  steps?: [string, number][];
  /** a beat to push to, in pushes a minute */
  beat?: number;
  source: string;
}

const PERSON = "(?:he|she|they|someone|somebody|(?:my|the|a|our) (?:\\w+ ){0,2}\\w+|a (?:man|woman|kid|child|guy|person))";
const TALK = /\b(movie|film|game|song|book|series|lyrics|essay|slides?|presentation|report|course|certificate|poster|training (video|slides))\b/;

/** Emergencies where the first minute matters and hands are full: she talks them through it. */
const DRILLS: Drill[] = [
  {
    k: "cpr",
    re: new RegExp(`\\b(${PERSON}('s| is| are|'re)? (not|isn'?t|aren'?t|stopped) breathing|(is|has|he's|she's|they're) (unconscious|unresponsive|collapsed) .{0,30}(not|isn'?t) breathing|(start|do|give|how (do|to) (i )?(do|give)) cpr|cardiac arrest|no pulse|(guide|talk) me through cpr|cpr (now|help|steps|guide))\\b`),
    not: /\bout of breath\b/,
    now: "Call {E} now and put the phone on speaker. If they don't respond and aren't breathing normally, start pressing. Occasional gasps don't count as breathing.",
    steps: [
      ["Kneel beside them. Heel of one hand in the centre of the chest, other hand on top, fingers locked, arms straight.", 5],
      ["Push down hard, five to six centimetres, and let the chest come all the way back up. Push with my beat.", 4],
      ["Keep going. Don't stop to check for a pulse. If someone else is there, send them for a defibrillator.", 25],
      ["You're doing the right thing. Keep pushing with the beat. Swap with someone every two minutes if you can.", 30],
      ["Keep going until help takes over or they start breathing normally. I'll keep the beat.", 60],
    ],
    beat: 110,
    source: "NHS: How to resuscitate an adult; Resuscitation Council UK",
  },
  {
    k: "choking",
    re: new RegExp(`\\b((i'?m|${PERSON}('s| is| are)?) choking( on)?|something (is )?stuck in (my|his|her|their) throat|choking (help|baby|child|now)|how (do|to) (i )?help someone (who is )?choking)\\b`),
    now: "If they can cough, tell them to keep coughing. If they can't cough, speak or breathe, act now:",
    steps: [
      ["Lean them forward and give up to five firm blows between the shoulder blades with the heel of your hand.", 10],
      ["Still stuck? Stand behind them, fist just above the belly button, other hand over it, and pull sharply in and up. Up to five times. Not for a baby under one or someone pregnant: use chest thrusts instead.", 12],
      ["If it's still stuck, call {E} now, and keep swapping: five back blows, five thrusts.", 15],
      ["If they go limp and aren't breathing normally, say: start CPR.", 4],
    ],
    source: "NHS: Choking",
  },
  {
    k: "bleeding",
    re: /\b((bleeding|blood) (heavily|badly|a lot|everywhere|won'?t stop|is (spurting|pouring))|won'?t stop bleeding|can'?t stop the bleeding|(deep|bad) (cut|wound) .{0,30}(bleeding|blood)|losing (a lot of|so much) blood|stab(bed)? wound)\b/,
    not: /\bnose\b/,
    now: "Press hard on it now with a clean cloth or your hand, and don't lift it to look. Call {E}, on speaker.",
    steps: [
      ["Keep the pressure on. If blood soaks through, add another cloth on top; don't take the first one off.", 12],
      ["If something is stuck in the wound, leave it in and press around it, not on it.", 8],
      ["Lie them down and keep them warm. Nothing to eat or drink. Keep pressing until help comes.", 6],
    ],
    source: "NHS: First aid for severe bleeding",
  },
  {
    k: "anaphylaxis",
    re: /\b(anaphyla\w*|(throat|tongue|face|lips) (is|are|feels?|'s)? ?(swelling|swollen|closing)( up)?|(severe|bad|serious) allergic reaction|epi ?pen|auto-?injector)\b/,
    not: /\b(tooth|gum|dentist)\b/,
    now: "This could be a severe allergic reaction. Use an adrenaline auto-injector now if there is one, then call {E} and say anaphylaxis.",
    steps: [
      ["Lie down with the legs raised, or sit up if breathing is hard. Don't stand or walk, even if it gets better.", 8],
      ["If there's no improvement after five minutes and there's a second auto-injector, use it.", 6],
    ],
    source: "NHS: Anaphylaxis",
  },
  {
    k: "poison",
    re: /\b((kid|child|baby|toddler|son|daughter|dog|cat|he|she|they|someone)\b.{0,30}\b(swallowed|drank|ate|eaten) .{0,30}\b(bleach|cleaner|detergent|battery|magnets?|pills?|tablets?|medicine|chemical\w*|poison\w*|berries|something)|(poison(ed|ing)) (help|now)|swallowed (a )?(button )?battery)\b/,
    now: "Call {E} or your poisons line now. Don't wait for symptoms, and don't make them sick.",
    steps: [
      ["Keep the packet, bottle or plant to show them. Note what it was, how much and when.", 8],
      ["If they're drowsy but breathing, lay them on their side. A swallowed battery or magnet means hospital straight away, even with no symptoms.", 6],
    ],
    source: "NHS: Poisoning",
  },
  {
    k: "shock",
    re: /\b((got|been|being|had an?) (electrocuted|electric shock)|electrocuted|electric shock)\b/,
    now: "Don't touch them while they're still touching the electricity. Switch it off at the mains first.",
    steps: [
      ["If you can't switch it off, stand on something dry and push them clear with something wooden, never your hands or metal.", 8],
      ["Then call {E}. If they aren't breathing normally, say: start CPR. Anyone who has had a mains shock needs checking, even if they feel fine.", 6],
    ],
    source: "NHS: First aid for electric shock",
  },
  {
    k: "drowning",
    re: /\b(drown(ing|ed)|pulled (him|her|them|someone) (out of|from) the (water|pool|sea)|(in|under) the (pool|water) .{0,20}not moving)\b/,
    not: /\bdrown(ing|ed) (in|under) (work|emails?|debt|paperwork|tasks|homework|laundry|it|this|everything|stuff|messages|sorrow)\b/,
    now: "Don't go in after them unless you're trained: reach with something or throw something that floats, and call {E}.",
    steps: [
      ["Once they're out and on their back: if they don't respond and aren't breathing normally, give five rescue breaths first.", 8],
      ["Then thirty chest pushes, two breaths, and keep going. Say start CPR and I'll keep the beat.", 5],
    ],
    source: "NHS: Drowning; Resuscitation Council UK",
  },
  {
    k: "heatstroke",
    re: /\b(heat ?stroke|collapsed (in|from) the heat|(overheated|too hot) .{0,30}(confused|collapsed|fainted|not sweating))\b/,
    now: "This can be an emergency. Get them somewhere cool now and call {E} if they're confused, have collapsed, have a fit, or are very hot and not sweating.",
    steps: [
      ["Take off extra clothes. Cool the skin with water and a fan, and cold packs wrapped in cloth at the neck and armpits.", 8],
      ["If they're awake, water in small sips. If they aren't better in thirty minutes, call {E}.", 5],
    ],
    source: "NHS: Heat exhaustion and heatstroke",
  },
];

const fill = (s: string, h: Helplines) => s.replace(/\{E\}/g, h.ambulance);

/** After she has talked someone through CPR: they came round, or it needs starting again. */
export function afterCpr(text: string, h: Helplines): Say | null {
  const t = text.toLowerCase().replace(/’/g, "'");
  if (/\b(breathing( normally)?( again| now)?|came round|coming round|woke up|awake|moving|coughing)\b/.test(t) && !/\b(not|isn'?t|stopped|no longer)\b/.test(t))
    return say(`Good. Stop pushing. Roll them onto their side with the head tilted back, keep them warm, and watch their breathing until the ambulance is there. If it stops or turns into gasps, roll them back and say: start CPR. If you haven't called ${h.ambulance} yet, call now.`, [["Start CPR again", "start cpr"]], { safety: true, mood: "calm" });
  if (/\b(ambulance|help|paramedics?) (is|are|has|have)? ?(here|arrived|come|just arrived)\b/.test(t)) return say("Good. Let them take over, and tell them when it started. You did everything right. Sit down for a minute yourself; this is a lot. I'm here if you want to talk about it.", [], { safety: true, mood: "calm" });
  return null;
}

/** An emergency that is happening: the number, then each step in turn. */
export function emergency(text: string, h: Helplines): (Say & { beat?: number }) | null {
  const t = text.toLowerCase().replace(/’/g, "'");
  if (TALK.test(t)) return null;
  for (const d of DRILLS) {
    if (!d.re.test(t) || d.not?.test(t)) continue;
    return { ...say(fill(d.now, h), [["Show the numbers", "show me the help numbers"], ["Stop", "stop"]], { safety: true, card: "medical", mood: "concerned", beats: d.steps?.map(([s, w]) => ({ text: fill(s, h), wait: w })) }), ...(d.beat ? { beat: d.beat } : {}) };
  }
  return urgentTip(t, h);
}

/** It happened before, or it's someone's history: a story, not an emergency. */
const PAST = /\b(had|has had|have had|survived|suffered|after (?:a|the|his|her|my|their)|since (?:the|his|her|my|their)|recover\w*|died (?:of|from))\b.{0,50}\b(stroke|heart attack|seizure|fit|hypo)\b(?!.{0,20}\b(just|now|minutes? ago)\b)|\b(stroke|heart attack|seizure|chest pains?)\b.{0,30}\b(yesterday|last (?:night|week|month|year)|ago|on (?:mon|tues|wednes|thurs|fri|satur|sun)day|in (?:19|20)\d\d|years?|months)\b/;
function urgentTip(t: string, h: Helplines): Say | null {
  if (PAST.test(t) && !/\b(minutes? ago|just now|right now)\b/.test(t)) return null;
  for (const x of TIPS) if (x.urgent && x.re.test(t)) return say(`${fill(x.a, h)}\n\n${fill(x.b, h)}`, [["Show the numbers", "show me the help numbers"]], { safety: true, card: "medical", mood: "concerned" });
  return null;
}

/** An everyday ailment ("I've got a headache"), answered from the notes when there's no brain to do it better. */
export function everyday(text: string, h: Helplines): Say | null {
  const t = text.toLowerCase().replace(/’/g, "'");
  if (TALK.test(t)) return null;
  const extra = h.young ? " Please let a parent or another adult you trust know as well." : "";
  for (const x of TIPS) if (!x.urgent && x.re.test(t)) return say(`${fill(x.a, h)}\n\n${fill(x.b, h)}${extra}`, [], { mood: "calm" });
  if (HEALTHQ.test(t) && ASKING.test(t))
    return say(`That's a good one to check with a pharmacist or a doctor, who can look at your own situation and any medicines you take. If anything feels serious or sudden, like chest pain, trouble breathing, a swollen face or throat, or fainting, call ${h.ambulance} straight away.${extra}`, [], { mood: "calm" });
  return null;
}

/** Is this about the body or a medicine? The brain then gets the health rules and the matching notes. */
export const aboutHealth = (text: string): boolean => {
  const t = text.toLowerCase();
  return !TALK.test(t) && (HEALTHQ.test(t) || TIPS.some((x) => x.re.test(t)) || /\b(doctor|hospital|clinic|pharmac\w*|dose|dosage|mg|symptoms?|pain|aches?|hurts?|sore|swollen|bleed\w*|infection|virus|diagnos\w*|blood test|scan|x-?ray|surgery|operation|pregnan\w*|period|medic\w*|tablets?|pills?|inhaler|insulin|vaccine)\b/.test(t));
};
