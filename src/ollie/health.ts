/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * Everyday health, kept on this computer: medicine reminders in the person's own words, a log of how the body has
 * been, a page to take to the doctor, and two free public sources anyone can check: the official US label for a
 * medicine (openFDA, the same text as DailyMed) and plain-language health topics from MedlinePlus.
 *
 * She never works out a dose. The label is shown as the label, with its source and its date.
 */
import { newId } from "../util/misc.js";
import type { Helplines } from "./helplines.js";
import type { Journal, Medicine } from "./journal.js";
import { cap, clip, say, type Say } from "./types.js";

const plain = (s: string) => s.trim().replace(/’/g, "'").replace(/^(?:(?:hey |ok |okay )?ada[,\s]+)/i, "").replace(/^(?:please |can you |could you |would you )+/i, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");
const MED = "(?:medicine|medication|meds|tablets?|pills?|vitamins?|supplements?|inhaler|insulin|antibiotics?|drops|injection)";

/** "8", "8 am", "half past nine", "21:30", "morning" → "08:00" */
export function clock(s: string): string | null {
  const t = s.toLowerCase().trim();
  const named: Record<string, string> = { morning: "08:00", "in the morning": "08:00", breakfast: "08:00", noon: "12:00", midday: "12:00", lunch: "13:00", lunchtime: "13:00", afternoon: "15:00", evening: "19:00", "in the evening": "19:00", dinner: "19:00", night: "21:00", "at night": "21:00", bedtime: "22:00", midnight: "00:00" };
  const key = t.replace(/^(at|with|before|after|every|each|the)\s+/g, "");
  if (named[key]) return named[key];
  const W: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const m = /^(?:at )?(half past |quarter past |quarter to )?(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?|o'?clock)?(?: in the (morning|afternoon|evening)| at (night))?$/.exec(t);
  if (!m) return null;
  let h = W[m[2]] ?? Number(m[2]);
  let min = Number(m[3] ?? 0);
  if (h > 23 || min > 59) return null;
  const pm = /p/.test(m[4] ?? "") || m[5] === "afternoon" || m[5] === "evening" || !!m[6];
  const am = /^a/.test(m[4] ?? "") || m[5] === "morning";
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  if (m[1] === "half past ") min = 30;
  if (m[1] === "quarter past ") min = 15;
  if (m[1] === "quarter to ") (h = (h + 23) % 24), (min = 45);
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
const spoken = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};
const listed = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const today = (at: number, now = new Date()) => new Date(at).toDateString() === now.toDateString();

export class Health {
  constructor(private journal: Journal, private help: Helplines) {}

  get medicines(): Medicine[] {
    return this.journal.all.medicines;
  }

  /** The everyday health requests that need no brain, or null. */
  ask(text: string): Say | null {
    const p = plain(text);
    const t = p.toLowerCase();

    // "remind me to take my vitamin D at 9 am every day", "remind me about my tablets at 8 and 20:00 daily"
    let m = /^(?:remind me (?:every day |daily )?(?:to take|about|for)|add (?:a )?(?:medicine|medication) reminder for|i (?:need to |have to )?take) (?:my |the )?(.{2,60}?)(?: (every ?day|daily|each day))? (?:at|every (?=morning|evening|night)|in the (?=morning|evening|afternoon)|with (?=breakfast|lunch|dinner)|before (?=bed)) ?(.{1,60}?)(?: (?:every ?day|daily|each day|every (?:morning|evening|night)))?$/i.exec(p);
    if (m) {
      const daily = !!m[2] || /\b(every ?day|daily|each day|every (morning|evening|night)|in the (morning|evening|afternoon)|with (breakfast|lunch|dinner))\b/i.test(p);
      const isMed = new RegExp(`\\b${MED}\\b`, "i").test(m[1]) || /^(remind me (every day |daily )?to take|add|i )/i.test(p);
      const times = m[3].split(/,|\band\b/).map((x) => clock(x.replace(/\b(every ?day|daily)\b/i, "").trim())).filter((x): x is string => !!x);
      if (isMed && daily && times.length && !/\b(photo|picture|screenshot|break|call|bus|taxi|train|rubbish|bin|dog|kids?|walk|bath|shower|nap|class|course|train)\b/i.test(m[1])) return this.addMedicine(m[1], times);
    }
    if (/^(?:what|which) (?:medicines?|medications?|meds|tablets|pills) (?:do i take|am i on|do i have)|^(?:list|show)(?: me)? my (?:medicines?|medications?|meds)$|^my (?:medicines|medications|meds)$/.test(t)) return say(this.medicineLine());
    m = new RegExp(`^(?:stop reminding me (?:about|to take)|remove|delete|forget) (?:my )?(.{2,50}?)(?: reminders?)?$`, "i").exec(p);
    if (m) {
      const hit = this.find(m[1]);
      if (hit) {
        this.journal.all.medicines = this.medicines.filter((x) => x !== hit);
        this.journal.save();
        return say(`Okay, no more reminders for ${hit.name}. If you're thinking of stopping it, check with the doctor or pharmacist who gave it to you first.`);
      }
    }
    m = new RegExp(`^(?:i(?:'ve| have)? (?:just )?(?:took|taken|had)|i did take|mark) (?:my |the )?(.{2,50}?)(?: as taken| already| just now)?$`, "i").exec(p);
    if (m) {
      const all = new RegExp(`^${MED}$`, "i").test(m[1]) || /^(them|it|all of them)$/i.test(m[1]);
      const due = all ? this.waiting() : [this.find(m[1])].filter((x): x is Medicine => !!x);
      if (due.length) {
        for (const x of due) x.taken = [Date.now(), ...x.taken].slice(0, 400);
        this.journal.save();
        return say(`Noted: ${listed(due.map((x) => x.name))}, taken at ${spoken(new Date().toTimeString().slice(0, 5))}.`);
      }
    }
    m = new RegExp(`^(?:did i|have i) (?:take|taken|had) (?:my |the )?(.{2,50}?)(?: today| yet| already)*$`, "i").exec(p);
    if (m && this.medicines.length) {
      const list = new RegExp(`^${MED}$`, "i").test(m[1]) ? this.medicines : [this.find(m[1])].filter((x): x is Medicine => !!x);
      if (list.length)
        return say(list.map((x) => {
          const last = x.taken[0];
          return last && today(last) ? `Yes, you told me you took ${x.name} at ${spoken(new Date(last).toTimeString().slice(0, 5))}.` : `You haven't told me you took ${x.name} today. If you can't remember either, don't take it twice to be safe: check the leaflet or ask a pharmacist.`;
        }).join(" "));
    }

    // "log a headache, 6 out of 10", "note that my back hurts"
    m = /^(?:log|note|record|write down|add to my health log)(?: down)?(?: that)?:? (?:(?:i have|i've got|i had|i have had|my symptoms?:?|a |an )\s*)*(.{3,120})$/i.exec(p);
    if (m && /\b(headache|migraine|pain|ache|aches|hurts?|sore|nausea|sick|dizz\w*|tired|fatigue|rash|fever|temperature|cough|cold|cramps?|blood pressure|heart rate|sugar|glucose|weight|palpitations|swell\w*|numb\w*|tingl\w*|itch\w*|vomit\w*|diarrh\w*|constipat\w*|bleed\w*|breathless\w*|anxiety|panic attack|insomnia|slept|sleep|period|symptoms?)\b/i.test(m[1])) {
      const lv = /\b(10|\d) ?(?:out of|\/) ?10\b/.exec(m[1]);
      const what = m[1].replace(/,? ?\(?\b(10|\d) ?(?:out of|\/) ?10\b\)?/, "").trim();
      this.journal.all.symptoms = [{ at: Date.now(), what: clip(what, 120), ...(lv ? { level: Number(lv[1]) } : {}) }, ...this.journal.all.symptoms].slice(0, 2000);
      this.journal.save();
      const n = this.journal.all.symptoms.filter((s) => Date.now() - s.at < 14 * 86_400_000 && s.what.toLowerCase().split(/\W+/).some((w) => w.length > 4 && what.toLowerCase().includes(w))).length;
      return say(`Logged: ${clip(what, 80)}${lv ? `, ${lv[1]} out of 10` : ""}.${n >= 4 ? ` That's ${n} times in two weeks. It's worth showing a doctor; I can put the log on one page for you.` : ""}`);
    }
    if (/^(?:show|read|what'?s in|open)(?: me)? my (?:health|symptoms?) (?:log|diary|journal)$|^how has my (?:health|body) been$/.test(t)) return say(this.logLine());
    return null;
  }

  addMedicine(name: string, times: string[], note?: string): Say {
    const n = cap(clip(name.replace(/^(?:my|the)\s+/i, ""), 60));
    const had = this.find(n);
    const med: Medicine = { id: had?.id ?? newId("m_"), name: n, times: [...new Set(times)].sort(), on: true, taken: had?.taken ?? [], ...(note || had?.note ? { note: note ?? had?.note } : {}) };
    this.journal.all.medicines = [...this.medicines.filter((x) => x !== had), med].slice(-60);
    this.journal.save();
    return say(`Okay. I'll remind you about ${n} every day at ${listed(med.times.map(spoken))}. Tell me when you've taken it and I'll keep track.`);
  }

  private find(name: string): Medicine | undefined {
    const w = name.toLowerCase().replace(/^(my|the)\s+/, "").trim();
    return this.medicines.find((m) => m.name.toLowerCase() === w) ?? this.medicines.find((m) => m.name.toLowerCase().includes(w) || w.includes(m.name.toLowerCase()));
  }
  /** due today and not marked taken since their last time */
  private waiting(now = new Date()): Medicine[] {
    const hm = now.toTimeString().slice(0, 5);
    const due = this.medicines.filter((m) => {
      const last = m.times.filter((t) => t <= hm).pop();
      if (!last) return false;
      const at = new Date(now);
      at.setHours(Number(last.slice(0, 2)), Number(last.slice(3)), 0, 0);
      return !m.taken.some((t) => t >= at.getTime() - 45 * 60_000);
    });
    return due.length ? due : this.medicines.filter((m) => !m.taken.some((t) => today(t, now)));
  }
  medicineLine(): string {
    if (!this.medicines.length) return "I don't have any medicines noted. Say, for example: remind me to take my vitamin D every day at 9 am.";
    return `You have ${listed(this.medicines.map((m) => `${m.name} at ${listed(m.times.map(spoken))}`))}.`;
  }

  /** Called every minute: what to say now, or "". Each time is said once, and once more half an hour later if it wasn't marked. */
  tick(now = new Date()): string {
    const hm = now.toTimeString().slice(0, 5);
    const key = `${now.toDateString()} ${hm}`;
    const say1 = this.medicines.filter((m) => m.on && m.times.includes(hm) && m.told !== key);
    const back = new Date(now.getTime() - 30 * 60_000).toTimeString().slice(0, 5);
    const say2 = this.medicines.filter((m) => m.on && m.times.includes(back) && m.told !== key && !m.taken.some((t) => now.getTime() - t < 75 * 60_000));
    for (const m of [...say1, ...say2]) m.told = key;
    if (!say1.length && !say2.length) return "";
    this.journal.save();
    const name = (m: Medicine) => `${m.name}${m.note ? ` (${m.note})` : ""}`;
    if (say1.length) return `It's ${spoken(hm)}. Time for your ${listed(say1.map(name))}. Tell me when you've taken it.`;
    return `Did you take your ${listed(say2.map(name))}? Tell me and I'll note it.`;
  }

  logLine(): string {
    const xs = this.journal.all.symptoms.filter((s) => Date.now() - s.at < 30 * 86_400_000);
    if (!xs.length) return "Your health log is empty. Say, for example: log a headache, 6 out of 10.";
    const n = new Map<string, number>();
    for (const s of xs) n.set(s.what.toLowerCase(), (n.get(s.what.toLowerCase()) ?? 0) + 1);
    const top = [...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, c]) => `${w}${c > 1 ? `, ${c} times` : ""}`);
    return `In the last month you've logged ${xs.length} ${xs.length === 1 ? "thing" : "things"}: ${listed(top)}. The newest was ${clip(xs[0].what, 80)} on ${new Date(xs[0].at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}.\n\n${xs.slice(0, 40).map((s) => `${new Date(s.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}: ${s.what}${s.level !== undefined ? ` (${s.level}/10)` : ""}`).join("\n")}`;
  }

  /** One page to take to a doctor: only what they logged, no interpretation. */
  doctorPage(o: { name?: string; reason?: string; days?: number } = {}): string {
    const days = o.days ?? 30;
    const since = Date.now() - days * 86_400_000;
    const d = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    const j = this.journal.all;
    const L: string[] = [`# For my appointment`, "", `${o.name ? `${o.name}. ` : ""}Prepared ${d(Date.now())} from my own notes, covering the last ${days} days. Nothing here is a diagnosis.`, ""];
    L.push("## What I want to talk about", "", o.reason ? `- ${cap(o.reason)}` : "- ", "- When it started: ", "- What makes it better or worse: ", "- What I've tried: ", "- What worries me most: ", "");
    const sy = j.symptoms.filter((s) => s.at > since);
    if (sy.length) L.push("## What I've logged", "", ...sy.slice(0, 60).map((s) => `- ${d(s.at)}: ${s.what}${s.level !== undefined ? `, ${s.level} out of 10` : ""}`), "");
    if (j.medicines.length) L.push("## What I take", "", ...j.medicines.map((m) => `- ${m.name}, ${listed(m.times.map(spoken))}${m.note ? `. ${m.note}` : ""}`), "");
    const mo = j.moods.filter((m) => m.at > since);
    if (mo.length) L.push("## Mood", "", `- Average ${(mo.reduce((a, m) => a + m.score, 0) / mo.length).toFixed(1)} out of 10 over ${mo.length} notes`, "");
    const ch = j.checks.filter((c) => c.at > Date.now() - 180 * 86_400_000);
    if (ch.length) L.push("## Questionnaires (screening tools, not a diagnosis)", "", ...ch.slice(0, 10).map((c) => `- ${d(c.at)}: ${c.kind === "phq" ? "PHQ-9" : "GAD-7"} ${c.score} out of ${c.kind === "phq" ? 27 : 21} (${c.band})`), "");
    L.push("## Questions to ask", "", "- What do you think this could be, and what else could it be?", "- Do I need any tests?", "- What are my options, and what happens if I wait?", "- What should make me come back sooner?", "");
    return L.join("\n");
  }
}

/** Asking for the official text about a medicine or a condition, or for the page for the doctor. */
export function healthAsk(text: string): { name: string; args: Record<string, unknown> } | null {
  const p = plain(text);
  let m = /^(?:show|read|open|get|find|look up|give)(?: me)? (?:the )?(?:official )?(?:label|leaflet|medicine (?:info|information)|drug (?:info|label)|(?:info|information) (?:on|about) the medicine)(?: (?:for|of|on|about))? (.{2,50})$/i.exec(p) ?? /^(?:what are the )?side effects of (?:the )?(.{2,40})$/i.exec(p);
  if (m) return { name: "medicine_info", args: { name: m[1].replace(/^(?:my|the)\s+/i, "") } };
  m = /^(?:look up|tell me about|what does (?:the )?(?:medlineplus|nhs) say about|health (?:info|information) (?:on|about)) (?:the )?(?:condition |disease |illness )(?:called )?(.{2,60})$/i.exec(p) ?? /^(?:what are )?(?:the )?symptoms of (.{2,50})$/i.exec(p);
  if (m) return { name: "health_info", args: { topic: m[1] } };
  m = /^(?:make|write|prepare|create|get|do)(?: me)? (?:a |the |my )?(?:page|summary|notes?|list|sheet)(?: of my health| from my health log)? (?:for|to take to) (?:my |the )?(?:doctor|gp|appointment|doctor'?s appointment)(?:(?:'s)? (?:appointment|visit))?(?:[,:]? (?:about|for|because of) (.{3,160}))?$|^(?:help me )?(?:prepare|get ready) (?:me )?for (?:my |the )?(?:doctor'?s |gp )?(?:appointment|visit)(?: (?:with|to) (?:my |the )?(?:doctor|gp))?(?:[,:]? (?:about|because of) (.{3,160}))?$/i.exec(p);
  if (m) return { name: "doctor_page", args: m[1] || m[2] ? { reason: m[1] ?? m[2] } : {} };
  return null;
}

/** "How much ibuprofen can I give my two-year-old?": never answered with a number. Returns the medicine, or "". */
export function doseAsk(text: string): string | null {
  const t = plain(text).toLowerCase();
  if (/\b(caffeine|coffee|water|protein|sugar|salt|sleep|exercise)\b/.test(t)) return null;
  const m = /\b(?:how (?:much|many)|what(?:'s| is) the (?:right |correct |max(?:imum)? |safe )?(?:dose|dosage|amount)|(?:max(?:imum)?|right|correct|safe) (?:dose|dosage|amount)|what dose|can i (?:give|take) (?:two|2|three|3|four|4|more|double|another))\b(.*)$/.exec(t);
  if (!m) return null;
  const med = /\b(ibuprofen|paracetamol|acetaminophen|panadol|tylenol|calpol|nurofen|brufen|advil|aspirin|naproxen|antihistamines?|cetirizine|loratadine|melatonin|cough (?:syrup|medicine)|codeine|tramadol|diclofenac|voltaren|amoxicillin|antibiotics?|benadryl|zyrtec|claritin|omeprazole|metformin|insulin|xanax|valium|diazepam|sertraline|prozac|painkillers?|medicine|tablets?|pills?|sleeping (?:pills?|tablets?)|iron tablets?|vitamin [a-e]\d*)\b/.exec(t);
  return med ? med[1] : null;
}

/* ---------- public sources ---------- */

/** Names used outside the US, and what the US label calls them. */
const US_NAME: Record<string, string> = { paracetamol: "acetaminophen", panadol: "acetaminophen", adol: "acetaminophen", calpol: "acetaminophen", salbutamol: "albuterol", ventolin: "albuterol", adrenaline: "epinephrine", glibenclamide: "glyburide", lignocaine: "lidocaine", pethidine: "meperidine", nurofen: "ibuprofen", brufen: "ibuprofen", voltaren: "diclofenac", buscopan: "hyoscine", aciclovir: "acyclovir", cetirizine: "cetirizine", zyrtec: "cetirizine", clarinex: "desloratadine", claritin: "loratadine", clarityn: "loratadine", nexium: "esomeprazole", losec: "omeprazole", glucophage: "metformin", augmentin: "amoxicillin and clavulanate", co_amoxiclav: "amoxicillin and clavulanate" };

export interface LabelFacts { name: string; label: string; date: string; url: string; purpose: string; before: string; stop: string; interactions: string; directions: string }
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const words = (x: unknown, n: number) => clip(String(Array.isArray(x) ? x[0] : x ?? "").replace(/\s+/g, " ").trim(), n);

/** The official US label for a medicine, straight from openFDA. */
export async function medicineLabel(name: string, get: Fetch = fetch): Promise<LabelFacts | null> {
  const asked = name.toLowerCase().trim().replace(/[^a-z0-9 -]/g, "").slice(0, 60);
  if (!asked) return null;
  const n = US_NAME[asked.replace(/[ -]/g, "_")] ?? US_NAME[asked] ?? asked;
  const q = encodeURIComponent(`"${n}"`);
  for (const search of [`openfda.generic_name.exact:${encodeURIComponent(`"${n.toUpperCase()}"`)}`, `openfda.generic_name:${q}`, `openfda.brand_name:${q}`]) {
    const r = await get(`https://api.fda.gov/drug/label.json?search=${search}&sort=effective_time:desc&limit=5`, { signal: AbortSignal.timeout(9000) });
    if (r.status === 404) continue;
    if (!r.ok) throw new Error(`openFDA answered ${r.status}`);
    const j = (await r.json()) as { results?: Record<string, any>[] };
    const x = (j.results ?? []).find((y) => y.purpose || y.indications_and_usage) ?? j.results?.[0];
    if (!x) continue;
    const e = String(x.effective_time ?? "");
    return {
      name: asked,
      label: words(x.openfda?.brand_name, 80) || n,
      date: /^\d{8}$/.test(e) ? `${e.slice(0, 4)}-${e.slice(4, 6)}-${e.slice(6)}` : "",
      url: x.set_id ? `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(x.set_id)}` : "https://dailymed.nlm.nih.gov/",
      purpose: words(x.indications_and_usage ?? x.purpose, 420),
      before: [words(x.do_not_use, 420), words(x.ask_doctor, 420), words(x.ask_doctor_or_pharmacist, 260), words(x.boxed_warning, 420), !x.do_not_use && !x.ask_doctor ? words(x.warnings ?? x.warnings_and_cautions ?? x.contraindications, 600) : ""].filter(Boolean).join(" "),
      stop: words(x.stop_use, 360),
      interactions: words(x.drug_interactions, 700),
      directions: words(x.dosage_and_administration, 900),
    };
  }
  return null;
}

/** What she says about it, and what goes on screen. The first paragraph is spoken. */
export function labelText(f: LabelFacts, asked: string, h: Helplines): string {
  const us = f.name !== f.label.toLowerCase() ? ` The US label calls it ${f.label}.` : "";
  return [
    `${cap(asked)}: ${f.purpose ? clip(f.purpose.replace(/^(uses?|indications( and usage)?|purpose)[:\s]*/i, ""), 180) : "I found the official label."}.${us} The full label is on screen, with who should check with a doctor first. The amount to take is on your own packet, or ask a pharmacist.`,
    f.before && `Before taking it: ${f.before}`,
    f.stop && `Stop and ask a doctor: ${f.stop}`,
    f.interactions && `With other medicines: ${f.interactions}`,
    f.directions && `Directions, exactly as printed on this US label (yours may differ, follow your own packet or prescription): ${f.directions}`,
    `Source: official US label${f.date ? `, dated ${f.date}` : ""}, ${f.url}. Labels differ between countries. A bad reaction, or too much taken: call ${h.ambulance}.`,
  ].filter(Boolean).join("\n\n");
}

export interface TopicFacts { title: string; summary: string; url: string }
/** A plain-language health topic from MedlinePlus, the US National Library of Medicine's site for patients. */
export async function healthTopic(term: string, get: Fetch = fetch): Promise<TopicFacts | null> {
  const r = await get(`https://wsearch.nlm.nih.gov/ws/query?db=healthTopics&retmax=1&rettype=brief&tool=ada-companion&term=${encodeURIComponent(term.slice(0, 80))}`, { signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`MedlinePlus answered ${r.status}`);
  const x = await r.text();
  const doc = /<document\b[^>]*\burl="([^"]+)"[^>]*>([\s\S]*?)<\/document>/.exec(x);
  if (!doc) return null;
  const field = (n: string) => new RegExp(`<content name="${n}">([\\s\\S]*?)</content>`).exec(doc[2])?.[1] ?? "";
  const text = (s: string) => {
    const un = (v: string) => v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
    return un(un(s).replace(/<\/(p|li|h\d|ul)>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  };
  const summary = text(field("FullSummary")) || text(field("snippet"));
  if (!summary || !/^https:\/\/medlineplus\.gov\//.test(doc[1])) return null;
  return { title: text(field("title")), summary: summary.slice(0, 2400), url: doc[1] };
}
