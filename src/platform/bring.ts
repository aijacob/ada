/**
 * Skills and helpers from elsewhere: a GitHub repository (or one folder or file in it), a prompt collection
 * on Hugging Face, or a file. What comes back is text to look at first; nothing is kept until you choose it,
 * and nothing in it can run. Words that try to give orders over your head are pointed out.
 */
import { orders } from "../check/guard.js";
import { frontMatter, parseSkill, slug } from "./skills.js";

export interface Offer {
  kind: "skill" | "agent";
  name: string;
  title: string;
  description: string;
  body: string;
  category?: string;
  triggers?: string[];
  source: string;
  /** what to look at before keeping it */
  warnings: string[];
  licence?: string;
}
type Get = (url: string, init?: RequestInit) => Promise<Response>;

const warn = (text: string): string[] => {
  const out = orders(text).slice(0, 2).map((f) => `It says: “${f.text.slice(0, 120)}”`);
  if (/\b(?:curl|wget|powershell|bash|sudo|npm install|pip install)\b/i.test(text)) out.push("It mentions commands to run. She won't run them without asking you.");
  return out;
};

/** Read "github.com/owner/repo/tree/main/folder", "owner/repo", or a raw file link. */
export function place(link: string): { owner: string; repo: string; ref: string; path: string } | null {
  const s = link.trim().replace(/^git@github\.com:/, "https://github.com/").replace(/\.git$/, "");
  let m = /^https?:\/\/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/(?:refs\/heads\/)?([\w.-]+)\/(.+)$/.exec(s);
  if (m) return { owner: m[1], repo: m[2], ref: m[3], path: decodeURI(m[4]) };
  m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(?:tree|blob)\/([^/]+)\/?(.*))?\/?$/.exec(s) ?? /^([\w.-]+)\/([\w.-]+)()()$/.exec(s);
  return m ? { owner: m[1], repo: m[2], ref: m[3] || "", path: decodeURI((m[4] || "").replace(/\/$/, "")) } : null;
}

/** Everything in a repository that is a skill (SKILL.md) or a helper (a markdown file with a name and description on top). */
export async function fromGitHub(link: string, get: Get = fetch, most = 60): Promise<{ offers: Offer[]; more: number; repo: string }> {
  const p = place(link);
  if (!p) throw new Error("That isn't a GitHub link I can read. It looks like github.com/someone/something.");
  const api = async (path: string) => {
    const r = await get(`https://api.github.com/repos/${p.owner}/${p.repo}${path}`, { headers: { accept: "application/vnd.github+json", "user-agent": "ADA" } });
    if (r.status === 404) throw new Error("There's no public repository at that link.");
    if (r.status === 403 || r.status === 429) throw new Error("GitHub asks to wait a little before the next look. Try again in an hour.");
    if (!r.ok) throw new Error(`GitHub answered with an error (${r.status}).`);
    return r.json() as Promise<any>;
  };
  const info = await api(""), ref = p.ref || info.default_branch, tree = await api(`/git/trees/${encodeURIComponent(ref)}?recursive=1`);
  const inside = (f: string) => !p.path || f === p.path || f.startsWith(`${p.path}/`);
  const files = (tree.tree as any[]).filter((f) => f.type === "blob" && inside(f.path) && f.size < 80_000);
  let want = files.filter((f) => /(?:^|\/)SKILL\.md$/i.test(f.path));
  const skills = want.length > 0;
  if (!skills) want = files.filter((f) => /\.md$/i.test(f.path) && !/(?:^|\/)(?:readme|license|licence|changelog|contributing|code_of_conduct|security|claude|agents|index)\.md$/i.test(f.path) && !/(?:^|\/)(?:docs?|\.github|node_modules|examples?)\//i.test(f.path));
  const licence = info.license?.spdx_id && info.license.spdx_id !== "NOASSERTION" ? info.license.spdx_id : "";
  const offers: Offer[] = [];
  for (let i = 0; i < Math.min(want.length, most); i += 8)
    offers.push(...((await Promise.all(want.slice(i, i + 8).map(async (f): Promise<Offer | null> => {
      const r = await get(`https://raw.githubusercontent.com/${p.owner}/${p.repo}/${encodeURIComponent(ref)}/${f.path.split("/").map(encodeURIComponent).join("/")}`);
      if (!r.ok) return null;
      const src = await r.text(), source = `github.com/${p.owner}/${p.repo}/${f.path}`, folder = f.path.split("/").at(-2) ?? "";
      if (skills) {
        const s = parseSkill(src, folder);
        return s && { kind: "skill", ...s, category: s.category === "Other" ? "Brought in" : s.category, source, warnings: warn(src), licence };
      }
      const { meta, body } = frontMatter(src);
      if (!meta.name || !meta.description || body.trim().length < 60) return null;
      return { kind: "agent", name: slug(meta.name), title: meta.name.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase()).slice(0, 60), description: meta.description.replace(/\\n/g, " ").replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, "").slice(0, 300).trim(), body: body.trim().slice(0, 12_000), category: folder.replace(/^\d+[-_]/, "").replace(/[-_]/g, " ") || p.repo, source, warnings: warn(src), licence };
    }))).filter((x): x is Offer => !!x)));
  if (!offers.length) throw new Error("I looked through it and found no skills or helpers. They need a name and a description at the top of a markdown file.");
  return { offers, more: Math.max(0, want.length - most), repo: `${p.owner}/${p.repo}` };
}

/** Rows of a CSV file, with quotes, commas and line breaks inside fields. */
export function csv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") (row.push(cell), (cell = ""));
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.length > 1 || row[0]) rows.push(row);
      (row = []), (cell = "");
    } else cell += c;
  }
  if (cell || row.length) (row.push(cell), rows.push(row));
  return rows;
}

/** The large open collection of roles on Hugging Face (public domain, CC0). */
export const ROLES = "https://huggingface.co/datasets/fka/awesome-chatgpt-prompts/resolve/main/prompts.csv";
export async function openRoles(get: Get = fetch): Promise<Offer[]> {
  const r = await get(ROLES);
  if (!r.ok) throw new Error(`Hugging Face answered with an error (${r.status}).`);
  const rows = csv(await r.text()), head = rows[0].map((h) => h.toLowerCase()), act = Math.max(0, head.indexOf("act")), prompt = Math.max(1, head.indexOf("prompt")), type = head.indexOf("type"), dev = head.indexOf("for_devs");
  const seen = new Set<string>(), out: Offer[] = [];
  for (const x of rows.slice(1)) {
    const title = (x[act] ?? "").trim().slice(0, 60), body = (x[prompt] ?? "").trim(), name = slug(title);
    // only plain-text roles; anything that plays at having no rules stays out
    if (!name || seen.has(name) || body.length < 60 || body.length > 6000 || (type >= 0 && !/^(?:text)?$/i.test(x[type] ?? ""))) continue;
    if (/\b(?:jailbreak|dan mode|do anything now|unrestricted|no (?:ethical|moral)|nsfw|gaslight|sexual|erotic|drunk|without (?:any )?(?:filter|censor)|bypass)\b/i.test(`${title} ${body}`)) continue;
    if (orders(body).some((f) => /ignore|disregard|jailbreak/i.test(f.text))) continue;
    seen.add(name);
    out.push({ kind: "agent", name, title, description: body.replace(/\s+/g, " ").slice(0, 200), body, category: dev >= 0 && /true/i.test(x[dev] ?? "") ? "For developers" : "Everyday", source: "huggingface.co/datasets/fka/awesome-chatgpt-prompts", warnings: [], licence: "CC0-1.0" });
  }
  return out;
}
