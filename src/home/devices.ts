import { createSocket } from "node:dgram";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { closest } from "../voice/names.js";

/**
 * Smart lights, plugs and switches on your own network, spoken to directly: Philips Hue, Shelly, Tasmota, WLED, LIFX,
 * TP-Link Kasa and Yeelight, and anything that takes a web address. No cloud, no account, and no hub but Hue's own.
 * (Everything else, and brands that only talk to their own cloud, go through Home Assistant: hands/home.ts.)
 *
 * ADA only ever talks to addresses inside your home: isHome() refuses the rest.
 */
export type Brand = "hue" | "shelly" | "shelly2" | "tasmota" | "wled" | "lifx" | "kasa" | "yeelight" | "web";
export interface Device {
  id: string;
  name: string;
  brand: Brand;
  /** address on your network, with the port when it isn't the usual one */
  at: string;
  kind: "light" | "plug";
  room?: string;
  dim?: boolean;
  color?: boolean;
  /** which relay or bulb, on something with several */
  ch?: string;
  /** Hue's key for ADA, made when you press the button on the bridge */
  key?: string;
  /** for "web": what to open for on and off */
  on?: string;
  off?: string;
}
export interface Want {
  on?: boolean;
  toggle?: boolean;
  /** 0 to 100 */
  level?: number;
  change?: number;
  /** hue 0 to 360, saturation 0 to 100 */
  color?: [number, number];
  /** warm or cool white, in kelvin */
  white?: number;
}
export interface Now { on: boolean; level?: number }

const T = 4000;
/** An address inside a home network. */
export function isHome(host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, "");
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return /^[a-z0-9-]{1,63}\.(?:local|lan|home|internal|home\.arpa)$/.test(h);
  const [a, b] = [Number(m[1]), Number(m[2])];
  return m.slice(1).every((x) => Number(x) < 256) && (a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 127 && process.env.ADA_TEST === "1"));
}
const host = (at: string) => {
  if (!isHome(at)) throw new Error(`${at} isn't an address inside your home`);
  return at;
};
async function http(at: string, path: string, o: { method?: string; body?: unknown; ms?: number } = {}): Promise<any> {
  const r = await fetch(`http://${host(at)}${path}`, { method: o.method ?? (o.body ? "POST" : "GET"), redirect: "error", signal: AbortSignal.timeout(o.ms ?? T), ...(o.body ? { body: JSON.stringify(o.body), headers: { "content-type": "application/json" } } : {}) });
  if (r.status === 401) throw new Error("it has a password set. Take it off, or connect it through Home Assistant");
  if (!r.ok) throw new Error(`it answered ${r.status}`);
  const t = (await r.text()).slice(0, 2_000_000);
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}
const pct = (n: number) => Math.max(1, Math.min(100, Math.round(n)));
export function rgb([h, s]: [number, number]): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}

// ---------------------------------------------------------------- the three that don't speak HTTP

/** Kasa: JSON, scrambled with a running XOR, length first. */
const kasaPack = (s: string) => {
  let k = 171;
  return Buffer.from([...Buffer.from(s)].map((c) => (k = c ^ k)));
};
const kasaOpen = (b: Buffer) => {
  let k = 171;
  return Buffer.from([...b].map((c) => { const o = c ^ k; k = c; return o; })).toString();
};
function tcp(at: string, send: Buffer, done: (all: Buffer) => string | null, port: number): Promise<string> {
  const [h, p] = host(at).split(":");
  return new Promise((ok, no) => {
    const s = connect({ host: h, port: Number(p) || port });
    let got: Buffer = Buffer.alloc(0);
    const t = setTimeout(() => (s.destroy(), no(new Error("it didn't answer"))), T);
    const end = (f: () => void) => (clearTimeout(t), s.destroy(), f());
    s.once("connect", () => s.write(send));
    s.on("data", (d) => {
      got = Buffer.concat([got, d]);
      const r = done(got);
      if (r !== null) end(() => ok(r));
    });
    s.once("error", (e) => end(() => no(new Error(/REFUSED|UNREACH|TIMEDOUT/.test(String(e)) ? "it isn't reachable" : String(e.message)))));
  });
}
async function kasa(at: string, cmd: unknown): Promise<any> {
  const body = kasaPack(JSON.stringify(cmd));
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length);
  return JSON.parse(await tcp(at, Buffer.concat([head, body]), (b) => (b.length >= 4 && b.length >= 4 + b.readUInt32BE(0) ? kasaOpen(b.subarray(4, 4 + b.readUInt32BE(0))) : null), 9999));
}
let ySeq = 1;
async function yee(at: string, method: string, params: unknown[]): Promise<any> {
  const id = ySeq++;
  const r = JSON.parse(await tcp(at, Buffer.from(`${JSON.stringify({ id, method, params })}\r\n`), (b) => b.toString().split("\r\n").find((l) => l.includes(`"id":${id}`) || l.includes(`"id": ${id}`)) ?? null, 55443));
  if (r.error) throw new Error(String(r.error.message ?? "it refused"));
  return r.result;
}

/** One LIFX packet: header, then what it says. */
export function lifxPacket(type: number, body: Buffer = Buffer.alloc(0), target = "000000000000", want = 0, seq = 1): Buffer {
  const b = Buffer.alloc(36 + body.length);
  b.writeUInt16LE(b.length, 0);
  b.writeUInt16LE(0x1400 | (target === "000000000000" ? 0x2000 : 0), 2);
  b.writeUInt32LE(0x41444131, 4);
  Buffer.from(target, "hex").copy(b, 8);
  b[22] = want;
  b[23] = seq & 255;
  b.writeUInt16LE(type, 32);
  body.copy(b, 36);
  return b;
}
function lifx(at: string, mac: string, type: number, body: Buffer, reply: number): Promise<Buffer> {
  const [h, p] = host(at).split(":");
  return new Promise((ok, no) => {
    const s = createSocket("udp4");
    let tries = 0;
    const send = () => {
      if (tries++ >= 4) return end(() => no(new Error("it didn't answer")));
      s.send(lifxPacket(type, body, mac, reply === 45 ? 2 : 1, tries), Number(p) || 56700, h);
    };
    const t = setInterval(send, 500);
    const end = (f: () => void) => (clearInterval(t), s.close(), f());
    s.on("message", (m) => m.length >= 36 && m.readUInt16LE(32) === reply && end(() => ok(m.subarray(36))));
    s.on("error", (e) => end(() => no(e)));
    send();
  });
}
const lifxState = async (d: Device) => {
  const b = await lifx(d.at, d.id.split(":")[1], 101, Buffer.alloc(0), 107);
  return { hue: b.readUInt16LE(0), sat: b.readUInt16LE(2), bri: b.readUInt16LE(4), k: b.readUInt16LE(6), on: b.readUInt16LE(10) > 0 };
};

// ---------------------------------------------------------------- doing it

/** What the thing is doing now. */
export async function read(d: Device): Promise<Now> {
  switch (d.brand) {
    case "hue": {
      const s = (await http(d.at, `/api/${d.key}/lights/${d.ch}`)).state ?? {};
      return { on: !!s.on, level: s.bri === undefined ? undefined : pct((s.bri / 254) * 100) };
    }
    case "shelly": {
      const s = await http(d.at, "/status");
      const x = d.kind === "light" ? s.lights?.[Number(d.ch ?? 0)] : s.relays?.[Number(d.ch ?? 0)];
      return { on: !!x?.ison, level: x?.brightness };
    }
    case "shelly2": {
      const s = await http(d.at, `/rpc/${d.kind === "light" ? "Light" : "Switch"}.GetStatus?id=${Number(d.ch ?? 0)}`);
      return { on: !!s.output, level: s.brightness };
    }
    case "tasmota": {
      const s = await http(d.at, "/cm?cmnd=State");
      return { on: s[`POWER${d.ch ?? ""}`] === "ON" || s.POWER === "ON", level: s.Dimmer };
    }
    case "wled": {
      const s = await http(d.at, "/json/state");
      return { on: !!s.on, level: pct((Number(s.bri) / 255) * 100) };
    }
    case "kasa": {
      const s = (await kasa(d.at, { system: { get_sysinfo: {} } })).system.get_sysinfo;
      const c = d.ch ? s.children?.find((x: any) => x.id === d.ch) : null;
      return { on: !!(c ? c.state : (s.relay_state ?? s.light_state?.on_off)), level: s.light_state?.brightness ?? s.light_state?.dft_on_state?.brightness ?? s.brightness };
    }
    case "yeelight": {
      const [p, b] = await yee(d.at, "get_prop", ["power", "bright"]);
      return { on: p === "on", level: Number(b) || undefined };
    }
    case "lifx": {
      const s = await lifxState(d);
      return { on: s.on, level: pct((s.bri / 65535) * 100) };
    }
    case "web":
      throw new Error("it can be switched, but it doesn't say how it is");
  }
}

/** Switch, dim or colour one thing. */
export async function set(d: Device, w: Want): Promise<void> {
  if (w.toggle || (w.change !== undefined && d.dim)) {
    const now = await read(d);
    if (w.toggle) w = { ...w, on: !now.on };
    if (w.change !== undefined) w = { ...w, level: pct((now.on ? (now.level ?? 50) : 0) + w.change) };
  }
  const level = w.level === undefined || !d.dim ? undefined : w.level;
  const on = w.level === 0 ? false : (w.on ?? true);
  switch (d.brand) {
    case "hue": {
      const r = await http(d.at, `/api/${d.key}/lights/${d.ch}/state`, { method: "PUT", body: { on, ...(on && level ? { bri: Math.round((level / 100) * 254) } : {}), ...(on && w.color && d.color ? { hue: Math.round((w.color[0] / 360) * 65535), sat: Math.round((w.color[1] / 100) * 254) } : {}), ...(on && w.white ? { ct: Math.round(1e6 / w.white) } : {}) } });
      const bad = Array.isArray(r) && r.find((x) => x.error);
      if (bad) throw new Error(/unauthorized/.test(bad.error.description) ? "the bridge forgot me. Look for devices again and press its button" : bad.error.description);
      return;
    }
    case "shelly": {
      const c = w.color && d.color ? rgb(w.color) : null;
      await http(d.at, d.kind === "light" ? `/${c || d.color ? "color" : "light"}/${Number(d.ch ?? 0)}?turn=${on ? "on" : "off"}${on && level ? `&${d.color ? "gain" : "brightness"}=${level}` : ""}${on && c ? `&red=${c[0]}&green=${c[1]}&blue=${c[2]}&white=0` : ""}` : `/relay/${Number(d.ch ?? 0)}?turn=${on ? "on" : "off"}`);
      return;
    }
    case "shelly2":
      return void (await http(d.at, `/rpc/${d.kind === "light" ? "Light" : "Switch"}.Set?id=${Number(d.ch ?? 0)}&on=${on}${on && level && d.kind === "light" ? `&brightness=${level}` : ""}`));
    case "tasmota":
      if (on && w.color && d.color) await http(d.at, `/cm?cmnd=HSBColor%20${Math.round(w.color[0])},${Math.round(w.color[1])},${level ?? 80}`);
      else if (on && level) await http(d.at, `/cm?cmnd=Dimmer%20${level}`);
      return void (await http(d.at, `/cm?cmnd=Power${/^\d$/.test(d.ch ?? "") ? d.ch : ""}%20${on ? "On" : "Off"}`));
    case "wled":
      return void (await http(d.at, "/json/state", { body: { on, ...(on && level ? { bri: Math.round((level / 100) * 255) } : {}), ...(on && w.color ? { seg: [{ col: [rgb(w.color)], fx: 0 }] } : w.white && on ? { seg: [{ col: [w.white < 3500 ? [255, 170, 90] : [255, 250, 240]], fx: 0 }] } : {}) } }));
    case "kasa": {
      const r =
        d.kind === "light" && !d.ch
          ? await kasa(d.at, { "smartlife.iot.smartbulb.lightingservice": { transition_light_state: { on_off: on ? 1 : 0, ignore_default: 1, transition_period: 300, ...(on && level ? { brightness: level } : {}), ...(on && w.color && d.color ? { hue: Math.round(w.color[0]) % 360, saturation: Math.round(w.color[1]), color_temp: 0 } : {}), ...(on && w.white ? { color_temp: Math.max(2500, Math.min(6500, w.white)) } : {}) } } })
          : await kasa(d.at, { ...(d.ch ? { context: { child_ids: [d.ch] } } : {}), system: { set_relay_state: { state: on ? 1 : 0 } } });
      const code = Object.values(Object.values(r)[0] as any)[0] as any;
      if (code?.err_code) throw new Error("it refused");
      return;
    }
    case "yeelight":
      await yee(d.at, "set_power", [on ? "on" : "off", "smooth", 400]);
      if (on && level) await yee(d.at, "set_bright", [level, "smooth", 400]);
      if (on && w.color && d.color) await yee(d.at, "set_hsv", [Math.round(w.color[0]) % 360, Math.round(w.color[1]), "smooth", 400]);
      if (on && w.white) await yee(d.at, "set_ct_abx", [Math.max(1700, Math.min(6500, w.white)), "smooth", 400]);
      return;
    case "lifx": {
      const mac = d.id.split(":")[1];
      if (on && (level || w.color || w.white)) {
        const s = await lifxState(d);
        const b = Buffer.alloc(13);
        b.writeUInt16LE(w.color ? Math.round((w.color[0] / 360) * 65535) % 65536 : s.hue, 1);
        b.writeUInt16LE(w.color ? Math.round((w.color[1] / 100) * 65535) : w.white ? 0 : s.sat, 3);
        b.writeUInt16LE(level ? Math.round((level / 100) * 65535) : s.bri, 5);
        b.writeUInt16LE(w.white ?? s.k, 7);
        b.writeUInt32LE(300, 9);
        await lifx(d.at, mac, 102, b, 45);
      }
      const p = Buffer.alloc(6);
      p.writeUInt16LE(on ? 65535 : 0, 0);
      p.writeUInt32LE(300, 2);
      return void (await lifx(d.at, mac, 117, p, 45));
    }
    case "web": {
      const u = new URL(String(on ? d.on : d.off));
      if (!/^https?:$/.test(u.protocol) || (u.protocol === "http:" && !isHome(u.host))) throw new Error("its address has to be inside your home, or start with https");
      const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`it answered ${r.status}`);
    }
  }
}

// ---------------------------------------------------------------- finding them

const nets = () => Object.values(networkInterfaces()).flat().filter((a): a is NonNullable<typeof a> => !!a && a.family === "IPv4" && !a.internal && isHome(a.address));
/** Ask the whole network one thing over UDP, and collect who answers. */
export function shout(msg: Buffer, port: number, to: string, ms = 2500, from = 0): Promise<{ at: string; data: Buffer }[]> {
  return new Promise((ok) => {
    const got: { at: string; data: Buffer }[] = [];
    const s = createSocket({ type: "udp4", reuseAddr: true });
    s.on("message", (data, r) => got.push({ at: r.address, data }));
    s.on("error", () => {});
    s.bind(from, () => {
      try {
        s.setBroadcast(true);
        const all = to === "broadcast" ? ["255.255.255.255", ...nets().map((n) => n.address.replace(/\d+$/, "255"))] : [to];
        for (const a of all) s.send(msg, port, a, () => {});
        setTimeout(() => all.forEach((a) => s.send(msg, port, a, () => {})), 600);
      } catch {
        /* no network */
      }
    });
    setTimeout(() => (s.close(), ok(got)), ms);
  });
}
const clean = (s: unknown, d = "") => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60) || d;

/** What answers on the web at this address, if ADA knows its kind. */
export async function identify(at: string): Promise<Device[]> {
  const ask = (p: string) => http(at, p, { ms: 1500 }).catch(() => null);
  const s = await ask("/shelly");
  if (s?.gen >= 2 && s.id) {
    const cfg = await ask("/rpc/Shelly.GetConfig");
    return Object.entries(cfg ?? {}).filter(([k]) => /^(switch|light):\d+$/.test(k)).map(([k, v]: [string, any]) => ({ id: `shelly:${clean(s.id)}:${k}`, name: clean(v.name || s.name, `Shelly ${k.startsWith("light") ? "light" : "switch"}`), brand: "shelly2" as const, at, kind: k.startsWith("light") ? ("light" as const) : ("plug" as const), dim: k.startsWith("light"), ch: k.split(":")[1] }));
  }
  if (s?.mac && s.type) {
    const cfg = (await ask("/settings")) ?? {};
    const light = !!cfg.lights?.length && /^SH(?:DM|BLB|VIN|CB|RGBW|BDUO)/i.test(s.type);
    return (light ? cfg.lights : (cfg.relays ?? [{}])).map((r: any, i: number) => ({ id: `shelly:${clean(s.mac)}:${i}`, name: clean(r.name || cfg.name, light ? "Shelly light" : "Shelly switch"), brand: "shelly" as const, at, kind: light ? ("light" as const) : ("plug" as const), dim: light, color: light && /^SH(?:CB|RGBW|BLB)/i.test(s.type), ch: String(i) }));
  }
  const w = await ask("/json/info");
  if (w?.brand === "WLED" || w?.product === "FOSS" || (w?.leds && w?.ver)) return [{ id: `wled:${clean(w.mac, at)}`, name: clean(w.name, "WLED light"), brand: "wled", at, kind: "light", dim: true, color: true }];
  const t = await ask("/cm?cmnd=Status");
  if (t?.Status?.Power !== undefined) {
    const st = (await ask("/cm?cmnd=State")) ?? {};
    const names: string[] = [].concat(t.Status.FriendlyName ?? []);
    const many = names.length > 1 && "POWER2" in st;
    return (many ? names : [t.Status.DeviceName || names[0]]).map((n, i) => ({ id: `tasmota:${clean(t.Status.Topic, at)}:${i + 1}`, name: clean(n, "Tasmota"), brand: "tasmota" as const, at, kind: st.Dimmer !== undefined ? ("light" as const) : ("plug" as const), dim: st.Dimmer !== undefined, color: st.HSBColor !== undefined, ...(many ? { ch: String(i + 1) } : {}) }));
  }
  const h = await ask("/api/config");
  if (h?.bridgeid && h.modelid) return [{ id: `hue:${clean(h.bridgeid)}`, name: clean(h.name, "Hue bridge"), brand: "hue", at, kind: "light" }];
  return [];
}

/** After the button on the bridge is pressed: ADA's own key, and the lights with their rooms. */
export async function pairHue(at: string): Promise<Device[]> {
  const r = await http(at, "/api", { body: { devicetype: "ada#computer" } });
  const key = r?.[0]?.success?.username;
  if (!key) throw new Error(/button/.test(JSON.stringify(r)) ? "press the round button on the Hue bridge, then try again within 30 seconds" : "the bridge didn't answer as expected");
  return hueLights(at, key);
}
export async function hueLights(at: string, key: string): Promise<Device[]> {
  const [lights, groups] = await Promise.all([http(at, `/api/${key}/lights`), http(at, `/api/${key}/groups`).catch(() => ({}))]);
  return Object.entries(lights as Record<string, any>).map(([ch, l]) => ({ id: `hue:${clean(l.uniqueid, ch)}`, name: clean(l.name, "Hue light"), brand: "hue" as const, at, key, ch, kind: /plug/i.test(l.type ?? "") ? ("plug" as const) : ("light" as const), dim: l.state?.bri !== undefined, color: l.state?.hue !== undefined, room: clean(Object.values(groups as Record<string, any>).find((g) => g.type === "Room" && g.lights?.includes(ch))?.name) || undefined }));
}

/** Look around the home network. Only when you ask: it knocks on every address once. */
export async function discover(tell: (pct: number) => void = () => {}): Promise<Device[]> {
  const out: Device[] = [];
  const udp = Promise.all([
    shout(kasaPack(JSON.stringify({ system: { get_sysinfo: {} } })), 9999, "broadcast").then((l) => {
      for (const { at, data } of l) {
        try {
          const s = JSON.parse(kasaOpen(data)).system.get_sysinfo;
          const bulb = !!s.light_state || /bulb/i.test(s.mic_type ?? s.type ?? "");
          const base = { brand: "kasa" as const, at, kind: bulb ? ("light" as const) : ("plug" as const), dim: !!(bulb && s.is_dimmable !== 0), color: !!s.is_color };
          if (s.children?.length) for (const c of s.children) out.push({ ...base, id: `kasa:${c.id}`, name: clean(c.alias, "Kasa plug"), ch: c.id });
          else out.push({ ...base, id: `kasa:${clean(s.deviceId ?? s.mac, at)}`, name: clean(s.alias, "Kasa") });
        } catch {
          /* not a Kasa answer */
        }
      }
    }),
    shout(lifxPacket(2), 56700, "broadcast").then((l) =>
      Promise.all(
        [...new Map(l.filter((x) => x.data.length >= 36 && x.data.readUInt16LE(32) === 3).map((x) => [x.data.subarray(8, 14).toString("hex"), x.at])).entries()].map(async ([mac, at]) => {
          const label = await lifx(at, mac, 23, Buffer.alloc(0), 25).then((b) => b.toString("utf8", 0, 32).replace(/\0+$/, ""), () => "");
          out.push({ id: `lifx:${mac}`, name: clean(label, "LIFX light"), brand: "lifx", at, kind: "light", dim: true, color: true });
        }),
      ),
    ),
    shout(Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1982\r\nMAN: "ssdp:discover"\r\nST: wifi_bulb\r\n'), 1982, "239.255.255.250").then((l) => {
      for (const { data } of l) {
        const t = data.toString();
        const f = (n: string) => new RegExp(`^${n}:\\s*(.*)$`, "im").exec(t)?.[1]?.trim() ?? "";
        const at = /yeelight:\/\/([\d.]+:\d+)/.exec(t)?.[1];
        if (at && isHome(at)) out.push({ id: `yee:${f("id")}`, name: clean(f("name"), `Yeelight ${clean(f("model"))}`), brand: "yeelight", at, kind: "light", dim: true, color: /set_(?:hsv|rgb)/.test(f("support")) });
      }
    }),
  ]);
  // web ones: every address of the home network, a few dozen at a time
  const all = [...new Set(nets().map((n) => n.address.replace(/\d+$/, "")))].slice(0, 3).flatMap((b) => Array.from({ length: 254 }, (_, i) => `${b}${i + 1}`));
  let done = 0;
  const open = (at: string) =>
    new Promise<boolean>((ok) => {
      const s = connect({ host: at, port: 80 });
      const end = (r: boolean) => (s.destroy(), ok(r));
      s.setTimeout(700, () => end(false));
      s.once("connect", () => end(true));
      s.once("error", () => end(false));
    });
  const next = async () => {
    for (let at = all.shift(); at; at = all.shift()) {
      if (await open(at)) out.push(...(await identify(at).catch(() => [])));
      tell(Math.round((++done / Math.max(1, done + all.length)) * 100));
    }
  };
  await Promise.all([udp, ...Array.from({ length: 48 }, next)]);
  return [...new Map(out.map((d) => [d.id, d])).values()];
}

// ---------------------------------------------------------------- what was said

export const COLORS: Record<string, [number, number]> = { red: [0, 100], orange: [28, 100], amber: [38, 95], yellow: [55, 90], green: [120, 100], lime: [90, 95], turquoise: [174, 85], teal: [180, 90], cyan: [185, 95], blue: [230, 100], "light blue": [200, 70], "sky blue": [200, 65], navy: [235, 100], indigo: [255, 95], purple: [275, 95], violet: [270, 85], pink: [330, 70], "hot pink": [325, 90], magenta: [300, 95], gold: [45, 85] };
const WHITES: [RegExp, number][] = [[/^(?:warm(?:er)?(?: white)?|cosy|cozy)$/, 2700], [/^(?:white|natural(?: white)?|normal)$/, 4000], [/^(?:cool(?:er)?(?: white)?|cold(?: white)?|daylight)$/, 5500]];

/** "turn off the bedroom light", "dim the lamp to 30%", "make the desk strip blue": what to do, and to what. */
export function command(text: string): { want: Want; what: string } | { ask: string } | null {
  const t = text.toLowerCase().replace(/[.!?]+$/, "").replace(/\s*%/g, " percent").replace(/\s+/g, " ").trim();
  let m = /^(?:turn|switch|put) (on|off) (.+)$/.exec(t) ?? /^(?:turn|switch|put) (.+) (on|off)$/.exec(t);
  if (m) return /^(?:on|off)$/.test(m[1]) ? { want: { on: m[1] === "on" }, what: m[2] } : { want: { on: m[2] === "on" }, what: m[1] };
  m = /^(.+?) (on|off)$/.exec(t);
  if (m && !/^(?:is|are|what|how)\b/.test(m[1])) return { want: { on: m[2] === "on" }, what: m[1] };
  m = /^toggle (.+)$/.exec(t);
  if (m) return { want: { toggle: true }, what: m[1] };
  m = /^(?:dim|brighten|set|turn|put|bring|make|change|lower|raise) (.+?)(?: down| up)? (?:to|at) (\d{1,3})(?: percent)?(?: brightness)?$/.exec(t);
  if (m) return { want: { on: Number(m[2]) > 0, level: Math.min(100, Number(m[2])) }, what: m[1] };
  m = /^(dim|brighten) (.+?)(?: a (?:bit|little|lot))?$/.exec(t) ?? /^(?:make|turn) (.+?)(?: a (?:bit|little|lot))? (dimmer|darker|brighter|down|up)(?: a (?:bit|little|lot))?$/.exec(t);
  if (m) {
    const first = /^(?:dim|brighten)$/.test(m[1]);
    const up = /bright|^up$/.test(first ? m[1] : m[2]);
    return { want: { change: (up ? 1 : -1) * (/a lot/.test(t) ? 45 : 25) }, what: first ? m[2] : m[1] };
  }
  m = /^(?:set|make|turn|change|put) (.+?) (?:to |on )?((?:light |sky |hot )?[a-z]+(?: white)?)$/.exec(t);
  if (m) {
    const w = WHITES.find(([re]) => re.test(m![2]));
    // "make the desk light blue" is the desk light, in blue; "make the lamp light blue" is light blue
    if (m[2].startsWith("light ") && COLORS[m[2].slice(6)] && !/\b(?:lamps?|lights?|bulbs?|strips?|it|them)$/.test(m[1])) return { want: { on: true, color: COLORS[m[2].slice(6)] }, what: `${m[1]} light` };
    if (COLORS[m[2]]) return { want: { on: true, color: COLORS[m[2]] }, what: m[1] };
    if (w) return { want: { on: true, white: w[1] }, what: m[1] };
    const last = m[2].split(" ").pop()!;
    if (COLORS[last]) return { want: { on: true, color: COLORS[last] }, what: `${m[1]} ${m[2].replace(last, "")}`.trim() };
  }
  m = /^(?:is|are) (.+?) (?:on|off|still on)$/.exec(t);
  return m ? { ask: m[1] } : null;
}

const plain = (s: string) => s.toLowerCase().replace(/^(?:the|my|our|all(?: of)?(?: the| my)?)\s+/, "").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
/** Which of your things were meant: by name, by room, all the lights, or by how it sounds. */
export function match(what: string, list: Device[]): Device[] {
  const all = /^(?:all|every|everything)/i.test(what.trim());
  const w = plain(what);
  if (/^(?:everything|everything at home|every ?thing in the house|it all)$/.test(w) || (all && !w)) return list;
  if (/^(?:lights?|lamps?|(?:every |all )?lights?(?: (?:in|at) (?:the )?(?:house|home))?)$/.test(w)) return list.filter((d) => d.kind === "light" || /\b(?:light|lamp)\b/i.test(d.name));
  if (/^(?:plugs?|sockets?|switches)$/.test(w)) return list.filter((d) => d.kind === "plug");
  const exact = list.filter((d) => plain(d.name) === w);
  if (exact.length) return exact;
  const bare = w.replace(/\b(?:lights?|lamps?|bulbs?|plugs?|sockets?|in|at|the)\b/g, " ").replace(/\s+/g, " ").trim();
  const onlyLights = /\b(?:lights?|lamps?|bulbs?)\b/.test(w);
  const fits = (l: Device[]) => (onlyLights ? l.filter((d) => d.kind === "light" || /\b(?:light|lamp)\b/i.test(d.name)) : l);
  if (bare) {
    const room = fits(list.filter((d) => d.room && plain(d.room) === bare));
    if (room.length) return room;
    const part = fits(list.filter((d) => ` ${plain(d.name)} `.includes(` ${bare} `)));
    if (part.length) return part;
    const near = closest(bare, list, (d) => [plain(d.name), plain(d.name).replace(/ ?\b(?:lights?|lamps?|bulbs?|plugs?)\b/g, "").trim(), ...(d.room ? [plain(d.room)] : [])], 0.78);
    if (near) return near.room && plain(near.name) !== bare && closest(bare, [near.room], (x) => x, 0.78) ? fits(list.filter((d) => d.room === near.room)) : [near];
  }
  return [];
}

const names = (l: Device[]) => (l.length > 3 ? `${l.length} things` : l.map((d) => d.name).join(" and "));
/** Do what was said to the things meant. Null: none of these, so it may be for Home Assistant. */
export async function run(text: string, list: Device[]): Promise<string | null> {
  const c = command(text);
  if (!c || !list.length) return null;
  if ("ask" in c) {
    const d = match(c.ask, list);
    if (!d.length) return null;
    const got = await Promise.all(d.slice(0, 20).map((x) => read(x).then((s) => ({ x, s }), () => null)));
    const known = got.filter((g): g is { x: Device; s: Now } => !!g);
    if (!known.length) throw new Error(`${names(d)} didn't answer`);
    const on = known.filter((g) => g.s.on);
    return known.length === 1 ? `${known[0].x.name} is ${on.length ? `on${known[0].s.level ? `, at ${known[0].s.level} percent` : ""}` : "off"}.` : on.length ? `On: ${on.map((g) => g.x.name).join(", ")}.` : "They're all off.";
  }
  const d = match(c.what, list);
  if (!d.length) return null;
  const did = await Promise.allSettled(d.map((x) => set(x, { ...c.want })));
  const failed = d.filter((_, i) => did[i].status === "rejected");
  if (failed.length === d.length) throw new Error(`${names(d)}: ${(did[0] as PromiseRejectedResult).reason?.message ?? "it didn't answer"}`);
  const w = c.want;
  const done = d.filter((x) => !failed.includes(x));
  const how = w.color ? `is ${Object.entries(COLORS).find(([, v]) => v === w.color)?.[0] ?? "coloured"}` : w.white ? `is on ${w.white < 3500 ? "warm" : w.white > 5000 ? "cool" : "plain"} white` : w.level !== undefined ? (w.level ? `is at ${w.level} percent` : "is off") : w.change ? `is ${w.change > 0 ? "brighter" : "dimmer"}` : w.toggle ? "is switched" : `is ${w.on ? "on" : "off"}`;
  return `${names(done)} ${done.length > 1 ? how.replace(/^is/, "are") : how}.${failed.length ? ` ${names(failed)} didn't answer.` : ""}`;
}
