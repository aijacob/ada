/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/** "You": somewhere to start a talk, moods, the journal, health, and what the companion keeps. All of it is on this computer. */
import { app } from "../main";
import { api } from "../app/api";
import { follow } from "../app/daypanels";
import { h, icon, toast } from "../app/dom";
import { clone, field, saveConfig, sec, select, shell, toggle } from "../app/panels";

const say = (text: string) => {
  app.closePanel();
  app.link.send({ type: "say", text });
};
const small = (label: string, onclick: () => unknown, cls = "") => h("button", { class: `b small ${cls}`, type: "button", onclick }, label);
const date = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
/** For what can't be brought back: the first press asks, the second does it. */
const sure = (label: string, ask: string, f: () => unknown) => {
  const b = small(label, () => {
    if (b.textContent === ask) return void f();
    b.textContent = ask;
    setTimeout(() => (b.textContent = label), 5000);
  }, "danger");
  return b;
};
const attempt = async (f: () => Promise<unknown>) => {
  try {
    await f();
  } catch (e) {
    toast((e as Error).message);
  }
};

let openTab = "talk";
export function carePanel(tab = openTab) {
  shell("You", [["talk", "Talk"], ["mood", "Mood"], ["journal", "Journal"], ["health", "Health"], ["keep", "Settings"]], tab, (t, body) => {
    openTab = t;
    follow(null);
    return ({ talk: talkTab, mood: moodTab, journal: journalTab, health: healthTab, keep: keepTab } as Record<string, (b: HTMLElement) => Promise<void>>)[t](body);
  });
}

async function talkTab(body: HTMLElement) {
  const go = (label: string, what: string, note: string) => h("button", { class: "care-go", type: "button", onclick: () => say(what) }, h("b", null, label), h("span", null, note));
  const c: any = await api.get("care");
  body.append(
    sec("Talk to her", "Say anything, any time. You don't need a command: “work was awful”, “I had a row with my sister”, “I just need to vent”.",
      h("div", { class: "care-grid" },
        go("Talk something through", "talk session", "About ten minutes, with a check before and after"),
        go("Help me think it through", "problem solving", "From a problem to a first small step"),
        go("Check a thought", "thought check", "For a worry that won't let go"),
        go("Breathe with me", "breathe with me", "One slow minute"),
        go("Ground me", "grounding", "Five senses, back to right here"),
        go("Help me sleep", "sleep wind-down", "A quiet two minutes"),
      ),
    ),
    sec("Check in", "The questionnaires doctors use, one question at a time. They're screening tools, not a diagnosis.", h("div", { class: "rowx" }, small("Low mood (PHQ-9)", () => say("depression check-in")), small("Anxiety (GAD-7)", () => say("anxiety check-in")))),
    sec("Something lighter", null, h("div", { class: "rowx" }, ...["Tell me a story", "Riddle", "Trivia", "Hangman", "Would you rather", "Story together"].map((g) => small(g, () => say(g.toLowerCase()))))),
    sec(c.help.place ? `Real people, in ${c.help.place}` : "Real people", "She's an AI, not a therapist or a doctor. These are free, and you don't have to be in a crisis to call.",
      h("div", { class: "feed care-feed" }, h("div", { class: "it" }, h("b", { class: "grow" }, c.help.emergency), h("small", null, "Emergency")), ...c.help.lines.map(([l, n]: [string, string]) => h("div", { class: "it" }, h("b", { class: "grow" }, n), h("small", null, l))), h("div", { class: "it" }, h("a", { class: "grow", href: `https://${c.help.directory}/`, target: "_blank", rel: "noreferrer" }, c.help.directory), h("small", null, "Free lines in other countries")))),
  );
}

/** The last month, one point a day. */
function chart(moods: { at: number; score: number }[]): SVGElement | HTMLElement {
  const days = 30;
  const DAY = 86_400_000;
  const start = new Date().setHours(0, 0, 0, 0) - (days - 1) * DAY;
  const by = new Map<number, number[]>();
  for (const m of moods) {
    const d = Math.floor((m.at - start) / DAY);
    if (d >= 0 && d < days) by.set(d, [...(by.get(d) ?? []), m.score]);
  }
  if (!by.size) return h("p", { class: "muted" }, "Nothing yet. Tap a number, or say “my mood is a 6”.");
  const W = 420;
  const H = 130;
  const x = (d: number) => 14 + (d / (days - 1)) * (W - 28);
  const y = (v: number) => H - 16 - (v / 10) * (H - 32);
  const pts = [...by].sort((a, b) => a[0] - b[0]).map(([d, v]) => [d, v.reduce((a, b) => a + b, 0) / v.length] as const);
  const NS = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", `0 0 ${W} ${H}`);
  s.setAttribute("class", "mood-chart");
  s.setAttribute("role", "img");
  s.setAttribute("aria-label", `Mood over the last ${days} days, from ${pts.length} days with a note`);
  const add = (tag: string, a: Record<string, string | number>, text = "") => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v));
    if (text) e.textContent = text;
    s.append(e);
    return e;
  };
  for (const v of [0, 5, 10]) add("line", { x1: 14, x2: W - 14, y1: y(v), y2: y(v), class: "grid" }), add("text", { x: 2, y: y(v) + 3 }, String(v));
  add("polyline", { points: pts.map(([d, v]) => `${x(d)},${y(v)}`).join(" "), class: "line" });
  for (const [d, v] of pts) add("title", {}, "").remove(), add("circle", { cx: x(d), cy: y(v), r: 3.4 });
  return s;
}

async function moodTab(body: HTMLElement) {
  const graph = h("div");
  const list = h("div", { class: "feed" });
  const checks = h("div", { class: "feed" });
  const talks = h("div", { class: "feed" });
  const draw = (c: any) => {
    graph.replaceChildren(chart(c.moods));
    list.replaceChildren(...c.moods.slice(0, 14).map((m: any) => h("div", { class: "it todo" }, h("b", null, `${m.score}`), h("span", { class: "grow muted" }, `${date(m.at)}, ${clock(m.at)}`), h("button", { class: "ib", type: "button", title: "Remove", "aria-label": "Remove this mood", onclick: () => void attempt(async () => draw(await api.del(`care/moods/${m.at}`))) }, icon("trash")))));
    checks.replaceChildren(...(c.checks.length ? c.checks.slice(0, 12).map((k: any) => h("div", { class: "it todo" }, h("b", null, `${k.score}`), h("span", { class: "grow" }, `${k.kind === "phq" ? "PHQ-9" : "GAD-7"}, ${k.band}`), h("small", null, date(k.at)), h("button", { class: "ib", type: "button", title: "Remove", "aria-label": "Remove this score", onclick: () => void attempt(async () => draw(await api.del(`care/checks/${k.at}`))) }, icon("trash")))) : [h("p", { class: "muted" }, "None yet.")]));
    talks.replaceChildren(...(c.sessions.length ? c.sessions.slice(0, 12).map((k: any) => h("div", { class: "it todo" }, h("span", { class: "grow" }, k.take ? `“${k.take}”` : k.topic || "A talk"), h("small", null, `${date(k.at)}${k.before >= 0 ? `, ${k.before} to ${k.after}` : ""}`), h("button", { class: "ib", type: "button", title: "Remove", "aria-label": "Remove this talk", onclick: () => void attempt(async () => draw(await api.del(`care/sessions/${k.at}`))) }, icon("trash")))) : [h("p", { class: "muted" }, "None yet.")]));
  };
  body.append(
    sec("How are you right now?", "0 is really low, 10 is wonderful.", h("div", { class: "rowx mood-row" }, ...Array.from({ length: 11 }, (_, i) => small(String(i), () => say(`my mood is ${i}`))))),
    sec("The last month", null, graph, list),
    sec("Check-ins", null, checks),
    sec("Talk sessions", "What you wanted to hold on to, and how you felt before and after.", talks),
  );
  const load = () => attempt(async () => draw(await api.get("care")));
  follow({ what: "care", go: () => void load() });
  await load();
}

async function journalTab(body: HTMLElement) {
  const box = h("textarea", { rows: 5, placeholder: "Whatever's on your mind", "aria-label": "Journal entry" }) as HTMLTextAreaElement;
  const list = h("div");
  const draw = (c: any) =>
    list.replaceChildren(
      ...(c.notes.length ? c.notes.map((n: any) => h("article", { class: "jr" }, h("header", null, h("b", null, n.title), h("small", null, `${date(n.at)}, ${clock(n.at)}`), h("button", { class: "ib", type: "button", title: "Delete", "aria-label": "Delete this entry", onclick: () => void attempt(async () => draw(await api.del(`care/notes/${n.at}`))) }, icon("trash"))), h("p", null, n.text))) : [h("p", { class: "muted" }, "Empty so far. You can also say “journal: today was long, but okay”.")]),
    );
  body.append(
    sec("Write", "It stays in a file on this computer. No brain reads it.", box, h("div", { class: "rowx" }, small("Keep it", () => void attempt(async () => { draw(await api.post("care/note", { title: "Journal", text: box.value })); box.value = ""; }), "primary"), small("Give me a prompt", () => say("journal prompt")))),
    sec("Entries", null, list),
  );
  draw(await api.get("care"));
}

async function healthTab(body: HTMLElement) {
  const meds = h("div", { class: "feed" });
  const log = h("div", { class: "feed" });
  const name = h("input", { class: "in", placeholder: "Vitamin D", "aria-label": "Medicine", maxLength: 60 });
  const times = h("input", { class: "in", placeholder: "09:00, 21:00", "aria-label": "Times", maxLength: 60 });
  const note = h("input", { class: "in", placeholder: "Your own note, like “with food”", "aria-label": "Note", maxLength: 120 });
  const draw = (c: any) => {
    meds.replaceChildren(...(c.medicines.length ? c.medicines.map((m: any) => h("div", { class: "it todo" }, h("span", { class: "grow" }, h("b", null, m.name), m.note ? h("small", null, ` ${m.note}`) : null), h("small", null, `${m.times.join(", ")}${m.taken[0] && Date.now() - m.taken[0] < 86_400_000 ? `, taken ${clock(m.taken[0])}` : ""}`), h("button", { class: "ib", type: "button", title: "Stop reminding me", "aria-label": `Stop reminding me about ${m.name}`, onclick: () => void attempt(async () => draw(await api.del(`care/medicines/${m.id}`))) }, icon("trash")))) : [h("p", { class: "muted" }, "None yet.")]));
    log.replaceChildren(...(c.symptoms.length ? c.symptoms.slice(0, 60).map((s: any) => h("div", { class: "it todo" }, h("span", { class: "grow" }, s.what), h("small", null, `${s.level !== undefined ? `${s.level}/10, ` : ""}${date(s.at)}`), h("button", { class: "ib", type: "button", title: "Remove", "aria-label": "Remove this", onclick: () => void attempt(async () => draw(await api.del(`care/symptoms/${s.at}`))) }, icon("trash")))) : [h("p", { class: "muted" }, "Say “log a headache, 6 out of 10”, and it lands here with the time.")]));
  };
  body.append(
    sec("Medicines", "A reminder at the times you choose. Tell her “I took my tablets” and she keeps track. She never works out an amount: that's for your label, a pharmacist or your doctor.", meds, h("form", { class: "care-add", onsubmit: (e: Event) => { e.preventDefault(); void attempt(async () => { draw(await api.post("care/medicines", { name: name.value, times: times.value.split(/[\s,]+/).map((t) => t.trim().replace(/^(\d):/, "0$1:")).filter(Boolean), note: note.value })); name.value = times.value = note.value = ""; }); } }, name, times, note, h("button", { class: "b small", type: "submit" }, "Add"))),
    sec("Health log", null, log),
    sec("Before an appointment", "One page with what you've logged, what you take and the questions worth asking, as a Word document for you to finish.", h("div", { class: "rowx" }, small("Make the page", () => say("make a page for my doctor"), "primary"))),
    sec("Look something up", "The official US label of a medicine, or a plain-language page from MedlinePlus. Say “show me the label for ibuprofen” or “symptoms of anaemia”.", null),
  );
  const load = () => attempt(async () => draw(await api.get("care")));
  follow({ what: "care", go: () => void load() });
  await load();
}

async function keepTab(body: HTMLElement) {
  const c: any = await api.get("care");
  const k = clone(app.config.care);
  const time = h("input", { class: "in", type: "time", value: k.checkIn.time, "aria-label": "Time for the daily check-in", oninput: (e: Event) => (k.checkIn.time = (e.target as HTMLInputElement).value || k.checkIn.time) });
  body.append(
    sec("How she is with you", null,
      toggle("Companion: listening, honesty, check-ins and exercises", k.on, (v) => (k.on = v)),
      h("p", { class: "muted" }, "Safety replies and first aid work either way."),
      toggle("Ask how things went, when something you mentioned is due", k.followUps, (v) => (k.followUps = v)),
      h("div", { class: "rowx" }, toggle("Ask how I am, once a day at", k.checkIn.on, (v) => (k.checkIn.on = v)), time),
      field("Country, for the help numbers", select(k.country, [["", `Find it from my time zone${c.help.place ? ` (${c.help.place})` : ""}`], ...c.countries.map((x: any) => [x.code, x.name] as [string, string])], (v) => (k.country = v))),
      toggle("The person using ADA is under 18", k.young, (v) => (k.young = v)),
      h("div", { class: "rowx" }, h("button", { class: "b primary", type: "button", onclick: () => void saveConfig({ care: k }).then(() => carePanel("keep")) }, "Save")),
    ),
    sec("What she's picked up", "How you like to be talked to, from how you react. Never what you want to hear.", c.noticed.length ? h("ul", null, ...c.noticed.map((x: string) => h("li", null, x))) : h("p", { class: "muted" }, "Nothing she's sure of yet."), c.noticed.length ? small("That's not me, start again", () => void attempt(async () => { await api.post("care/unlearn", {}); carePanel("keep"); })) : null),
    sec("What she'll ask about", null, h("div", { class: "feed" }, ...(c.threads.length ? c.threads.map((t: any) => h("div", { class: "it todo" }, h("span", { class: "grow" }, t.what), h("small", null, date(t.due)), h("button", { class: "ib", type: "button", title: "Don't ask", "aria-label": `Don't ask about ${t.what}`, onclick: () => void attempt(async () => { await api.del(`care/threads/${t.at}`); carePanel("keep"); }) }, icon("trash")))) : [h("p", { class: "muted" }, "Nothing coming up.")]))),
    sec("Where it is", "Moods, journal, scores, talks, medicines and the health log are in one file on this computer, readable only by your account. The file is never sent anywhere; a brain is told at most a line that fits what you're talking about, like something you said was coming up. What you say in a conversation goes to whichever brain you've chosen: with a local one it stays here; an online one reads the conversation to answer it. Anything about a crisis is answered here first and never remembered.", sure("Delete it all", "Really delete it? Medicines stay", () => void attempt(async () => { await api.del("care/all"); toast("Deleted."); carePanel("keep"); }))),
  );
}
