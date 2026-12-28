// ADA looking after a Discord server: the rules on their own, then the whole thing against a stand-in
// for Discord (its gateway and its web address), so nothing here touches the real one.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocketServer } from "ws";

process.env.ADA_LOG = "error";
process.env.ADA_DISCORD_LOG_MS = "40";
const { badWord, spamScore, levelOf, pointsAt, pointsFor, parseDate, isToday, daysUntil, normDiscord, standing, fillIn, DEFAULT_DISCORD } = await import("../dist/server/discord/rules.js");

test("words: found in disguise, and not inside innocent ones", () => {
  const list = ["badger", "kumquat*", "*zonk*", '"C++ rocks"'];
  for (const s of ["you badger", "BADGERS!", "b4dg3r", "b a d g e r", "b.a.d.g.e.r", "baaadger", "kumquats and kumquatish", "megazonked", "I say c++ rocks today", "b\u200badger"]) assert.ok(badWord(s, list), s);
  for (const s of ["badgering is fine", "a kumqua", "zon k", "https://example.com/badger", "<:badger:123456>", "c++ rock"]) assert.equal(badWord(s, list), null, s);
  for (const s of ["Scunthorpe", "a class assignment", "shift the shelf", "cocktails", "bass guitar", "Essex", "the shittake mushrooms are shiitake"]) assert.equal(badWord(s, [], true), null, s);
  for (const s of ["what the fuck", "fuuuck", "sh1t", "f.u.c.k this"]) assert.ok(badWord(s, [], true), s);
  assert.equal(badWord("what the fuck", [], false), null);
});

test("spam: repeating counts, chatting doesn't", () => {
  const m = (text, i, o = {}) => ({ id: String(i), channel: "1", at: i, text, files: [], mentions: 0, ...o });
  const chat = ["hey", "how are you all doing today?", "just got back from the shop", "they were out of coffee", "anyone up for a game later?", "ok"].map(m);
  assert.ok(spamScore(chat) < 50, String(spamScore(chat)));
  assert.ok(spamScore(Array.from({ length: 5 }, (_, i) => m("buy cheap gold now", i))) >= 100);
  assert.ok(spamScore([0, 1, 2, 3].map((i) => m("free nitro here", i, { channel: String(i) }))) >= 100, "across channels it takes fewer");
  assert.ok(spamScore([m("hello @a @b", 1, { mentions: 12 })]) >= 60);
  assert.ok(spamScore([0, 1, 2, 3, 4].map((i) => m("", i, { files: ["cat.png:900"] }))) >= 100);
});

test("levels, dates and birthdays", () => {
  assert.deepEqual([0, 99, 100, 299, 300, 600].map(levelOf), [0, 0, 1, 1, 2, 3]);
  assert.equal(pointsAt(10), 5500);
  assert.ok(pointsFor("ok") < pointsFor("this is a proper sentence about something"));
  assert.deepEqual(parseDate("14 March"), { month: 3, day: 14 });
  assert.deepEqual(parseDate("March 14th, 1996"), { month: 3, day: 14, year: 1996 });
  assert.deepEqual(parseDate("1996-03-14"), { month: 3, day: 14, year: 1996 });
  assert.deepEqual(parseDate("3/5"), { month: 5, day: 3 });
  for (const s of ["31 June", "soon", "14", "march", "a lovely day in may 4"]) assert.equal(parseDate(s), null, s);
  assert.ok(isToday({ month: 2, day: 29 }, new Date(2027, 1, 28)), "29 February falls on the 28th in ordinary years");
  assert.ok(!isToday({ month: 2, day: 29 }, new Date(2028, 1, 28)));
  assert.equal(daysUntil({ month: 1, day: 1 }, new Date(2026, 11, 31, 23, 50)), 1);
});

test("settings: what doesn't belong is dropped", () => {
  assert.deepEqual(normDiscord(undefined), DEFAULT_DISCORD);
  const n = normDiscord({ on: 1, token: " Bot abc ", guild: "x", words: { list: ["Ok", "*", "", 5, "Badger"], strikes: 999 }, blocked: [{ id: "12", note: "" }, { id: "123456789", note: "x" }], birthdays: { at: "25:00" } });
  assert.equal(n.on, false);
  assert.equal(n.token, "abc");
  assert.equal(n.guild, "");
  assert.deepEqual(n.words.list, ["ok", "badger"]);
  assert.equal(n.words.strikes, 20);
  assert.equal(n.blocked.length, 1);
  assert.equal(n.birthdays.at, "09:00");
  assert.equal(fillIn("Hi {mention}, {nothing} {age}", { mention: "<@1>", age: "" }), "Hi <@1>, {nothing}");
});

/* ---------------- a stand-in Discord ---------------- */

const G = "900000000000000001";
const ids = { admin: "100000000000000001", ann: "100000000000000002", bob: "100000000000000003", eve: "100000000000000004", me: "100000000000000009" };
const ch = { general: "200000000000000001", mods: "200000000000000002", log: "200000000000000003", hub: "200000000000000004" };
const role = { fan: "300000000000000001", boss: "300000000000000002", regular: "300000000000000003" };
const calls = [];
let http, wss, sock, seq = 0, identified = [], refuse = 0, base;
let discord;
let settings = normDiscord({ on: true, token: "tok", modChannel: ch.mods, logChannel: ch.log, words: { on: true, common: false, list: ["badger"], strikes: 2, timeoutMinutes: 30 }, spam: { on: true }, welcome: { on: true }, goodbye: { on: true }, joinRoles: [role.regular, role.boss], levels: { on: true, rewards: [{ level: 1, role: role.fan }] }, birthdays: { on: true, at: "00:00" }, rooms: [ch.hub], blocked: [{ id: ids.eve, note: "Eve" }] });
const told = [];
const send = (t, d) => sock.send(JSON.stringify({ op: 0, t, s: ++seq, d }));
const wait = async (f, why = "", ms = 4000) => {
  for (const end = Date.now() + ms; ; ) {
    const r = f();
    if (r) return r;
    if (Date.now() > end) throw new Error(`timed out: ${why || f}\n${JSON.stringify(calls.slice(-6), null, 1)}`);
    await new Promise((ok) => setTimeout(ok, 15));
  }
};
const called = (method, path, test = () => true) => calls.find((c) => c.method === method && (typeof path === "string" ? c.path === path : path.test(c.path)) && test(c.body));
let n = 0;
const says = (user, content, o = {}) => {
  const id = String(400000000000000000n + BigInt(++n));
  send("MESSAGE_CREATE", { id, guild_id: G, channel_id: ch.general, type: 0, author: { id: user, username: "u" + user.slice(-1), global_name: { [ids.ann]: "Ann", [ids.bob]: "Bob", [ids.admin]: "Boss" }[user] }, member: { roles: [], ...o.member }, content, attachments: [], mentions: [], ...o });
  return id;
};
const press = async (data, user = ids.ann, o = {}) => {
  const id = String(++n);
  send("INTERACTION_CREATE", { id, token: `t${id}`, type: data.custom_id ? 3 : 2, guild_id: G, channel_id: ch.general, data, member: { user: { id: user, username: "ann" }, roles: [], permissions: "0", ...o } });
  return (await wait(() => called("POST", `/interactions/${id}/t${id}/callback`), "an answer")).body;
};

before(async () => {
  http = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : undefined;
    const reply = (status, j) => (res.writeHead(status, { "content-type": "application/json" }), res.end(j === undefined ? "" : JSON.stringify(j)));
    if (req.headers.authorization !== "Bot tok") return reply(401, { message: "401: Unauthorized" });
    calls.push({ method: req.method, path: req.url, body, why: decodeURIComponent(req.headers["x-audit-log-reason"] ?? "") });
    if (refuse && body?.content === "after the wait") return refuse--, reply(429, { retry_after: 0.01 });
    if (req.url === "/gateway/bot") return reply(200, { url: `ws://127.0.0.1:${http.address().port}` });
    if (req.method === "POST" && /\/messages$/.test(req.url)) return reply(200, { id: `m${++n}` });
    if (req.method === "POST" && /\/channels$/.test(req.url)) return reply(200, { id: "200000000000000099", type: 2, name: body.name });
    if (req.method === "GET" && /\/messages\?limit/.test(req.url)) return reply(200, [{ id: "1", timestamp: new Date().toISOString() }, { id: "2", timestamp: new Date().toISOString(), pinned: true }, { id: "3", timestamp: "2020-01-01T00:00:00Z" }, { id: "4", timestamp: new Date().toISOString() }]);
    return reply(req.method === "DELETE" || req.method === "PUT" ? 204 : 200, req.method === "DELETE" || req.method === "PUT" ? undefined : {});
  });
  wss = new WebSocketServer({ server: http });
  wss.on("connection", (ws) => {
    sock = ws;
    ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 30000 } }));
    ws.on("message", (raw) => {
      const m = JSON.parse(raw);
      if (m.op === 2 || m.op === 6) identified.push(m);
      if (m.op === 6) return send("RESUMED", {});
      if (m.op !== 2) return;
      if (settings.token === "tok" && refuseIntents) return ws.close(4014);
      send("READY", { user: { id: ids.me, username: "ada-bot" }, application: { id: "app1" }, session_id: "sess", resume_gateway_url: `ws://127.0.0.1:${http.address().port}` });
      send("GUILD_CREATE", {
        id: G,
        name: "Old Port Lounge",
        owner_id: ids.admin,
        member_count: 41,
        system_channel_id: ch.general,
        roles: [{ id: G, name: "@everyone", permissions: "0", position: 0 }, { id: role.fan, name: "Fan", permissions: "0", position: 1 }, { id: role.regular, name: "Regular", permissions: "0", position: 2 }, { id: role.boss, name: "Boss", permissions: "8", position: 3 }],
        channels: [{ id: ch.general, name: "general", type: 0 }, { id: ch.mods, name: "mods", type: 0 }, { id: ch.log, name: "log", type: 0 }, { id: ch.hub, name: "Make a room", type: 2, parent_id: "777777", permission_overwrites: [] }],
        voice_states: [],
      });
    });
  });
  await new Promise((r) => http.listen(0, "127.0.0.1", r));
  base = process.env.ADA_DISCORD_API = `http://127.0.0.1:${http.address().port}`;
  const { DiscordServer } = await import("../dist/server/discord/server.js");
  discord = new DiscordServer(mkdtempSync(join(tmpdir(), "ada-discord-")), { settings: () => settings, changed() {}, tell: (_t, b) => told.push(b) });
  discord.sync();
  await wait(() => discord.ready, "connected");
});
let refuseIntents = false;
after(() => {
  discord?.stop();
  wss?.close();
  for (const c of wss?.clients ?? []) c.terminate();
  http?.close();
});

test("she arrives: her commands are there, and the overview knows the server", async () => {
  const cmds = await wait(() => called("PUT", `/applications/app1/guilds/${G}/commands`));
  assert.ok(cmds.body.some((c) => c.name === "leaderboard"));
  assert.ok(cmds.body.find((c) => c.name === "purge").default_member_permissions !== undefined, "purge is hidden from everybody else");
  const s = discord.status();
  assert.equal(s.server.name, "Old Port Lounge");
  assert.match(s.invite, /client_id=app1/);
  assert.equal(s.roles.find((r) => r.name === "Boss").power, true);
});

test("a bad word: taken down, a strike, a timeout at the limit, and a moderator can take it back", async () => {
  const id = says(ids.ann, "you absolute B4dger");
  await wait(() => called("DELETE", `/channels/${ch.general}/messages/${id}`));
  const report = await wait(() => called("POST", `/channels/${ch.mods}/messages`, (b) => /strike 1 of 2/.test(b.embeds[0].description)));
  assert.match(report.body.embeds[0].description, /\|\|you absolute B4dger\|\|/, "hidden until you press it");
  assert.deepEqual(report.body.allowed_mentions, { parse: [] });
  assert.ok(!called("PATCH", `/guilds/${G}/members/${ids.ann}`));

  says(ids.ann, "badgers again");
  const t = await wait(() => called("PATCH", `/guilds/${G}/members/${ids.ann}`));
  const minutes = (Date.parse(t.body.communication_disabled_until) - Date.now()) / 60_000;
  assert.ok(minutes > 28 && minutes < 31, String(minutes));
  await wait(() => told.some((t) => /Ann is timed out for 30 minutes/.test(t)), "a word at the computer");

  const second = await wait(() => called("POST", `/channels/${ch.mods}/messages`, (b) => /strike 2 of 2/.test(b.embeds[0].description)));
  const custom_id = second.body.components[0].components[0].custom_id;
  assert.match((await press({ custom_id }, ids.bob)).data.content, /for the moderators/);
  assert.match((await press({ custom_id }, ids.bob, { permissions: String(1n << 40n) })).data.content, /Taken back, and they can write again/);
  await wait(() => called("PATCH", `/guilds/${G}/members/${ids.ann}`, (b) => b.communication_disabled_until === null));
});

test("moderators and the owner are left alone; an edit doesn't get around the list", async () => {
  const a = says(ids.admin, "badger");
  const b = says(ids.bob, "badger", { member: { roles: [role.boss] } });
  const c = says(ids.bob, "hello there");
  send("MESSAGE_UPDATE", { id: c, guild_id: G, channel_id: ch.general, author: { id: ids.bob }, member: { roles: [] }, content: "hello badger", edited_timestamp: new Date().toISOString() });
  await wait(() => called("DELETE", `/channels/${ch.general}/messages/${c}`));
  assert.ok(!called("DELETE", `/channels/${ch.general}/messages/${a}`) && !called("DELETE", `/channels/${ch.general}/messages/${b}`));
});

test("spam: timed out, and the whole burst is gone", async () => {
  const user = "100000000000000050";
  const sent = Array.from({ length: 5 }, () => says(user, "FREE GOLD click here now"));
  await wait(() => called("PATCH", `/guilds/${G}/members/${user}`));
  const gone = await wait(() => called("POST", `/channels/${ch.general}/messages/bulk-delete`));
  assert.deepEqual(gone.body.messages, sent.slice(0, gone.body.messages.length));
  assert.ok(gone.body.messages.length >= 4);
});

test("the log: what was deleted, by whom, and what an edit changed", async () => {
  const id = says(ids.bob, "meet at *noon* @everyone");
  await new Promise((r) => setTimeout(r, 40));
  send("GUILD_AUDIT_LOG_ENTRY_CREATE", { guild_id: G, action_type: 72, user_id: ids.admin, target_id: ids.bob, options: { channel_id: ch.general, count: "1" } });
  send("MESSAGE_DELETE", { id, guild_id: G, channel_id: ch.general });
  const embeds = () => calls.filter((c) => c.method === "POST" && c.path === `/channels/${ch.log}/messages`).flatMap((c) => c.body.embeds);
  const gone = await wait(() => embeds().find((e) => e.title === "Message deleted"));
  assert.match(gone.description, new RegExp(`deleted by <@${ids.admin}>`));
  assert.match(gone.description, /meet at \\\*noon\\\* @\u200beveryone/, "shown as it was, without pinging anyone");
  send("GUILD_AUDIT_LOG_ENTRY_CREATE", { guild_id: G, action_type: 22, user_id: ids.admin, target_id: ids.bob, reason: "being rude" });
  send("GUILD_AUDIT_LOG_ENTRY_CREATE", { guild_id: G, action_type: 25, user_id: ids.admin, target_id: ids.bob, changes: [{ key: "$add", new_value: [{ name: "Fan" }] }] });
  assert.match((await wait(() => embeds().find((e) => e.title === "Banned"))).description, /being rude/);
  assert.match((await wait(() => embeds().find((e) => e.title === "Roles changed"))).description, /Added: Fan/);
  // what she took down herself is reported to the moderators, not logged a second time
  assert.ok(!embeds().some((e) => e.title === "Message deleted" && /badger/i.test(e.description)));
});

test("coming and going: a welcome, roles (never a powerful one), and a closed door", async () => {
  const user = "100000000000000060";
  send("GUILD_MEMBER_ADD", { guild_id: G, user: { id: user, username: "zed", global_name: "Zed" }, roles: [] });
  const w = await wait(() => called("POST", `/channels/${ch.general}/messages`, (b) => /^Welcome to Old Port Lounge/.test(b.content ?? "")));
  assert.equal(w.body.content, `Welcome to Old Port Lounge, <@${user}>! You're member number 42.`);
  await wait(() => called("PUT", `/guilds/${G}/members/${user}/roles/${role.regular}`));
  assert.ok(!called("PUT", `/guilds/${G}/members/${user}/roles/${role.boss}`));
  send("GUILD_MEMBER_REMOVE", { guild_id: G, user: { id: user, username: "zed", global_name: "Zed" } });
  await wait(() => called("POST", `/channels/${ch.general}/messages`, (b) => /Zed has left/.test(b.content ?? "")));
  send("GUILD_MEMBER_ADD", { guild_id: G, user: { id: ids.eve, username: "eve" }, roles: [] });
  await wait(() => called("PUT", `/guilds/${G}/bans/${ids.eve}`));
  assert.ok(!called("POST", `/channels/${ch.general}/messages`, (b) => (b.content ?? "").includes(ids.eve)), "no welcome");
});

test("levels: points for talking, one a minute, and the role that comes with a level", async () => {
  const user = "100000000000000070";
  says(user, "hello everyone how are you today");
  says(user, "and another one straight after it");
  await new Promise((r) => setTimeout(r, 60));
  const lead = await press({ name: "leaderboard" });
  assert.match(lead.data.content, new RegExp(`<@${user}>: level 0, 11 points`));
  await press({ name: "setlevel", options: [{ name: "member", value: user }, { name: "level", value: 2 }], resolved: { members: { [user]: { roles: [] } }, users: { [user]: { username: "zoe" } } } }, ids.admin);
  await wait(() => called("PUT", `/guilds/${G}/members/${user}/roles/${role.fan}`));
  assert.match((await press({ name: "level" }, user)).data.content, /level 2 with 300 points, number 1 here/);
  assert.match((await press({ name: "setlevel", options: [] })).data.content, /people who manage/);
});

test("birthdays: told with a command, wished on the day, once", async () => {
  const now = new Date();
  const month = now.toLocaleString("en-GB", { month: "long" });
  const user = "100000000000000080";
  assert.match((await press({ name: "birthday", options: [{ name: "date", value: "the 99th" }] }, user)).data.content, /didn't get that/);
  assert.match((await press({ name: "birthday", options: [{ name: "date", value: `${now.getDate()} ${month} 1996` }] }, user)).data.content, new RegExp(`Got it: ${now.getDate()} ${month}`));
  await discord.tick();
  await discord.tick();
  await wait(() => called("POST", `/channels/${ch.general}/messages`, (b) => /Happy birthday/.test(b.content ?? "")));
  assert.equal(calls.filter((c) => /Happy birthday/.test(c.body?.content ?? "")).length, 1);
  assert.match((await press({ name: "birthday" })).data.content, /today!/);
});

test("role buttons: press to get it, press again to give it back; powerful roles are refused", async () => {
  await assert.rejects(discord.postPicker(ch.general, "", "", [role.boss]), /can manage the server/);
  await discord.postPicker(ch.general, "Colours", "", [role.fan]);
  const msg = called("POST", `/channels/${ch.general}/messages`, (b) => b.embeds?.[0].title === "Colours");
  const { custom_id } = msg.body.components[0].components[0];
  assert.match((await press({ custom_id }, ids.bob)).data.content, /You now have Fan/);
  assert.match((await press({ custom_id }, ids.bob, { roles: [role.fan] })).data.content, /no longer have Fan/);
  assert.ok(called("DELETE", `/guilds/${G}/members/${ids.bob}/roles/${role.fan}`));
  assert.match((await press({ custom_id: `role:${role.boss}` }, ids.bob)).data.content, /isn't given out/);
});

test("voice rooms: made on joining, gone when empty", async () => {
  const v = (channel_id) => send("VOICE_STATE_UPDATE", { guild_id: G, user_id: ids.ann, channel_id, member: { user: { id: ids.ann, global_name: "Ann" } } });
  v(ch.hub);
  const made = await wait(() => called("POST", `/guilds/${G}/channels`));
  assert.equal(made.body.name, "Ann's room");
  assert.equal(made.body.parent_id, "777777");
  await wait(() => called("PATCH", `/guilds/${G}/members/${ids.ann}`, (b) => b.channel_id === "200000000000000099"));
  v("200000000000000099");
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(!called("DELETE", "/channels/200000000000000099"));
  v(null);
  await wait(() => called("DELETE", "/channels/200000000000000099"));
});

test("purge: moderators only; pinned and old messages stay", async () => {
  assert.match((await press({ name: "purge", options: [{ name: "messages", value: 10 }] })).data.content, /moderators/);
  await press({ name: "purge", options: [{ name: "messages", value: 10 }] }, ids.admin);
  assert.deepEqual((await wait(() => called("POST", `/channels/${ch.general}/messages/bulk-delete`, (b) => b.messages.includes("4")))).body.messages, ["1", "4"]);
  assert.match((await wait(() => called("PATCH", /\/webhooks\/app1\/.*@original$/))).body.content, /2 messages removed/);
});

test("jokes, and the round-up for the computer", async () => {
  assert.match((await press({ name: "joke" })).data.content, /\n\|\|.+\|\|$/);
  assert.ok((await press({ name: "motivate" })).data.content.length > 20);
  assert.match(discord.summary(), /^Old Port Lounge has \d+ members\. Today: \d+ messages, \d+ (?:person|people) joined/);
  assert.equal(discord.findChannel("the General channel").id, ch.general);
  await discord.announce(ch.general, "The office is closed on Friday. @everyone", "News");
  assert.deepEqual(called("POST", `/channels/${ch.general}/messages`, (b) => b.embeds?.[0].title === "News").body.allowed_mentions, { parse: [] }, "an announcement never pings everyone");
});

test("told to slow down, she waits and tries again; a dropped line is picked up where it was", async () => {
  refuse = 2;
  await discord.announce(ch.general, "after the wait");
  assert.equal(calls.filter((c) => c.body?.content === "after the wait").length, 3);
  const before = identified.length;
  sock.close(4000);
  const next = await wait(() => identified[before], "reconnected", 6000);
  assert.equal(next.op, 6, "the same session, so nothing in between is lost");
  await wait(() => discord.link.state === "on");
  assert.ok(discord.ready);
});

test("a refused token or missing switches are explained, and she stops trying", async () => {
  refuseIntents = true;
  discord.link.start();
  await wait(() => discord.link.state === "error");
  assert.match(discord.link.problem, /Message Content Intent/);
  settings = { ...settings, token: "wrong" };
  discord.sync();
  await wait(() => /didn't accept that token/.test(discord.link.problem));
  settings = { ...settings, on: false };
  discord.sync();
  assert.equal(discord.link.state, "idle");
  assert.match(discord.summary(), /not looking after/);
});
