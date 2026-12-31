import { tokens } from "../memory/embed.js";
import type { Agents } from "./index.js";

/** "Put the team on finding us a flat", "ask the researcher what heat pumps cost", "what did I say about the boat?" */
const strip = (s: string) => s.trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you |would you |will you )*/i, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(/’/g, "'");

export function mindAsk(text: string, c: { agents?: Pick<Agents, "get">; chats: boolean; brain: boolean }): { name: string; args: Record<string, unknown> } | null {
  const s = strip(text);
  let m: RegExpExecArray | null;
  if (c.brain) {
    m = /^(?:put|get|have|let|ask|tell) (?:the|your|my) (?:whole )?(?:team|specialists|helpers|agents)(?: (?:on|to|onto|work on|working on|look into|handle|do|and have them))+ (.{8,1800})$/i.exec(s) ?? /^(?:do|work out|plan|prepare|research) (.{8,1800}?) (?:with|using) (?:the|your) (?:whole )?team$/i.exec(s);
    if (m && !/^(?:it|this|that|them)$/i.test(m[1])) return { name: "team", args: { goal: m[1].charAt(0).toUpperCase() + m[1].slice(1) } };
    m = /^(?:ask|get|have|let) (?:the|your|my|an?) ([\p{L}-]+(?: [\p{L}-]+){0,2}?) (?:to |about |for |whether |if |what |how |why |which |where |when |who )/iu.exec(s);
    const who = m && c.agents?.get(m[1]);
    if (m && who && who.title.toLowerCase().split(/[\s-]+/).some((w) => m![1].toLowerCase().includes(w))) {
      const task = s.slice(m[0].length - (/ (?:to|about|for) $/i.exec(m[0])?.[0].length ?? / \w+ $/.exec(m[0])![0].length)).trim().replace(/^to /i, "");
      if (task.length > 5) return { name: "team", args: { goal: task.charAt(0).toUpperCase() + task.slice(1), who: who.name } };
    }
  }
  if (!c.chats) return null;
  const from = /\b(chat ?gpt|claude|gemini|whats ?app|telegram|discord)\b/i.exec(s)?.[1].toLowerCase().replace(/\s/g, ""), place = from ? { from: { chatgpt: "ChatGPT", claude: "Claude", gemini: "Gemini", whatsapp: "WhatsApp", telegram: "Telegram", discord: "Discord" }[from] } : {};
  m =
    /^(?:search|look (?:through|in)|go through|check) (?:all )?(?:my|our|the) (?:old |earlier |past |previous |(?:chat ?gpt|claude|gemini|whats ?app|telegram|discord) )*(?:chats?|conversations?|messages|history)(?: (?:for|about|and find))+ (.{2,300})$/i.exec(s) ??
    /^(?:find|show me|bring up|open) (?:the|that|our|my) (?:old |earlier )?(?:chat|conversation)s? (?:where|when|in which|about|with)(?: (?:we|i|you))?(?: (?:talked|spoke|discussed|said|wrote|were|was|asked))?(?: (?:about|something about))? (.{2,300})$/i.exec(s) ??
    /^(?:what|when) (?:did|have) (?:i|we|you) (?:last )?(?:say|said|talk(?:ed)?|tell you|told you|discuss(?:ed)?|mention(?:ed)?|write|wrote|decide[d]?|agree[d]?)(?: (?:about|on|regarding))? (.{2,200})$/i.exec(s);
  // "what did I say?" and "what did you say about it?" are about a moment ago
  if (m && !/^(?:it|that|this|me|earlier|before|just now|again|to (?:you|me)|you)$/i.test(m[1]) && !/^(?:what|when) (?:did|have) you\b/i.test(s)) return { name: "search_chats", args: { query: m[1].replace(/ (?:in|on|with|from) (?:chat ?gpt|claude|gemini|whats ?app|telegram|discord)$/i, ""), ...place } };
  return null;
}

/** What was found, said out loud: the best moment in its own words, and how many more there are. */
export function sayFound(result: string): string {
  const asked = /^Looked for “(.*?)”:\n\n/.exec(result), want = new Set(tokens(asked?.[1] ?? "")), found = result.slice(asked?.[0].length ?? 0).split(/\n\n(?=\[)/).map((x) => /^\[(.+?) · (.+?) · (.*?)\]\n([\s\S]+)$/.exec(x)).filter((x): x is RegExpExecArray => !!x);
  if (!found.length) return result;
  const [, from, date, title, body] = found[0], lines = body.split("\n").filter((l) => l.trim());
  const fit = lines.map((l, i) => ({ i, n: tokens(l).filter((w) => want.has(w)).length + (/^You: /.test(l) ? 0.5 : 0) })).sort((a, b) => b.n - a.n || a.i - b.i)[0].i;
  const cut = (l: string, n: number) => (l.length > n ? `${l.slice(0, n).replace(/\s+\S*$/, "")}…` : l), said = (l: string) => /^([^\n:]{1,30}): (.*)$/.exec(l);
  // a question on its own is half a memory: the answer goes with it
  const pick = [lines[fit], ...(/\?\s*$/.test(lines[fit]) && lines[fit + 1] ? [lines[fit + 1]] : [])].map((l) => {
    const m = said(l);
    return m ? `${m[1] === "You" ? "you said" : `${m[1]} said`} “${cut(m[2], 170)}”` : `“${cut(l, 170)}”`;
  });
  const more = found.length - 1, place = from === "ADA" ? "" : /WhatsApp|Telegram|Discord/.test(from) ? ` in ${from}${title && title.length < 40 ? ` with ${title}` : ""}` : ` in ${from}${title && title.length < 60 && title !== from ? `, under “${title}”` : ""}`;
  return `On ${date}${place}, ${pick.join(", and ")}.${more ? ` There ${more === 1 ? "is one more" : `are ${more} more`} like it, in Mind.` : ""}`.replace(/([.?!…]”)\./, "$1");
}
