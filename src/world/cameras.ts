import { km, located, number, read, readBytes, text } from "./events.js";

/**
 * Public road cameras, as the agencies that run them share them: open data, no key, credited on every picture.
 * From Marsad. A picture's address comes from the agency's own list and is checked against one exact host and shape,
 * so nothing here can be talked into fetching anything else. ADA doesn't look for faces or number plates in them.
 */
export interface Cam { id: string; name: string; region: string; by: string; lat: number; lon: number; url: string }

const HOSTS = new Set([
  "api.tfl.gov.uk", "s3-eu-west-1.amazonaws.com", "api.data.gov.sg", "images.data.gov.sg", "static.data.gov.hk", "tdcctv.data.one.gov.hk", "tie.digitraffic.fi", "weathercam.digitraffic.fi",
  "www.drivebc.ca", "nap.dgt.es", "etraffic.dgt.es", "webcams.nyctmc.org", "data.wsdot.wa.gov", "images.wsdot.wa.gov", "gagnaveita.vegagerdin.is", "www.vegagerdin.is", "trafficnz.info", "cwwp2.dot.ca.gov",
]);
const exact = (v: unknown, host: string, path: RegExp): string => {
  try {
    const u = new URL(String(v));
    return u.protocol === "https:" && u.hostname === host && !u.search && !u.hash && !u.username && !u.port && path.test(u.pathname) ? u.toString() : "";
  } catch {
    return "";
  }
};
const cam = (id: string, name: unknown, region: string, by: string, lat: unknown, lon: unknown, url: string): Cam | null => {
  const n = text(name, 100);
  return url && n && located(lat, lon) ? { id, name: n, region, by, lat: Number(lat), lon: Number(lon), url } : null;
};
const got = (list: (Cam | null)[]) => list.filter((c): c is Cam => !!c);
const arr = (x: unknown): any[] => {
  if (!Array.isArray(x)) throw new Error("the camera list changed shape");
  return x.slice(0, 6000);
};
const tag = (xml: string, t: string) => new RegExp(`<(?:\\w+:)?${t}(?:\\s[^>]*)?>([^<]*)</`).exec(xml)?.[1]?.trim() ?? "";
const title = (s: string) => s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());

interface Network { id: string; where: string; /** west, south, east, north */ box: [number, number, number, number]; keep: number; load: () => Promise<Cam[]> }
const H = 3_600_000;
export const NETWORKS: Network[] = [
  {
    id: "tfl", where: "London", box: [-0.6, 51.2, 0.4, 51.75], keep: 6 * H,
    load: async () => got(arr(JSON.parse(await read("https://api.tfl.gov.uk/Place/Type/JamCam", 8e6, HOSTS, 25_000))).map((c) => {
      const p = Object.fromEntries((c.additionalProperties ?? []).map((a: any) => [a.key, a.value]));
      const id = String(c.id ?? "").replace(/^JamCams_/, "");
      return p.available === "false" || !/^\d{5}\.\d{5}$/.test(id) ? null : cam(`tfl-${id}`, c.commonName, "London", "Transport for London", c.lat, c.lon, exact(p.imageUrl, "s3-eu-west-1.amazonaws.com", /^\/jamcams\.tfl\.gov\.uk\/\d{5}\.\d{5}\.jpg$/));
    })),
  },
  {
    // picture addresses change every minute, so the list is short-lived
    id: "sg", where: "Singapore", box: [103.55, 1.15, 104.1, 1.5], keep: 80_000,
    load: async () => got(arr(JSON.parse(await read("https://api.data.gov.sg/v1/transport/traffic-images", 1e6, HOSTS)).items?.[0]?.cameras).map((c) => (Date.now() - Date.parse(c.timestamp) < 20 * 60_000 ? cam(`sg-${Number(c.camera_id)}`, `Expressway camera ${Number(c.camera_id)}`, "Singapore", "Land Transport Authority, Singapore", c.location?.latitude, c.location?.longitude, exact(c.image, "images.data.gov.sg", /^\/api\/traffic-images\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.jpg$/)) : null))),
  },
  {
    id: "hk", where: "Hong Kong", box: [113.8, 22.1, 114.5, 22.6], keep: 12 * H,
    load: async () => got([...(await read("https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.xml", 4e6, HOSTS)).matchAll(/<image>([\s\S]*?)<\/image>/g)].map((m) => (/^[A-Z0-9]{4,8}$/.test(tag(m[1], "key")) ? cam(`hk-${tag(m[1], "key")}`, tag(m[1], "description").replace(/\s*\[[A-Z0-9]+\]$/, ""), "Hong Kong", "Transport Department, Hong Kong", number(tag(m[1], "latitude")), number(tag(m[1], "longitude")), exact(tag(m[1], "url"), "tdcctv.data.one.gov.hk", /^\/[A-Z0-9]{4,8}\.JPG$/)) : null))),
  },
  {
    id: "nyc", where: "New York", box: [-74.3, 40.45, -73.65, 40.95], keep: 6 * H,
    load: async () => got(arr(JSON.parse(await read("https://webcams.nyctmc.org/api/cameras", 3e6, HOSTS, 25_000))).map((c) => (String(c.isOnline) === "true" && /^[0-9a-f-]{36}$/i.test(String(c.id)) ? cam(`nyc-${String(c.id).toLowerCase()}`, c.name, text(c.area, 30) ? `${text(c.area, 30)}, New York` : "New York", "NYC DOT", c.latitude, c.longitude, exact(c.imageUrl, "webcams.nyctmc.org", /^\/api\/cameras\/[0-9a-f-]{36}\/image$/)) : null))),
  },
  {
    id: "wa", where: "Washington State", box: [-124.9, 45.5, -116.9, 49.05], keep: 6 * H,
    load: async () => got(arr(JSON.parse(await read("https://data.wsdot.wa.gov/mobile/Cameras.json", 4e6, HOSTS, 25_000)).cameras?.items).map((c) => cam(`wa-${Number(c.id)}`, c.title, "Washington State", "WSDOT", c.lat, c.lon, exact(c.url, "images.wsdot.wa.gov", /^\/[\w-]{1,40}(\/[\w.-]{1,60}){0,3}\.jpe?g$/)))),
  },
  {
    id: "bc", where: "British Columbia", box: [-139.1, 48.2, -114, 60.1], keep: 3 * H,
    load: async () => got(arr(JSON.parse(await read("https://www.drivebc.ca/api/webcams/", 6e6, HOSTS, 30_000))).map((c) => (c.is_on && c.should_appear !== false && !c.marked_stale && !c.marked_delayed ? cam(`bc-${Number(c.id)}`, c.name, "British Columbia", "DriveBC", c.location?.coordinates?.[1], c.location?.coordinates?.[0], exact(`https://www.drivebc.ca/images/${Number(c.id)}.jpg`, "www.drivebc.ca", /^\/images\/\d{1,6}\.jpg$/)) : null))),
  },
  {
    id: "es", where: "Spain", box: [-9.4, 35.9, 4.4, 43.9], keep: 12 * H,
    load: async () => got([...(await read("https://nap.dgt.es/datex2/v3/dgt/DevicePublication/camaras_datex2_v37.xml", 8e6, HOSTS, 40_000)).matchAll(/<(?:\w+:)?device\s[^>]*id="(\d{1,7})"[^>]*>([\s\S]*?)<\/(?:\w+:)?device>/g)].map(([, id, d]) => {
      if (tag(d, "typeOfDevice") !== "camera") return null;
      const [road, at, to, prov] = ["roadName", "kilometerPoint", "roadDestination", "province"].map((t) => tag(d, t));
      return road ? cam(`es-${id}`, [road, at ? `km ${at}` : "", to ? `towards ${title(to)}` : ""].filter(Boolean).join(", "), prov ? `${title(prov)}, Spain` : "Spain", "DGT (Dirección General de Tráfico)", number(tag(d, "latitude")), number(tag(d, "longitude")), exact(tag(d, "deviceUrl"), "etraffic.dgt.es", /^\/camarasEtraffic\/\d{1,7}\.jpg$/)) : null;
    })),
  },
  {
    id: "fi", where: "Finland", box: [19, 59.7, 31.6, 70.1], keep: 6 * H,
    load: async () => got(arr(JSON.parse(await read("https://tie.digitraffic.fi/api/weathercam/v1/stations", 4e6, HOSTS, 25_000)).features).map((f) => {
      const p = f.properties ?? {};
      if (p.collectionStatus !== "GATHERING" || /^test/i.test(String(p.name))) return null;
      const pre = (p.presets ?? []).filter((x: any) => x.inCollection && /^C\d{7}$/.test(x.id));
      const pick = pre.find((x: any) => !x.id.endsWith("9")) ?? pre[0];
      return pick ? cam(`fi-${pick.id}`, String(p.name).replace(/^(?:vt|kt|st|yt|mt)[ _]?(\d+)[ _]+/i, "Road $1, ").replace(/_/g, " "), "Finland", "Fintraffic", f.geometry?.coordinates?.[1], f.geometry?.coordinates?.[0], exact(`https://weathercam.digitraffic.fi/${pick.id}.jpg`, "weathercam.digitraffic.fi", /^\/C\d{7}\.jpg$/)) : null;
    })),
  },
  {
    id: "is", where: "Iceland", box: [-24.6, 63.2, -13.4, 66.6], keep: 12 * H,
    load: async () => got(arr(JSON.parse(await read("https://gagnaveita.vegagerdin.is/api/vefmyndavelar2014_1", 2e6, HOSTS, 25_000))).map((c) => {
      const url = exact(c.Slod, "www.vegagerdin.is", /^\/vgdata\/vefmyndavelar\/[a-z0-9_-]{1,60}\.jpg$/);
      return url ? cam(`is-${url.slice(url.lastIndexOf("/") + 1, -4)}`, c.Skyring || c.Myndavel, "Iceland", "Vegagerðin", c.Breidd, c.Lengd, url) : null;
    })),
  },
  {
    id: "nz", where: "New Zealand", box: [166, -47.5, 179, -34], keep: 12 * H,
    load: async () => got([...(await read("https://trafficnz.info/service/traffic/rest/4/cameras/all", 4e6, HOSTS, 25_000)).matchAll(/<camera>([\s\S]*?)<\/camera>/g)].map(([, c]) => {
      const id = tag(c, "id");
      return tag(c, "offline") === "true" || tag(c, "underMaintenance") === "true" || !/^\d{1,6}$/.test(id) ? null : cam(`nz-${id}`, tag(c, "name"), "New Zealand", "NZ Transport Agency Waka Kotahi", number(tag(c, "latitude")), number(tag(c, "longitude")), exact(`https://trafficnz.info${tag(c, "imageUrl")}`, "trafficnz.info", /^\/camera\/\d{1,6}\.jpg$/));
    })),
  },
  ...([["la", "Los Angeles", 7, [-119.5, 33.3, -117.6, 35]], ["sf", "the San Francisco Bay Area", 4, [-123.6, 36.8, -121.2, 38.9]], ["sd", "San Diego", 11, [-117.7, 32.5, -114.4, 33.5]]] as [string, string, number, [number, number, number, number]][]).map(([id, where, d, box]): Network => ({
    id, where, box, keep: 12 * H,
    load: async () => got(arr(JSON.parse(await read(`https://cwwp2.dot.ca.gov/data/d${d}/cctv/cctvStatusD${String(d).padStart(2, "0")}.json`, 8e6, HOSTS, 25_000)).data).map(({ cctv: c }) => (c?.inService === "true" && /^\d{1,5}$/.test(String(c.index)) ? cam(`${id}-${c.index}`, c.location?.locationName, text(c.location?.nearbyPlace, 40) ? `${text(c.location.nearbyPlace, 40)}, California` : "California", "Caltrans", number(c.location?.latitude), number(c.location?.longitude), exact(c.imageData?.static?.currentImageURL, "cwwp2.dot.ca.gov", /^\/data\/d\d{1,2}\/cctv\/image\/[\w-]{1,80}\/[\w-]{1,80}\.jpg$/)) : null))),
  })),
];
export const CAMERA_PLACES = NETWORKS.map((n) => n.where);

const lists = new Map<string, { at: number; cams: Cam[] }>();
const known = new Map<string, Cam>();
async function network(n: Network): Promise<Cam[]> {
  const had = lists.get(n.id);
  if (had && Date.now() - had.at < n.keep) return had.cams;
  const cams = await n.load();
  for (const c of cams) known.set(c.id, c);
  lists.set(n.id, { at: Date.now(), cams });
  return cams;
}

/** The cameras nearest a place, or the ones whose name has the words asked for ("Piccadilly") first. */
export async function camerasNear(lat: number, lon: number, words = "", max = 12): Promise<Cam[]> {
  const nets = NETWORKS.filter(({ box: [w, s, e, n] }) => lon >= w && lon <= e && lat >= s && lat <= n);
  if (!nets.length) return [];
  const all = (await Promise.allSettled(nets.map(network))).flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  const want = words.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  const hits = want.length ? all.filter((c) => want.every((w) => c.name.toLowerCase().includes(w))) : [];
  const near = [...all].map((c) => ({ c, d: km(lat, lon, c.lat, c.lon) })).filter((x) => x.d < 120).sort((a, b) => a.d - b.d).map((x) => x.c);
  return [...new Map([...hits, ...near].map((c) => [c.id, c])).values()].slice(0, max);
}

/** One picture, as it is now. Only for cameras from the lists above, and only if it really is a picture. */
export async function cameraPicture(id: string): Promise<{ bytes: Uint8Array; modified: number }> {
  let c = known.get(id);
  // Singapore's addresses are only good for a minute or two
  if (id.startsWith("sg-") || !c) {
    const n = NETWORKS.find((x) => id.startsWith(`${x.id}-`));
    if (n) await network(n).catch(() => []);
    c = known.get(id);
  }
  if (!c) throw new Error("I don't know that camera");
  const r = await readBytes(c.url, 3_000_000, HOSTS, 15_000);
  if (r.bytes[0] !== 0xff || r.bytes[1] !== 0xd8) throw new Error("that camera isn't sending a picture");
  return r;
}
