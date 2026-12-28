import WebSocket from "ws";
import { log } from "../util/misc.js";

/**
 * The line to Discord: one outgoing connection for what happens in the server, and plain requests
 * for what ADA does there. Nothing on this computer is opened to the internet.
 */
const INTENTS = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 7) | (1 << 9) | (1 << 15); // servers, members, moderation, voice, messages, their words

/** What the bot asks for when you add it to your server. */
export const PERMISSIONS = [1n << 2n /* ban */, 1n << 4n /* channels */, 1n << 7n /* audit log */, 1n << 10n /* view */, 1n << 11n /* send */, 1n << 13n /* manage messages */, 1n << 14n /* embeds */, 1n << 16n /* history */, 1n << 20n /* connect */, 1n << 24n /* move */, 1n << 28n /* roles */, 1n << 40n /* timeouts */].reduce((a, b) => a | b, 0n);
export const inviteLink = (app: string) => `https://discord.com/oauth2/authorize?client_id=${app}&scope=bot+applications.commands&permissions=${PERMISSIONS}`;

const FATAL: Record<number, string> = {
  4004: "Discord didn't accept that token. Copy it again from the bot's page.",
  4013: "Discord refused the connection (intents).",
  4014: "Switch on “Server Members Intent” and “Message Content Intent” on the bot's page in the Discord developer portal, save there, then switch this off and on again.",
};

export type LinkState = "idle" | "connecting" | "on" | "error";

export class DiscordLink {
  state: LinkState = "idle";
  problem = "";
  private ws: WebSocket | null = null;
  private beat: NodeJS.Timeout | null = null;
  private retry: NodeJS.Timeout | null = null;
  private seq: number | null = null;
  private session = "";
  private resumeUrl = "";
  private answered = true;
  private pause = 1000;
  private run = 0;
  private line: Promise<unknown> = Promise.resolve();

  constructor(private o: { token: () => string; event: (name: string, data: any) => void; changed: () => void }, private base = process.env.ADA_DISCORD_API || "https://discord.com/api/v10") {}

  private set(s: LinkState, problem = "") {
    if (this.state === s && this.problem === problem) return;
    this.state = s;
    this.problem = problem;
    this.o.changed();
  }

  start() {
    this.stop();
    this.run++;
    this.set("connecting");
    void this.open(this.run);
  }

  stop() {
    this.run++;
    if (this.retry) clearTimeout(this.retry);
    this.drop();
    this.session = "";
    this.seq = null;
    this.set("idle");
  }

  private drop() {
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close(1000);
    } catch {
      /* already gone */
    }
  }

  private again(run: number) {
    if (run !== this.run) return;
    this.drop();
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.open(run), this.pause + Math.random() * 500);
    this.retry.unref?.();
    this.pause = Math.min(60_000, this.pause * 2);
  }

  private async open(run: number) {
    if (run !== this.run) return;
    try {
      let url = this.session ? this.resumeUrl : "";
      if (!url) {
        const g = await this.call("GET", "/gateway/bot");
        if (g?.session_start_limit?.remaining === 0) throw new Error("Discord allows no more connections today");
        url = g.url;
      }
      if (run !== this.run) return;
      const ws = new WebSocket(`${String(url).replace(/\/$/, "")}/?v=10&encoding=json`, { maxPayload: 60_000_000 });
      this.ws = ws;
      ws.on("message", (raw) => this.ws === ws && this.got(JSON.parse(String(raw)), run));
      ws.on("error", (e) => log.debug("discord:", e.message));
      ws.on("close", (code) => {
        if (this.ws !== ws) return;
        if (FATAL[code]) {
          this.drop();
          return this.set("error", FATAL[code]);
        }
        // a session Discord has forgotten can't be picked up again
        if (code === 4007 || code === 4009) this.session = "";
        this.again(run);
      });
    } catch (e) {
      if (run !== this.run) return;
      const err = e as Error & { status?: number };
      if (err.status === 401) return this.set("error", FATAL[4004]);
      if (this.pause >= 8000) this.set("error", /fetch failed|timeout/i.test(err.message) ? "I can't reach Discord right now. I'll keep trying." : err.message);
      this.again(run);
    }
  }

  private send(op: number, d: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ op, d }));
  }

  private got(m: { op: number; d: any; s: number | null; t: string | null }, run: number) {
    if (typeof m.s === "number") this.seq = m.s;
    switch (m.op) {
      case 10: {
        this.answered = true;
        if (this.beat) clearInterval(this.beat);
        this.beat = setInterval(() => {
          // no answer to the last heartbeat: the line is dead even if it doesn't say so
          if (!this.answered) return this.again(run);
          this.answered = false;
          this.send(1, this.seq);
        }, Math.max(1000, Number(m.d?.heartbeat_interval) || 41_250));
        this.beat.unref?.();
        if (this.session) this.send(6, { token: this.o.token(), session_id: this.session, seq: this.seq });
        else this.send(2, { token: this.o.token(), intents: INTENTS, properties: { os: process.platform, browser: "ada", device: "ada" } });
        return;
      }
      case 11:
        this.answered = true;
        return;
      case 1:
        return this.send(1, this.seq);
      case 7:
        return this.again(run);
      case 9:
        if (m.d !== true) this.session = "";
        return this.again(run);
      case 0:
        if (m.t === "READY") {
          this.session = m.d.session_id;
          this.resumeUrl = m.d.resume_gateway_url || "";
        }
        if (m.t === "READY" || m.t === "RESUMED") {
          this.pause = 1000;
          this.set("on");
        }
        try {
          this.o.event(m.t ?? "", m.d);
        } catch (e) {
          log.warn(`discord ${m.t}:`, (e as Error).message);
        }
    }
  }

  /** One request at a time, waiting when Discord says to. `why` shows in the server's own audit log. */
  call(method: string, path: string, body?: unknown, why = ""): Promise<any> {
    const go = this.line.then(() => this.request(method, path, body, why));
    this.line = go.catch(() => {});
    return go;
  }

  /** The same, without waiting in line: for answers Discord wants within three seconds. */
  now(method: string, path: string, body?: unknown, why = ""): Promise<any> {
    return this.request(method, path, body, why);
  }

  private async request(method: string, path: string, body: unknown, why: string): Promise<any> {
    for (let i = 0; ; i++) {
      const r = await fetch(`${this.base}${path}`, {
        method,
        headers: { authorization: `Bot ${this.o.token()}`, "user-agent": "DiscordBot (https://github.com/aijacob/ada, 1)", ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(why ? { "x-audit-log-reason": encodeURIComponent(why.slice(0, 200)) } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
      if (r.status === 429 && i < 4) {
        const j: any = await r.json().catch(() => ({}));
        await new Promise((ok) => setTimeout(ok, Math.min(60_000, Math.max(300, (Number(j?.retry_after) || 1) * 1000))));
        continue;
      }
      if (r.status === 204) return null;
      const j: any = await r.json().catch(() => null);
      if (!r.ok) throw Object.assign(new Error(r.status === 403 ? "Discord says ADA's bot isn't allowed to do that. Check its role in the server (it has to be above the roles it gives out)" : String(j?.message ?? `Discord answered ${r.status}`)), { status: r.status, code: j?.code });
      return j;
    }
  }
}
