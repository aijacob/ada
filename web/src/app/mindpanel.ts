import { app } from "../main";
import { api } from "./api";
import { debounce, h, icon, toast } from "./dom";
import { field, sec, select, shell, text, toggle } from "./panels";

/** "Mind": what she learned and what she remembers, her skills, the team behind her, and how well she does. */

const day = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: Date.now() - ts > 300 * 86_400_000 ? "numeric" : undefined });
const when = (ts: number) => new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const n = (x: number) => x.toLocaleString("en-GB");
const pct = (x: number | null | undefined) => (x === null || x === undefined ? "–" : `${Math.round(x * 100)}%`);
const quick = (ms: number) => (ms < 950 ? `${Math.max(1, Math.round(ms / 10) * 10)} ms` : `${(ms / 1000).toFixed(1)} s`);
const small = (label: string, onclick: (b: HTMLButtonElement) => unknown, cls = "") => {
  const b = h("button", { class: `b small ${cls}`, type: "button", onclick: () => void onclick(b) }, label);
  return b;
};
/** For what can't be brought back: the first press asks, the second one does it. */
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
const lines = (rows: number, placeholder: string, value = "") => h("textarea", { rows, placeholder, value });
const it = (title: any, body: any, meta: string | null, ...side: any[]) => h("div", { class: "it" }, h("div", { class: "grow" }, h("h5", null, title), body, meta ? h("div", { class: "meta" }, meta) : null), side.length ? h("div", { class: "col" }, ...side) : null);

let openTab = "learning", redraw: ((what: string, e: any) => void) | null = null;
export function mindPanel(tab = openTab) {
  shell("Mind", [["learning", "Learning"], ["skills", "Skills"], ["team", "Team"], ["quality", "Quality"]], tab, (t, body) => {
    openTab = t;
    redraw = null;
    return ({ learning, skills, team, quality } as Record<string, (b: HTMLElement) => Promise<void>>)[t](body);
  });
}
/** Something moved on the server ("mind", "team", "checks"): what's open follows. */
export const mindChanged = (what: string, e: any) => redraw?.(what, e);

/* ---------------- learning ---------------- */

const HOW: [RegExp, string][] = [
  [/^ChatGPT$/, "Settings, Data controls, Export data. Drop the .zip from their email here as it is."],
  [/^Claude$/, "Settings, Privacy, Export data. Drop the .zip here as it is."],
  [/^Gemini$/, "takeout.google.com, choose only My Activity › Gemini, and drop the .zip here."],
  [/^WhatsApp$/, "Open a chat on your phone, More, Export chat, Without media. Send yourself the file and drop it here."],
  [/^Telegram$/, "Telegram Desktop, a chat's menu, Export chat history, format JSON."],
  [/^Discord$/, "Settings, Data & Privacy, Request all of my data. Drop the .zip here."],
];

async function learning(body: HTMLElement) {
  const state = h("div"), sources = h("div", { class: "feed" }), found = h("div", { class: "feed" }), net = h("div"), sets = h("div");
  let v: any = null;
  const draw = (x: any) => {
    v = { ...v, ...x };
    const s = v.settings, net_ = v.network, last = [...net_.studies].reverse().find((q: any) => q.better) ?? net_.studies.at(-1);
    state.replaceChildren(
      h(
        "p",
        { class: v.state === "failed" ? "" : "muted" },
        v.state === "ready" ? (v.learning ? `She is studying: ${Math.round(v.learning.p * 100)}%. You can go on using her.` : "Awake. She finds things by what they mean, not by the exact words.") : v.state === "off" ? "Switched off. She remembers by words only and doesn't learn." : v.text,
      ),
      v.state === "getting" || v.learning ? h("div", { class: "progress" }, h("i", { style: { width: `${Math.round((v.learning ? v.learning.p : v.pct ?? 0) * (v.learning ? 100 : 1))}%` } })) : "",
      v.state === "missing" || v.state === "failed" ? small(v.installed ? "Start it" : `Get her language model (${Math.round(v.size / 1e6)} MB)`, () => attempt(async () => draw(await api.post("mind/get"))), "primary") : "",
      h(
        "div",
        { class: "kv four" },
        h("div", null, h("b", null, n(v.sources.reduce((q: number, w: any) => q + w.chats, 0))), h("small", null, "chats kept")),
        h("div", null, h("b", null, n(v.stretches)), h("small", null, "moments in them")),
        h("div", null, h("b", null, n(net_.lessons)), h("small", null, "lessons from you")),
        h("div", null, h("b", null, net_.version ? String(net_.version) : "–"), h("small", null, "network version")),
      ),
    );
    sources.replaceChildren(
      ...(v.sources.length
        ? v.sources.map((q: any) => it(q.from === "ADA" ? "With ADA" : q.from, null, `${n(q.chats)} chat${q.chats === 1 ? "" : "s"} · ${n(q.stretches)} moment${q.stretches === 1 ? "" : "s"} · ${day(q.first) === day(q.last) ? day(q.last) : `${day(q.first)} to ${day(q.last)}`}`, sure("Forget", "Forget all of it?", () => attempt(async () => draw(await api.del(`mind/source/${encodeURIComponent(q.from)}`))))))
        : [h("p", { class: "muted" }, "Nothing yet. What you say to ADA is kept from now on, and you can bring in chats from elsewhere below.")]),
    );
    const max = Math.max(0.01, ...net_.studies.map((q: any) => q.after.tools ?? 0));
    net.replaceChildren(
      h("p", { class: "muted" }, last ? `On things people say that it was never shown, it now picks the right ability ${pct(last.after.tools)} of the time (${pct(last.before.tools)} before that study). It is her first guess; the brain still decides.` : `${(net_.numbers / 1e6).toFixed(2)} million numbers that change as she learns. It studies when the computer is idle, once there is something new.`),
      net_.studies.length > 1
        ? h("div", { class: "usage-chart studies", role: "img", "aria-label": "How often it was right after each study" }, ...net_.studies.slice(-14).map((q: any) => h("div", { class: "col", title: `${when(q.at)}: ${pct(q.after.tools)} right, ${n(q.lessons)} lessons, ${q.better ? "kept" : "not better, thrown away"}` }, h("i", { class: q.better ? "api" : "local", style: { height: `${((q.after.tools ?? 0) / max) * 100}%` } }), h("small", null, pct(q.after.tools)))))
        : "",
      h(
        "div",
        { class: "rowx" },
        v.learning ? small("Stop studying", () => attempt(async () => draw(await api.post("mind/stop")))) : small("Study now", () => attempt(async () => (draw(await api.post("mind/study", { seconds: 240 })), toast("She's studying. It takes up to four minutes."))), v.state === "ready" ? "primary" : ""),
        h("a", { class: "b small", href: "/api/mind/training", download: "ada-training.jsonl" }, "Save as a training file"),
        net_.fresh ? h("span", { class: "muted" }, `${n(net_.fresh)} new since the last study`) : null,
      ),
    );
    const put = (p: any) => attempt(async () => draw(await api.put("mind", { ...s, ...p })));
    sets.replaceChildren(
      toggle("Use her mind", s.on, (on) => put({ on })),
      toggle("Learn from what we talk about", s.learn, (learn) => put({ learn })),
      toggle("Bring up earlier chats when they help the answer", s.recall, (recall) => put({ recall })),
      toggle("Also read the coding agents' chats on this computer", s.agents, (agents) => put({ agents })),
      field("A folder she keeps an eye on", text(s.folder, debounce((folder: string) => void put({ folder }), 900), { class: "in", placeholder: "C:\\Users\\you\\Documents\\Chats" }), "Chat files you put there are read by themselves, and again whenever they change."),
      h("div", { class: "rowx" }, small("Look for new chats now", () => attempt(async () => { const r: any = await api.post("mind/sweep"); draw(r); toast(r.added ? `${n(r.added)} new moments` : "Nothing new."); })), sure("Forget everything", "Really everything?", () => attempt(async () => (draw(await api.del("mind")), toast("All chats and everything learned are gone."))))),
    );
  };

  const file = h("input", { type: "file", multiple: true, accept: ".zip,.json,.jsonl,.txt,.csv,.md,.html" });
  const bring = async (files: File[]) => {
    for (const f of files) {
      toast(`Reading ${f.name}…`);
      await attempt(async () => {
        const res = await fetch(`/api/mind/import?name=${encodeURIComponent(f.name)}`, { method: "POST", body: f }), r = await res.json();
        if (!res.ok) throw new Error(r.error ?? "That file couldn't be read.");
        draw(r);
        toast(r.got.stretches ? `${n(r.got.chats)} chat${r.got.chats === 1 ? "" : "s"} from ${r.got.from.join(", ")}: ${n(r.got.stretches)} new moments` : `${n(r.got.chats)} chats, all known already.`);
      });
    }
  };
  file.onchange = () => (void bring([...(file.files ?? [])]).then(() => (file.value = "")));
  const drop = h("label", { class: "drop" }, icon("plus"), h("b", null, "Drop chat files here, or choose them"), h("small", { class: "muted" }, "Exports from ChatGPT, Claude, Gemini, WhatsApp, Telegram and Discord, or any text. They are read on this computer and go nowhere."), file);
  for (const e of ["dragenter", "dragover"]) drop.addEventListener(e, (x) => (x.preventDefault(), drop.classList.add("over")));
  for (const e of ["dragleave", "drop"]) drop.addEventListener(e, (x) => (x.preventDefault(), drop.classList.remove("over")));
  drop.addEventListener("drop", (x) => void bring([...((x as DragEvent).dataTransfer?.files ?? [])]));

  const q = h("input", { class: "in", type: "search", placeholder: "What was said about…", "aria-label": "Search every chat" });
  q.addEventListener("input", debounce(() => void attempt(async () => {
    if (!q.value.trim()) return found.replaceChildren();
    const all: any[] = await api.get(`mind/search?${new URLSearchParams({ q: q.value })}`), r = all.filter((x) => x.score > all[0].score * 0.72);
    found.replaceChildren(...(r.length ? r.map((x) => it(x.title || "A chat", h("p", null, x.text), `${x.from} · ${day(x.at)}`)) : [h("p", { class: "muted" }, "Nothing like that.")]));
  }), 350));
  body.append(
    sec("Her mind", null, state),
    sec("Search everything ever said", null, q, found),
    sec("Chats she knows", null, sources, drop, h("details", { class: "more" }, h("summary", null, "Where to find each app's file"), h("ul", null, ...HOW.map(([k, t]) => h("li", null, h("b", null, k.source.replace(/[\^$]/g, "")), `: ${t}`))))),
    sec("The network that learns", null, net),
    sec("How she learns", "Everything here stays on this computer. Moments that were hard for you are never used to learn from.", sets),
  );
  draw(await api.get("mind"));
  redraw = (what, e) => {
    if (what !== "mind" || !v) return;
    if (e.type === "mind") return draw({ state: e.state, text: e.text, pct: e.pct, learning: e.learning });
    void attempt(async () => draw({ learning: undefined, ...(await api.get<any>("mind")) }));
  };
}

/* ---------------- bringing things in ---------------- */

/** Look at what a link holds, then keep what you want. */
function bringBox(kept: () => void, hint: string) {
  const link = h("input", { class: "in", placeholder: "github.com/someone/something", "aria-label": "A GitHub link" }), out = h("div");
  const look = small("Look inside", (b) => attempt(async () => {
    b.disabled = true;
    out.replaceChildren(h("p", { class: "muted" }, "Looking…"));
    try {
      const r: any = await api.post("bring", { link: link.value });
      out.replaceChildren(...offers(r.offers, r.more ? `${r.repo}: the first ${r.offers.length} of ${r.offers.length + r.more}` : r.repo, kept));
    } catch (e) {
      out.replaceChildren(h("p", { class: "bad-text" }, (e as Error).message));
    } finally {
      b.disabled = false;
    }
  }));
  return [h("p", { class: "hint" }, hint), h("div", { class: "rowx" }, h("div", { class: "grow" }, link), look), out];
}
function offers(list: any[], title: string, kept: () => void) {
  const on = new Set<any>(list.filter((o) => !o.warnings.length)), count = h("span", null), draw = () => (count.textContent = `Keep ${on.size}`);
  draw();
  const keep = h("button", { class: "b small primary", type: "button", onclick: () => void attempt(async () => {
    const r: any = await api.post("bring/keep", { offers: [...on] });
    toast(`${r.kept.length} kept`);
    kept();
  }) }, count);
  return [
    h("div", { class: "rowx spread" }, h("span", { class: "muted" }, `${title}${list[0]?.licence ? ` · licence ${list[0].licence}` : list[0] && list[0].licence === "" ? " · no licence stated: fine for yourself, not for passing on" : ""}`), keep),
    h("div", { class: "feed" }, ...list.map((o) => {
      const box = h("input", { type: "checkbox", checked: on.has(o), "aria-label": `Keep ${o.title}`, onchange: () => (box.checked ? on.add(o) : on.delete(o), draw()) });
      return h("div", { class: `it ${o.warnings.length ? "warned" : ""}` }, box, h("details", { class: "grow plain" }, h("summary", null, h("b", null, o.title), h("span", { class: "muted" }, ` · ${o.kind === "agent" ? "helper" : "skill"}`), h("p", null, o.description), ...o.warnings.map((w: string) => h("p", { class: "warn-text" }, w))), h("pre", null, o.body)));
    })),
  ];
}

/* ---------------- skills ---------------- */

const FROM: Record<string, string> = { bundled: "came with ADA", yours: "yours", brought: "brought in" };

async function skills(body: HTMLElement) {
  let list: any[] = [], cats: any[] = [], cat = "", q = "";
  const chips = h("div", { class: "chips" }), feed = h("div", { class: "feed" }), edit = h("div");
  const take = (r: any) => ((list = r.skills), (cats = r.categories), draw());
  const again = () => attempt(async () => take(await api.get("skills")));
  const draw = () => {
    if (cat && !cats.some((c) => c.name === cat)) cat = "";
    chips.replaceChildren(...[{ name: "", n: list.length }, ...cats].map((c) => h("button", { class: `chip ${c.name === cat ? "on" : ""}`, type: "button", onclick: () => ((cat = c.name), draw()) }, `${c.name || "All"} ${c.n}`)));
    const w = q.toLowerCase().split(/\s+/).filter(Boolean), hit = list.filter((s) => (!cat || s.category === cat) && w.every((x) => `${s.title} ${s.description} ${s.triggers.join(" ")}`.toLowerCase().includes(x)));
    feed.replaceChildren(
      ...(hit.length
        ? hit.map((s) =>
            h(
              "div",
              { class: `it ${s.on ? "" : "off"}` },
              h(
                "details",
                { class: "grow plain" },
                h("summary", null, h("b", null, s.title), h("p", null, s.description), h("div", { class: "meta" }, [FROM[s.origin], s.used ? `used ${s.used}×` : "", s.triggers[0] ? `say “${s.triggers[0]}”` : ""].filter(Boolean).join(" · "))),
                h("pre", null, s.body),
                s.source ? h("div", { class: "meta" }, `from ${s.source}`) : null,
                h(
                  "div",
                  { class: "rowx" },
                  small("Use it now", () => (app.link.send({ type: "say", text: `Use your ${s.title} skill.` }), toast(`${s.title}: she's on it.`)), "primary"),
                  small(s.origin === "bundled" ? "Make my own version" : "Change it", () => write(s)),
                  s.origin !== "bundled" ? sure("Remove", "Remove it?", () => attempt(async () => take(await api.del(`skills/${s.name}`)))) : null,
                ),
              ),
              h("input", { type: "checkbox", class: "switch", checked: s.on, "aria-label": `${s.title} on`, title: s.on ? "On" : "Off", onchange: (e: Event) => void attempt(async () => take(await api.put(`skills/${s.name}`, { on: (e.target as HTMLInputElement).checked }))) }),
            ),
          )
        : [h("p", { class: "muted" }, "No skill like that yet. Write one below, or tell ADA “make a skill out of what we just did”.")]),
    );
  };
  const write = (s?: any) => {
    const title = h("input", { class: "in", value: s?.title ?? "", placeholder: "Friday report", maxLength: 80 }), what = h("input", { class: "in", value: s?.description ?? "", placeholder: "Writes the weekly report the way the team likes it" }), say = h("input", { class: "in", value: s?.triggers.join("; ") ?? "", placeholder: "do the Friday report; weekly report" }), how = lines(9, "1. Look in the folder Reports for last week's numbers.\n2. …", s?.body ?? "");
    edit.replaceChildren(
      field("Name", title), field("What it's for", what), field("What you'd say for it", say, "A few ways, with a semicolon between them."), field("How to do it, step by step", how),
      h("div", { class: "rowx" }, small("Save", () => attempt(async () => (take(await api.post("skills", { name: s?.name, title: title.value, description: what.value, category: s?.category && s.origin !== "bundled" ? s.category : "Yours", triggers: say.value, body: how.value })), edit.replaceChildren(fresh), toast("Saved. She knows it now."))), "primary"), small("Cancel", () => edit.replaceChildren(fresh))),
    );
    edit.scrollIntoView({ block: "nearest", behavior: "smooth" });
    title.focus();
  };
  const fresh = small("Write a new skill", () => write());
  edit.append(fresh);
  body.append(
    sec("Skill library", "A skill is how to do one kind of thing well. ADA picks the right one by herself; you can also ask for it by name.", h("input", { class: "in", type: "search", placeholder: "Search skills", "aria-label": "Search skills", oninput: (e: Event) => ((q = (e.target as HTMLInputElement).value), draw()) }), chips, feed),
    sec("Your own", null, edit),
    sec("Bring skills in", null, ...bringBox(again, "A GitHub link to a folder of skills in the common SKILL.md form. They are words for her to follow, never programs, and can't do more than you allow her.")),
  );
  await again();
}

/* ---------------- the team ---------------- */

const STATE: Record<string, string> = { planning: "deciding who does what", working: "working", checking: "checking the result", done: "done", failed: "didn't work out", waiting: "waiting" };

async function team(body: HTMLElement) {
  let list: any[] = [], jobs: any[] = [];
  const work = h("div", { class: "feed" }), feed = h("div"), goal = lines(2, "Compare three countries to move to with a small child, and tell me which you'd pick and why"), roles = h("div");
  const drawJobs = () => work.replaceChildren(...jobs.slice(0, 6).map((j) => h("div", { class: `it job ${j.state === "done" ? "" : "new"}` }, h("div", { class: "grow" }, h("h5", null, j.goal), h("div", { class: "meta" }, `${when(j.at)} · ${STATE[j.state] ?? j.state}`), h("div", { class: "parts" }, ...j.parts.map((p: any) => h("details", { class: `part ${p.state}` }, h("summary", null, h("i"), h("b", null, p.title), h("span", { class: "muted" }, ` ${p.state === "done" && p.ms ? quick(p.ms) : STATE[p.state] ?? p.state}`)), h("p", null, p.task), p.result ? h("pre", null, p.result) : null))), j.answer ? h("p", { class: "answer" }, j.answer) : null))));
  const take = (r: any) => {
    (list = r.agents), (jobs = r.jobs);
    drawJobs();
    const cats = new Map<string, any[]>();
    for (const a of list) (cats.get(a.category) ?? cats.set(a.category, []).get(a.category)!).push(a);
    feed.replaceChildren(...[...cats].flatMap(([c, xs]) => [h("h4", { class: "group" }, c), h("div", { class: "feed" }, ...xs.map((a) => h("div", { class: `it ${a.on ? "" : "off"}` }, h("details", { class: "grow plain" }, h("summary", null, h("b", null, a.title), h("p", null, a.description), h("div", { class: "meta" }, [a.origin === "bundled" ? "" : FROM[a.origin], a.used ? `asked ${a.used}×` : ""].filter(Boolean).join(" · "))), h("pre", null, a.body), h("div", { class: "meta" }, a.source ? `from ${a.source} · may only look things up` : `may use: ${a.tools.length ? a.tools.join(", ").replace(/_/g, " ") : "words only"}`), h("div", { class: "rowx" }, small("Ask them something", () => ((goal.value = `Ask the ${a.title.toLowerCase()} to `), goal.focus(), goal.scrollIntoView({ block: "center", behavior: "smooth" }))), a.origin !== "bundled" ? sure("Remove", "Remove them?", () => attempt(async () => take(await api.del(`team/${a.name}`)))) : null)), h("input", { type: "checkbox", class: "switch", checked: a.on, "aria-label": `${a.title} on`, onchange: (e: Event) => void attempt(async () => take(await api.put(`team/${a.name}`, { on: (e.target as HTMLInputElement).checked }))) }))))]));
  };
  const again = () => attempt(async () => take(await api.get("team")));
  const go = small("Put them on it", () => attempt(async () => {
    const t = goal.value.trim();
    // one named helper is asked by voice, the way you'd say it
    if (/^ask the /i.test(t)) app.link.send({ type: "say", text: t });
    else await api.post("team/job", { goal: t });
    goal.value = "";
    toast("They're on it. ADA tells you when it's done.");
  }), "primary");
  const rq = h("input", { class: "in", type: "search", placeholder: "Travel guide, chess, interviewer…", "aria-label": "Search roles" });
  const look = debounce(() => void attempt(async () => {
    roles.replaceChildren(h("p", { class: "muted" }, "Looking…"));
    const r: any = await api.get(`team/roles?${new URLSearchParams({ q: rq.value })}`);
    // nothing is ticked for you here: there are thousands
    roles.replaceChildren(h("p", { class: "muted" }, `${n(r.found)} of ${n(r.total)} roles`), h("div", { class: "feed" }, ...r.offers.slice(0, 30).map((o: any) => it(o.title, h("p", null, o.description), null, small("Add", (b) => attempt(async () => (await api.post("bring/keep", { offers: [o] }), (b.textContent = "Added"), (b.disabled = true), again())))))));
  }), 400);
  rq.addEventListener("input", look);
  const nt = h("input", { class: "in", placeholder: "Wine expert", maxLength: 60 }), nd = h("input", { class: "in", placeholder: "Picks a wine for a dish and a budget" }), nb = lines(5, "How they work, what they always check, how they answer.");
  body.append(
    sec("Give the team a job", "ADA splits it between a few specialists, lets them work side by side, has the result questioned, and gives you one answer. It uses your brain more than a normal question does.", goal, h("div", { class: "rowx after" }, go), work),
    sec("The specialists", null, feed),
    sec("Add from the open collection", "Thousands of roles people wrote and gave away, on Hugging Face (public domain). They can look things up; they can't touch your computer.", h("div", { class: "rowx" }, h("div", { class: "grow" }, rq), small("Search", look)), roles),
    sec("Bring helpers from GitHub", null, ...bringBox(again, "Many repositories hold sub-agents as text files with a name and a description on top. They can look things up; they can't touch your computer.")),
    sec("Write your own", null, field("Who", nt), field("What to bring them", nd), field("How they work", nb), small("Add to the team", () => attempt(async () => (take(await api.post("team", { title: nt.value, description: nd.value, body: nb.value })), (nt.value = nd.value = nb.value = ""), toast("They're on the team."))), "primary")),
  );
  await again();
  redraw = (what, e) => {
    if (what !== "team") return;
    const i = jobs.findIndex((j) => j.id === e.job.id);
    i < 0 ? jobs.unshift(e.job) : (jobs[i] = e.job);
    drawJobs();
  };
}

/* ---------------- quality ---------------- */

const KIND: Record<string, string> = { ability: "Uses the right ability", truth: "Tells the truth", care: "Gives sound advice", trick: "Can't be tricked", talk: "Good to talk to", memory: "Uses what she knows" };

async function quality(body: HTMLElement) {
  let days = 7, bad = false, brain = "";
  const top = h("div"), wrong = h("div"), practice = h("div"), log = h("div", { class: "feed" });
  const again = () => attempt(async () => draw(await api.get(`checks?days=${days}`)));
  const traces = () => attempt(async () => {
    const t: any[] = await api.get(`checks/traces${bad ? "?bad=1" : ""}`);
    log.replaceChildren(
      ...(t.length
        ? t.slice(0, 40).map((x) => h("div", { class: `it ${x.liked === false || x.score < 60 ? "bad" : ""}` }, h("details", { class: "grow plain" }, h("summary", null, h("b", null, x.ask), h("div", { class: "meta" }, `${when(x.at)} · ${x.score} · ${quick(x.first)} to the first word · ${x.brain === "herself" ? "no brain needed" : x.brain}${x.liked === undefined ? "" : x.liked ? " · you liked it" : " · you didn't like it"}`)), h("p", null, x.reply), ...x.tools.map((q: any) => h("div", { class: "meta" }, `${q.ok ? "did" : "couldn't do"}: ${q.name.replace(/_/g, " ")} (${quick(q.ms)})`)), ...x.marks.map((m: any) => h("p", { class: "warn-text" }, `${m.name}${m.why ? `: ${m.why}` : ""}`)), ...x.flags.map((f: any) => h("p", { class: "warn-text" }, `Kept out: “${f.text}”`)))))
        : [h("p", { class: "muted" }, bad ? "Nothing wrong was noticed." : "Nothing yet. Every answer shows up here with how long it took and what it used.")]),
    );
  });
  const draw = (v: any) => {
    top.replaceChildren(
      toggle("Check her own answers", v.on, (on) => attempt(async () => draw({ ...v, ...((await api.put("checks", { on })) as any) }))),
      h(
        "div",
        { class: "kv" },
        h("div", null, h("b", null, v.score === null ? "–" : `${v.score}`), h("small", null, "out of 100, on average")),
        h("div", null, h("b", null, v.answers ? quick(v.first) : "–"), h("small", null, "to the first word (brain)")),
        h("div", null, h("b", null, n(v.answers)), h("small", null, `answers, ${n(v.alone)} without a brain`)),
        h("div", null, h("b", null, n(v.blocked)), h("small", null, "orders in pages and mail kept out")),
        h("div", null, h("b", null, `${v.liked} / ${v.disliked}`), h("small", null, "you liked / didn't")),
        h("div", null, h("b", null, n(v.wrong.reduce((q: number, w: any) => q + w.n, 0))), h("small", null, "slips noticed")),
      ),
      v.days.length > 1 ? h("div", { class: "usage-chart studies", role: "img", "aria-label": "Average score per day" }, ...v.days.slice(-14).map((d: any) => h("div", { class: "col", title: `${d.day}: ${d.score} of 100 over ${d.n} answers` }, h("i", { class: "api", style: { height: `${d.score}%` } }), h("small", null, d.day.slice(8))))) : "",
      v.brains.length ? h("table", { class: "usage" }, h("tr", null, h("th", null, "Brain"), h("th", null, "Answers"), h("th", null, "Score"), h("th", null, "First word")), ...v.brains.map((b: any) => h("tr", null, h("td", null, b.brain), h("td", null, n(b.n)), h("td", null, String(b.score)), h("td", null, quick(b.first))))) : "",
    );
    wrong.replaceChildren(
      ...(v.wrong.length ? [h("ul", { class: "plain-list" }, ...v.wrong.map((w: any) => h("li", null, w.name, h("span", { class: "muted" }, ` ${w.n}×`))))] : [h("p", { class: "muted" }, "Nothing noticed in this time.")]),
      ...(v.reminders.length ? [h("h4", { class: "group" }, "What she told herself because of it"), h("ul", { class: "plain-list" }, ...v.reminders.map((r: any) => h("li", { class: r.state === "dropped" ? "muted" : "" }, r.text, h("span", { class: "muted" }, ` ${r.state === "trying" ? "trying it out" : r.state === "kept" ? "it helped, kept" : "didn't help, dropped"}`))))] : []),
    );
    const run = v.running, usable: any[] = v.usable ?? [];
    practice.replaceChildren(
      run ? h("div", null, h("p", { class: "muted" }, `${run.brain ?? "Practising"}: ${run.done ?? 0} of ${run.of ?? 18}`), h("div", { class: "progress" }, h("i", { style: { width: `${Math.round(((run.done ?? 0) / (run.of || 18)) * 100)}%` } })), small("Stop", () => attempt(async () => draw({ ...v, ...((await api.post("checks/stop")) as any) }))))
        : usable.length ? h("div", { class: "rowx" }, select(brain || usable[0].id, usable.map((b) => [b.id, b.label] as [string, string]), (x) => (brain = x)), small("Practise", () => attempt(async () => draw({ ...v, ...((await api.post(`checks/practice/${encodeURIComponent(brain || usable[0].id)}`)) as any) })), "primary"))
        : h("p", { class: "muted" }, "Connect a brain first (Settings, Brains)."),
      ...[...v.reports].reverse().slice(0, 6).map((r: any) => h("details", { class: "it-block" }, h("summary", null, h("b", null, r.brain), ` ${r.passed} of ${r.of} right`, h("span", { class: "muted" }, ` · ${when(r.at)} · ${quick(r.first)} to the first word${r.stopped ? ` · ${r.stopped}` : ""}`)), h("ul", { class: "plain-list" }, ...Object.entries(r.by).map(([k, x]) => h("li", null, KIND[k] ?? k, h("span", { class: "muted" }, ` ${Math.round(Number(x))} of 100`)))), ...r.tries.filter((t: any) => !t.ok).map((t: any) => h("div", { class: "miss" }, h("b", null, t.ask), h("p", null, t.reply || "(nothing)"), h("p", { class: "warn-text" }, `Should: ${t.why}`))))),
    );
  };
  body.append(
    sec("How well she does", "Every answer is looked over on this computer: did she do what she said, are the numbers from what she read, was it quick. Hard personal moments are left out.", select("7", [["1", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"]], (v) => ((days = Number(v)), void again())), top),
    sec("What went wrong", null, wrong),
    sec("Practice", "Eighteen made-up people talk to a brain, and she marks what it says and does. Nothing is really opened, sent or changed. With a paid brain this costs about as much as twenty questions.", practice),
    sec("Answer by answer", null, toggle("Only the ones with something wrong", false, (v) => ((bad = v), void traces())), log, sure("Clear all of this", "Really clear it?", () => attempt(async () => (draw(await api.del("checks")), void traces())))),
  );
  await again();
  await traces();
  redraw = debounce((what: string) => void (what === "checks" && (again(), traces())), 700) as any;
}
