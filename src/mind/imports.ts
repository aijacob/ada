/**
 * Chats from elsewhere, read from the export files each app gives you: ChatGPT, Claude, Gemini, WhatsApp,
 * Telegram, Discord, and plain text, Markdown, CSV or JSON. Everything is read on this computer.
 */
import { inflateRawSync } from "node:zlib";

export interface ChatTurn { who: "you" | "them"; name?: string; text: string; at: number }
export interface Chat { id: string; title: string; from: string; turns: ChatTurn[] }

/* ---------------- zip ---------------- */

/** The files in a zip, by name. Only what `want` asks for is opened. */
export function unzip(b: Buffer, want: (name: string, size: number) => boolean, most = 600_000_000): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66_000); i--) if (b.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error("that isn't a zip file");
  let at = b.readUInt32LE(end + 16), n = b.readUInt16LE(end + 10), total = 0;
  // big exports use the 64-bit form
  if (at === 0xffffffff || n === 0xffff) {
    const loc = end - 20;
    if (loc < 0 || b.readUInt32LE(loc) !== 0x07064b50) throw new Error("that zip can't be read");
    const e64 = Number(b.readBigUInt64LE(loc + 8));
    n = Number(b.readBigUInt64LE(e64 + 32));
    at = Number(b.readBigUInt64LE(e64 + 48));
  }
  for (let i = 0; i < n && at + 46 <= b.length && b.readUInt32LE(at) === 0x02014b50; i++) {
    const how = b.readUInt16LE(at + 10), nl = b.readUInt16LE(at + 28), xl = b.readUInt16LE(at + 30), cl = b.readUInt16LE(at + 32), name = b.toString("utf8", at + 46, at + 46 + nl);
    let packed = b.readUInt32LE(at + 20), size = b.readUInt32LE(at + 24), from = b.readUInt32LE(at + 42);
    for (let x = at + 46 + nl; x + 4 <= at + 46 + nl + xl; x += 4 + b.readUInt16LE(x + 2))
      if (b.readUInt16LE(x) === 1) {
        let p = x + 4;
        const next = () => ((p += 8), Number(b.readBigUInt64LE(p - 8)));
        if (size === 0xffffffff) size = next();
        if (packed === 0xffffffff) packed = next();
        if (from === 0xffffffff) from = next();
      }
    at += 46 + nl + xl + cl;
    if (name.endsWith("/") || !want(name, size)) continue;
    // a small file that unpacks into an enormous one is not a chat
    if ((total += size) > most) throw new Error("that zip is too big when unpacked");
    const data = from + 30 + b.readUInt16LE(from + 26) + b.readUInt16LE(from + 28), raw = b.subarray(data, data + packed);
    if (how === 0) out.set(name, Buffer.from(raw));
    else if (how === 8) out.set(name, inflateRawSync(raw, { maxOutputLength: Math.max(1024, size + 1024) }));
  }
  return out;
}

/* ---------------- each app's own way ---------------- */

const ms = (x: unknown): number => {
  if (typeof x === "number") return x > 1e12 ? x : x * 1000;
  const t = typeof x === "string" ? Date.parse(x) : NaN;
  return Number.isFinite(t) ? t : 0;
};
const tidy = (s: unknown) => String(s ?? "").replace(/\u0000/g, "").replace(/[\ue200-\ue2ff][^\ue200-\ue2ff]*[\ue200-\ue2ff]/g, "").replace(/\r\n?/g, "\n").trim();

/** ChatGPT keeps every version of a conversation as a tree: this follows the branch you ended on. */
function chatgpt(list: any[]): Chat[] {
  return list.map((c): Chat => {
    const map = c.mapping ?? {}, line: any[] = [];
    let node = c.current_node && map[c.current_node] ? c.current_node : Object.keys(map).find((k) => !(map[k].children ?? []).length);
    for (let n = 0; node && map[node] && n < 20_000; n++) (line.push(map[node]), (node = map[node].parent));
    const turns: ChatTurn[] = [];
    for (const x of line.reverse()) {
      const m = x.message, role = m?.author?.role;
      if (!m || (role !== "user" && role !== "assistant") || m.metadata?.is_visually_hidden_from_conversation) continue;
      const kind = m.content?.content_type;
      if (kind && !["text", "multimodal_text"].includes(kind)) continue;
      const text = tidy((m.content?.parts ?? []).filter((p: unknown) => typeof p === "string").join("\n"));
      if (text) turns.push({ who: role === "user" ? "you" : "them", text, at: ms(m.create_time) || ms(c.create_time) });
    }
    return { id: `chatgpt:${c.conversation_id ?? c.id ?? c.create_time}`, title: tidy(c.title) || "Untitled", from: "ChatGPT", turns };
  });
}

function claude(list: any[]): Chat[] {
  return list.map((c): Chat => ({
    id: `claude:${c.uuid}`,
    title: tidy(c.name) || "Untitled",
    from: "Claude",
    turns: (c.chat_messages ?? [])
      .map((m: any): ChatTurn => ({ who: m.sender === "human" ? "you" : "them", text: tidy(m.text || (m.content ?? []).filter((x: any) => x?.type === "text").map((x: any) => x.text).join("\n")), at: ms(m.created_at) }))
      .filter((t: ChatTurn) => t.text),
  }));
}

function telegram(j: any): Chat[] {
  const chats: any[] = j.chats?.list ?? (j.messages ? [j] : []);
  const me = j.personal_information?.user_id ? `user${j.personal_information.user_id}` : "";
  return chats.map((c): Chat => ({
    id: `telegram:${c.id ?? c.name}`,
    title: tidy(c.name) || "Telegram chat",
    from: "Telegram",
    turns: (c.messages ?? [])
      .filter((m: any) => m.type === "message")
      .map((m: any): ChatTurn => ({ who: me && m.from_id === me ? "you" : "them", name: tidy(m.from), text: tidy(Array.isArray(m.text) ? m.text.map((x: any) => (typeof x === "string" ? x : x?.text ?? "")).join("") : m.text), at: ms(Number(m.date_unixtime)) || ms(m.date) }))
      .filter((t: ChatTurn) => t.text),
  }));
}

/** Google Takeout's record of what was asked in Gemini. */
function gemini(list: any[]): Chat[] {
  const byDay = new Map<string, ChatTurn[]>();
  for (const x of list) {
    const asked = tidy(x.title).replace(/^(?:Prompted|Asked|Said)\s+/i, ""), at = ms(x.time), said = tidy((x.safeHtmlItem ?? []).map((h: any) => h.html).join("\n").replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"'));
    if (!asked || !at) continue;
    const day = new Date(at).toISOString().slice(0, 10), t = byDay.get(day) ?? [];
    if (said) t.push({ who: "them", text: said, at: at + 1 });
    t.push({ who: "you", text: asked, at });
    byDay.set(day, t);
  }
  return [...byDay].map(([day, turns]) => ({ id: `gemini:${day}`, title: `Gemini, ${day}`, from: "Gemini", turns: turns.sort((a, b) => a.at - b.at) }));
}

function discord(j: any): Chat[] {
  return [{
    id: `discord:${j.channel?.id ?? j.channel?.name}`,
    title: tidy(j.channel?.name) || "Discord chat",
    from: "Discord",
    turns: (j.messages ?? []).map((m: any): ChatTurn => ({ who: "them", name: tidy(m.author?.nickname || m.author?.name), text: tidy(m.content), at: ms(m.timestamp) })).filter((t: ChatTurn) => t.text),
  }];
}

/** WhatsApp writes dates the way your phone does. Day or month first is worked out from the whole file. */
export function whatsapp(text: string, title = ""): Chat | null {
  const line = /^[\u200e\u200f\s]*\[?(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap]\.?\s?m\.?)?\]?\s*(?:[-–]\s*)?([^:\n]{1,60}?):\s([\s\S]*)$/i;
  const rows: { a: number; b: number; c: number; h: number; m: number; s: number; pm: string; name: string; text: string }[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").replace(/[\u202f\u00a0]/g, " ").split("\n")) {
    const m = line.exec(raw);
    if (m) rows.push({ a: +m[1], b: +m[2], c: +m[3], h: +m[4], m: +m[5], s: +(m[6] ?? 0), pm: (m[7] ?? "").toLowerCase().replace(/[.\s]/g, ""), name: m[8].replace(/^[\u200e~\s]+/, "").trim(), text: m[9] });
    else if (rows.length && !/^[\u200e\u200f\s]*\[?\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}[:.]\d{2}/.test(raw)) rows.at(-1)!.text += `\n${raw}`;
  }
  if (rows.length < 2) return null;
  const yearFirst = rows.some((r) => r.a > 31), monthFirst = !yearFirst && rows.some((r) => r.b > 12) && !rows.some((r) => r.a > 12);
  const turns = rows
    .map((r): ChatTurn => {
      const [y, mo, d] = yearFirst ? [r.a, r.b, r.c] : monthFirst ? [r.c, r.a, r.b] : [r.c, r.b, r.a];
      const h = r.pm ? (r.h % 12) + (r.pm === "pm" ? 12 : 0) : r.h;
      return { who: "them", name: r.name, text: tidy(r.text.replace(/\u200e/g, "")), at: new Date(y < 100 ? 2000 + y : y, mo - 1, d, h, r.m, r.s).getTime() };
    })
    .filter((t) => t.text && !/^<?(?:media omitted|image omitted|video omitted|audio omitted|sticker omitted|gif omitted|document omitted|this message was deleted\.?|you deleted this message\.?)>?$/i.test(t.text) && !/end-to-end encrypted/i.test(t.text));
  if (!turns.length) return null;
  const names = [...new Set(turns.map((t) => t.name!))], name = title.replace(/^WhatsApp Chat (?:with|-)\s*/i, "").replace(/\.(?:txt|zip)$/i, "").trim();
  return { id: `whatsapp:${name || names.join("+").slice(0, 80)}`, title: name && !/^_?chat$/i.test(name) ? name : names.slice(0, 4).join(", "), from: "WhatsApp", turns };
}

/** Plain writing: a transcript if the lines say who speaks, a note otherwise. */
function plain(text: string, title: string): Chat[] {
  const wa = whatsapp(text, title);
  if (wa) return [wa];
  const at = Date.now(), t = tidy(text);
  if (t.length < 20) return [];
  const said = /^(?:#+\s*|\*\*)?(you|me|user|human|assistant|ai|ada|chatgpt|claude|gemini|bot)(?:\*\*)?\s*(?:said)?\s*:\s*(?:\*\*)?\s*/i, turns: ChatTurn[] = [];
  for (const block of t.split("\n")) {
    const m = said.exec(block);
    if (m) turns.push({ who: /^(?:you|me|user|human)$/i.test(m[1]) ? "you" : "them", text: block.slice(m[0].length), at });
    else if (turns.length) turns.at(-1)!.text += `\n${block}`;
  }
  const good = turns.map((x) => ({ ...x, text: x.text.trim() })).filter((x) => x.text);
  if (good.length >= 4 && new Set(good.map((x) => x.who)).size === 2) return [{ id: `text:${title}`, title, from: "Text", turns: good }];
  return [{ id: `note:${title}`, title, from: "Notes", turns: t.split(/\n\s*\n/).map((x) => ({ who: "you" as const, text: x.trim(), at })).filter((x) => x.text) }];
}

/** A coding agent's own record of a session, one line of JSON a step. */
export function agentLog(text: string, id: string, from: string): Chat | null {
  const turns: ChatTurn[] = [];
  let title = "";
  for (const l of text.split("\n")) {
    if (!l.trim()) continue;
    let j: any;
    try { j = JSON.parse(l); } catch { continue; }
    if (j.type === "summary" && j.summary) title ||= tidy(j.summary);
    const m = j.message ?? (j.type === "response_item" ? j.payload : null) ?? j.item ?? (j.role ? j : null), role = m?.role;
    if ((role !== "user" && role !== "assistant") || j.isMeta) continue;
    const text_ = typeof m.content === "string" ? m.content : (Array.isArray(m.content) ? m.content : []).filter((x: any) => ["text", "input_text", "output_text"].includes(x?.type)).map((x: any) => x.text).join("\n");
    const t = tidy(text_);
    if (t && !/^<(?:command-|local-command|system-reminder|environment_context|user_instructions|permissions)/.test(t)) turns.push({ who: role === "user" ? "you" : "them", text: t.slice(0, 6000), at: ms(j.timestamp) || Date.now() });
  }
  return turns.length ? { id, title: title || turns.find((t) => t.who === "you")?.text.slice(0, 70) || "Session", from, turns } : null;
}

function json(j: any, name: string): Chat[] {
  if (Array.isArray(j)) {
    if (j.some((x) => x?.mapping)) return chatgpt(j.filter((x) => x?.mapping));
    if (j.some((x) => x?.chat_messages)) return claude(j.filter((x) => x?.chat_messages));
    if (j.some((x) => x?.header && x?.time && x?.title)) return gemini(j.filter((x) => /gemini|bard/i.test(`${x.header} ${(x.products ?? []).join()}`)));
    // a list of messages in the common form
    const turns = j.filter((x) => x && typeof (x.content ?? x.text) === "string").map((x): ChatTurn => ({ who: /user|human|you|me/i.test(String(x.role ?? x.sender ?? x.from ?? "")) ? "you" : "them", text: tidy(x.content ?? x.text), at: ms(x.timestamp ?? x.created_at ?? x.date) || Date.now() }));
    return turns.length ? [{ id: `json:${name}`, title: name, from: "Chat file", turns }] : [];
  }
  if (j?.mapping) return chatgpt([j]);
  if (j?.chat_messages) return claude([j]);
  if (j?.channel && j?.messages) return discord(j);
  if (j?.chats?.list || (j?.messages && (j?.type || j?.name))) return telegram(j);
  if (Array.isArray(j?.messages)) return json(j.messages, name);
  if (Array.isArray(j?.conversations)) return json(j.conversations, name);
  return [];
}

/** Whatever this file is, the chats in it. */
export function readChats(name: string, b: Buffer): Chat[] {
  const base = name.split(/[\\/]/).pop() ?? name;
  let out: Chat[] = [];
  if (b.length > 4 && b.readUInt32LE(0) === 0x04034b50) {
    const files = unzip(b, (n, size) => size < 500_000_000 && (/(?:^|\/)(?:conversations(?:-\d+)?|result|MyActivity|My Activity)\.json$/i.test(n) || /(?:^|\/)(?:_chat|WhatsApp Chat[^/]*)\.txt$/i.test(n) || /\.(?:json|txt|md)$/i.test(n)));
    const main = [...files].filter(([n]) => /(?:conversations(?:-\d+)?|result|My ?Activity)\.json$/i.test(n) || /(?:_chat|WhatsApp Chat[^/]*)\.txt$/i.test(n));
    for (const [n, f] of main.length ? main : files) out.push(...readChats(/_chat\.txt$/i.test(n) ? base.replace(/\.zip$/i, ".txt") : n, f));
  } else {
    const text = b.toString("utf8").replace(/^\ufeff/, "");
    if (/\.jsonl$/i.test(base)) {
      const c = agentLog(text, `log:${base}`, "Chat file");
      out = c ? [c] : [];
    } else if (/^\s*[[{]/.test(text)) {
      try { out = json(JSON.parse(text), base.replace(/\.\w+$/, "")); } catch { throw new Error("that file is damaged: it isn't complete JSON"); }
    } else out = plain(text, base.replace(/\.\w+$/, ""));
  }
  return out.map((c) => ({ ...c, turns: c.turns.map((t) => ({ ...t, text: t.text.slice(0, 12_000) })) })).filter((c) => c.turns.length);
}
