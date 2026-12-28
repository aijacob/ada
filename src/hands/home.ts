import { truncate } from "../util/misc.js";

/**
 * Smart home through Home Assistant: lights, plugs, blinds, climate, locks, scenes. ADA hands your
 * words to Home Assistant's own conversation service, so whatever you can say to it works here, and
 * the only things she needs are its address and a token you make there.
 */
export interface HomeSettings {
  url: string;
  token: string;
}

const clean = (u: string) => u.trim().replace(/\/+$/, "");
export const homeReady = (h: HomeSettings | undefined): h is HomeSettings => !!h && /^https?:\/\//.test(h.url) && !!h.token;

async function call(h: HomeSettings, path: string, body?: unknown): Promise<any> {
  let r: Response;
  try {
    r = await fetch(`${clean(h.url)}/api/${path}`, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${h.token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new Error(`I can't reach Home Assistant at ${clean(h.url)}`);
  }
  if (r.status === 401) throw new Error("Home Assistant didn't accept the token; make a new one there and paste it in Settings › Home & phone");
  if (!r.ok) throw new Error(`Home Assistant answered ${r.status}`);
  return r.json();
}

export interface Thing {
  id: string;
  name: string;
  state: string;
  unit: string;
}

let cache: { key: string; at: number; things: Thing[] } | null = null;
/** What's in the home, by the names you gave things (kept for ten minutes). */
export async function things(h: HomeSettings, fresh = false): Promise<Thing[]> {
  const key = `${clean(h.url)}|${h.token.slice(-6)}`;
  if (!fresh && cache?.key === key && Date.now() - cache.at < 600_000) return cache.things;
  const list = (await call(h, "states")) as any[];
  const wanted = /^(light|switch|fan|climate|cover|lock|scene|script|vacuum|media_player|sensor|binary_sensor|camera|humidifier|water_heater|input_boolean|alarm_control_panel|person|weather)\./;
  const out = (Array.isArray(list) ? list : []).filter((x) => typeof x?.entity_id === "string" && wanted.test(x.entity_id)).map((x) => ({ id: x.entity_id, name: String(x.attributes?.friendly_name ?? x.entity_id.split(".")[1].replace(/_/g, " ")).slice(0, 80), state: String(x.state ?? "").slice(0, 40), unit: String(x.attributes?.unit_of_measurement ?? "") }));
  cache = { key, at: Date.now(), things: out };
  return out;
}

/** Names already read from Home Assistant, for spotting a request about something with its own name. */
export const knownNames = (): string[] => (cache?.things ?? []).filter((t) => /^(light|switch|fan|climate|cover|lock|scene|script|vacuum|media_player|humidifier|input_boolean)\./.test(t.id)).map((t) => t.name.toLowerCase());

export async function tellHome(h: HomeSettings, text: string, language = "en"): Promise<string> {
  const r = await call(h, "conversation/process", { text: truncate(text, 300), language });
  const said = String(r?.response?.speech?.plain?.speech ?? "").trim();
  if (r?.response?.response_type === "error") {
    const code = r.response.data?.code;
    if (code === "no_intent_match") return `Home Assistant didn't understand "${truncate(text, 80)}". Try the name it uses for that device.`;
    return said || "Home Assistant couldn't do that.";
  }
  return said || "Done.";
}

export async function checkHome(h: HomeSettings): Promise<string> {
  const list = await things(h, true);
  const n = (re: RegExp) => list.filter((t) => re.test(t.id)).length;
  const parts = [[n(/^light\./), "light"], [n(/^(switch|input_boolean)\./), "switch"], [n(/^cover\./), "blind or door"], [n(/^climate\./), "thermostat"], [n(/^lock\./), "lock"], [n(/^scene\./), "scene"]].filter(([c]) => c).map(([c, w]) => `${c} ${w}${c === 1 ? "" : /switch$/.test(String(w)) ? "es" : "s"}`);
  return parts.length ? `Connected: ${parts.join(", ")}.` : "Connected, but I don't see any devices yet.";
}

/** Opening up the home, or switching protection off, always asks. */
export const homeRisk = (text: string): boolean => /\bunlock\b|\bopen\b.{0,40}\b(door|gate|garage|lock)\b|\bdisarm\b|\b(turn|switch) off\b.{0,40}\b(alarm|security|camera)\b/i.test(text);

const DEVICE = /\b(lights?|lamps?|bulbs?|chandelier|fans?|a\.?c\.?|air ?con(?:ditioner|ditioning)?|heating|heater|radiators?|thermostat|plugs?|sockets?|blinds?|curtains?|shutters?|garage|front door|back door|gate|locks?|vacuum|robot|sprinklers?|humidifier|purifier|kettle|coffee (?:machine|maker)|boiler|scene)\b/i;

/** A request for the home ("dim the bedroom lights to 30%"), or null. `names`: things with their own names. */
export function homeAsk(text: string, names: string[] = []): { command: string } | null {
  const t = text.trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you |would you )*/i, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  if (t.length > 160 || /\b(computer|pc|laptop|screen|camera|microphone|mode|numbers|wi-?fi|bluetooth|volume|music|song|app|file|folder|website|document)\b/i.test(t)) return null;
  const low = t.toLowerCase();
  const about = DEVICE.test(t) || names.some((n) => n.length > 2 && low.includes(n));
  if (!about) return null;
  if (/^(?:turn|switch|put) (?:on|off)\b|^(?:turn|switch|put) .{2,80} (?:on|off)$|^(?:dim|brighten|lock|unlock|activate|run|start|stop|dock)\b|^(?:open|close|raise|lower|shut) (?:the |my |all )|^(?:set|make|change|turn) .{2,80} (?:to|up|down|warmer|cooler|brighter|darker|red|green|blue|white|purple|orange|yellow|pink)\b|^(?:is|are) (?:the |my |any )|^(?:what(?:'s| is) (?:the|my|our)|how (?:warm|hot|cold) is) .{2,80}|^lights? (?:on|off)$/i.test(t)) return { command: t };
  return null;
}
