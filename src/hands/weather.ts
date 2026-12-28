/**
 * The weather for a place you name, from Open-Meteo: free, no key, no account. Only the name of
 * the place is sent; ADA never works out where you are.
 */

export interface Weather {
  place: string;
  now: { temp: number; feels: number; text: string; wind: number };
  today: { high: number; low: number; rain: number; text: string };
  tomorrow: { high: number; low: number; rain: number; text: string };
}

/** The World Meteorological Organization's weather codes, in plain words. */
export function weatherWords(code: number): string {
  if (code === 0) return "clear";
  if (code === 1) return "mostly clear";
  if (code === 2) return "partly cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "foggy";
  if (code >= 51 && code <= 57) return "drizzle";
  if (code >= 61 && code <= 67) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 80 && code <= 82) return "showers";
  if (code === 85 || code === 86) return "snow showers";
  if (code >= 95) return "thunderstorms";
  return "changeable";
}

const KEEP = 20 * 60_000;
const cache = new Map<string, { at: number; w: Weather }>();

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`the weather service answered ${res.status}`);
  return res.json();
}

export interface Found {
  name: string;
  /** PCLI is a whole country, ADM1 a state, PPL a town */
  feature_code?: string;
  country?: string;
  country_code?: string;
  admin1?: string;
  population?: number;
  latitude: number;
  longitude: number;
}

/**
 * Which of several places with the same name is meant: the one in the country or region given,
 * else the biggest (Kochi in India, not the smaller one in Japan). When it had to choose, the
 * country goes in the name, so you hear which one it is.
 */
export function pickPlace(found: Found[], where = ""): { at: Found; place: string } | null {
  const w = where.trim().toLowerCase();
  const fits = w ? found.filter((r) => [r.country, r.admin1, r.country_code].some((x) => x && (x.toLowerCase() === w || (w.length > 3 && x.toLowerCase().includes(w))))) : [];
  const from = fits.length ? fits : found;
  const at = [...from].sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0];
  if (!at) return null;
  const twin = !fits.length && found.some((r) => r !== at && r.name === at.name && r.country !== at.country && (r.population ?? 0) > 100_000);
  return { at, place: twin && at.country ? `${at.name}, ${at.country}` : at.name };
}

const places = new Map<string, { at: Found; place: string }>();
/** Where a place is, by its name ("Kochi, India"). Only the name is sent. */
export async function findPlace(asked: string): Promise<{ at: Found; place: string }> {
  const q = asked.trim().slice(0, 80);
  const key = q.toLowerCase();
  const had = places.get(key);
  if (had) return had;
  // the service searches by the first name; the rest picks between places
  const [name, ...rest] = q.split(",").map((s) => s.trim());
  const found = (await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&language=en`)).results ?? [];
  const picked = pickPlace(found, rest.join(" "));
  if (!picked) throw new Error(`I couldn't find a place called ${q}`);
  if (places.size > 200) places.clear();
  places.set(key, picked);
  return picked;
}

export async function weatherFor(asked: string): Promise<Weather> {
  const q = asked.trim().slice(0, 80);
  if (!q) throw new Error("tell me which city (or set yours in Look › Overview)");
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < KEEP) return hit.w;
  const { at, place } = await findPlace(q);
  const w = await getJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${at.latitude}&longitude=${at.longitude}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2`,
  );
  const day = (i: number) => ({
    high: Math.round(w.daily.temperature_2m_max[i]),
    low: Math.round(w.daily.temperature_2m_min[i]),
    rain: Math.round(w.daily.precipitation_probability_max?.[i] ?? 0),
    text: weatherWords(w.daily.weather_code[i]),
  });
  const out: Weather = {
    place,
    now: { temp: Math.round(w.current.temperature_2m), feels: Math.round(w.current.apparent_temperature), text: weatherWords(w.current.weather_code), wind: Math.round(w.current.wind_speed_10m) },
    today: day(0),
    tomorrow: day(1),
  };
  if (cache.size > 40) cache.clear();
  cache.set(key, { at: Date.now(), w: out });
  return out;
}

/** The weather in a sentence ADA can say. */
export function sayWeather(w: Weather, day: "today" | "tomorrow" = "today"): string {
  const rain = (r: number) => (r >= 30 ? `, ${r}% chance of rain` : "");
  if (day === "tomorrow") return `Tomorrow in ${w.place}: ${w.tomorrow.text}, ${w.tomorrow.low} to ${w.tomorrow.high} degrees${rain(w.tomorrow.rain)}.`;
  const feels = Math.abs(w.now.feels - w.now.temp) >= 3 ? `, feels like ${w.now.feels}` : "";
  return `${w.now.temp} degrees and ${w.now.text} in ${w.place}${feels}. Today ${w.today.low} to ${w.today.high}${rain(w.today.rain)}.`;
}

/** "What's the weather in Kochi tomorrow?": the place and day asked for, or null when it isn't about weather. */
export function weatherAsk(text: string): { city: string; day: "today" | "tomorrow" } | null {
  const t = text.trim().replace(/^(?:(?:hey|ok|okay|please)\s+)?(?:ada|aida|ayda)?[,\s]*(?:please\s+)?/i, "").replace(/[?.!]+$/, "").replace(/\s+/g, " ");
  const m = /^(?:(?:what(?:'s| is)|how(?:'s| is)|tell me|give me|check|show me)\s+)?(?:the\s+)?(?:weather|forecast|temperature)(?:\s+(?:forecast|report))?(?:\s+(?:like|going to be|be))*(.*)$/i.exec(t);
  const rainy = /^(?:is it|will it|is it going to)\s+(?:be\s+)?(?:rain(?:ing|y)?|hot|cold|sunny|snow(?:ing|y)?)\b(.*)$/i.exec(t);
  const rest = m?.[1] ?? rainy?.[1];
  if (rest === undefined) return null;
  const day = /\btomorrow\b/i.test(rest) ? "tomorrow" : "today";
  const left = rest.replace(/\b(tomorrow|today|right now|now|tonight|outside|out|please|like|this (?:morning|afternoon|evening))\b/gi, " ").replace(/\s+/g, " ").trim();
  if (!left) return { city: "", day };
  const c = /^(?:in|at|for)\s+([\p{L}][\p{L} .,'’-]{1,60})$/iu.exec(left);
  // anything more ("…for my trip next week") is a real question for the brain
  if (!c || /\b(my|next|week|weekend|trip|and|then|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(c[1])) return null;
  return { city: c[1].trim().replace(/(^|\s)\p{Ll}/gu, (x) => x.toUpperCase()), day };
}
