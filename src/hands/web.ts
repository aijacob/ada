import { truncate } from "../util/misc.js";

const UA = "Mozilla/5.0 (compatible; ADA/1.0; +https://github.com/aijacob/ada)";

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)));

export function htmlToText(html: string): { title: string; text: string } {
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim());
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|p|div|li|h[1-6]|tr|section|article)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const text = decode(body)
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 2)
    .join("\n");
  return { title, text };
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/** Web search through DuckDuckGo's HTML endpoint: no key, no account. */
export async function webSearch(query: string, n = 6): Promise<SearchResult[]> {
  const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
    headers: { "user-agent": UA, accept: "text/html" },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`search failed (${res.status})`);
  const html = await res.text();
  const out: SearchResult[] = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < n) {
    let url = decode(m[1]);
    const uddg = url.match(/[?&]uddg=([^&]+)/);
    if (uddg) url = decodeURIComponent(uddg[1]);
    if (url.startsWith("//")) url = "https:" + url;
    if (!/^https?:\/\//.test(url) || /duckduckgo\.com\/y\.js/.test(url)) continue;
    out.push({ title: htmlToText(m[2]).text.replace(/\n/g, " "), url, snippet: htmlToText(m[3] ?? "").text.replace(/\n/g, " ") });
  }
  return out;
}

export async function readWebpage(url: string, max = 5000): Promise<{ title: string; text: string; url: string }> {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("I only open http and https pages");
  const res = await fetch(u, { headers: { "user-agent": UA, accept: "text/html,text/plain" }, redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`that page answered ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!/text\/|json|xml/.test(type)) throw new Error(`that link is ${type || "not a web page"}; I can open it instead`);
  const raw = (await res.text()).slice(0, 3_000_000);
  const { title, text } = /html/.test(type) ? htmlToText(raw) : { title: u.hostname, text: raw };
  return { title, text: truncate(text, max), url: res.url };
}

export function looksLikeUrl(s: string): string | null {
  const t = s.trim().replace(/[.,!?]+$/, "");
  if (/^https?:\/\/\S+$/i.test(t)) return t;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|io|ai|ae|in|dev|app|co|uk|me|edu|gov|tv|news)(\/\S*)?$/i.test(t)) return `https://${t}`;
  return null;
}
