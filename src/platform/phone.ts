import { randomInt } from "node:crypto";
import { log, truncate } from "../util/misc.js";

/**
 * ADA on your phone, through a Telegram bot you make yourself. ADA asks Telegram for new messages, so
 * nothing on your computer is opened to the internet. She answers one person: the phone that typed
 * the code shown in her window. Everyone else gets silence.
 *
 * Telegram carries the messages, so what you write and what she answers passes through it.
 */
export interface PhoneSettings {
  on: boolean;
  token: string;
  /** the paired person's Telegram id (0: nobody yet) and first name */
  owner: number;
  ownerName: string;
  /** reminders, finished jobs and page news on the phone too: when you're away from the computer, always, or never */
  notify: "away" | "always" | "off";
}
export const DEFAULT_PHONE: PhoneSettings = { on: false, token: "", owner: 0, ownerName: "", notify: "away" };

export interface PhoneHooks {
  settings: () => PhoneSettings;
  save: (patch: Partial<PhoneSettings>) => void;
  /** Someone said something: run it, and answer through `out`. */
  hear: (text: string, out: PhoneOut) => Promise<void>;
  /** An approval's button was tapped. False when it isn't waiting any more. */
  answer: (id: string, ok: boolean) => boolean;
  stop: () => void;
  /** A voice note as text. */
  transcribe: (audio: Buffer, mime: string) => Promise<string>;
  /** Keep a file sent from the phone; returns where it went. */
  keep: (name: string, data: Buffer) => string;
  changed: () => void;
}

export interface PhoneOut {
  text(t: string): Promise<void>;
  photo(jpegOrPng: Buffer, caption?: string): Promise<void>;
  /** A question with Yes and No buttons. */
  ask(id: string, title: string, detail: string): Promise<void>;
}

/** Telegram's limit is 4096 characters a message. */
export function pieces(t: string, max = 3900): string[] {
  const out: string[] = [];
  let rest = t.trim();
  while (rest.length > max) {
    const cut = Math.max(rest.lastIndexOf("\n", max), rest.lastIndexOf(". ", max) + 1);
    const at = cut > max * 0.4 ? cut : max;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out.slice(0, 6);
}

/** A name that is only a name: no folders, nothing Windows trips over. */
export const safeName = (n: string) => truncate(n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").trim() || "file", 120);

const PAIR_FOR = 10 * 60_000;

export class Phone {
  /** idle: off · waiting: no phone paired yet · on: paired and listening · error: see `problem` */
  state: "idle" | "waiting" | "on" | "error" = "idle";
  problem = "";
  bot = "";
  private code = "";
  private codeAt = 0;
  private wrong = 0;
  private run = 0;
  private abort: AbortController | null = null;
  private offset = 0;
  private token = "";
  private queue: Promise<void> = Promise.resolve();

  constructor(private h: PhoneHooks, private base = process.env.ADA_TELEGRAM_API || "https://api.telegram.org") {}

  /** Follow the settings: start, stop, or start again with a new token. */
  sync() {
    const s = this.h.settings();
    if (!s.on || !s.token) return this.stop();
    if (this.run && this.token === s.token) {
      const want = s.owner ? "on" : "waiting";
      if (this.state !== "error" && this.state !== want) (this.state = want), this.h.changed();
      return;
    }
    this.stop();
    this.token = s.token;
    this.offset = 0;
    this.state = s.owner ? "on" : "waiting";
    this.problem = "";
    const run = (this.run = Date.now());
    this.h.changed();
    void this.loop(run);
  }

  stop() {
    this.run = 0;
    this.abort?.abort();
    this.abort = null;
    if (this.state !== "idle") {
      this.state = "idle";
      this.bot = "";
      this.h.changed();
    }
  }

  /** The code to type on the phone, new every ten minutes. */
  pairCode(): string {
    if (this.h.settings().owner) return "";
    if (!this.code || Date.now() - this.codeAt > PAIR_FOR) {
      this.code = String(randomInt(100000, 1000000));
      this.codeAt = Date.now();
      this.wrong = 0;
    }
    return this.code;
  }

  unpair() {
    this.h.save({ owner: 0, ownerName: "" });
    this.code = "";
    if (this.run) this.state = "waiting";
    this.h.changed();
  }

  private async call(method: string, body: unknown, o: { timeout?: number; form?: FormData } = {}): Promise<any> {
    const stop = AbortSignal.timeout(o.timeout ?? 20_000);
    const signal = this.abort ? AbortSignal.any([stop, this.abort.signal]) : stop;
    const r = await fetch(`${this.base}/bot${this.token}/${method}`, o.form ? { method: "POST", body: o.form, signal } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    const j: any = await r.json().catch(() => ({}));
    if (!j?.ok) throw Object.assign(new Error(String(j?.description ?? `Telegram answered ${r.status}`)), { status: r.status, wait: Number(j?.parameters?.retry_after) || 0 });
    return j.result;
  }

  private async loop(run: number) {
    this.abort = new AbortController();
    let pause = 1000;
    while (this.run === run) {
      try {
        if (!this.bot) {
          const me = await this.call("getMe", {});
          this.bot = String(me?.username ?? "");
          // a bot that once used a webhook gets no messages this way until it's taken off
          await this.call("deleteWebhook", {}).catch(() => {});
          this.h.changed();
        }
        const got: any[] = await this.call("getUpdates", { offset: this.offset, timeout: 50, allowed_updates: ["message", "callback_query"] }, { timeout: 65_000 });
        if (this.run !== run) return;
        if (this.state === "error") (this.state = this.h.settings().owner ? "on" : "waiting"), (this.problem = ""), this.h.changed();
        pause = 1000;
        for (const u of Array.isArray(got) ? got : []) {
          this.offset = Math.max(this.offset, Number(u.update_id) + 1);
          // a tapped button is dealt with at once: the question it answers is holding up the queue
          if (u.callback_query) void this.tapped(u.callback_query).catch((e) => log.warn("phone:", (e as Error).message));
          else if (u.message && !this.quick(u.message)) this.queue = this.queue.then(() => this.message(u.message)).catch((e) => void log.warn("phone:", (e as Error).message));
        }
      } catch (e) {
        if (this.run !== run) return;
        const err = e as Error & { status?: number; wait?: number };
        if (err.status === 401 || err.status === 404) {
          this.state = "error";
          this.problem = "Telegram didn't accept that token. Copy it again from BotFather.";
          this.run = 0;
          return this.h.changed();
        }
        if (err.status === 409) this.problem = "Another program is using this bot. Make a new one for ADA.";
        else this.problem = /abort|timeout|fetch failed/i.test(err.message) ? "I can't reach Telegram right now. I'll keep trying." : err.message;
        if (pause >= 8000 && this.state !== "error") (this.state = "error"), this.h.changed();
        await new Promise<void>((r) => void setTimeout(r, err.wait ? err.wait * 1000 : pause).unref?.());
        pause = Math.min(60_000, pause * 2);
      }
    }
  }

  /** Is this from the paired phone, in a private chat? */
  private mine(from: any, chat: any): boolean {
    const o = this.h.settings().owner;
    return !!o && Number(from?.id) === o && chat?.type === "private" && Number(chat?.id) === o;
  }

  /** "Stop", "yes" and "no" can't wait behind what's running: they're about it. */
  private quick(m: any): boolean {
    if (!this.mine(m.from, m.chat) || typeof m.text !== "string") return false;
    const t = m.text.trim();
    if (/^\/?(?:stop|cancel)[.!]*$/i.test(t)) {
      this.h.stop();
      void this.out().text("Stopped.");
      return true;
    }
    if (/^(?:yes|no|yep|nope|ok|okay|confirm\b.*)[.!]*$/i.test(t)) {
      void this.h.hear(t, this.out()).catch(() => {});
      return true;
    }
    return false;
  }

  private async message(m: any) {
    if (m?.chat?.type !== "private" || !m.from || m.from.is_bot) return;
    if (!this.h.settings().owner) return this.pair(m);
    if (!this.mine(m.from, m.chat)) return; // not your phone: not a word
    const out = this.out();
    const text = String(m.text ?? "").trim();
    if (/^\/start\b/.test(text)) return out.text("I'm here. Ask me anything you'd ask at the computer. Send a voice note, or a file to keep on the computer.");
    if (/^\/help\b/.test(text)) return out.text('Try: "brief me", "what\'s on my shopping list", "add milk to my shopping list", "send me my CV", "take a screenshot", "remind me to call the bank at 5". "Stop" stops whatever I\'m doing.');
    if (m.voice || m.audio) {
      const f = m.voice ?? m.audio;
      if (Number(f.file_size) > 15_000_000) return out.text("That recording is too long for me. Under about 20 minutes works.");
      void this.typing();
      let said = "";
      try {
        said = await this.h.transcribe(await this.download(f.file_id), String(f.mime_type || "audio/ogg"));
      } catch (e) {
        return out.text(`I couldn't make out that voice note: ${(e as Error).message}.`);
      }
      if (!said.trim()) return out.text("I didn't hear any words in that.");
      await out.text(`“${said.trim()}”`);
      return this.h.hear(said.trim(), out);
    }
    const doc = m.document ?? (Array.isArray(m.photo) ? { ...m.photo[m.photo.length - 1], file_name: `Photo ${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.jpg` } : null);
    if (doc) {
      if (Number(doc.file_size) > 20_000_000) return out.text("Telegram only lets me fetch files up to 20 MB.");
      const where = this.h.keep(safeName(String(doc.file_name ?? "file")), await this.download(doc.file_id));
      return out.text(`Saved on the computer: ${where}`);
    }
    if (!text) return out.text("I can take words, voice notes, photos and files.");
    void this.typing();
    const still = setInterval(() => void this.typing(), 4500);
    try {
      await this.h.hear(truncate(text, 3000), out);
    } finally {
      clearInterval(still);
    }
  }

  private async pair(m: any) {
    const said = String(m.text ?? "").replace(/\D/g, "");
    const chat = m.chat.id;
    const code = this.pairCode();
    if (said.length !== 6) return void (await this.call("sendMessage", { chat_id: chat, text: "Hello. To pair this phone, type the six digits shown in ADA's window (Settings › Home & phone)." }));
    if (said !== code) {
      // a few wrong guesses and the code changes
      if (++this.wrong >= 5) this.code = "";
      this.h.changed();
      return void (await this.call("sendMessage", { chat_id: chat, text: "That's not the code. Check ADA's window and try again." }));
    }
    this.code = "";
    this.h.save({ owner: Number(m.from.id), ownerName: truncate(String(m.from.first_name ?? ""), 40) });
    this.state = "on";
    this.h.changed();
    await this.call("sendMessage", { chat_id: chat, text: `Paired. Hello${m.from.first_name ? ` ${m.from.first_name}` : ""}! From now on I only answer this phone. Try "brief me".` });
  }

  private async tapped(q: any) {
    const done = (text: string) => this.call("answerCallbackQuery", { callback_query_id: q.id, text }).catch(() => {});
    if (!this.mine(q.from, q.message?.chat)) return done("");
    const m = /^(y|n):(a_[\w]{1,50})$/.exec(String(q.data ?? ""));
    if (!m) return done("");
    const ok = this.h.answer(m[2], m[1] === "y");
    await done(ok ? (m[1] === "y" ? "Going ahead." : "Cancelled.") : "That's no longer waiting.");
    // the buttons have done their job
    await this.call("editMessageReplyMarkup", { chat_id: q.message.chat.id, message_id: q.message.message_id }).catch(() => {});
  }

  private typing() {
    return this.call("sendChatAction", { chat_id: this.h.settings().owner, action: "typing" }).catch(() => {});
  }

  private async download(id: string): Promise<Buffer> {
    const f = await this.call("getFile", { file_id: id });
    const path = String(f?.file_path ?? "");
    if (!/^[\w./-]{1,300}$/.test(path) || path.includes("..")) throw new Error("Telegram gave no file");
    const r = await fetch(`${this.base}/file/bot${this.token}/${path}`, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`the download answered ${r.status}`);
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > 25_000_000) throw new Error("it's too big");
    return b;
  }

  /** How ADA answers the paired phone. */
  out(): PhoneOut {
    const chat_id = this.h.settings().owner;
    return {
      text: async (t) => {
        for (const p of pieces(t.replace(/\[\[[^\]]*\]\]/g, "").replace(/[ \t]+\n/g, "\n"))) await this.call("sendMessage", { chat_id, text: p, link_preview_options: { is_disabled: true } }).catch((e: Error) => log.warn("phone:", e.message));
      },
      photo: async (b, caption) => {
        const form = new FormData();
        form.append("chat_id", String(chat_id));
        if (caption) form.append("caption", truncate(caption, 900));
        form.append("photo", new Blob([new Uint8Array(b)]), "screen.jpg");
        await this.call("sendPhoto", null, { form, timeout: 60_000 });
      },
      ask: async (id, title, detail) => {
        await this.call("sendMessage", { chat_id, text: truncate(`${title}\n\n${detail}`, 3800), reply_markup: { inline_keyboard: [[{ text: "Yes, go ahead", callback_data: `y:${id}` }, { text: "No", callback_data: `n:${id}` }]] } });
      },
    };
  }

  get ready() {
    return this.state === "on" && !!this.h.settings().owner;
  }

  async sendFile(name: string, data: Buffer): Promise<void> {
    if (!this.ready) throw new Error("no phone is paired yet (Settings › Home & phone)");
    if (data.length > 49_000_000) throw new Error("Telegram takes files up to 50 MB");
    const form = new FormData();
    form.append("chat_id", String(this.h.settings().owner));
    form.append("document", new Blob([new Uint8Array(data)]), name);
    await this.call("sendDocument", null, { form, timeout: 120_000 });
  }
}
