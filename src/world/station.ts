import { degreesLat, degreesLong, ecfToLookAngles, eciToEcf, eciToGeodetic, gstime, propagate, twoline2satrec, type SatRec } from "satellite.js";
import { read } from "./events.js";

/**
 * The International Space Station: where it is this second, and when it will cross your sky bright enough to see.
 * Its orbit comes from published elements, checked, and is worked out here with SGP4 (satellite.js, MIT).
 */
const ID = 25544;
const R = Math.PI / 180;

/** Digits summed, a minus counts as one, modulo ten: the last figure of each line. */
const sound = (l: string) => l.length === 69 && [...l.slice(0, 68)].reduce((n, c) => n + (c >= "0" && c <= "9" ? Number(c) : c === "-" ? 1 : 0), 0) % 10 === Number(l[68]);
export function checkOrbit(l1: string, l2: string, now = Date.now()): SatRec {
  if (!sound(l1) || !sound(l2) || l1.slice(2, 7) !== String(ID) || l2.slice(2, 7) !== String(ID)) throw new Error("the station's orbit didn't add up");
  const yy = Number(l1.slice(18, 20));
  const epoch = Date.UTC(yy < 57 ? 2000 + yy : 1900 + yy, 0, 1) + (Number(l1.slice(20, 32)) - 1) * 86_400_000;
  // an old orbit puts it hundreds of kilometres from where it is: no answer beats a confident wrong one
  if (Math.abs(now - epoch) > 7 * 86_400_000) throw new Error("the newest orbit I could get is too old to trust");
  return twoline2satrec(l1, l2);
}

let had: { at: number; sat: SatRec } | null = null;
export async function orbit(now = Date.now()): Promise<SatRec> {
  if (had && now - had.at < 6 * 3_600_000) return had.sat;
  let err: Error | null = null;
  for (const get of [
    async () => {
      const j = JSON.parse(await read(`https://tle.ivanstanojevic.me/api/tle/${ID}`, 20_000));
      return [String(j.line1), String(j.line2)];
    },
    async () => (await read(`https://celestrak.org/NORAD/elements/gp.php?CATNR=${ID}&FORMAT=TLE`, 20_000)).split(/\r?\n/).filter((l) => /^[12] /.test(l)).map((l) => l.trimEnd()),
  ])
    try {
      const [a, b] = await get();
      had = { at: now, sat: checkOrbit(a ?? "", b ?? "", now) };
      return had.sat;
    } catch (e) {
      err = e as Error;
    }
  throw err ?? new Error("the station's orbit isn't available");
}

export interface Spot { t: number; lat: number; lon: number; km: number }
export function spotAt(sat: SatRec, t: number): Spot | null {
  const d = new Date(t);
  const p = propagate(sat, d)?.position;
  if (!p || typeof p === "boolean") return null;
  const g = eciToGeodetic(p, gstime(d));
  return { t, lat: degreesLat(g.latitude), lon: degreesLong(g.longitude), km: g.height };
}

/** The sun's direction from the Earth's centre, good to a hundredth of a degree. */
function sun(t: number): { x: number; y: number; z: number } {
  const n = t / 86_400_000 + 2440587.5 - 2451545;
  const g = (357.528 + 0.9856003 * n) * R;
  const l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R;
  const e = 23.439 * R;
  return { x: Math.cos(l), y: Math.cos(e) * Math.sin(l), z: Math.sin(e) * Math.sin(l) };
}
const sunHeight = (t: number, lat: number, lon: number) => {
  const s = sun(t);
  const th = gstime(new Date(t)) + lon * R;
  return Math.asin(Math.cos(lat * R) * (Math.cos(th) * s.x + Math.sin(th) * s.y) + Math.sin(lat * R) * s.z) / R;
};

export interface Pass { from: number; to: number; top: number; height: number; rises: string; sets: string }
const WAYS = ["north", "north east", "east", "south east", "south", "south west", "west", "north west"];
const way = (az: number) => WAYS[Math.round((((az / R) % 360) + 360) / 45) % 8];

/** Passes you can see with your own eyes: the station in sunlight, your sky dark, and it climbs well above the rooftops. */
export function passes(sat: SatRec, lat: number, lon: number, from = Date.now(), days = 5, max = 3): Pass[] {
  const me = { latitude: lat * R, longitude: lon * R, height: 0 };
  const out: Pass[] = [];
  let cur: (Pass & { az: number }) | null = null;
  for (let t = from; t < from + days * 86_400_000 && out.length < max; t += 20_000) {
    const d = new Date(t);
    const p = propagate(sat, d)?.position;
    if (!p || typeof p === "boolean") return out;
    const look = ecfToLookAngles(me, eciToEcf(p, gstime(d)));
    const el = look.elevation / R;
    let seen = el > 10;
    if (seen) {
      // in the Earth's shadow it goes dark
      const s = sun(t);
      const along = p.x * s.x + p.y * s.y + p.z * s.z;
      const off = Math.sqrt(Math.max(0, p.x * p.x + p.y * p.y + p.z * p.z - along * along));
      seen = !(along < 0 && off < 6378) && sunHeight(t, lat, lon) < -6;
    }
    if (seen) {
      cur ??= { from: t, to: t, top: t, height: 0, rises: way(look.azimuth), sets: "", az: look.azimuth };
      cur.to = t;
      cur.sets = way(look.azimuth);
      if (el > cur.height) (cur.height = el), (cur.top = t);
    } else if (cur) {
      if (cur.height >= 25 && cur.to - cur.from >= 60_000) out.push({ from: cur.from, to: cur.to, top: cur.top, height: Math.round(cur.height), rises: cur.rises, sets: cur.sets });
      cur = null;
    }
    // nothing to see for a while: take bigger steps
    if (el < -20) t += 100_000;
  }
  return out;
}
