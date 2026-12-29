import { homeSettings } from "../home/settings";
import { app } from "../main";
import { api } from "./api";
import { h, icon, toast } from "./dom";
import { clone, field, saveConfig, sec, select, shell, text, toggle } from "./panels";

/** "My day": today, lists, watched pages and meetings; and the settings for all of it, the phone and the home. */

const time = (ts: number) => new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const day = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const long = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};
const small = (label: string, onclick: () => unknown, cls = "") => h("button", { class: `b small ${cls}`, type: "button", onclick }, label);
/** For what can't be brought back: the first press asks, the second one does it. */
const sure = (label: string, ask: string, f: () => unknown) => {
  const b = small(label, () => {
    if (b.textContent === ask) return void f();
    b.textContent = ask;
    setTimeout(() => (b.textContent = label), 5000);
  }, "danger");
  return b;
};
/** Run it, and say plainly when it didn't work. */
const attempt = async (f: () => Promise<unknown>) => {
  try {
    await f();
  } catch (e) {
    toast((e as Error).message);
  }
};

let openTab = "today";
export function dayPanel(tab = openTab) {
  shell("My day", [["today", "Today"], ["lists", "Lists"], ["pages", "Pages"], ["meetings", "Meetings"]], tab, (t, body) => {
    openTab = t;
    redraw = null;
    return ({ today: todayTab, lists: listsTab, pages: pagesTab, meetings: meetingsTab } as Record<string, (b: HTMLElement) => Promise<void>>)[t](body);
  });
}
let redraw: { what: string; go: () => void } | null = null;
/** What a panel elsewhere wants to hear about while it's open. */
export const follow = (f: { what: string; go: () => void } | null) => void (redraw = f);
/** Something changed on the server ("lists", "watches", "phone"): what's open follows. */
export function dayChanged(what: string) {
  if (redraw?.what === what) redraw.go();
}

/* ---------------- today ---------------- */

async function todayTab(body: HTMLElement) {
  const brief = h("div", { class: "brief" }, h("p", { class: "muted" }, "Getting it together…"));
  body.append(
    sec("Your briefing", null, brief, h("div", { class: "rowx" }, small("Read it to me", () => app.link.send({ type: "say", text: "brief me" }), "primary"), small("Choose what's in it", () => app.openPanel("settings", "day")))),
  );
  void api
    .get("brief")
    .then((r) => brief.replaceChildren(h("p", null, String(r.text).split("\n\n")[0])))
    .catch(() => brief.replaceChildren(h("p", { class: "muted" }, "The briefing couldn't be put together just now.")));

  const people = h("div", { class: "feed" });
  const bWho = h("input", { class: "in", placeholder: "Who", "aria-label": "Whose birthday", maxLength: 60 });
  const bDay = h("input", { class: "in", placeholder: "14 March", "aria-label": "Which day", maxLength: 30 });
  const drawPeople = (r: any) => people.replaceChildren(...r.people.slice(0, 12).map((p: any) => h("div", { class: "it todo" }, h("span", { class: "grow" }, p.who), h("small", null, `${p.date}, ${p.days === 0 ? "today" : p.days === 1 ? "tomorrow" : `in ${p.days} days`}`), h("button", { class: "ib", type: "button", title: "Remove", "aria-label": `Forget ${p.who}'s birthday`, onclick: () => void attempt(async () => drawPeople(await api.del(`birthdays/${p.id}`))) }, icon("trash")))));
  const loadPeople = () => attempt(async () => drawPeople(await api.get("birthdays")));
  body.append(sec("Birthdays", "She tells you the day before, and on the day. Or say “Mum's birthday is 3 May”.", h("form", { class: "rowx add-item", onsubmit: (e: Event) => { e.preventDefault(); void attempt(async () => { drawPeople(await api.post("birthdays", { who: bWho.value, date: bDay.value })); bWho.value = bDay.value = ""; }); } }, bWho, bDay, h("button", { class: "b small", type: "submit" }, "Add")), people));
  redraw = { what: "birthdays", go: () => void loadPeople() };
  void loadPeople();

  const box = h("div");
  body.append(sec("Your day so far", null, box));
  const show = async (which = ""): Promise<void> => {
    const t: any = await api.get(`timeline${which ? `?day=${which}` : ""}`);
    if (!t.on && !t.days.length) {
      return box.replaceChildren(
        h("p", { class: "muted" }, "Off. When it's on, ADA notes which app and window is in front, so she can answer “what was I doing at three?” and “how long was I in Excel today?”. It's window titles only, never pictures or what you type. It stays on this computer; private browser windows, password managers and banking are left out."),
        small("Turn it on", async () => (await saveConfig({ day: { ...app.config.day, timeline: { ...app.config.day.timeline, on: true } } }, "Your day timeline is on."), show()), "primary"),
      );
    }
    const spans: { s: number; e: number; app: string; title: string }[] = t.spans;
    const by = new Map<string, number>();
    for (const x of spans) by.set(x.app || "Other", (by.get(x.app || "Other") ?? 0) + (x.e - x.s));
    const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const most = top[0]?.[1] ?? 1;
    // glances of a few seconds make a long list nobody reads
    const rows = spans.filter((x) => x.e - x.s >= 40_000).reverse().slice(0, 150);
    const now = which || t.days[t.days.length - 1] || "";
    box.replaceChildren(
      h(
        "div",
        { class: "rowx" },
        t.days.length ? select(now, [...t.days].reverse().map((d: string) => [d, day(new Date(`${d}T12:00:00`).getTime())] as [string, string]), (v) => void show(v)) : null,
        t.on ? small(t.paused ? `Paused until ${time(t.paused)}: go on` : "Pause for an hour", async () => (await api.post("timeline/pause", { minutes: t.paused ? 0 : 60 }), show(which))) : small("Turn it on", async () => (await saveConfig({ day: { ...app.config.day, timeline: { ...app.config.day.timeline, on: true } } }, "Your day timeline is on."), show(which)), "primary"),
        small("Forget the last hour", async () => (await api.post("timeline/forget", { from: Date.now() - 3_600_000 }), toast("Forgotten."), show(which))),
        sure("Forget everything", "Really all of it?", async () => (await api.post("timeline/forget", { from: 0 }), toast("All of it is gone."), show())),
      ),
      top.length
        ? h("div", { class: "bars" }, ...top.map(([name, ms]) => h("div", { class: "barline" }, h("span", { title: name }, name), h("i", null, h("b", { style: `width:${Math.max(2, (ms / most) * 100)}%` })), h("small", null, long(ms)))))
        : h("p", { class: "muted" }, "Nothing noted yet. It fills in as you work."),
      h("div", { class: "feed spans" }, ...rows.map((x) => h("div", { class: "it" }, h("small", null, `${time(x.s)} to ${time(x.e)}`), h("div", { class: "grow" }, h("h5", null, x.app || "Window"), x.title ? h("p", null, x.title) : null)))),
    );
  };
  await attempt(show);
}

/* ---------------- lists ---------------- */

let listOpen = "to-do";
async function listsTab(body: HTMLElement) {
  const box = h("div");
  const input = h("input", { class: "in", placeholder: "Add something", "aria-label": "Add to this list", maxLength: 300 });
  const form = h("form", { class: "rowx add-item", onsubmit: (e: Event) => { e.preventDefault(); const v = input.value.trim(); if (!v) return; input.value = ""; void attempt(async () => draw(await api.post("lists", { action: "add", list: listOpen, items: [v] }))); } }, input, h("button", { class: "b primary small", type: "submit" }, "Add"));
  const draw = (r: { names: string[]; items: any[] }) => {
    if (!r.names.includes(listOpen)) r.names.push(listOpen);
    const mine = r.items.filter((i) => i.list === listOpen);
    const open = mine.filter((i) => !i.done);
    const done = mine.filter((i) => i.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
    const row = (i: any) =>
      h(
        "div",
        { class: `it todo ${i.done ? "done" : ""}` },
        h("label", { class: "grow" }, h("input", { type: "checkbox", checked: i.done, onchange: () => void attempt(async () => draw(await api.patch(`lists/${i.id}`, { done: !i.done }))) }), h("span", null, i.text), i.from === "meeting" ? h("small", null, "from a meeting") : null),
        h("button", { class: "ib", title: "Remove", "aria-label": `Remove ${i.text}`, onclick: () => void attempt(async () => draw(await api.del(`lists/${i.id}`))) }, icon("trash")),
      );
    box.replaceChildren(
      h(
        "div",
        { class: "chips" },
        ...[...new Set([...r.names, "shopping"])].map((n) => h("button", { class: `chip ${n === listOpen ? "on" : ""}`, type: "button", onclick: () => ((listOpen = n), draw(r)) }, `${n === "to-do" ? "To do" : n.charAt(0).toUpperCase() + n.slice(1)}${r.items.some((i) => i.list === n && !i.done) ? ` ${r.items.filter((i) => i.list === n && !i.done).length}` : ""}`)),
        h("button", { class: "chip", type: "button", onclick: () => (box.append(naming), nameIn.focus()) }, "New list"),
      ),
      h("div", { class: "feed" }, ...(open.length ? open.map(row) : [h("p", { class: "muted" }, "Nothing on it.")])),
      done.length ? h("details", null, h("summary", null, `Done (${done.length})`), h("div", { class: "feed" }, ...done.slice(0, 50).map(row)), small("Clear these", () => attempt(async () => draw(await api.post("lists", { action: "clear-done", list: listOpen }))))) : "",
    );
  };
  const nameIn = h("input", { class: "in", placeholder: "Its name", "aria-label": "Name of the new list", maxLength: 40 });
  const naming = h("form", { class: "rowx", onsubmit: (e: Event) => { e.preventDefault(); const n = nameIn.value.trim().toLowerCase(); nameIn.value = ""; if (n) (listOpen = n), void load(); } }, nameIn, h("button", { class: "b small", type: "submit" }, "Make it"));
  const load = () => attempt(async () => draw(await api.get("lists")));
  body.append(form, box, h("p", { class: "muted" }, "By voice: “add milk and eggs to my shopping list”, “what's on my to-do list?”, “tick off milk”."));
  redraw = { what: "lists", go: () => void load() };
  await load();
}

/* ---------------- pages ---------------- */

async function pagesTab(body: HTMLElement) {
  const w = { url: "", kind: "change", text: "", price: "", everyMinutes: 60 };
  const extra = h("div");
  const drawExtra = () => extra.replaceChildren(w.kind === "has" || w.kind === "gone" ? field("Words", text(w.text, (v) => (w.text = v), { placeholder: "in stock" })) : w.kind === "below" || w.kind === "above" ? field("Price", text(w.price, (v) => (w.price = v), { placeholder: "500", inputMode: "decimal" })) : "");
  const listEl = h("div", { class: "feed" });
  const draw = (r: any) =>
    listEl.replaceChildren(
      ...(r.watches.length
        ? r.watches.map((x: any) =>
            h(
              "div",
              { class: `it ${x.on ? "" : "off"}` },
              h(
                "div",
                { class: "grow" },
                h("h5", null, h("a", { href: x.url, target: "_blank", rel: "noreferrer noopener" }, x.title)),
                h("p", null, `${x.say}${x.price !== null ? `. Price now: ${Number(x.price).toLocaleString("en-GB")}` : ""}`),
                x.news[0] ? h("p", { class: "news" }, x.news[0].text) : null,
                h("div", { class: "meta" }, `${x.on ? "watching" : "not watching"} · looked ${day(x.checkedAt)} ${time(x.checkedAt)}${x.fails ? ` · couldn't be read ${x.fails} times` : ""}`),
              ),
              h("div", { class: "col" }, small("Look now", () => attempt(async () => { const q = await api.post(`watches/${x.id}/check`, {}); toast(q.news ?? "Nothing new."); draw(q); })), small(x.on ? "Pause" : "Go on", () => attempt(async () => draw(await api.patch(`watches/${x.id}`, { on: !x.on })))), h("button", { class: "ib", title: "Remove", "aria-label": `Stop watching ${x.title}`, onclick: () => void attempt(async () => draw(await api.del(`watches/${x.id}`))) }, icon("trash"))),
            ),
          )
        : [h("p", { class: "muted" }, "No pages yet.")]),
    );
  const load = () => attempt(async () => draw(await api.get("watches")));
  const add = h("button", { class: "b primary", type: "button", onclick: () => void attempt(async () => {
    add.setAttribute("disabled", "");
    try {
      const r = await api.post("watches", { ...w, price: Number(String(w.price).replace(/[^\d.]/g, "")) });
      toast(r.already ? `That's already so: ${r.already}` : "Watching.");
      draw(r);
    } finally {
      add.removeAttribute("disabled");
    }
  }) }, "Watch it");
  body.append(
    sec(
      "Watch a page",
      "ADA reads the page now and then, and tells you when it happens. Pages behind a sign-in, and pages that only fill in with a browser, can't be watched this way.",
      field("Address", text("", (v) => (w.url = v.trim()), { placeholder: "https://…", inputMode: "url" })),
      h("div", { class: "two" }, field("Tell me when", select("change", [["change", "it changes"], ["has", "it says…"], ["gone", "it stops saying…"], ["below", "the price goes below…"], ["above", "the price goes above…"]], (v) => ((w.kind = v), drawExtra()))), field("Look", select("60", [["15", "every 15 minutes"], ["60", "every hour"], ["360", "every 6 hours"], ["1440", "once a day"]], (v) => (w.everyMinutes = Number(v))))),
      extra,
      add,
    ),
    sec("Watched pages", null, listEl),
  );
  redraw = { what: "watches", go: () => void load() };
  await load();
}

/* ---------------- meetings ---------------- */

async function meetingsTab(body: HTMLElement) {
  const listEl = h("div", { class: "feed" });
  const load = () =>
    attempt(async () => {
      const r: any = await api.get("meetings");
      const past = r.meetings.filter((m: any) => m.id !== r.live?.id);
      listEl.replaceChildren(
        ...(past.length
          ? past.map((m: any) =>
              h(
                "div",
                { class: "it" },
                h(
                  "div",
                  { class: "grow" },
                  h("h5", null, m.title || "Not written up yet"),
                  h("div", { class: "meta" }, `${day(m.started)} ${time(m.started)}${m.ended ? ` · ${long(m.ended - m.started)}` : ""} · ${m.words} words`),
                  m.notes ? h("p", null, m.notes.summary) : h("p", null, "The words are here, but it was never ended."),
                  m.notes?.decisions.length ? h("div", { class: "points" }, h("b", null, "Decisions"), h("ul", null, ...m.notes.decisions.map((d: string) => h("li", null, d)))) : null,
                  m.notes?.actions.length ? h("div", { class: "points" }, h("b", null, "Follow-ups"), h("ul", null, ...m.notes.actions.map((a: any) => h("li", null, `${a.who ? `${a.who}: ` : ""}${a.what}${a.due && !a.what.toLowerCase().includes(a.due.toLowerCase()) ? ` (${a.due})` : ""}`)))) : null,
                ),
                h(
                  "div",
                  { class: "col" },
                  m.file ? small("Open", () => attempt(() => api.post(`meetings/${m.id}/open`, {})), "primary") : null,
                  small(m.notes ? "Write up again" : "Write it up", () => attempt(async () => { toast("Writing it up. A long one takes a while."); await api.post(`meetings/${m.id}/end`, {}); await load(); })),
                  h("button", { class: "ib", title: "Delete (the Word document stays)", "aria-label": `Delete ${m.title || "this meeting"}`, onclick: () => void attempt(async () => (await api.del(`meetings/${m.id}`), load())) }, icon("trash")),
                ),
              ),
            )
          : [h("p", { class: "muted" }, "No meetings yet.")]),
      );
    });
  const on = app.meeting.on;
  body.append(
    sec(
      "Meeting notes",
      "ADA writes down what's said and turns it into a Word document: a summary, decisions, follow-ups and the full text. Everything is turned into words on this computer and no sound is kept. The summary is written by your brain chain, so with an online brain the words go there.",
      h("button", { class: "b primary", type: "button", onclick: () => void attempt(async () => { if (app.meeting.on) await app.meeting.stop(); else await app.meeting.start(); app.closePanel(); }) }, on ? "End and write up" : "Take notes now"),
      h("p", { class: "muted" }, "Or say “Ada, take meeting notes” and “Ada, the meeting is over”. In the desktop app she hears the others through the computer's sound. Always tell people you're taking notes; in many places you have to."),
    ),
    sec("Past meetings", null, listEl),
  );
  redraw = { what: "meetings", go: () => void load() };
  await load();
}

/* ---------------- looking after yourself ---------------- */

const EVERY: Record<string, number[]> = { water: [30, 45, 60, 90, 120], rest: [25, 40, 50, 60, 90, 120], eyes: [20, 30, 40, 60], posture: [20, 30, 45, 60] };
const ROUNDS: [string, string][] = [["water", "Drink some water"], ["rest", "Take a break"], ["eyes", "Rest my eyes"], ["posture", "Sit up straight"]];
/** Water, breaks, eyes, meals, bed: she counts the time you're at the computer. */
function breaksSection(d: any) {
  const b = d.breaks, now = h("p", { class: "muted", "aria-live": "polite" });
  const every = (k: string) => { const all = [...new Set([...EVERY[k], b[k].every])].sort((x, y) => x - y); return select(String(b[k].every), all.map((n): [string, string] => [String(n), n < 60 ? `every ${n} minutes` : n === 60 ? "every hour" : n % 60 ? `every ${n} minutes` : `every ${n / 60} hours`]), (v) => (b[k].every = Number(v))); };
  const times = (k: string, label: string) => text(b[k].at.join(", "), (v) => (b[k].at = v.split(/[\s,]+/).filter((t) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t))), { placeholder: "13:00, 19:30", class: "in", "aria-label": `${label}: at what times` });
  const row = (on: HTMLElement, more: HTMLElement) => h("div", { class: "break-row" }, on, more);
  void api.get("breaks").then((s: any) => {
    const w = s.done.water ?? 0, n = s.next[0];
    now.textContent = [w ? `${w === 1 ? "One glass" : `${w} glasses`} of water today.` : "", s.paused ? `Paused until ${new Date(s.paused.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.` : n ? `Next: ${({ water: "water", rest: "a break", eyes: "your eyes", posture: "sitting up" } as Record<string, string>)[n.kind]} in about ${n.minutes} minutes.` : ""].filter(Boolean).join(" ");
  }, () => {});
  return sec(
    "Water, breaks and rest",
    "She counts the time you're really at the computer. Five minutes away is a break. She waits while you're in a call or have something full screen, and never gives two of these close together.",
    toggle("Remind me to look after myself", b.on, (v) => (b.on = v)),
    ...ROUNDS.map(([k, label]) => row(toggle(label, b[k].on, (v) => (b[k].on = v)), every(k))),
    row(toggle("Eat something", b.meal.on, (v) => (b.meal.on = v)), times("meal", "Meals")),
    row(toggle("Go to bed", b.sleep.on, (v) => (b.sleep.on = v)), times("sleep", "Bedtime")),
    toggle("Say it out loud too", b.voice, (v) => (b.voice = v)),
    h("div", { class: "break-row" }, h("span", null, "Out loud only between"), h("span", { class: "rowx" }, h("input", { type: "time", class: "in", value: b.from, "aria-label": "From", oninput: (e: Event) => (b.from = (e.target as HTMLInputElement).value || b.from) }), h("input", { type: "time", class: "in", value: b.to, "aria-label": "Until", oninput: (e: Event) => (b.to = (e.target as HTMLInputElement).value || b.to) }))),
    h("div", { class: "rowx" }, small("Show me one now", () => attempt(async () => void (await api.post("breaks", { action: "now", kinds: ["water"] })))), small("Pause for an hour", () => attempt(async () => toast((await api.post("breaks", { action: "pause", minutes: 60 })).said))), small("I'm fasting today", () => attempt(async () => toast((await api.post("breaks", { action: "pause", kinds: ["water", "meal"], today: true, fasting: true })).said)))),
    now,
  );
}

/* ---------------- settings: day ---------------- */

const PARTS: [string, string][] = [["weather", "Weather"], ["world", "Anything serious on Earth, near you or very big"], ["calendar", "Calendar"], ["birthdays", "Birthdays"], ["reminders", "Reminders"], ["todos", "To-do list"], ["mail", "Unread mail"], ["news", "Headlines"]];

export function daySettings(body: HTMLElement) {
  const d = clone(app.config.day);
  const feeds = h("textarea", { rows: 4, "aria-label": "News feeds, one address a line", oninput: () => (d.feeds = feeds.value.split(/\s+/).filter(Boolean)) }) as HTMLTextAreaElement;
  feeds.value = d.feeds.join("\n");
  const hide = h("textarea", { rows: 3, "aria-label": "Never note windows with these words", oninput: () => (d.timeline.hide = hide.value.split("\n").map((x) => x.trim()).filter(Boolean)) }) as HTMLTextAreaElement;
  hide.value = d.timeline.hide.join("\n");
  body.append(
    sec(
      "Briefing",
      "Say “brief me” or “good morning”. Things you haven't connected are left out.",
      ...PARTS.map(([id, label]) => toggle(label, d.parts.includes(id), (v) => (d.parts = v ? [...d.parts, id] : d.parts.filter((x: string) => x !== id)))),
      toggle("Say it by herself, the first time I'm at the computer in the morning", d.autoBrief, (v) => (d.autoBrief = v)),
    ),
    breaksSection(d),
    sec("News", "One feed address a line (RSS or Atom). Most news sites have one.", feeds),
    sec(
      "Day timeline",
      "Which app and window was in front, and when. Window titles only: no pictures, nothing you type. It stays on this computer and is never sent to an online brain, unless you ask one a question about your day.",
      toggle("Keep my day timeline", d.timeline.on, (v) => (d.timeline.on = v)),
      field("Keep it for", select(String(d.timeline.days), [["3", "3 days"], ["7", "a week"], ["14", "2 weeks"], ["30", "a month"], ["90", "3 months"]], (v) => (d.timeline.days = Number(v)))),
      h("p", { class: "muted" }, "Never note windows whose app or title has these words, one a line. Private browsing, password managers and banking are always left out."),
      hide,
    ),
    sec("Habits", null, toggle("Offer to do by herself what I ask for at the same time every day", d.habits, (v) => (d.habits = v)), h("div", { class: "rowx" }, small("Forget what she noticed", () => attempt(async () => (await api.del("habits"), toast("Forgotten.")))))),
    h("button", { class: "b primary", onclick: () => saveConfig({ day: d }) }, "Save"),
  );
}

/* ---------------- settings: home and phone ---------------- */

export function homePhoneSettings(body: HTMLElement) {
  const p = clone(app.config.phone);
  const home = clone(app.config.smartHome);
  const now = h("div", { class: "phone-now", "aria-live": "polite" });
  const show = () =>
    attempt(async () => {
      const s: any = await api.get("phone");
      now.replaceChildren(
        ...([
          s.state === "idle" ? h("p", { class: "muted" }, "Not connected.") : null,
          s.problem ? h("p", { class: "bad" }, s.problem) : null,
          s.state === "waiting" && s.code ? h("div", { class: "pair" }, h("p", null, s.bot ? ["Open ", h("a", { href: `https://t.me/${s.bot}`, target: "_blank", rel: "noreferrer noopener" }, `@${s.bot}`), " in Telegram on your phone, press Start and type:"] : "Open your bot in Telegram on your phone, press Start and type:"), h("b", { class: "code" }, s.code)) : null,
          s.owner && s.state !== "idle" ? h("p", null, `Paired with ${s.owner}${s.bot ? ` through @${s.bot}` : ""}. She answers no one else.`) : null,
          s.owner ? h("div", { class: "rowx" }, s.state === "on" ? small("Send a test", () => attempt(async () => (await api.post("phone/test", {}), toast("Sent. Look at your phone.")))) : null, small("Unpair", () => attempt(async () => (await api.post("phone/unpair", {}), app.refresh().then(show))), "danger")) : null,
        ].filter(Boolean) as HTMLElement[]),
      );
    });
  const homeSays = h("p", { class: "muted", "aria-live": "polite" });
  body.append(
    sec(
      "ADA on your phone",
      "Talk to ADA from your phone through Telegram: ask her anything, send a voice note, get a file or a screenshot, answer her questions with a tap. Nothing on this computer is opened to the internet, and she answers one phone only. What you write passes through Telegram, and the computer has to be on.",
      h("ol", { class: "how" }, h("li", null, "In Telegram, open a chat with @BotFather, send /newbot and give it any name."), h("li", null, "Paste the token it gives you here and save."), h("li", null, "Type the six digits shown here into your new bot.")),
      field("Bot token", h("input", { type: "password", value: p.token, placeholder: "123456:ABC…", autocomplete: "off", oninput: (e: Event) => (p.token = (e.target as HTMLInputElement).value.trim()) })),
      toggle("On", p.on, (v) => (p.on = v)),
      field("Reminders, finished jobs and page news on the phone too", select(p.notify, [["away", "When I'm away from the computer"], ["always", "Always"], ["off", "Never"]], (v) => (p.notify = v))),
      h("button", { class: "b primary", onclick: async () => { if (p.token && !app.config.phone.token) p.on = true; const { owner, ownerName, ...mine } = p; await saveConfig({ phone: mine }); app.openPanel("settings", "home"); } }, "Save"),
      now,
      h("p", { class: "muted" }, "From the phone she never pays, or deletes for good: that needs you at the computer."),
    ),
    ...homeSettings((app as any).homeCams),
    sec(
      "Home Assistant",
      "Connects to Home Assistant on your own network. Then: “turn off the bedroom lights”, “set the living room to 22 degrees”, “is the front door locked?”. Unlocking, opening doors and switching alarms off always asks first.",
      field("Address", text(home.url, (v) => (home.url = v.trim()), { placeholder: "http://homeassistant.local:8123", inputMode: "url" })),
      field("Long-lived access token", h("input", { type: "password", value: home.token, autocomplete: "off", oninput: (e: Event) => (home.token = (e.target as HTMLInputElement).value.trim()) }), "In Home Assistant: your profile, Security, Long-lived access tokens, Create token."),
      h("button", { class: "b primary", onclick: async () => { await saveConfig({ smartHome: home }); homeSays.textContent = "Checking…"; await attempt(async () => { const r = await api.post("home/check", {}); homeSays.textContent = r.detail; }); } }, "Save and check"),
      homeSays,
    ),
  );
  redraw = { what: "phone", go: () => void show() };
  void show();
}
