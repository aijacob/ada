import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import type { HomeSettings } from "../hands/home.js";
import { isHome, shout } from "./devices.js";

/**
 * The cameras at your home: the kinds that speak ONVIF, give a picture at a web address, or stream RTSP, and the ones
 * in Home Assistant. Pictures go from the camera to this computer and nowhere else. ADA can tell that there is a
 * person, a car or an animal in one; she never tries to work out who somebody is.
 */
export interface HomeCam {
  id: string;
  name: string;
  how: "onvif" | "picture" | "rtsp" | "ha";
  /** the camera's address, a picture's address, an rtsp:// address, or a Home Assistant entity */
  at: string;
  user?: string;
  pass?: string;
  /** what ONVIF said to use */
  still?: string;
  stream?: string;
  /** speak up when she sees one of these: person, car, dog, cat … */
  watch?: string[];
}
const T = 8000;

const local = (u: string) => {
  const x = new URL(u);
  if (!isHome(x.hostname)) throw new Error(`${x.hostname} isn't an address inside your home`);
  return x;
};
const md5 = (s: string) => createHash("md5").update(s).digest("hex");
/** A camera's web page, with the password the way it wants it (cameras mostly want digest). */
export async function withLogin(url: string, c: Pick<HomeCam, "user" | "pass">, ms = T): Promise<Response> {
  const u = local(url);
  const go = (h: Record<string, string> = {}) => fetch(u, { headers: h, redirect: "error", signal: AbortSignal.timeout(ms) });
  const r = await go();
  if (r.status !== 401 || !c.user) return r;
  await r.body?.cancel().catch(() => {});
  const ask = r.headers.get("www-authenticate") ?? "";
  if (!/^digest/i.test(ask)) return go({ authorization: `Basic ${Buffer.from(`${c.user}:${c.pass ?? ""}`).toString("base64")}` });
  const f = (n: string) => new RegExp(`${n}="?([^",]+)"?`, "i").exec(ask)?.[1] ?? "";
  const [realm, nonce, qop, opaque] = [f("realm"), f("nonce"), /auth(?!-int)/.test(f("qop")) ? "auth" : "", f("opaque")];
  const uri = u.pathname + u.search, cn = randomBytes(8).toString("hex"), nc = "00000001";
  const a = md5(`${c.user}:${realm}:${c.pass ?? ""}`), b = md5(`GET:${uri}`);
  const res = md5(qop ? `${a}:${nonce}:${nc}:${cn}:${qop}:${b}` : `${a}:${nonce}:${b}`);
  return go({ authorization: `Digest username="${c.user}", realm="${realm}", nonce="${nonce}", uri="${uri}", response="${res}"${qop ? `, qop=${qop}, nc=${nc}, cnonce="${cn}"` : ""}${opaque ? `, opaque="${opaque}"` : ""}` });
}
/** The first whole JPEG in some bytes. */
export function firstJpeg(b: Buffer): Buffer | null {
  const s = b.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  const e = s < 0 ? -1 : b.indexOf(Buffer.from([0xff, 0xd9]), s + 2);
  return e < 0 ? null : b.subarray(s, e + 2);
}
async function picture(r: Response): Promise<Buffer> {
  if (r.status === 401 || r.status === 403) throw new Error("it didn't accept the name and password");
  if (!r.ok || !r.body) throw new Error(`it answered ${r.status}`);
  let all = Buffer.alloc(0);
  // a still, or a stream of stills: the first one is enough
  for await (const d of r.body as unknown as AsyncIterable<Uint8Array>) {
    all = Buffer.concat([all, d]);
    const j = firstJpeg(all);
    if (j) {
      await r.body.cancel().catch(() => {});
      return Buffer.from(j);
    }
    if (all.length > 12_000_000) break;
  }
  throw new Error("that address doesn't give a picture");
}

// ---------------------------------------------------------------- ONVIF

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
const pick = (xml: string, tag: string) => new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([^<]*)</(?:\\w+:)?${tag}>`).exec(xml)?.[1]?.trim().replace(/&amp;/g, "&") ?? "";
async function soap(url: string, c: Pick<HomeCam, "user" | "pass">, body: string): Promise<string> {
  const nonce = randomBytes(16), made = new Date().toISOString();
  const dig = createHash("sha1").update(Buffer.concat([nonce, Buffer.from(made + (c.pass ?? ""))])).digest("base64");
  const head = c.user ? `<s:Header><Security s:mustUnderstand="1" xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd"><UsernameToken><Username>${esc(c.user)}</Username><Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">${dig}</Password><Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonce.toString("base64")}</Nonce><Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">${made}</Created></UsernameToken></Security></s:Header>` : "";
  const r = await fetch(local(url), { method: "POST", redirect: "error", signal: AbortSignal.timeout(T), headers: { "content-type": "application/soap+xml; charset=utf-8" }, body: `<?xml version="1.0" encoding="UTF-8"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:trt="http://www.onvif.org/ver10/media/wsdl" xmlns:tt="http://www.onvif.org/ver10/schema" xmlns:tds="http://www.onvif.org/ver10/device/wsdl">${head}<s:Body>${body}</s:Body></s:Envelope>` });
  const t = (await r.text()).slice(0, 2_000_000);
  if (/NotAuthorized|not authorized/i.test(t) || r.status === 401) throw new Error("it didn't accept the name and password");
  if (!r.ok) throw new Error(pick(t, "Text") || `it answered ${r.status}`);
  return t;
}
/** Ask an ONVIF camera where its stills and its stream are. */
export async function onvif(at: string, c: Pick<HomeCam, "user" | "pass">): Promise<{ still?: string; stream?: string; name?: string }> {
  const dev = /^https?:/.test(at) ? at : `http://${at}/onvif/device_service`;
  const caps = await soap(dev, c, "<tds:GetCapabilities><tds:Category>Media</tds:Category></tds:GetCapabilities>");
  const media = pick(/<(?:\w+:)?Media[\s>][\s\S]*?<\/(?:\w+:)?Media>/.exec(caps)?.[0] ?? "", "XAddr") || dev;
  // some cameras say the address they had in the factory: keep the one that answered
  const fix = (u: string) => {
    const x = new URL(u);
    x.hostname = new URL(dev).hostname;
    return x.toString();
  };
  const prof = await soap(fix(media), c, "<trt:GetProfiles/>");
  const tokens = [...prof.matchAll(/<(?:\w+:)?Profiles[^>]*\btoken="([^"]+)"/g)].map((m) => m[1]);
  if (!tokens.length) throw new Error("the camera has no picture set up");
  // the second profile is usually the lighter one: kinder to the network and quick to open
  const tok = esc(tokens[Math.min(1, tokens.length - 1)]);
  const ask = (b: string) => soap(fix(media), c, b).then((x) => pick(x, "Uri"), () => "");
  const [still, stream, who] = await Promise.all([
    ask(`<trt:GetSnapshotUri><trt:ProfileToken>${esc(tokens[0])}</trt:ProfileToken></trt:GetSnapshotUri>`),
    ask(`<trt:GetStreamUri><trt:StreamSetup><tt:Stream>RTP-Unicast</tt:Stream><tt:Transport><tt:Protocol>RTSP</tt:Protocol></tt:Transport></trt:StreamSetup><trt:ProfileToken>${tok}</trt:ProfileToken></trt:GetStreamUri>`),
    soap(dev, c, "<tds:GetDeviceInformation/>").then((x) => [pick(x, "Manufacturer"), pick(x, "Model")].filter(Boolean).join(" "), () => ""),
  ]);
  if (!still && !stream) throw new Error("the camera didn't say where its picture is");
  return { ...(still ? { still: fix(still) } : {}), ...(stream ? { stream: fix(stream) } : {}), ...(who ? { name: who.slice(0, 60) } : {}) };
}
/** ONVIF cameras that answer when the network is asked. */
export async function findCameras(): Promise<{ at: string; name: string }[]> {
  const id = randomBytes(16).toString("hex").replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
  const msg = `<?xml version="1.0" encoding="UTF-8"?><e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope" xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery" xmlns:dn="http://www.onvif.org/ver10/network/wsdl"><e:Header><w:MessageID>uuid:${id}</w:MessageID><w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To><w:Action e:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action></e:Header><e:Body><d:Probe><d:Types>dn:NetworkVideoTransmitter</d:Types></d:Probe></e:Body></e:Envelope>`;
  const out = new Map<string, { at: string; name: string }>();
  for (const { at, data } of await shout(Buffer.from(msg), 3702, "239.255.255.250", 3500)) {
    const t = data.toString();
    const url = pick(t, "XAddrs").split(/\s+/).find((u) => { try { return isHome(new URL(u).hostname); } catch { return false; } });
    const name = decodeURIComponent(/onvif:\/\/www\.onvif\.org\/name\/([^\s<]+)/.exec(t)?.[1] ?? "").replace(/[<>]/g, "").slice(0, 60);
    if (url) out.set(at, { at: url, name: name || `Camera at ${at}` });
  }
  return [...out.values()];
}

// ---------------------------------------------------------------- RTSP, through ffmpeg

const FF: Record<string, [string, string]> = {
  "win32-x64": ["8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77", "ffmpeg.exe"],
  "darwin-arm64": ["8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa", "ffmpeg"],
  "darwin-x64": ["929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106", "ffmpeg"],
  "linux-x64": ["bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa", "ffmpeg"],
};
/** ffmpeg opens RTSP cameras. It is a program of its own (GPL), fetched once, only when a camera needs it. */
export class Ffmpeg {
  constructor(private dir: string, private get: typeof fetch = fetch) {}
  private getting: Promise<string> | null = null;
  get path(): string {
    const f = join(this.dir, FF[`${process.platform}-${process.arch}`]?.[1] ?? "ffmpeg");
    return existsSync(f) ? f : "";
  }
  async ready(): Promise<string> {
    if (this.path) return this.path;
    if (process.env.ADA_FFMPEG && existsSync(process.env.ADA_FFMPEG)) return process.env.ADA_FFMPEG;
    this.getting ??= (async () => {
      const key = `${process.platform}-${process.arch}`;
      const [sum, name] = FF[key] ?? [];
      if (!sum) throw new Error("this kind of camera isn't supported on this computer");
      mkdirSync(this.dir, { recursive: true });
      const part = join(this.dir, `${name}.part`);
      const r = await this.get(`https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-${key}.gz`, { signal: AbortSignal.timeout(300_000) });
      if (!r.ok || !r.body) throw new Error(`the video reader couldn't be downloaded (${r.status})`);
      const h = createHash("sha256");
      const body = Readable.fromWeb(r.body as never);
      body.on("data", (d) => h.update(d));
      await pipeline(body, createGunzip(), createWriteStream(part));
      if (h.digest("hex") !== sum) {
        rmSync(part, { force: true });
        throw new Error("the video reader's download didn't match its checksum");
      }
      chmodSync(part, 0o755);
      renameSync(part, join(this.dir, name));
      return join(this.dir, name);
    })().finally(() => (this.getting = null));
    return this.getting;
  }
}
/** An rtsp:// address with the login in it, from your home only. */
export function rtspUrl(c: HomeCam): string {
  const raw = c.stream || c.at;
  const u = new URL(raw.replace(/^rtsps?:/i, "http:"));
  if (!/^rtsps?:/i.test(raw) || !isHome(u.hostname)) throw new Error("the address has to start with rtsp:// and be inside your home");
  if (c.user && !u.username) (u.username = encodeURIComponent(c.user)), (u.password = encodeURIComponent(c.pass ?? ""));
  return u.toString().replace(/^http:/, /^rtsps:/i.test(raw) ? "rtsps:" : "rtsp:");
}

type Frame = (jpg: Buffer) => void;
interface Feed { on: Set<Frame>; last: Buffer | null; at: number; child: ChildProcess | null; timer: NodeJS.Timeout | null; stopAt: NodeJS.Timeout | null; error: string }

/** The pictures, shared: however many look at a camera, it is asked once. */
export class Cameras {
  private feeds = new Map<string, Feed>();
  constructor(private ff: Ffmpeg, private ha: () => HomeSettings) {}

  /** One picture, now. */
  async still(c: HomeCam): Promise<Buffer> {
    const f = this.feeds.get(c.id);
    if (f?.last && Date.now() - f.at < 1500) return f.last;
    if (c.how === "ha") {
      const h = this.ha();
      const r = await fetch(`${h.url.trim().replace(/\/+$/, "")}/api/camera_proxy/${encodeURIComponent(c.at)}`, { headers: { authorization: `Bearer ${h.token}` }, redirect: "error", signal: AbortSignal.timeout(T) });
      return picture(r);
    }
    if (c.how === "picture") return picture(await withLogin(c.at, c));
    if (c.still) {
      try {
        return await picture(await withLogin(c.still, c));
      } catch (e) {
        if (!c.stream) throw e;
      }
    }
    const bin = await this.ff.ready();
    return new Promise((ok, no) => {
      const p = spawn(bin, ["-hide_banner", "-loglevel", "error", "-rtsp_transport", "tcp", "-i", rtspUrl(c), "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "4", "-f", "mjpeg", "pipe:1"], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      let out: Buffer = Buffer.alloc(0);
      let err = "";
      const t = setTimeout(() => p.kill("SIGKILL"), 12_000);
      p.stdout.on("data", (d) => (out = Buffer.concat([out, d])));
      p.stderr.on("data", (d) => (err = (err + d).slice(-400)));
      p.once("error", (e) => (clearTimeout(t), no(e)));
      p.once("close", () => {
        clearTimeout(t);
        const j = firstJpeg(out);
        if (j) ok(Buffer.from(j));
        else no(new Error(why(err)));
      });
    });
  }

  /** Pictures one after another, until the returned function is called. */
  live(c: HomeCam, on: Frame, onError: (m: string) => void = () => {}): () => void {
    let f = this.feeds.get(c.id);
    if (!f) this.feeds.set(c.id, (f = { on: new Set(), last: null, at: 0, child: null, timer: null, stopAt: null, error: "" }));
    const feed = f;
    if (feed.stopAt) clearTimeout(feed.stopAt), (feed.stopAt = null);
    feed.on.add(on);
    if (feed.last && Date.now() - feed.at < 5000) on(feed.last);
    const give = (j: Buffer) => {
      feed.last = j;
      feed.at = Date.now();
      for (const g of feed.on) g(j);
    };
    if (!feed.child && !feed.timer) {
      if (c.stream || c.how === "rtsp") void this.stream(c, feed, give, onError);
      else {
        // a still every second and a bit
        const next = async () => {
          await this.still({ ...c }).then(give, (e) => onError((e as Error).message));
          if (feed.on.size) feed.timer = setTimeout(() => void next(), 900);
        };
        feed.timer = setTimeout(() => void next(), 0);
      }
    }
    return () => {
      feed.on.delete(on);
      // a moment's grace: switching between cameras shouldn't reopen each one
      if (!feed.on.size) feed.stopAt = setTimeout(() => this.end(c.id), 4000);
      feed.stopAt?.unref?.();
    };
  }
  private async stream(c: HomeCam, feed: Feed, give: Frame, onError: (m: string) => void) {
    let bin: string;
    try {
      bin = await this.ff.ready();
    } catch (e) {
      return onError((e as Error).message);
    }
    if (!feed.on.size || feed.child) return;
    const p = spawn(bin, ["-hide_banner", "-loglevel", "error", "-rtsp_transport", "tcp", "-fflags", "nobuffer", "-flags", "low_delay", "-i", rtspUrl(c), "-an", "-vf", "fps=8,scale='min(1280,iw)':-2", "-q:v", "6", "-f", "mjpeg", "pipe:1"], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    feed.child = p;
    let buf: Buffer = Buffer.alloc(0);
    let err = "";
    p.stdout.on("data", (d: Buffer) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      for (let j = firstJpeg(buf); j; j = firstJpeg(buf)) {
        const e = buf.indexOf(j) + j.length;
        give(Buffer.from(j));
        buf = buf.subarray(e);
      }
      if (buf.length > 8_000_000) buf = Buffer.alloc(0);
    });
    p.stderr.on("data", (d) => (err = (err + d).slice(-400)));
    p.once("error", (e) => onError(e.message));
    p.once("close", () => {
      if (feed.child !== p) return;
      feed.child = null;
      if (!feed.on.size) return;
      onError(why(err));
      // cameras drop out for a moment now and then
      setTimeout(() => feed.on.size && !feed.child && void this.stream(c, feed, give, onError), 3000).unref?.();
    });
  }
  private end(id: string) {
    const f = this.feeds.get(id);
    if (!f) return;
    this.feeds.delete(id);
    if (f.timer) clearTimeout(f.timer);
    const p = f.child;
    f.child = null;
    p?.kill("SIGKILL");
  }
  stop() {
    for (const id of [...this.feeds.keys()]) this.end(id);
  }
}
const why = (err: string) => (/401|Unauthorized/i.test(err) ? "it didn't accept the name and password" : /404|Not Found/i.test(err) ? "there's no stream at that address" : /refused|timed out|unreachable|No route/i.test(err) ? "it isn't reachable" : "it isn't sending a picture");
