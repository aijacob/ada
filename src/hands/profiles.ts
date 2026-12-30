/**
 * Browser profiles: "open my work profile", "open Chrome as Athul", "open Chrome profile 2".
 * Chrome, Edge, Brave and their relatives keep the names of their profiles in one small file,
 * "Local State". Only the names in it are read, never history, passwords or cookies.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { alike } from "../voice/names.js";

export interface BrowserProfile {
  /** "Google Chrome" */
  browser: string;
  /** the folder it is kept in: "Default", "Profile 1" */
  dir: string;
  /** the name you gave it */
  name: string;
  /** the account it is signed in to, if any */
  email: string;
  /** the first name on that account */
  person: string;
  /** used last */
  last: boolean;
}
interface Browser { name: string; re: RegExp; data: Partial<Record<NodeJS.Platform, string>>; exe: Partial<Record<NodeJS.Platform, string[]>> }

const LOCAL = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), PF = process.env.ProgramFiles || "C:\\Program Files", PF86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
const SUPPORT = join(homedir(), "Library", "Application Support"), CONF = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
const win = (...p: string[]) => [PF, PF86, LOCAL].map((r) => join(r, ...p));
export const BROWSERS: Browser[] = [
  { name: "Google Chrome", re: /\b(?:google )?chrome\b/, data: { win32: join(LOCAL, "Google", "Chrome", "User Data"), darwin: join(SUPPORT, "Google", "Chrome"), linux: join(CONF, "google-chrome") }, exe: { win32: win("Google", "Chrome", "Application", "chrome.exe"), linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/opt/google/chrome/chrome"] } },
  { name: "Microsoft Edge", re: /\b(?:microsoft )?edge\b/, data: { win32: join(LOCAL, "Microsoft", "Edge", "User Data"), darwin: join(SUPPORT, "Microsoft Edge"), linux: join(CONF, "microsoft-edge") }, exe: { win32: win("Microsoft", "Edge", "Application", "msedge.exe"), linux: ["/usr/bin/microsoft-edge", "/usr/bin/microsoft-edge-stable"] } },
  { name: "Brave Browser", re: /\bbrave(?: browser)?\b/, data: { win32: join(LOCAL, "BraveSoftware", "Brave-Browser", "User Data"), darwin: join(SUPPORT, "BraveSoftware", "Brave-Browser"), linux: join(CONF, "BraveSoftware", "Brave-Browser") }, exe: { win32: win("BraveSoftware", "Brave-Browser", "Application", "brave.exe"), linux: ["/usr/bin/brave-browser", "/usr/bin/brave"] } },
  { name: "Vivaldi", re: /\bvivaldi\b/, data: { win32: join(LOCAL, "Vivaldi", "User Data"), darwin: join(SUPPORT, "Vivaldi"), linux: join(CONF, "vivaldi") }, exe: { win32: win("Vivaldi", "Application", "vivaldi.exe"), linux: ["/usr/bin/vivaldi"] } },
];

/** The profiles in a "Local State" file, in the order the browser shows them. */
export function parseProfiles(browser: string, json: string): BrowserProfile[] {
  let p: any;
  try {
    p = JSON.parse(json)?.profile;
  } catch {
    return [];
  }
  const cache = p?.info_cache;
  if (!cache || typeof cache !== "object") return [];
  const order: string[] = Array.isArray(p.profiles_order) ? p.profiles_order.map(String) : [], at = (d: string) => (order.includes(d) ? order.indexOf(d) : d === "Default" ? 90 : 100 + (Number(/\d+$/.exec(d)?.[0]) || 0));
  return Object.entries(cache as Record<string, any>)
    // the folder goes on a command line: only the names browsers really use
    .filter(([dir]) => /^(?:Default|Profile \d{1,4})$/.test(dir))
    .map(([dir, i]) => ({ browser, dir, name: String(i?.name || i?.shortcut_name || dir), email: String(i?.user_name ?? ""), person: String(i?.gaia_given_name || String(i?.gaia_name ?? "").split(" ")[0] || ""), last: p.last_used === dir }))
    .sort((a, b) => at(a.dir) - at(b.dir));
}

const read = (f: string) => {
  try {
    return readFileSync(f, "utf8");
  } catch {
    return "";
  }
};
export function browserProfiles(platform = process.platform): BrowserProfile[] {
  return BROWSERS.flatMap((b) => (b.data[platform] ? parseProfiles(b.name, read(join(b.data[platform]!, "Local State"))) : []));
}

const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}@. ]+/gu, " ").replace(/\s+/g, " ").trim();
const ORDINAL: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, to: 2, too: 2, for: 4 };

/** Which profile somebody means by these words: its name, the account, a person, or its number in the list (`named`: only a name will do). */
export function whichProfile(said: string, list: BrowserProfile[], named = false): BrowserProfile | null {
  const w = flat(said).replace(/^(?:the|my|our|a)\s+/, "").replace(/\s+(?:profile|account|one|user)$/, "").replace(/^(?:profile|account|user)\s+/, "").replace(/^(?:called|named|for|of)\s+/, "").trim();
  if (!w || !list.length) return null;
  const names = (p: BrowserProfile) => [p.name, p.person, p.email, p.email.split("@")[0], ...(/@(?!gmail|outlook|hotmail|yahoo|icloud|live)/.test(p.email) ? [p.email.split("@")[1].split(".")[0]] : [])].map(flat).filter(Boolean);
  // nobody was asked: a stray word isn't a profile
  if (named) return list.map((p) => ({ p, s: Math.max(0, ...[p.name, p.person].map(flat).filter((x) => x.length > 2).map((x) => alike(w, x))) })).filter((x) => x.s >= 0.84).sort((a, b) => b.s - a.s)[0]?.p ?? null;
  const same = list.filter((p) => names(p).includes(w));
  if (same.length) return same.find((p) => p.last) ?? same[0];
  if (/^(?:last|usual|normal|main|default|regular)$/.test(w)) return list.find((p) => p.dir === "Default") ?? list.find((p) => p.last) ?? list[0];
  const n = /^\d{1,2}$/.test(w) ? Number(w) : ORDINAL[w];
  if (n) return list.find((p) => flat(p.name) === `profile ${n}` || flat(p.name) === `person ${n}` || flat(p.name) === `user ${n}`) ?? list[n - 1] ?? null;
  const inside = list.filter((p) => names(p).some((x) => x.length > 2 && (` ${x} `.includes(` ${w} `) || ` ${w} `.includes(` ${x} `))));
  if (inside.length) return inside.find((p) => p.last) ?? inside[0];
  // by how it sounds: "old bort" for Old Port
  const best = list.map((p) => ({ p, s: Math.max(...names(p).filter((x) => !x.includes("@")).map((x) => alike(w, x)), 0) })).sort((a, b) => b.s - a.s);
  return best[0].s >= 0.72 && best[0].s - (best[1]?.s ?? 0) > 0.05 ? best[0].p : null;
}

/** What is put on the command line to open one. */
export function profileCommand(p: BrowserProfile | { browser: string; dir: "guest" }, url = "", platform = process.platform, there: (f: string) => boolean = existsSync): [string, string[]] | null {
  const b = BROWSERS.find((x) => x.name === p.browser);
  if (!b || (url && !/^https?:\/\/[^\s"'<>`]+$/.test(url))) return null;
  const args = [p.dir === "guest" ? "--guest" : `--profile-directory=${p.dir}`, ...(url ? [url] : [])];
  if (platform === "darwin") return ["open", ["-na", b.name, "--args", ...args]];
  const exe = (b.exe[platform] ?? []).find(there);
  if (exe) return [exe, args];
  // installed somewhere else: Windows knows where, by its short name (only without an address, which "start" could misread)
  const word = { "Google Chrome": "chrome", "Microsoft Edge": "msedge", "Brave Browser": "brave", Vivaldi: "vivaldi" }[b.name];
  return platform === "win32" && word && !url ? ["cmd.exe", ["/d", "/c", "start", "", word, ...args]] : null;
}
export async function openProfile(p: BrowserProfile | { browser: string; dir: "guest" }, url = ""): Promise<void> {
  const c = profileCommand(p, url);
  if (!c) throw new Error(`I couldn't find where ${p.browser} is installed`);
  await new Promise<void>((ok, fail) => {
    // no shell in between: the folder and the address are handed over as they are
    const child = spawn(c[0], c[1], { stdio: "ignore", detached: true, windowsHide: /cmd\.exe$/.test(c[0]), shell: false });
    child.once("error", fail);
    child.once("spawn", () => (child.unref(), ok()));
  });
}

export const shortName = (browser: string) => browser.replace(/^(?:Google|Microsoft) /, "").replace(/ Browser$/, "");
/**
 * Plain "open Chrome", with several profiles: the one chosen for good, else the one used last. Null when
 * the app isn't a browser, or there is only one profile and nothing to choose.
 */
export function usualProfile(app: string, chosen: Record<string, string> = {}, all: BrowserProfile[] = browserProfiles()): BrowserProfile | null {
  const b = BROWSERS.find((x) => x.re.test(app.toLowerCase()));
  const list = b ? all.filter((p) => p.browser === b.name) : [];
  if (!b || list.length < 2) return null;
  return list.find((p) => p.dir === chosen[b.name]) ?? list.find((p) => p.last) ?? list[0];
}

/** Two profiles can share a name in different browsers: then the browser is said too. */
export const called = (p: BrowserProfile, list: BrowserProfile[]) => {
  const twin = list.some((x) => x !== p && flat(x.name) === flat(p.name));
  return twin && p.email ? `${p.name} (${p.email})` : p.name;
};
export function listProfiles(list: BrowserProfile[]): string {
  const by = new Map<string, string[]>();
  for (const p of list) by.set(p.browser, [...(by.get(p.browser) ?? []), called(p, list.filter((x) => x.browser === p.browser))]);
  return [...by].map(([b, n]) => `${b}: ${n.join(", ")}`).join(". ");
}

export interface ProfileAsk { action: "open" | "list"; /** from now on */ always?: boolean; profile?: string; browser?: string; url?: string }
const B = "(?:google chrome|chrome|chrome browser|microsoft edge|edge|brave browser|brave|vivaldi|browser)";
const OPEN = "(?:open(?: up)?|launch|start|run|switch to|change to|go to|use|bring up|show me|get|pull up)";
/** "Open my work profile in Chrome", said any way round. Null when it isn't about a profile. */
export function profileAsk(t: string): ProfileAsk | null {
  const tidy = (s: string) => s.replace(/^(?:the|my|a|our)\s+/, "").replace(/\s+(?:profile|account|user)$/, "").trim();
  const b = (s?: string) => (s && !/^browser$/.test(s) ? { browser: s } : {});
  let m = new RegExp(`^(?:what|which|list|show me|tell me|do i have(?: any)?|how many|read me|name)(?: are| all)?(?: my| the| of my)*\\s*(${B})?(?:'s)? ?profiles(?: (?:do i have|are there|have i got|are set up))?(?: (?:on|in|for|from)(?: (?:my )?(${B}|computer|pc|laptop|this computer))?)?$`).exec(t);
  if (m) return { action: "list", ...b(m[1] ?? m[2]) };
  // "always open chrome with my work profile", "make old port my default chrome profile", "use the work profile from now on"
  m = new RegExp(`^(?:always|by default|from now on,?) (?:open|use|start|launch) (?:my |the )?(?:(${B}) (?:with|as|in|using|on) )?(?:the |my )?(.{1,40}?)(?: profile| account)?(?: (?:in|for|on) (${B}))?$`).exec(t);
  if (m && (m[1] || m[3])) return { action: "open", always: true, profile: tidy(m[2]), ...b(m[1] ?? m[3]) };
  m = new RegExp(`^(?:make|set|use) (?:the |my )?(.{1,40}?)(?: profile| account)? (?:as )?(?:my |the )?(?:default|main|usual|normal|standard) (?:(${B}) )?(?:profile|account)$`).exec(t);
  if (m) return { action: "open", always: true, profile: tidy(m[1]), ...b(m[2]) };
  m = new RegExp(`^(?:set|change) (?:my |the )?(?:default |main )?(?:(${B}) )?(?:default |main )?profile to (?:the |my )?(.{1,40})$`).exec(t);
  if (m) return { action: "open", always: true, profile: tidy(m[2]), ...b(m[1]) };
  // "open chrome profiles", "open my chrome profiles"
  m = new RegExp(`^${OPEN} (?:my |the |a |all my )?(${B})?(?:'s)? ?profiles?$`).exec(t);
  if (m) return { action: "list", ...b(m[1]) };
  // guest and private ones
  m = new RegExp(`^${OPEN} (?:a |the )?(?:(${B}) (?:as|in|with)(?: a| the)? guest(?: (?:profile|mode|window))?|guest (?:profile|window|mode)(?: (?:in|on|of) (${B}))?|(${B}) guest(?: (?:profile|mode|window))?)$`).exec(t);
  if (m) return { action: "open", profile: "guest", ...b(m[1] ?? m[2] ?? m[3]) };
  // "open chrome with the work profile", "open chrome as Athul", "open chrome in my old port account"
  m = new RegExp(`^${OPEN} (?:my |the |up )?(${B})(?: (?:and )?(?:with|as|in|on|using|under|for|and (?:go|switch) to|to))+ (?:the |my |a )?(.{1,50}?)( profile| account| user)?(?: selected)?$`).exec(t);
  if (m && (m[3] || new RegExp(`^${OPEN} (?:my |the |up )?${B} as `).test(t))) return { action: "open", profile: tidy(m[2]), ...b(m[1]) };
  // "open chrome profile 2", "open chrome profile work"
  m = new RegExp(`^${OPEN} (?:my |the )?(${B})?(?:'s)? ?(?:profile|account) (?:number |called |named )?(.{1,40})$`).exec(t);
  if (m && (m[1] || /^(?:\d+|one|two|three|four|five)$/.test(m[2]))) return { action: "open", profile: tidy(m[2]), ...b(m[1]) };
  // "open the work profile in chrome", "open my personal chrome profile", "switch to the old port profile"
  m = new RegExp(`^${OPEN} (?:the |my |our )?(.{1,40}?) (${B}) (?:profile|account)$`).exec(t) ?? null;
  if (m) return { action: "open", profile: tidy(m[1]), ...b(m[2]) };
  m = new RegExp(`^${OPEN} (?:the |my |our )?(.{1,40}?) (?:profile|account)(?: (?:in|on|of|from|using) (?:my |the )?(${B}))$`).exec(t);
  if (m) return { action: "open", profile: tidy(m[1]), ...b(m[2]) };
  m = new RegExp(`^${OPEN} (?:the |my |our )?(.{1,40}?) profile$`).exec(t);
  if (m && !/^(?:your|his|her|their|linked ?in|instagram|facebook|twitter|x|github|tiktok|youtube|whatsapp|company|user|this|that)$/.test(m[1])) return { action: "open", profile: tidy(m[1]) };
  return null;
}
/** The profiles in the browser that was named, or all of them. */
export const inBrowser = (list: BrowserProfile[], browser?: string) => {
  const b = browser && BROWSERS.find((x) => x.re.test(browser.toLowerCase()));
  return b ? list.filter((p) => p.browser === b.name) : list;
};
