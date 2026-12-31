import { digits } from "./numbers.js";

/**
 * Questions with one right answer: the time, here or in another city, dates, sums, percentages and units. Worked out,
 * never guessed: a small model asked for 3 pm in Dubai as London time was an hour wrong. Null for anything else. Pure.
 */

/** Cities people ask about, by their time zone. The zone's own city ("Europe/Paris") needs no entry. */
const CITIES: Record<string, string> = {
  "abu dhabi": "Asia/Dubai", sharjah: "Asia/Dubai", uae: "Asia/Dubai", "the uae": "Asia/Dubai", emirates: "Asia/Dubai", oman: "Asia/Muscat", saudi: "Asia/Riyadh", "saudi arabia": "Asia/Riyadh", jeddah: "Asia/Riyadh", mecca: "Asia/Riyadh", doha: "Asia/Qatar", "kuwait city": "Asia/Kuwait", manama: "Asia/Bahrain",
  india: "Asia/Kolkata", ist: "Asia/Kolkata", delhi: "Asia/Kolkata", "new delhi": "Asia/Kolkata", mumbai: "Asia/Kolkata", bombay: "Asia/Kolkata", bangalore: "Asia/Kolkata", bengaluru: "Asia/Kolkata", chennai: "Asia/Kolkata", hyderabad: "Asia/Kolkata", pune: "Asia/Kolkata", kochi: "Asia/Kolkata", cochin: "Asia/Kolkata", kerala: "Asia/Kolkata", trivandrum: "Asia/Kolkata", thiruvananthapuram: "Asia/Kolkata", calicut: "Asia/Kolkata", kozhikode: "Asia/Kolkata", goa: "Asia/Kolkata", ahmedabad: "Asia/Kolkata", jaipur: "Asia/Kolkata", kolkata: "Asia/Kolkata",
  pakistan: "Asia/Karachi", lahore: "Asia/Karachi", islamabad: "Asia/Karachi", bangladesh: "Asia/Dhaka", "sri lanka": "Asia/Colombo", nepal: "Asia/Kathmandu", kathmandu: "Asia/Kathmandu",
  uk: "Europe/London", "the uk": "Europe/London", england: "Europe/London", britain: "Europe/London", scotland: "Europe/London", edinburgh: "Europe/London", manchester: "Europe/London", birmingham: "Europe/London", glasgow: "Europe/London", gmt: "Etc/GMT", utc: "Etc/UTC", ireland: "Europe/Dublin",
  germany: "Europe/Berlin", munich: "Europe/Berlin", frankfurt: "Europe/Berlin", hamburg: "Europe/Berlin", cologne: "Europe/Berlin", france: "Europe/Paris", spain: "Europe/Madrid", barcelona: "Europe/Madrid", italy: "Europe/Rome", milan: "Europe/Rome", netherlands: "Europe/Amsterdam", switzerland: "Europe/Zurich", geneva: "Europe/Zurich", portugal: "Europe/Lisbon", greece: "Europe/Athens", sweden: "Europe/Stockholm", norway: "Europe/Oslo", denmark: "Europe/Copenhagen", finland: "Europe/Helsinki", poland: "Europe/Warsaw", austria: "Europe/Vienna", belgium: "Europe/Brussels", turkey: "Europe/Istanbul", ukraine: "Europe/Kyiv", kiev: "Europe/Kyiv", kyiv: "Europe/Kyiv",
  nyc: "America/New_York", "new york city": "America/New_York", boston: "America/New_York", washington: "America/New_York", "washington dc": "America/New_York", miami: "America/New_York", atlanta: "America/New_York", philadelphia: "America/New_York", florida: "America/New_York", eastern: "America/New_York", est: "America/New_York", "eastern time": "America/New_York",
  la: "America/Los_Angeles", california: "America/Los_Angeles", "san francisco": "America/Los_Angeles", "san diego": "America/Los_Angeles", seattle: "America/Los_Angeles", "silicon valley": "America/Los_Angeles", "las vegas": "America/Los_Angeles", portland: "America/Los_Angeles", pacific: "America/Los_Angeles", pst: "America/Los_Angeles", "pacific time": "America/Los_Angeles",
  texas: "America/Chicago", houston: "America/Chicago", dallas: "America/Chicago", austin: "America/Chicago", "central time": "America/Chicago", "mountain time": "America/Denver", hawaii: "Pacific/Honolulu", montreal: "America/Toronto", ottawa: "America/Toronto", calgary: "America/Edmonton",
  brazil: "America/Sao_Paulo", "sao paulo": "America/Sao_Paulo", rio: "America/Sao_Paulo", "rio de janeiro": "America/Sao_Paulo", argentina: "America/Argentina/Buenos_Aires", "buenos aires": "America/Argentina/Buenos_Aires", "mexico city": "America/Mexico_City",
  china: "Asia/Shanghai", beijing: "Asia/Shanghai", shenzhen: "Asia/Shanghai", japan: "Asia/Tokyo", osaka: "Asia/Tokyo", kyoto: "Asia/Tokyo", korea: "Asia/Seoul", "south korea": "Asia/Seoul", thailand: "Asia/Bangkok", phuket: "Asia/Bangkok", bali: "Asia/Makassar", indonesia: "Asia/Jakarta", malaysia: "Asia/Kuala_Lumpur", philippines: "Asia/Manila", "the philippines": "Asia/Manila", vietnam: "Asia/Ho_Chi_Minh", hanoi: "Asia/Ho_Chi_Minh", saigon: "Asia/Ho_Chi_Minh", taiwan: "Asia/Taipei", israel: "Asia/Jerusalem", "tel aviv": "Asia/Jerusalem", iran: "Asia/Tehran", lebanon: "Asia/Beirut", jordan: "Asia/Amman",
  egypt: "Africa/Cairo", nigeria: "Africa/Lagos", kenya: "Africa/Nairobi", "south africa": "Africa/Johannesburg", "cape town": "Africa/Johannesburg", ghana: "Africa/Accra", ethiopia: "Africa/Addis_Ababa", morocco: "Africa/Casablanca",
  melbourne: "Australia/Melbourne", sydney: "Australia/Sydney", canberra: "Australia/Sydney", "new zealand": "Pacific/Auckland", wellington: "Pacific/Auckland",
};
let zones: Map<string, string> | null = null;
export function zoneOf(place: string): string | null {
  const p = place.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f.]/g, "").replace(/\s+time$/, "").replace(/\s+/g, " ").trim();
  if (CITIES[p]) return CITIES[p];
  zones ??= new Map((Intl as any).supportedValuesOf("timeZone").map((z: string) => [z.split("/").pop()!.replace(/_/g, " ").toLowerCase(), z]));
  return zones.get(p) ?? null;
}
const nice = (place: string) => (/^(?:uae|the uae|uk|the uk|nyc|la|utc|gmt|est|pst|ist)$/i.test(place) ? place.replace(/uae|uk|nyc|la|utc|gmt|est|pst|ist/i, (m) => m.toUpperCase()) : place.replace(/\b(?!(?:of|de|the)\b)[a-z]/g, (c) => c.toUpperCase()));

const parts = (d: Date, tz?: string) => Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(d).map((p) => [p.type, Number(p.value)])) as Record<string, number>;
/** 5:42 pm, or 5 pm on the hour. */
function clockOf(d: Date, tz?: string): string {
  const { hour, minute } = parts(d, tz);
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, "0")}` : ""} ${hour < 12 ? "am" : "pm"}`;
}
const dayNumber = (d: Date, tz?: string) => {
  const p = parts(d, tz);
  return Date.UTC(p.year, p.month - 1, p.day) / 86_400_000;
};
/** The moment a wall clock in `tz` shows this time, on the day it is there now. */
function moment(now: Date, tz: string | undefined, h: number, m: number): Date {
  const p = parts(now, tz);
  let t = Date.UTC(p.year, p.month - 1, p.day, h, m);
  for (let i = 0; i < 3; i++) {
    const q = parts(new Date(t), tz);
    t -= Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute) - Date.UTC(p.year, p.month - 1, p.day, h, m);
  }
  return new Date(t);
}
const dayWord = (n: number) => (n === 0 ? "" : n === 1 ? " the next day" : n === -1 ? " the day before" : "");

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const th = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const longDate = (d: Date) => `${d.toLocaleDateString("en-GB", { weekday: "long" })} the ${th(d.getDate())} of ${MONTHS[d.getMonth()].replace(/^./, (c) => c.toUpperCase())}`;

/** Easter Sunday, for the days that hang on it. */
function easter(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}
const DAYS: [RegExp, (y: number) => Date, string][] = [
  [/^christmas(?: day)?$/, (y) => new Date(y, 11, 25), "Christmas Day"],
  [/^christmas eve$/, (y) => new Date(y, 11, 24), "Christmas Eve"],
  [/^(?:new year'?s?(?: day)?|the new year)$/, (y) => new Date(y, 0, 1), "New Year's Day"],
  [/^new year'?s eve$/, (y) => new Date(y, 11, 31), "New Year's Eve"],
  [/^valentine'?s?(?: day)?$/, (y) => new Date(y, 1, 14), "Valentine's Day"],
  [/^halloween$/, (y) => new Date(y, 9, 31), "Halloween"],
  [/^easter(?: sunday)?$/, easter, "Easter Sunday"],
  [/^good friday$/, (y) => new Date(easter(y).getTime() - 2 * 86_400_000), "Good Friday"],
  [/^(?:uae )?national day$/, (y) => new Date(y, 11, 2), "UAE National Day"],
];
const WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "christmas", "the 14th of february", "march 3rd 2027", "friday": the next one, unless a year is said. */
export function dateOf(s: string, now: Date): { date: Date; name?: string } | null {
  const t = s.toLowerCase().replace(/[,.?!]/g, "").replace(/^(?:the|next|this)\s+/, "").replace(/\s+/g, " ").trim();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const [re, make, name] of DAYS)
    if (re.test(t)) {
      const d = make(now.getFullYear());
      return { date: d < today ? make(now.getFullYear() + 1) : d, name };
    }
  const w = WEEK.indexOf(t);
  if (w >= 0) return { date: new Date(today.getFullYear(), today.getMonth(), today.getDate() + ((w - today.getDay() + 7) % 7 || 7)) };
  if (t === "tomorrow") return { date: new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1) };
  const mon = `(${MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|")}|sept)`;
  const m = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${mon}(?: (\\d{4}))?$`).exec(t) ?? null;
  const n = m ? null : new RegExp(`^${mon} (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?$`).exec(t);
  const [day, month, year] = m ? [m[1], m[2], m[3]] : n ? [n[2], n[1], n[3]] : [];
  if (!day || !month) return null;
  const mi = MONTHS.findIndex((x) => x.startsWith(month.slice(0, 3)));
  const y = Number(year) || now.getFullYear();
  let d = new Date(y, mi, Number(day));
  if (d.getMonth() !== mi) return null;
  if (!year && d < today) d = new Date(y + 1, mi, Number(day));
  return { date: d };
}

/** unit → [kind, how many of the kind's base unit] */
const UNITS: [RegExp, string, number, string][] = [
  [/^(?:mm|millimet(?:er|re)s?)$/, "length", 0.001, "millimetres"],
  [/^(?:cm|cms|centimet(?:er|re)s?)$/, "length", 0.01, "centimetres"],
  [/^(?:m|met(?:er|re)s?)$/, "length", 1, "metres"],
  [/^(?:km|kms|kilomet(?:er|re)s?|k)$/, "length", 1000, "kilometres"],
  [/^(?:in|inch|inches)$/, "length", 0.0254, "inches"],
  [/^(?:ft|foot|feet)$/, "length", 0.3048, "feet"],
  [/^(?:yd|yards?)$/, "length", 0.9144, "yards"],
  [/^(?:mi|miles?)$/, "length", 1609.344, "miles"],
  [/^(?:mg|milligrams?)$/, "weight", 0.000001, "milligrams"],
  [/^(?:g|grams?|grammes?)$/, "weight", 0.001, "grams"],
  [/^(?:kg|kgs|kilos?|kilograms?)$/, "weight", 1, "kilograms"],
  [/^(?:oz|ounces?)$/, "weight", 0.028349523125, "ounces"],
  [/^(?:lb|lbs|pounds?)$/, "weight", 0.45359237, "pounds"],
  [/^(?:stones?|st)$/, "weight", 6.35029318, "stone"],
  [/^(?:tonnes?|tons?)$/, "weight", 1000, "tonnes"],
  [/^(?:ml|millilit(?:er|re)s?)$/, "volume", 0.001, "millilitres"],
  [/^(?:l|lit(?:er|re)s?)$/, "volume", 1, "litres"],
  [/^(?:cups?)$/, "volume", 0.2365882365, "US cups"],
  [/^(?:tbsp|tablespoons?)$/, "volume", 0.01478676478, "tablespoons"],
  [/^(?:tsp|teaspoons?)$/, "volume", 0.00492892159, "teaspoons"],
  [/^(?:pints?)$/, "volume", 0.56826125, "UK pints"],
  [/^(?:gallons?)$/, "volume", 3.785411784, "US gallons"],
  [/^(?:c|celsius|centigrade|degrees celsius)$/, "temp", 0, "degrees Celsius"],
  [/^(?:f|fahrenheit|degrees fahrenheit)$/, "temp", 0, "degrees Fahrenheit"],
  [/^(?:kmh|km\/h|kph|kilomet(?:er|re)s (?:per|an) hour)$/, "speed", 1, "kilometres an hour"],
  [/^(?:mph|miles (?:per|an) hour)$/, "speed", 1.609344, "miles an hour"],
  [/^(?:kb|kilobytes?)$/, "data", 1e3, "kilobytes"],
  [/^(?:mb|megabytes?|megs)$/, "data", 1e6, "megabytes"],
  [/^(?:gb|gigabytes?|gigs?)$/, "data", 1e9, "gigabytes"],
  [/^(?:tb|terabytes?)$/, "data", 1e12, "terabytes"],
  [/^(?:sq m|square met(?:er|re)s?|sqm)$/, "area", 1, "square metres"],
  [/^(?:sq ft|square (?:foot|feet)|sqft)$/, "area", 0.09290304, "square feet"],
  [/^(?:acres?)$/, "area", 4046.8564224, "acres"],
  [/^(?:hectares?)$/, "area", 10000, "hectares"],
  [/^(?:seconds?|secs?)$/, "time", 1, "seconds"],
  [/^(?:minutes?|mins?)$/, "time", 60, "minutes"],
  [/^(?:hours?|hrs?)$/, "time", 3600, "hours"],
  [/^(?:days?)$/, "time", 86400, "days"],
  [/^(?:weeks?)$/, "time", 604800, "weeks"],
];
const unit = (s: string) => UNITS.find(([re]) => re.test(s.trim())) ?? null;
/** A figure to say: enough digits to be useful, none to spare. */
export function figure(n: number): string {
  const a = Math.abs(n);
  const r = a >= 1000 ? Math.round(n) : a >= 100 ? Math.round(n * 10) / 10 : a >= 1 ? Math.round(n * 100) / 100 : Number(n.toPrecision(3));
  return r.toLocaleString("en-GB", { maximumFractionDigits: 6 });
}
const exact = (n: number) => (Number.isInteger(n) ? n : Number(n.toPrecision(12))).toLocaleString("en-GB", { maximumFractionDigits: 6 });
const one = (name: string, n: number) => (figure(n) === "1" ? name.replace(/^feet$/, "foot").replace(/^inches$/, "inch").replace(/(US cup|UK pint|US gallon|[a-z]+?)s$/, "$1") : name);

function convert(n: number, from: string, to: string): string | null {
  const [a, b] = [unit(from), unit(to)];
  if (!a || !b || a[1] !== b[1] || a === b) return null;
  if (a[1] === "temp") {
    const r = a[3].endsWith("Celsius") ? (n * 9) / 5 + 32 : ((n - 32) * 5) / 9;
    return `${figure(n)} ${a[3]} is ${figure(Math.round(r * 10) / 10)} ${b[3]}.`;
  }
  const r = (n * a[2]) / b[2];
  // height in feet reads better with inches
  if (b[3] === "feet" && (a[3] === "centimetres" || a[3] === "metres") && r < 9) {
    const inches = Math.round(r * 12);
    return `${figure(n)} ${one(a[3], n)} is ${Math.floor(inches / 12)} feet ${inches % 12}${inches % 12 === 1 ? " inch" : " inches"}, or ${figure(r)} feet.`;
  }
  return `${figure(n)} ${one(a[3], n)} is ${figure(r)} ${one(b[3], r)}.`;
}

/** Plain arithmetic, no eval: numbers, + - * / ^ and brackets. */
export function calculate(s: string): number | null {
  const tok = s.match(/\d+(?:\.\d+)?|[-+*/^()]/g);
  if (!tok || tok.join("") !== s.replace(/\s+/g, "") || tok.length > 60) return null;
  let i = 0;
  const atom = (): number => {
    const t = tok[i++];
    if (t === "(") {
      const v = sum();
      if (tok[i++] !== ")") throw 0;
      return v;
    }
    if (t === "-") return -atom();
    if (t === undefined || !/^\d/.test(t)) throw 0;
    return Number(t);
  };
  const power = (): number => {
    const b = atom();
    return tok[i] === "^" ? (i++, b ** power()) : b;
  };
  const product = (): number => {
    let v = power();
    while (tok[i] === "*" || tok[i] === "/") v = tok[i++] === "*" ? v * power() : v / power();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (tok[i] === "+" || tok[i] === "-") v = tok[i++] === "+" ? v + product() : v - product();
    return v;
  };
  try {
    const v = sum();
    return i === tok.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

const TIME = "(\\d{1,2})(?:(?::| )(\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?|o'?clock)?";
function hourOf(h: string, m: string | undefined, ap: string | undefined): [number, number] | null {
  let hh = Number(h);
  const mm = Number(m ?? 0);
  if (hh > 23 || mm > 59) return null;
  if (/^p/i.test(ap ?? "") && hh < 12) hh += 12;
  if (/^a/i.test(ap ?? "") && hh === 12) hh = 0;
  return [hh, mm];
}

export function factAsk(text: string, now = new Date(), random: () => number = Math.random): string | null {
  let t = digits(text.toLowerCase().replace(/[’]/g, "'"))
    .replace(/^\s*(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?/, "")
    .replace(/^(?:(?:please|can you|could you|would you|will you|do you know|quick question|quickly|so|hey|and)[,\s]+)*(?:tell me |calculate |work out |give me |figure out )?/, "")
    .replace(/[?!\s]+$/, "")
    .replace(/\.$/, "")
    .replace(/\s+(?:please|for me|now|right now|at the moment|again|thanks|thank you)$/g, "")
    .replace(/\s+(?:please|right now|now)$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!t || t.length > 140) return null;

  // ---- the time and the date
  if (/^(?:what(?:'s| is) the time|what time is it|what time do you have|the time|time|do you have the time|have you got the time)(?: here)?$/.test(t)) return `It's ${clockOf(now)}.`;
  if (/^(?:what(?:'s| is) (?:the |today's )?date(?: today)?|what(?:'s| is) the date (?:today|now)|what day is (?:it|today)(?: today)?|what day (?:of the week )?is it|what(?:'s| is) today|today's date|the date|what date is it(?: today)?)$/.test(t)) return `It's ${longDate(now)}, ${now.getFullYear()}.`;
  if (/^what (?:year|month) is (?:it|this)$/.test(t)) return /year/.test(t) ? `It's ${now.getFullYear()}.` : `It's ${MONTHS[now.getMonth()].replace(/^./, (c) => c.toUpperCase())}.`;
  let m = /^(?:what(?:'s| is) the time|what time is it|the time|time|current time|what(?:'s| is) the (?:current|local) time)(?: right now| now| currently)? (?:in|at) (.{2,40})$/.exec(t);
  if (m) {
    const tz = zoneOf(m[1]);
    if (!tz) return null;
    const off = dayNumber(now, tz) - dayNumber(now);
    return `It's ${clockOf(now, tz)}${off === 1 ? " tomorrow" : off === -1 ? " yesterday" : ""} in ${nice(m[1])}.`;
  }
  // "what's 3 pm dubai time in london", "if it's 9 am in new york what time is it here", "when it's 5 pm here what time is it in tokyo"
  const here = (s: string | undefined) => !s || /^(?:here|my time|our time|local time|at home)$/.test(s.trim());
  m = new RegExp(`^(?:what(?:'s| is|'re)|convert|when is) ${TIME}(?: (?:in |at )?(.{2,30}?)(?: time)?)? (?:in|to) (.{2,30}?)(?: time)?$`).exec(t);
  let ask = m ? { h: m[1], m: m[2], ap: m[3], from: m[4], to: m[5] } : null;
  if (!ask) {
    m = new RegExp(`^(?:if|when) it(?:'s| is) ${TIME}(?: (?:in |at )?(.{2,30}?))?,? what(?:'s| is)?(?: the)? time(?: is it| will it be| would it be)?(?: in)?(?: (.{2,30}))?$`).exec(t);
    if (m) ask = { h: m[1], m: m[2], ap: m[3], from: m[4], to: m[5] };
  }
  if (!ask) {
    m = new RegExp(`^what time is(?: it)? ${TIME}(?: (?:in |at )?(.{2,30}?)(?: time)?)? (?:in|to) (.{2,30})$`).exec(t);
    if (m) ask = { h: m[1], m: m[2], ap: m[3], from: m[4], to: m[5] };
  }
  if (!ask) {
    // the other way round: "what time will it be in london when it's 9 pm here"
    m = new RegExp(`^what(?:'s| is)?(?: the)? time(?: is it| will it be| would it be)?(?: in)? (.{2,30}?) (?:when|if) it(?:'s| is) ${TIME}(?: (?:in |at )?(.{2,30}))?$`).exec(t);
    if (m) ask = { h: m[2], m: m[3], ap: m[4], from: m[5], to: m[1] };
  }
  if (!ask) {
    // "I have a call in Berlin at 3 pm their time, what time is that for me"
    m = new RegExp(`\\b(?:in|from|with) ([\\p{L} ]{3,24}?),? (?:at |is at |starts at )${TIME} (?:their|local|there)(?: time)?\\b.*\\bwhat(?:'s| is)?(?: the)? time (?:is |will |would )?(?:that|it)(?: be)?(?: for (?:me|us)| here| my time| in my time)?$`, "u").exec(t);
    if (m) ask = { h: m[2], m: m[3], ap: m[4], from: m[1], to: "here" };
  }
  if (ask && (ask.ap || ask.m || (ask.from && (here(ask.from) || zoneOf(ask.from))))) {
    const a = here(ask.from) ? undefined : zoneOf(ask.from!);
    const b = here(ask.to) ? undefined : zoneOf(ask.to!);
    const at = hourOf(ask.h, ask.m, ask.ap);
    if (a !== null && b !== null && at) {
      const when = moment(now, a, at[0], at[1]);
      const off = dayNumber(when, b) - dayNumber(when, a);
      return `${clockOf(when, a)}${a ? ` in ${nice(ask.from!.trim())}` : " here"} is ${clockOf(when, b)}${dayWord(off)}${b ? ` in ${nice(ask.to!.trim())}` : " here"}.`;
    }
  }
  m = /^(?:what(?:'s| is) the )?time difference (?:between|from) (.{2,30}?) (?:and|to) (.{2,30})$/.exec(t) ?? /^how (?:far|many hours) (?:ahead|behind) is (.{2,30}?)(?: (?:of|from|to) (.{2,30}))?$/.exec(t);
  if (m) {
    const [x, y] = [here(m[1]) ? undefined : zoneOf(m[1]), here(m[2]) ? undefined : zoneOf(m[2])];
    if (x !== null && y !== null) {
      const wall = (z?: string) => {
        const p = parts(now, z);
        return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 3_600_000;
      };
      const d = wall(x) - wall(y);
      const [p, q] = [here(m[1]) ? "here" : nice(m[1]), here(m[2]) ? "here" : nice(m[2])];
      return d === 0 ? "They're on the same time right now." : `${p === "here" ? "It's" : `${p} is`} ${figure(Math.abs(d))} ${Math.abs(d) === 1 ? "hour" : "hours"} ${d > 0 ? "ahead of" : "behind"} ${q} right now.`;
    }
  }
  m = /^(?:how (?:many (days|weeks)|long) (?:is it |are there |are left |left |do we have )?(?:until|till|til|to|before)|days (?:until|till|to)|when is|when's|what (?:day|date) is) (.{3,40})$/.exec(t);
  if (m) {
    const d = dateOf(m[2], now);
    if (d) {
      const days = Math.round((Date.UTC(d.date.getFullYear(), d.date.getMonth(), d.date.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
      const on = `${longDate(d.date)}${d.date.getFullYear() !== now.getFullYear() ? `, ${d.date.getFullYear()}` : ""}`;
      const left = days === 0 ? "that's today" : days === 1 ? "one day to go" : `${days.toLocaleString("en-GB")} days to go`;
      if (/^(?:when|what)/.test(t)) return d.name ? `${d.name} is on ${on}: ${left}.` : `It's ${on}: ${left}.`;
      if (m[1] === "weeks") return `${figure(Math.round((days / 7) * 10) / 10)} weeks until ${d.name ?? on}.`;
      return days === 0 ? `${d.name ?? "It"} is today!`.replace("It is", "That's") : `${days.toLocaleString("en-GB")} ${days === 1 ? "day" : "days"} until ${d.name ? `${d.name}, ${on}` : on}.`;
    }
  }

  // ---- chance
  if (/^(?:flip|toss) a coin$|^heads or tails$/.test(t)) return random() < 0.5 ? "Heads." : "Tails.";
  m = /^(?:roll|throw) (?:a |the |some )?(?:(2|3|4|5) )?(?:dice|die)$/.exec(t);
  if (m) {
    const n = Number(m[1] ?? 1);
    const r = Array.from({ length: n }, () => 1 + Math.floor(random() * 6));
    return n === 1 ? `${r[0]}.` : `${r.join(" and ")}: ${r.reduce((a, b) => a + b, 0)} together.`;
  }
  m = /^(?:pick|choose|think of|a)(?: me)?(?: a)?(?: random)? number (?:between|from) (\d{1,9}) (?:and|to) (\d{1,9})$|^random number (?:between|from) (\d{1,9}) (?:and|to) (\d{1,9})$/.exec(t);
  if (m) {
    const [a, b] = [Number(m[1] ?? m[3]), Number(m[2] ?? m[4])].sort((x, y) => x - y);
    return `${(a + Math.floor(random() * (b - a + 1))).toLocaleString("en-GB")}.`;
  }

  // ---- units
  const N = "(-?\\d+(?:\\.\\d+)?|a|an|half a|half an)";
  const num = (s: string) => (/^half/.test(s) ? 0.5 : /^a/.test(s) ? 1 : Number(s));
  const U = "((?:square |sq |degrees )?[a-z/]+(?: (?:per|an) hour)?)";
  const u = t.replace(/°\s*/g, " ").replace(/\bdegrees? (c|f|celsius|fahrenheit)\b/g, "$1").replace(/(\d)(kg|km|cm|mm|lbs?|oz|ml|mph|kmh|kph|gb|mb|tb|kb|ft|g|m|l|c|f)\b/g, "$1 $2");
  m = new RegExp(`^(?:what(?:'s| is)|how (?:much|long|far|heavy|tall|hot|cold) is|convert|change)? ?${N} ${U} (?:in|to|into|as) ${U}$`).exec(u);
  if (m) {
    const r = convert(num(m[1]), m[2], m[3]);
    if (r) return r;
  }
  m = new RegExp(`^how many ${U} (?:is|are|in|are in|are there in|make|make up|equals?|is in) ${N} ${U}$`).exec(u);
  if (m) {
    const r = convert(num(m[2]), m[3], m[1]);
    if (r) return r;
  }

  // ---- sums
  const q = t.replace(/^(?:what(?:'s| is| are)|how much is|how much are|how much would)\s+/, "").replace(/\s*=\s*$/, "").replace(/\s+equals?$/, "").replace(/(\d)\s*%/g, "$1 percent").replace(/per ?cent/g, "percent");
  m = /^(?:a )?(\d+(?:\.\d+)?) percent of (\d+(?:\.\d+)?)$/.exec(q);
  if (m) return `${exact((Number(m[1]) * Number(m[2])) / 100)}.`;
  m = /^(\d+(?:\.\d+)?) (plus|minus|with|less|and|add|\+|-|increased by|reduced by) (?:a )?(\d+(?:\.\d+)?) percent(?: (?:off|discount|tip|vat|tax))?$/.exec(q);
  if (m) {
    const up = /plus|with|and|add|\+|increased/.test(m[2]) && !/off|discount/.test(q);
    const d = (Number(m[1]) * Number(m[3])) / 100;
    return `${exact(up ? Number(m[1]) + d : Number(m[1]) - d)}. (${m[3]} percent is ${exact(d)}.)`;
  }
  m = /^(\d+(?:\.\d+)?) percent off (\d+(?:\.\d+)?)$/.exec(q);
  if (m) return `${exact(Number(m[2]) * (1 - Number(m[1]) / 100))}. You save ${exact((Number(m[2]) * Number(m[1])) / 100)}.`;
  m = /^what percent(?:age)? (?:is|of) (\d+(?:\.\d+)?) (?:of|out of|is) (\d+(?:\.\d+)?)$/.exec(t.replace(/%/g, " percent")) ?? /^(\d+(?:\.\d+)?) (?:as a percentage of|out of) (\d+(?:\.\d+)?)(?: as a percent(?:age)?)?$/.exec(q);
  if (m && Number(m[2])) {
    const [a, b] = /percent(?:age)? of/.test(t) && !/is \d/.test(t.split(" of ")[0]) ? [Number(m[2]), Number(m[1])] : [Number(m[1]), Number(m[2])];
    return `${figure((a / b) * 100)} percent.`;
  }
  m = /^(?:the )?square root of (\d+(?:\.\d+)?)$/.exec(q);
  if (m) return `${figure(Math.sqrt(Number(m[1])))}.`;
  const sum = q
    .replace(/\b(?:times|multiplied by|x)\b/g, "*")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/\b(?:divided by|over)\b/g, "/")
    .replace(/\bplus\b|\badd\b/g, "+")
    .replace(/\bminus\b|\btake away\b/g, "-")
    .replace(/\bto the power of\b/g, "^")
    .replace(/\bsquared\b/g, "^2")
    .replace(/\bcubed\b/g, "^3");
  if (/\d/.test(sum) && /^[\d\s.+\-*/^()]+$/.test(sum) && /\d\s*[-+*/^]\s*[-(\d]/.test(sum) && !/^\d{1,4}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,4}$/.test(sum) && !/^(?:9 ?\/ ?11|24 ?\/ ?7|50 ?\/ ?50)$/.test(sum)) {
    const r = calculate(sum);
    if (r !== null) return `${exact(r)}.`;
    if (/\/\s*0(?:\s|$)/.test(sum)) return "You can't divide by zero.";
  }
  return null;
}
