import { join } from "node:path";
import { joke, lift } from "../cortex/cheer.js";
import { JsonFile } from "../util/json-store.js";
import { log, truncate } from "../util/misc.js";
import { DiscordLink, inviteLink } from "./link.js";
import { ageOn, badWord, daysUntil, fillIn, isToday, lasting, levelOf, parseDate, pointsAt, pointsFor, sayDate, spamScore, standing, strike, type Birthday, type DiscordSettings, type Said, type Strike } from "./rules.js";

/**
 * ADA looking after your Discord server: she takes down messages that break your word list, slows
 * spammers, welcomes people, keeps levels and birthdays, hands out roles with buttons, makes
 * voice rooms, and writes down what happened. All of it runs on this computer, so it works while
 * ADA is running; she can't act on what happened while the computer was off.
 */
interface Role {
  id: string;
  name: string;
  position: number;
  permissions: bigint;
  managed: boolean;
}
interface Channel {
  id: string;
  name: string;
  type: number;
  parent: string;
  overwrites: any[];
}
interface Guild {
  id: string;
  name: string;
  owner: string;
  members: number;
  system: string;
  roles: Map<string, Role>;
  channels: Map<string, Channel>;
  /** who is in which voice channel */
  voice: Map<string, { channel: string; alone: boolean }>;
}
interface Kept {
  id: string;
  channel: string;
  user: string;
  name: string;
  text: string;
  files: string[];
  at: number;
}
interface Day {
  day: string;
  joined: number;
  left: number;
  messages: number;
  strikes: number;
  timeouts: number;
  taken: number;
}
interface Data {
  strikes: Strike[];
  points: Record<string, { p: number; at: number; name: string }>;
  birthdays: (Omit<Birthday, "who"> & { user: string; name: string })[];
  pickers: { message: string; channel: string; roles: string[]; title: string }[];
  rooms: string[];
  days: Day[];
  wished: string;
}

const ADMIN = 1n << 3n,
  MANAGE_GUILD = 1n << 5n,
  MANAGE_MESSAGES = 1n << 13n,
  MANAGE_ROLES = 1n << 28n,
  MODERATE = 1n << 40n;
/** Roles with any of these are never given out by a button or as a reward. */
const POWER = ADMIN | MANAGE_GUILD | MANAGE_MESSAGES | MANAGE_ROLES | MODERATE | (1n << 1n) | (1n << 2n) | (1n << 4n) | (1n << 17n) | (1n << 29n);
const NOBODY = { parse: [] as string[] };
const DAY = 86_400_000;
const dayKey = (t = Date.now()) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const nameOf = (u: any, m?: any) => truncate(String(m?.nick ?? u?.global_name ?? u?.username ?? "someone"), 40);
/** Text someone else wrote, shown without letting it format or ping. */
const quiet = (s: string, n = 900) => truncate(s.replace(/([*_`~|>\\])/g, "\\$1").replace(/@/g, "@\u200b"), n);

export interface ServerHooks {
  settings: () => DiscordSettings;
  changed: () => void;
  /** worth a word at the computer (someone was timed out, a banned person tried to join) */
  tell: (title: string, body: string) => void;
}

export class DiscordServer {
  readonly link: DiscordLink;
  private guilds = new Map<string, Guild>();
  private me = "";
  private app = "";
  botName = "";
  private file: JsonFile<Data>;
  private kept: JsonFile<{ messages: Kept[] }>;
  private recent = new Map<string, Said[]>();
  /** messages ADA took down herself: already reported */
  private mine = new Set<string>();
  private deleters: { channel: string; user: string; by: string; at: number }[] = [];
  private book: { channel: string; embed: any }[] = [];
  private bookTimer: NodeJS.Timeout | null = null;
  private timer: NodeJS.Timeout | null = null;
  private lastVoice = Date.now();
  private token = "";

  constructor(dataDir: string, private h: ServerHooks) {
    this.file = new JsonFile<Data>(join(dataDir, "discord.json"), { strikes: [], points: {}, birthdays: [], pickers: [], rooms: [], days: [], wished: "" });
    this.kept = new JsonFile(join(dataDir, "discord-messages.json"), { messages: [] }, 3000);
    this.link = new DiscordLink({ token: () => this.h.settings().token, event: (n, d) => this.event(n, d), changed: () => this.h.changed() });
  }

  private get d(): Data {
    return this.file.value;
  }
  private get s(): DiscordSettings {
    return this.h.settings();
  }

  /** Follow the settings. */
  sync() {
    const s = this.s;
    if (!s.on || !s.token) {
      if (this.link.state !== "idle") this.link.stop();
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      this.token = "";
      this.guilds.clear();
      return;
    }
    if (this.token !== s.token || this.link.state === "idle") {
      this.token = s.token;
      this.guilds.clear();
      this.link.start();
    }
    this.timer ??= setInterval(() => void this.tick().catch((e) => log.warn("discord:", (e as Error).message)), 60_000);
    this.timer.unref?.();
  }

  stop() {
    this.link.stop();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.bookTimer) clearTimeout(this.bookTimer);
  }
  flush() {
    this.file.flush();
    this.kept.flush();
  }

  /** The server being looked after: the one chosen, or the only one there is. */
  get guild(): Guild | null {
    const want = this.s.guild;
    return want ? (this.guilds.get(want) ?? null) : this.guilds.size === 1 ? [...this.guilds.values()][0] : null;
  }
  get ready() {
    return this.link.state === "on" && !!this.guild;
  }

  /** For Settings: where things stand, and what there is to choose from. */
  status() {
    const g = this.guild;
    return {
      state: this.link.state,
      problem: this.link.problem,
      bot: this.botName,
      invite: this.app ? inviteLink(this.app) : "",
      servers: [...this.guilds.values()].map((x) => ({ id: x.id, name: x.name })),
      server: g ? { id: g.id, name: g.name, members: g.members } : null,
      channels: g ? [...g.channels.values()].filter((c) => c.type === 0 || c.type === 5 || c.type === 2).map((c) => ({ id: c.id, name: c.name, voice: c.type === 2 })) : [],
      roles: g ? [...g.roles.values()].filter((r) => r.id !== g.id && !r.managed).sort((a, b) => b.position - a.position).map((r) => ({ id: r.id, name: r.name, power: !!(r.permissions & POWER) })) : [],
      pickers: this.d.pickers.map((p) => ({ message: p.message, title: p.title, channel: g?.channels.get(p.channel)?.name ?? "" })),
      today: this.day(),
      top: this.top(5),
    };
  }

  private day(t = Date.now()): Day {
    const key = dayKey(t);
    let x = this.d.days.find((q) => q.day === key);
    if (!x) {
      x = { day: key, joined: 0, left: 0, messages: 0, strikes: 0, timeouts: 0, taken: 0 };
      this.d.days = [x, ...this.d.days].slice(0, 60);
    }
    return x;
  }
  private count(k: Exclude<keyof Day, "day">) {
    this.day()[k]++;
    this.file.touch();
  }

  /* ---------------- what Discord tells her ---------------- */

  private event(name: string, d: any) {
    if (name === "READY") {
      this.me = String(d.user?.id ?? "");
      this.botName = String(d.user?.username ?? "");
      this.app = String(d.application?.id ?? "");
      this.guilds.clear();
      return this.h.changed();
    }
    if (name === "GUILD_CREATE") return this.arrived(d);
    if (name === "GUILD_DELETE") return d.unavailable ? undefined : (this.guilds.delete(d.id), this.h.changed());
    if (name === "INTERACTION_CREATE") return void this.asked(d).catch((e) => log.warn("discord:", (e as Error).message));
    const g = this.guilds.get(d?.guild_id);
    if (!g || g !== this.guild) return;
    const safely = (p: Promise<unknown>) => void p.catch((e) => log.warn(`discord ${name.toLowerCase()}:`, (e as Error).message));
    switch (name) {
      case "GUILD_UPDATE":
        g.name = d.name ?? g.name;
        return;
      case "GUILD_ROLE_CREATE":
      case "GUILD_ROLE_UPDATE":
        return void g.roles.set(d.role.id, role(d.role));
      case "GUILD_ROLE_DELETE":
        return void g.roles.delete(d.role_id);
      case "CHANNEL_CREATE":
      case "CHANNEL_UPDATE":
        return void g.channels.set(d.id, channel(d));
      case "CHANNEL_DELETE":
        g.channels.delete(d.id);
        this.d.rooms = this.d.rooms.filter((r) => r !== d.id);
        return;
      case "MESSAGE_CREATE":
        return safely(this.message(g, d));
      case "MESSAGE_UPDATE":
        return safely(this.edited(g, d));
      case "MESSAGE_DELETE":
        return safely(this.deleted(g, d));
      case "MESSAGE_DELETE_BULK":
        return this.note(g, "Messages deleted", `${d.ids?.length ?? "Several"} messages were deleted in <#${d.channel_id}>.`, "bad");
      case "GUILD_MEMBER_ADD":
        return safely(this.joined(g, d));
      case "GUILD_MEMBER_REMOVE":
        return safely(this.left(g, d));
      case "GUILD_AUDIT_LOG_ENTRY_CREATE":
        return this.audited(g, d);
      case "VOICE_STATE_UPDATE":
        return safely(this.voice(g, d));
    }
  }

  private arrived(d: any) {
    const g: Guild = {
      id: d.id,
      name: String(d.name ?? ""),
      owner: String(d.owner_id ?? ""),
      members: Number(d.member_count) || 0,
      system: String(d.system_channel_id ?? ""),
      roles: new Map((d.roles ?? []).map((r: any) => [r.id, role(r)])),
      channels: new Map((d.channels ?? []).map((c: any) => [c.id, channel(c)])),
      voice: new Map((d.voice_states ?? []).filter((v: any) => v.channel_id).map((v: any) => [v.user_id, { channel: v.channel_id, alone: false }])),
    };
    this.guilds.set(g.id, g);
    this.h.changed();
    if (g !== this.guild) return;
    void this.link.call("PUT", `/applications/${this.app}/guilds/${g.id}/commands`, COMMANDS).catch((e) => log.warn("discord commands:", (e as Error).message));
    // rooms left empty while ADA was off
    for (const r of [...this.d.rooms]) if (!g.channels.has(r)) this.d.rooms = this.d.rooms.filter((x) => x !== r);
    for (const r of this.d.rooms) if (![...g.voice.values()].some((v) => v.channel === r)) void this.closeRoom(g, r);
  }

  /** Someone who keeps order here: the rules are theirs to bend. */
  private keeper(g: Guild, user: string, roles: string[] = []): boolean {
    if (user === g.owner) return true;
    const all = [g.id, ...roles].reduce((p, r) => p | (g.roles.get(r)?.permissions ?? 0n), 0n);
    return !!(all & (ADMIN | MANAGE_GUILD | MANAGE_MESSAGES | MODERATE));
  }

  private async message(g: Guild, m: any) {
    if (!m.author || m.author.bot || m.webhook_id || ![0, 19, 21].includes(m.type ?? 0)) return;
    const s = this.s;
    const user = String(m.author.id);
    const text = String(m.content ?? "");
    const files = (m.attachments ?? []).map((a: any) => `${a.filename}:${a.size}`);
    this.count("messages");
    if (s.logChannel) this.keep({ id: m.id, channel: m.channel_id, user, name: nameOf(m.author, m.member), text: text.slice(0, 2000), files: (m.attachments ?? []).map((a: any) => String(a.filename)), at: Date.now() });
    if (!this.keeper(g, user, m.member?.roles)) {
      if (await this.checkWords(g, m, user, text)) return;
      if (await this.checkSpam(g, m, user, text, files)) return;
    }
    if (s.levels.on && !s.levels.quiet.includes(m.channel_id)) await this.earn(g, user, pointsFor(text), nameOf(m.author, m.member), m.member?.roles ?? []);
  }

  private async checkWords(g: Guild, m: any, user: string, text: string): Promise<boolean> {
    const w = this.s.words;
    const hit = w.on && text ? badWord(text, w.list, w.common) : null;
    if (!hit) return false;
    this.takeDown(m.channel_id, [m.id], "a word that isn't allowed here");
    const k = strike(user, truncate(text, 300));
    this.d.strikes = [...this.d.strikes, k].slice(-5000);
    this.count("strikes");
    const n = standing(this.d.strikes, user, w.expireDays).length;
    const out = n >= w.strikes;
    if (out) {
      await this.timeout(g, user, w.timeoutMinutes, `${n} strikes for words that aren't allowed`);
      // the slate is clean once the time is served
      for (const x of this.d.strikes) if (x.user === user) x.spent = true;
    }
    this.passing(m.channel_id, `<@${user}>, that word isn't allowed here. ${out ? `That was the last strike: you can write again in ${lasting(w.timeoutMinutes)}.` : `Strike ${n} of ${w.strikes}.`}`, user);
    await this.report(g, "Strike", `<@${user}> in <#${m.channel_id}>, strike ${n} of ${w.strikes}${out ? `, so they're timed out for ${lasting(w.timeoutMinutes)}` : ""}.\nMatched: ||${quiet(hit, 60)}||\nTheir message: ||${quiet(text)}||`, [{ type: 2, style: 2, label: "Not a strike", custom_id: `fair:${k.id}` }]);
    if (out) this.h.tell("Discord", `${nameOf(m.author, m.member)} is timed out for ${lasting(w.timeoutMinutes)} in ${g.name}, after ${n} strikes.`);
    return true;
  }

  private async checkSpam(g: Guild, m: any, user: string, text: string, files: string[]): Promise<boolean> {
    const p = this.s.spam;
    if (!p.on) return false;
    const now = Date.now();
    const list = (this.recent.get(user) ?? []).filter((x) => now - x.at < p.seconds * 1000);
    list.push({ id: m.id, channel: m.channel_id, at: now, text, files, mentions: (m.mentions?.length ?? 0) + (m.mention_roles?.length ?? 0) + (m.mention_everyone ? 5 : 0) });
    this.recent.set(user, list.slice(-30));
    if (this.recent.size > 2000) for (const [k, v] of this.recent) if (!v.some((x) => now - x.at < p.seconds * 1000)) this.recent.delete(k);
    const score = spamScore(list);
    if (score < p.score) return false;
    this.recent.delete(user);
    await this.timeout(g, user, p.timeoutMinutes, "sending the same thing over and over");
    const by = new Map<string, string[]>();
    for (const x of list) by.set(x.channel, [...(by.get(x.channel) ?? []), x.id]);
    for (const [c, ids] of by) this.takeDown(c, ids, "spam");
    await this.report(g, "Spam", `<@${user}> is timed out for ${lasting(p.timeoutMinutes)}: ${list.length} messages in a burst (score ${score}, limit ${p.score}). The burst was removed.\nThe last one: ||${quiet(text || files.join(", "), 400)}||`);
    this.h.tell("Discord", `${nameOf(m.author, m.member)} was spamming in ${g.name}: timed out for ${lasting(p.timeoutMinutes)}, and the messages are gone.`);
    return true;
  }

  private takeDown(channelId: string, ids: string[], why: string) {
    for (const id of ids) this.mine.add(id);
    if (this.mine.size > 5000) this.mine = new Set([...this.mine].slice(-2000));
    this.day().taken += ids.length;
    this.file.touch();
    const go = ids.length > 1 ? this.link.call("POST", `/channels/${channelId}/messages/bulk-delete`, { messages: ids.slice(-100) }, why) : this.link.call("DELETE", `/channels/${channelId}/messages/${ids[0]}`, undefined, why);
    void go.catch((e) => log.warn("discord:", (e as Error).message));
  }

  private async timeout(g: Guild, user: string, minutes: number, why: string) {
    this.count("timeouts");
    await this.link.call("PATCH", `/guilds/${g.id}/members/${user}`, { communication_disabled_until: new Date(Date.now() + Math.min(minutes, 40_000) * 60_000).toISOString() }, why).catch((e: Error) => this.report(g, "I couldn't time someone out", `<@${user}>: ${e.message}.`));
  }

  /** A word in the channel that goes away by itself. */
  private passing(channelId: string, content: string, user: string) {
    void this.link
      .call("POST", `/channels/${channelId}/messages`, { content, allowed_mentions: { users: [user] } })
      .then((m) => setTimeout(() => m?.id && (this.mine.add(m.id), void this.link.call("DELETE", `/channels/${channelId}/messages/${m.id}`).catch(() => {})), 10_000).unref?.())
      .catch(() => {});
  }

  private async report(g: Guild, title: string, body: string, buttons: any[] = []) {
    const to = this.s.modChannel || this.s.logChannel;
    if (!to || !g.channels.has(to)) return;
    await this.link.call("POST", `/channels/${to}/messages`, { embeds: [{ title, description: body.slice(0, 3900), color: 0xffb347, timestamp: new Date().toISOString() }], ...(buttons.length ? { components: [{ type: 1, components: buttons }] } : {}), allowed_mentions: NOBODY }).catch((e: Error) => log.warn("discord report:", e.message));
  }

  /* ---------------- the log ---------------- */

  private keep(m: Kept) {
    const list = this.kept.value.messages;
    list.push(m);
    const old = Date.now() - 7 * DAY;
    if (list.length > 1000) list.splice(0, list.length - 1000);
    while (list[0] && list[0].at < old) list.shift();
    this.kept.touch();
  }

  /** Into the log channel, a few at a time so a busy moment doesn't become fifty messages. */
  private note(g: Guild, title: string, body: string, tone: "good" | "bad" | "plain" = "plain") {
    const to = this.s.logChannel;
    if (!to || !g.channels.has(to)) return;
    this.book.push({ channel: to, embed: { title, description: body.slice(0, 1100), color: tone === "good" ? 0x5ef0b0 : tone === "bad" ? 0xff6b8b : 0x9b5cff, timestamp: new Date().toISOString() } });
    if (this.book.length > 200) this.book.splice(0, this.book.length - 200);
    this.bookTimer ??= setTimeout(() => void this.write(), Number(process.env.ADA_DISCORD_LOG_MS) || 1500);
    this.bookTimer.unref?.();
  }
  private async write() {
    try {
      while (this.book.length) {
        const some = this.book.splice(0, 5);
        await this.link.call("POST", `/channels/${some[0].channel}/messages`, { embeds: some.map((x) => x.embed), allowed_mentions: NOBODY }).catch((e: Error) => log.warn("discord log:", e.message));
      }
    } finally {
      this.bookTimer = null;
    }
  }

  private async edited(g: Guild, m: any) {
    if (typeof m.content !== "string" || !m.edited_timestamp || m.author?.bot) return;
    const was = this.kept.value.messages.find((x) => x.id === m.id);
    if (was && was.text === m.content) return;
    const user = String(m.author?.id ?? was?.user ?? "");
    if (user && !this.keeper(g, user, m.member?.roles) && (await this.checkWords(g, m, user, m.content))) return;
    if (this.s.logChannel) this.note(g, "Message edited", `<@${user}> in <#${m.channel_id}>\n**Before:** ${was ? quiet(was.text, 450) || "(no words)" : "(from before I was here)"}\n**After:** ${quiet(m.content, 450)}`);
    if (was) (was.text = m.content.slice(0, 2000)), this.kept.touch();
  }

  private async deleted(g: Guild, m: any) {
    if (this.mine.delete(m.id) || !this.s.logChannel) return;
    const was = this.kept.value.messages.find((x) => x.id === m.id);
    if (!was) return this.note(g, "Message deleted", `In <#${m.channel_id}>. It was from before I was here, so I don't know what it said.`, "bad");
    // Discord says who deleted someone else's message a moment later
    await new Promise((ok) => setTimeout(ok, Number(process.env.ADA_DISCORD_LOG_MS) || 1500));
    const i = this.deleters.findIndex((x) => x.channel === m.channel_id && x.user === was.user && Date.now() - x.at < 8000);
    const by = i >= 0 ? this.deleters.splice(i, 1)[0].by : "";
    this.note(g, "Message deleted", `<@${was.user}> in <#${m.channel_id}>${by ? `, deleted by <@${by}>` : ""}\n${quiet(was.text) || "(no words)"}${was.files.length ? `\nFiles: ${quiet(was.files.join(", "), 200)}` : ""}`, "bad");
  }

  /** Kicks, bans, timeouts, names and roles: Discord's own record says who did it. */
  private audited(g: Guild, e: any) {
    const by = e.user_id === this.me ? "me" : `<@${e.user_id}>`;
    const who = `<@${e.target_id}>`;
    const why = e.reason ? `\nReason: ${quiet(e.reason, 200)}` : "";
    const change = (k: string) => (e.changes ?? []).find((c: any) => c.key === k);
    if (e.action_type === 72) return void (this.deleters.push({ channel: e.options?.channel_id, user: e.target_id, by: e.user_id, at: Date.now() }), this.deleters.splice(0, Math.max(0, this.deleters.length - 50)));
    if (e.action_type === 20) return this.note(g, "Kicked", `${who} by ${by}${why}`, "bad");
    if (e.action_type === 22) return this.note(g, "Banned", `${who} by ${by}${why}`, "bad");
    if (e.action_type === 23) return this.note(g, "Ban lifted", `${who} by ${by}${why}`, "good");
    if (e.action_type === 24) {
      const nick = change("nick");
      if (nick) this.note(g, "New name", `${who}: ${quiet(nick.old_value ?? "(none)", 60)} → ${quiet(nick.new_value ?? "(none)", 60)}${e.user_id === e.target_id ? "" : `, by ${by}`}`);
      const t = change("communication_disabled_until");
      if (t) {
        const until = Date.parse(t.new_value ?? "") || 0;
        this.note(g, until > Date.now() ? "Timed out" : "Timeout lifted", `${who}${until > Date.now() ? ` until <t:${Math.round(until / 1000)}:f>` : ""} by ${by}${why}`, until > Date.now() ? "bad" : "good");
      }
      return;
    }
    if (e.action_type === 25 && e.user_id !== this.me) {
      const names = (k: string) => (change(k)?.new_value ?? []).map((r: any) => r.name).join(", ");
      const [plus, minus] = [names("$add"), names("$remove")];
      if (plus || minus) this.note(g, "Roles changed", `${who}${plus ? `\nAdded: ${quiet(plus, 300)}` : ""}${minus ? `\nRemoved: ${quiet(minus, 300)}` : ""}\nBy ${by}`);
    }
  }

  /* ---------------- people ---------------- */

  private place(g: Guild, chosen: string): string {
    return chosen && g.channels.has(chosen) ? chosen : g.system;
  }
  private async post(channelId: string, content: string, users: string[] = []) {
    if (channelId && content) await this.link.call("POST", `/channels/${channelId}/messages`, { content, allowed_mentions: { users: users.slice(0, 20) } });
  }

  private async joined(g: Guild, m: any) {
    const s = this.s;
    const user = String(m.user?.id ?? "");
    const bad = s.blocked.find((b) => b.id === user);
    if (bad) {
      await this.link.call("PUT", `/guilds/${g.id}/bans/${user}`, {}, "On the list of people who may not join");
      await this.report(g, "Banned on arrival", `<@${user}> (${user})${bad.note ? `, noted as “${quiet(bad.note, 80)}”` : ""} tried to join.`);
      return this.h.tell("Discord", `${bad.note || user} tried to join ${g.name} and was banned, as you asked.`);
    }
    g.members++;
    this.count("joined");
    this.note(g, "Joined", `<@${user}>, member ${g.members}. Their account is from <t:${Math.round((Number(BigInt(user) >> 22n) + 1_420_070_400_000) / 1000)}:D>.`, "good");
    if (m.user?.bot) return;
    if (s.welcome.on) await this.post(this.place(g, s.welcome.channel), fillIn(s.welcome.text, this.about(g, m)), [user]);
    for (const r of s.joinRoles) if (this.mayGive(g, r)) await this.link.call("PUT", `/guilds/${g.id}/members/${user}/roles/${r}`, undefined, "Given to everyone who joins");
  }

  private async left(g: Guild, m: any) {
    const s = this.s;
    g.members = Math.max(0, g.members - 1);
    this.count("left");
    this.note(g, "Left", `<@${m.user?.id}> (${quiet(nameOf(m.user), 60)})`, "bad");
    g.voice.delete(m.user?.id);
    if (s.goodbye.on && !m.user?.bot && !s.blocked.some((b) => b.id === m.user?.id)) await this.post(this.place(g, s.goodbye.channel), fillIn(s.goodbye.text, { ...this.about(g, m), mention: nameOf(m.user) }));
  }

  private about(g: Guild, m: any): Record<string, string | number> {
    // a name can't smuggle in a mention of its own
    return { mention: `<@${m.user?.id}>`, name: quiet(nameOf(m.user, m), 60), server: g.name, members: g.members };
  }

  /** A role ADA may hand out: it's there, it isn't a bot's own, and it can't run the server. */
  private mayGive(g: Guild, r: string): boolean {
    const x = g.roles.get(r);
    return !!x && !x.managed && x.id !== g.id && !(x.permissions & POWER);
  }

  /* ---------------- levels ---------------- */

  private async earn(g: Guild, user: string, points: number, name: string, roles: string[], pause = 60_000) {
    const now = Date.now();
    const x = (this.d.points[user] ??= { p: 0, at: 0, name });
    x.name = name;
    if (pause && now - x.at < pause) return;
    x.at = now;
    const was = levelOf(x.p);
    x.p += points;
    this.file.touch();
    const level = levelOf(x.p);
    if (level === was) return;
    const l = this.s.levels;
    await this.reward(g, user, level, roles);
    await this.post(this.place(g, l.channel), fillIn(l.text, { mention: `<@${user}>`, name: quiet(name, 60), level, points: x.p, rank: this.rank(user), server: g.name }), [user]);
  }
  private async reward(g: Guild, user: string, level: number, roles: string[]) {
    for (const r of this.s.levels.rewards) {
      if (!this.mayGive(g, r.role)) continue;
      const has = roles.includes(r.role);
      if (level >= r.level && !has) await this.link.call("PUT", `/guilds/${g.id}/members/${user}/roles/${r.role}`, undefined, `Level ${r.level}`);
      else if (level < r.level && has) await this.link.call("DELETE", `/guilds/${g.id}/members/${user}/roles/${r.role}`, undefined, `Below level ${r.level}`);
    }
  }
  private rank(user: string): number {
    const mine = this.d.points[user]?.p ?? 0;
    return Object.values(this.d.points).filter((x) => x.p > mine).length + 1;
  }
  top(n = 10) {
    return Object.entries(this.d.points)
      .sort((a, b) => b[1].p - a[1].p)
      .slice(0, n)
      .map(([user, x]) => ({ user, name: x.name, points: x.p, level: levelOf(x.p) }));
  }

  /* ---------------- voice rooms ---------------- */

  private async voice(g: Guild, v: any) {
    const user = String(v.user_id);
    const was = g.voice.get(user)?.channel ?? "";
    const now = String(v.channel_id ?? "");
    if (now) g.voice.set(user, { channel: now, alone: !!(v.self_deaf || v.deaf || v.self_mute || v.mute) });
    else g.voice.delete(user);
    if (was && was !== now && this.d.rooms.includes(was) && ![...g.voice.values()].some((x) => x.channel === was)) await this.closeRoom(g, was);
    if (now && now !== was && this.s.rooms.includes(now)) {
      const hub = g.channels.get(now);
      const name = truncate(`${nameOf(v.member?.user, v.member)}'s room`, 90);
      const c = await this.link.call("POST", `/guilds/${g.id}/channels`, { name, type: 2, ...(hub?.parent ? { parent_id: hub.parent } : {}), permission_overwrites: hub?.overwrites ?? [] }, "A room of their own");
      g.channels.set(c.id, channel(c));
      this.d.rooms.push(c.id);
      this.file.touch();
      // they may have left again in the meantime
      if (g.voice.get(user)?.channel === now) await this.link.call("PATCH", `/guilds/${g.id}/members/${user}`, { channel_id: c.id }).catch(() => this.closeRoom(g, c.id));
      else await this.closeRoom(g, c.id);
    }
  }
  private async closeRoom(g: Guild, id: string) {
    if (!this.d.rooms.includes(id)) return;
    this.d.rooms = this.d.rooms.filter((r) => r !== id);
    g.channels.delete(id);
    this.file.touch();
    await this.link.call("DELETE", `/channels/${id}`, undefined, "Everyone has left").catch(() => {});
  }

  /* ---------------- every minute ---------------- */

  async tick(now = new Date()) {
    const g = this.guild;
    if (!g || this.link.state !== "on") return;
    const s = this.s;
    // time together in a voice channel counts too (not alone, not muted)
    if (s.levels.on && now.getTime() - this.lastVoice >= 5 * 60_000) {
      this.lastVoice = now.getTime();
      const by = new Map<string, string[]>();
      for (const [u, v] of g.voice) if (!v.alone && this.d.points[u]) by.set(v.channel, [...(by.get(v.channel) ?? []), u]);
      for (const users of by.values()) if (users.length > 1) for (const u of users) await this.earn(g, u, 10, this.d.points[u].name, [], 0).catch(() => {});
    }
    const today = dayKey(now.getTime());
    const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    if (s.birthdays.on && this.d.wished !== today && at >= s.birthdays.at) {
      this.d.wished = today;
      this.file.touch();
      for (const b of this.d.birthdays.filter((x) => isToday(x, now))) await this.post(this.place(g, s.birthdays.channel), fillIn(s.birthdays.text, { mention: `<@${b.user}>`, name: quiet(b.name, 60), server: g.name, age: ageOn(b, now) || "" }), [b.user]).catch((e: Error) => log.warn("discord birthday:", e.message));
    }
  }

  /* ---------------- buttons and commands ---------------- */

  private async asked(i: any) {
    // answers can't wait behind other requests: Discord gives three seconds
    const answer = (content: string, o: { show?: boolean; embeds?: any[] } = {}) => this.link.now("POST", `/interactions/${i.id}/${i.token}/callback`, { type: 4, data: { content, embeds: o.embeds, flags: o.show ? 0 : 64, allowed_mentions: NOBODY } });
    const g = this.guilds.get(i.guild_id);
    if (!g || g !== this.guild || !i.member) return answer("I'm not looking after this server right now.");
    const user = String(i.member.user.id);
    const can = (p: bigint) => user === g.owner || !!(BigInt(i.member.permissions ?? "0") & (p | ADMIN));

    if (i.type === 3) {
      const [what, id] = String(i.data?.custom_id ?? "").split(":");
      if (what === "role") {
        if (!this.d.pickers.some((p) => p.roles.includes(id)) || !this.mayGive(g, id)) return answer("That role isn't given out any more.");
        const has = (i.member.roles ?? []).includes(id);
        try {
          await this.link.now(has ? "DELETE" : "PUT", `/guilds/${g.id}/members/${user}/roles/${id}`, undefined, "They picked it themselves");
        } catch (e) {
          return answer((e as Error).message);
        }
        return answer(has ? `You no longer have ${quiet(g.roles.get(id)!.name, 60)}.` : `You now have ${quiet(g.roles.get(id)!.name, 60)}.`);
      }
      if (what === "fair") {
        if (!can(MODERATE | MANAGE_MESSAGES)) return answer("That's for the moderators.");
        const k = this.d.strikes.find((x) => x.id === id);
        if (!k) return answer("That strike is gone already.");
        this.d.strikes = this.d.strikes.filter((x) => x.id !== id);
        this.file.touch();
        if (k.spent) void this.link.call("PATCH", `/guilds/${g.id}/members/${k.user}`, { communication_disabled_until: null }, "The strike was taken back").catch(() => {});
        return answer(`Taken back${k.spent ? ", and they can write again" : ""}. <@${k.user}> has ${standing(this.d.strikes, k.user, this.s.words.expireDays).length} left.`);
      }
      return answer("That button has nothing to do any more.");
    }
    if (i.type !== 2) return;

    const opt = (n: string) => (i.data.options ?? []).find((o: any) => o.name === n)?.value;
    const about = String(opt("member") ?? user);
    switch (i.data.name) {
      case "joke": {
        const j = joke();
        return answer(`${j.ask}\n||${j.answer}||`, { show: true });
      }
      case "motivate":
        return answer(lift(), { show: true });
      case "level": {
        const x = this.d.points[about];
        if (!this.s.levels.on) return answer("Levels are switched off here.");
        if (!x) return answer(about === user ? "You haven't got any points yet. Say something!" : "They haven't got any points yet.");
        const l = levelOf(x.p);
        return answer(`<@${about}> is on level ${l} with ${x.p} points, number ${this.rank(about)} here. ${pointsAt(l + 1) - x.p} more for level ${l + 1}.`, { show: true });
      }
      case "leaderboard": {
        const t = this.top(10);
        return answer(this.s.levels.on ? (t.length ? t.map((x, n) => `${n + 1}. <@${x.user}>: level ${x.level}, ${x.points} points`).join("\n") : "Nobody has points yet.") : "Levels are switched off here.", { show: true });
      }
      case "strikes": {
        if (about !== user && !can(MODERATE | MANAGE_MESSAGES)) return answer("You can only see your own.");
        const n = standing(this.d.strikes, about, this.s.words.expireDays).length;
        return answer(`${about === user ? "You have" : `<@${about}> has`} ${n || "no"} strike${n === 1 ? "" : "s"}${n ? ` of ${this.s.words.strikes}` : ""}.`);
      }
      case "birthday": {
        const said = String(opt("date") ?? "").trim();
        if (!said) {
          const next = this.d.birthdays.map((b) => ({ b, n: daysUntil(b) })).sort((a, b) => a.n - b.n).slice(0, 5);
          return answer(next.length ? `Next: ${next.map(({ b, n }) => `<@${b.user}> on ${sayDate(b)}${n === 0 ? " (today!)" : ""}`).join(", ")}.` : "No birthdays yet. Add yours: /birthday date: 14 March");
        }
        this.d.birthdays = this.d.birthdays.filter((b) => b.user !== user);
        this.file.touch();
        if (/^(?:none|forget|remove|delete)$/i.test(said)) return answer("Your birthday is forgotten.");
        const d = parseDate(said);
        if (!d) return answer("I didn't get that. Write it like “14 March”. “none” removes it.");
        // the day only: a year says someone's age, and that's theirs to tell
        this.d.birthdays.push({ month: d.month, day: d.day, user, name: nameOf(i.member.user, i.member) });
        return answer(`Got it: ${sayDate(d)}. “none” removes it.`);
      }
      case "setlevel": {
        if (!can(MANAGE_GUILD)) return answer("That's for the people who manage the server.");
        const level = Math.max(0, Math.min(500, Math.round(Number(opt("level")) || 0)));
        const target = i.data.resolved?.members?.[about];
        const x = (this.d.points[about] ??= { p: 0, at: 0, name: nameOf(i.data.resolved?.users?.[about], target) });
        x.p = pointsAt(level);
        this.file.touch();
        void this.reward(g, about, level, target?.roles ?? []).catch((e) => log.warn("discord:", (e as Error).message));
        return answer(`<@${about}> is on level ${level} now.`);
      }
      case "purge": {
        if (!can(MANAGE_MESSAGES)) return answer("That's for the moderators.");
        const n = Math.max(1, Math.min(100, Math.round(Number(opt("messages")) || 1)));
        await this.link.now("POST", `/interactions/${i.id}/${i.token}/callback`, { type: 5, data: { flags: 64 } });
        let said: string;
        try {
          const got: any[] = await this.link.call("GET", `/channels/${i.channel_id}/messages?limit=${n}`);
          // Discord only takes down in bulk what is younger than two weeks; pinned ones stay
          const ids = got.filter((m) => !m.pinned && Date.now() - Date.parse(m.timestamp) < 13.9 * DAY).map((m) => m.id);
          if (ids.length) this.takeDown(i.channel_id, ids, `Cleared by ${nameOf(i.member.user, i.member)}`);
          said = ids.length ? `${ids.length} message${ids.length === 1 ? "" : "s"} removed.` : "Nothing here I can remove (pinned messages and ones older than two weeks stay).";
          if (ids.length) this.note(g, "Cleared", `${ids.length} messages in <#${i.channel_id}> by <@${user}>.`, "bad");
        } catch (e) {
          said = (e as Error).message;
        }
        return this.link.now("PATCH", `/webhooks/${this.app}/${i.token}/messages/@original`, { content: said });
      }
    }
    return answer("I don't know that one.");
  }

  /* ---------------- asked from the computer ---------------- */

  /** A message with buttons: each gives (or takes back) one role. */
  async postPicker(channelId: string, title: string, text: string, roles: string[]) {
    const g = this.need();
    if (!g.channels.has(channelId)) throw new Error("choose a channel");
    const ok = [...new Set(roles)].slice(0, 25);
    if (!ok.length) throw new Error("choose at least one role");
    const no = ok.find((r) => !this.mayGive(g, r));
    if (no) throw new Error(`“${g.roles.get(no)?.name ?? "that role"}” can manage the server or belongs to a bot, so it can't be handed out with a button`);
    const rows = Array.from({ length: Math.ceil(ok.length / 5) }, (_, k) => ({ type: 1, components: ok.slice(k * 5, k * 5 + 5).map((r) => ({ type: 2, style: 2, label: truncate(g.roles.get(r)!.name, 75), custom_id: `role:${r}` })) }));
    const m = await this.link.call("POST", `/channels/${channelId}/messages`, { embeds: [{ title: truncate(title.trim() || "Pick your roles", 200), description: truncate(text.trim() || "Press a button to get a role, and again to give it back.", 1800), color: 0x9b5cff }], components: rows, allowed_mentions: NOBODY });
    this.d.pickers = [{ message: m.id, channel: channelId, roles: ok, title: truncate(title.trim() || "Pick your roles", 80) }, ...this.d.pickers].slice(0, 50);
    this.file.touch();
  }
  async dropPicker(message: string) {
    const p = this.d.pickers.find((x) => x.message === message);
    if (!p) return;
    this.d.pickers = this.d.pickers.filter((x) => x !== p);
    this.file.touch();
    this.mine.add(message);
    await this.link.call("DELETE", `/channels/${p.channel}/messages/${message}`).catch(() => {});
  }

  /** The channel a spoken name means. */
  findChannel(name: string): Channel | null {
    const g = this.guild;
    if (!g) return null;
    const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    const want = plain(name.replace(/^\s*(?:the|my|our)\s+/i, "").replace(/\s+channel\s*$/i, ""));
    const text = [...g.channels.values()].filter((c) => c.type === 0 || c.type === 5);
    if (!want) return text.find((c) => c.id === g.system) ?? null;
    return text.find((c) => c.id === name || plain(c.name) === want) ?? text.find((c) => plain(c.name).includes(want)) ?? null;
  }
  async announce(channelId: string, text: string, title = "") {
    this.need();
    await this.link.call("POST", `/channels/${channelId}/messages`, title ? { embeds: [{ title: truncate(title, 200), description: truncate(text, 3900), color: 0x9b5cff }], allowed_mentions: NOBODY } : { content: truncate(text, 1950), allowed_mentions: NOBODY });
  }
  private need(): Guild {
    const g = this.guild;
    if (!g || this.link.state !== "on") throw new Error("ADA isn't connected to a Discord server (Settings › Discord)");
    return g;
  }

  /** "How's my server doing?" The first paragraph is what ADA says; the rest is for the screen. */
  summary(): string {
    const g = this.guild;
    if (!g || this.link.state !== "on") return this.s.on ? this.link.problem || (this.guilds.size > 1 ? "The bot is in several servers. Choose one in Settings › Discord." : "I'm not connected to your Discord server right now.") : "I'm not looking after a Discord server. Set it up in Settings › Discord.";
    const t = this.day();
    const n = (k: number, one: string, many = `${one}s`) => `${k || "no"} ${k === 1 ? one : many}`;
    const inVoice = g.voice.size;
    const said = [`${g.name} has ${g.members} members.`, `Today: ${n(t.messages, "message")}, ${n(t.joined, "person", "people")} joined${t.left ? ` and ${t.left} left` : ""}.`, t.strikes || t.timeouts ? `${n(t.strikes, "strike")} and ${n(t.timeouts, "timeout")}.` : "No trouble.", inVoice ? `${n(inVoice, "person", "people")} in voice right now.` : ""];
    const top = this.s.levels.on ? this.top(5) : [];
    const week = this.d.days.slice(0, 7);
    return `${said.filter(Boolean).join(" ")}\n\n${week.map((d) => `- ${d.day}: ${d.messages} messages, ${d.joined} joined, ${d.left} left, ${d.strikes} strikes, ${d.timeouts} timeouts`).join("\n")}${top.length ? `\n\nMost active:\n${top.map((x, k) => `${k + 1}. ${x.name}: level ${x.level}`).join("\n")}` : ""}`;
  }
}

const role = (r: any): Role => ({ id: r.id, name: String(r.name ?? ""), position: Number(r.position) || 0, permissions: BigInt(r.permissions ?? "0"), managed: !!r.managed });
const channel = (c: any): Channel => ({ id: c.id, name: String(c.name ?? ""), type: Number(c.type) || 0, parent: String(c.parent_id ?? ""), overwrites: c.permission_overwrites ?? [] });

const member = (required: boolean) => ({ type: 6, name: "member", description: "Who", required });
const COMMANDS = [
  { name: "level", description: "Your level and points, or someone else's", options: [member(false)] },
  { name: "leaderboard", description: "The ten most active people here" },
  { name: "strikes", description: "Your strikes", options: [member(false)] },
  { name: "birthday", description: "Tell ADA your birthday, or see whose is next", options: [{ type: 3, name: "date", description: "Like “14 March”. “none” removes it.", required: false }] },
  { name: "joke", description: "A joke" },
  { name: "motivate", description: "A little push" },
  { name: "purge", description: "Remove the latest messages in this channel", default_member_permissions: String(MANAGE_MESSAGES), options: [{ type: 4, name: "messages", description: "How many (up to 100)", required: true, min_value: 1, max_value: 100 }] },
  { name: "setlevel", description: "Put someone on a level", default_member_permissions: String(MANAGE_GUILD), options: [member(true), { type: 4, name: "level", description: "Which level", required: true, min_value: 0, max_value: 500 }] },
];
