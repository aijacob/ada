import { app } from "../main";
import { api } from "./api";
import { h, icon, toast } from "./dom";
import { clone, field, saveConfig, sec, select, text, toggle } from "./panels";

/** Settings › Discord: ADA looks after your own Discord server. */
type Status = {
  state: string;
  problem: string;
  bot: string;
  invite: string;
  servers: { id: string; name: string }[];
  server: { id: string; name: string; members: number } | null;
  channels: { id: string; name: string; voice: boolean }[];
  roles: { id: string; name: string; power: boolean }[];
  pickers: { message: string; title: string; channel: string }[];
  today: { messages: number; joined: number; left: number; strikes: number; timeouts: number };
  top: { name: string; level: number; points: number }[];
};

const number = (value: number, min: number, max: number, on: (v: number) => void) => h("input", { class: "in", type: "number", min, max, value, oninput: (e: Event) => on(Number((e.target as HTMLInputElement).value)) });

export async function discordSettings(body: HTMLElement) {
  const d = clone(app.config.discord);
  const now = h("div", { class: "phone-now", "aria-live": "polite" });
  const rest = h("div");
  const save = h("button", { class: "b primary", type: "button", onclick: async () => { const first = d.token && !app.config.discord.token; if (first) d.on = true; await saveConfig({ discord: d }); setTimeout(() => app.openPanel("settings", "discord"), first ? 2500 : 300); } }, "Save");
  let s: Status;

  const channels = (kind: "text" | "voice", none: string): [string, string][] => [["", none], ...s.channels.filter((c) => c.voice === (kind === "voice")).map((c) => [c.id, `${c.voice ? "" : "#"}${c.name}`] as [string, string])];
  /** Several of a list: a row each, with add and remove. */
  const several = (chosen: string[], options: [string, string][], add: string) => {
    const box = h("div", { class: "chips" });
    const draw = () =>
      box.replaceChildren(
        ...chosen.map((id, i) => h("button", { class: "chip on", type: "button", title: "Remove", onclick: () => (chosen.splice(i, 1), draw()) }, `${options.find((o) => o[0] === id)?.[1] ?? "(gone)"} ×`)),
        select("", [["", add], ...options.filter((o) => o[0] && !chosen.includes(o[0]))], (v) => v && (chosen.push(v), draw())),
      );
    draw();
    return box;
  };

  const drawNow = () =>
    now.replaceChildren(
      ...([
        s.state === "idle" ? h("p", { class: "muted" }, "Not connected.") : null,
        s.state === "connecting" ? h("p", { class: "muted" }, "Connecting…") : null,
        s.problem ? h("p", { class: "bad" }, s.problem) : null,
        s.state === "on" && !s.servers.length ? h("p", null, `Connected as ${s.bot}, but it isn't in a server yet. `, h("a", { href: s.invite, target: "_blank", rel: "noreferrer noopener" }, "Add it to your server")) : null,
        s.server ? h("p", null, `Looking after ${s.server.name}, ${s.server.members} members. Today: ${s.today.messages} messages, ${s.today.joined} joined, ${s.today.left} left, ${s.today.strikes} strikes, ${s.today.timeouts} timeouts.`) : null,
        s.servers.length > 1 ? field("Which server", select(d.guild, [["", "Choose one"], ...s.servers.map((x) => [x.id, x.name] as [string, string])], (v) => (d.guild = v)), "She looks after one server. Choose it and save.") : null,
      ].filter(Boolean) as HTMLElement[]),
    );

  const drawRest = () => {
    if (!s.server) return rest.replaceChildren();
    const text1 = (v: any, k: string, hint: string) => field("Message", h("textarea", { rows: 2, value: v[k], oninput: (e: Event) => (v[k] = (e.target as HTMLTextAreaElement).value) }), hint);
    const words = h("textarea", { rows: 4, "aria-label": "Words, one a line", oninput: () => (d.words.list = words.value.split("\n").map((x) => x.trim()).filter(Boolean)) }) as HTMLTextAreaElement;
    words.value = d.words.list.join("\n");
    const tried = h("small", { class: "muted", "aria-live": "polite" });
    const tryIt = h("input", { class: "in", placeholder: "Try a sentence", "aria-label": "Try a sentence against the list" });
    const rewards = h("div");
    const roles = s.roles.filter((r) => !r.power).map((r) => [r.id, r.name] as [string, string]);
    const drawRewards = () =>
      rewards.replaceChildren(
        ...d.levels.rewards.map((r: any, i: number) => h("div", { class: "word" }, number(r.level, 1, 500, (v) => (r.level = v)), select(r.role, [["", "Choose a role"], ...roles], (v) => (r.role = v)), h("button", { class: "ib", type: "button", title: "Remove", "aria-label": "Remove", onclick: () => (d.levels.rewards.splice(i, 1), drawRewards()) }, icon("trash")))),
        h("button", { class: "b small", type: "button", onclick: () => (d.levels.rewards.push({ level: 5, role: "" }), drawRewards()) }, icon("plus"), " Role for a level"),
      );
    drawRewards();
    const blocked = h("textarea", { rows: 3, "aria-label": "People who may not join", placeholder: "123456789012345678 who it is", oninput: () => (d.blocked = blocked.value.split("\n").map((x) => /^\s*(\d{5,25})\s*(.*)$/.exec(x)).filter(Boolean).map((m: any) => ({ id: m[1], note: m[2] }))) }) as HTMLTextAreaElement;
    blocked.value = d.blocked.map((b: any) => `${b.id} ${b.note}`.trim()).join("\n");
    const pick = { channel: "", title: "", text: "", roles: [] as string[] };
    const system = "The server's main channel";
    rest.replaceChildren(
      sec("Where she reports", "Make both private channels that only moderators see.", field("Strikes and timeouts", select(d.modChannel, channels("text", "Nowhere"), (v) => (d.modChannel = v))), field("Everything that happens", select(d.logChannel, channels("text", "Nowhere"), (v) => (d.logChannel = v)), "Deleted and edited messages, who joined and left, names, roles, timeouts, kicks and bans, with who did it. For this she keeps the last 1,000 messages on this computer, for a week at most.")),
      sec(
        "Words",
        "A message with one of these is taken down and counts as a strike. Moderators are left alone.",
        toggle("On", d.words.on, (v) => (d.words.on = v)),
        toggle("Everyday swear words", d.words.common, (v) => (d.words.common = v)),
        words,
        h("p", { class: "muted" }, "One a line. A word also finds its plural and disguises like “w0rd” and “w o r d”. Word* finds longer words that start with it, *word* finds it anywhere, and \"in quotes\" only exactly that."),
        h("div", { class: "rowx add-item" }, tryIt, h("button", { class: "b small", type: "button", onclick: async () => { const r = await api.post("discord/words", { ...d.words, text: tryIt.value }); tried.textContent = r.hit ? `Would be taken down (${r.hit}).` : "Would stay."; } }, "Try it")),
        tried,
        h("div", { class: "two" }, field("Strikes before a timeout", number(d.words.strikes, 1, 20, (v) => (d.words.strikes = v))), field("Timeout, in minutes", number(d.words.timeoutMinutes, 1, 40000, (v) => (d.words.timeoutMinutes = v)))),
        field("Strikes are forgotten after (days, 0 is never)", number(d.words.expireDays, 0, 365, (v) => (d.words.expireDays = v))),
      ),
      sec("Spam", "The same message again and again, bursts, repeated pictures, shouting and mass mentions add up to a score. Five identical messages in a row make about 100.", toggle("On", d.spam.on, (v) => (d.spam.on = v)), h("div", { class: "two" }, field("Score for a timeout", number(d.spam.score, 30, 1000, (v) => (d.spam.score = v))), field("Counted over (seconds)", number(d.spam.seconds, 5, 600, (v) => (d.spam.seconds = v)))), field("Timeout, in minutes", number(d.spam.timeoutMinutes, 1, 40000, (v) => (d.spam.timeoutMinutes = v)))),
      sec("Coming and going", null, toggle("Welcome people", d.welcome.on, (v) => (d.welcome.on = v)), field("In", select(d.welcome.channel, channels("text", system), (v) => (d.welcome.channel = v))), text1(d.welcome, "text", "{mention}, {name}, {server} and {members} are filled in."), toggle("Say goodbye", d.goodbye.on, (v) => (d.goodbye.on = v)), field("In", select(d.goodbye.channel, channels("text", system), (v) => (d.goodbye.channel = v))), text1(d.goodbye, "text", "{name}, {server} and {members} are filled in."), h("p", { class: "muted" }, "Roles everyone gets when they join"), several(d.joinRoles, roles, "Add a role"), h("p", { class: "muted" }, "People who may not join: their Discord ID, then a note, one a line. They're banned the moment they arrive."), blocked),
      sec("Levels", "People earn points by talking, and by being in voice with others. /level and /leaderboard show them.", toggle("On", d.levels.on, (v) => (d.levels.on = v)), field("Say it in", select(d.levels.channel, channels("text", system), (v) => (d.levels.channel = v))), text1(d.levels, "text", "{mention}, {name}, {level}, {points}, {rank} and {server} are filled in."), h("p", { class: "muted" }, "Roles for reaching a level"), rewards, h("p", { class: "muted" }, "Channels where talking earns nothing"), several(d.levels.quiet, channels("text", ""), "Add a channel")),
      sec("Birthdays", "People tell her theirs with /birthday.", toggle("On", d.birthdays.on, (v) => (d.birthdays.on = v)), h("div", { class: "two" }, field("In", select(d.birthdays.channel, channels("text", system), (v) => (d.birthdays.channel = v))), field("At", h("input", { class: "in", type: "time", value: d.birthdays.at, oninput: (e: Event) => (d.birthdays.at = (e.target as HTMLInputElement).value) }))), text1(d.birthdays, "text", "{mention}, {name} and {server} are filled in.")),
      sec("Voice rooms", "Joining one of these voice channels makes a room of your own. It goes away when everyone has left.", several(d.rooms, channels("voice", ""), "Add a voice channel")),
      h("button", { class: "b primary", type: "button", onclick: () => save.click() }, "Save"),
      sec(
        "Role buttons",
        "Posts a message with a button for each role. People press one to get the role, and again to give it back. Roles that can manage the server aren't offered. Her own role has to be above the ones she gives out.",
        field("Channel", select("", channels("text", "Choose a channel"), (v) => (pick.channel = v))),
        field("Title", text("", (v) => (pick.title = v), { placeholder: "Pick your roles" })),
        field("Text", text("", (v) => (pick.text = v), { placeholder: "Press a button to get a role, and again to give it back." })),
        several(pick.roles, roles, "Add a role"),
        h("button", { class: "b", type: "button", onclick: async () => { try { s = await api.post("discord/picker", pick); toast("Posted."); drawRest(); } catch (e) { toast((e as Error).message); } } }, "Post it"),
        h("div", { class: "feed", style: { marginTop: "10px" } }, ...s.pickers.map((p) => h("div", { class: "it" }, h("div", { class: "grow" }, h("h5", null, p.title), h("p", null, `#${p.channel}`)), h("button", { class: "ib", type: "button", title: "Take it down", "aria-label": `Take down ${p.title}`, onclick: async () => { s = await api.del(`discord/picker/${p.message}`); drawRest(); } }, icon("trash"))))),
      ),
    );
  };

  body.append(
    sec(
      "Your Discord server",
      "ADA can look after a Discord server of yours: take down bad language, stop spam, welcome people, keep levels and birthdays, hand out roles, and write down what happened. It all runs on this computer, so she's there while ADA is running. Everything below is off until you switch it on. Tell the people in your server that a bot reads the messages.",
      h("ol", { class: "how" }, h("li", null, "At discord.com/developers/applications make a new application, then open Bot."), h("li", null, "Switch on Server Members Intent and Message Content Intent, and save."), h("li", null, "Press Reset Token, paste the token here and save. Then use the link that appears to add her to your server.")),
      field("Bot token", h("input", { type: "password", value: d.token, autocomplete: "off", oninput: (e: Event) => (d.token = (e.target as HTMLInputElement).value.trim()) })),
      toggle("On", d.on, (v) => (d.on = v)),
      save,
      now,
    ),
    rest,
  );
  const load = async () => {
    s = await api.get("discord");
    drawNow();
  };
  try {
    await load();
    drawRest();
    return { what: "discord", go: () => void load().then(() => !rest.childElementCount && drawRest()) };
  } catch (e) {
    now.textContent = (e as Error).message;
  }
}
