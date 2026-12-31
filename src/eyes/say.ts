/** What the quick models saw, put into words. No model here: names, boxes and how sure they are. */

export interface Thing {
  name: string;
  /** 0 to 1 */
  score: number;
  /** left, top, width, height, as shares of the picture */
  box?: [number, number, number, number];
}
export interface Saw {
  /** things with a place in the picture */
  things: Thing[];
  /** what the whole picture, or the middle of it, is most like */
  whole: Thing[];
  /** what is in the hand, when one was up */
  held?: Thing[] | null;
  /** the person's own model, when they set one: what it answered */
  own?: { task: string; name: string; items?: Thing[]; text?: string } | null;
  w: number;
  h: number;
  /** why their own model didn't answer */
  problem?: string;
  /** the picture itself, small, for a model on this computer that can describe it */
  jpg?: string;
}

const NO_A = /^(?:scissors|glasses|sunglasses|headphones|earbuds|jeans|trousers|shorts|leggings|tights|pyjamas|pajamas|pliers|tweezers|binoculars|goggles|swimming goggles|coins|keys|socks|gloves|mittens|shears|tongs|clouds|money|butter|rice|cheese|salt|sugar|honey|jam|milk|water|toast|bread|grass|snow|sand|moss|perfume|toothpaste|shampoo|make-up|hair|food|garlic|ginger|broccoli|spinach|lettuce|celery|corn|popcorn|chocolate|pasta|spaghetti|tofu|bacon|ham|salmon|foil|cling film|chewing gum|tinfoil|duct tape|sandpaper|jewelry|chess|lavender|ivy|aloe vera|washing powder|playing cards|dice|earrings|crutches|peas|green beans|lentils|chickpeas|almonds|walnuts|peanuts|pistachios|raisins|grapes|cherries|strawberries|blueberries|raspberries|blackberries|mushrooms|noodles|ramen|sushi|soup|tea|coffee|pancakes|waffles|sausages|prawns|crisps|sticky notes|building blocks|prayer beads|cotton buds|cotton pads|contact lenses|high heels|sandals|slippers|boots|trainers|flip-flops|running shoes|football boots|leather shoes|boxing gloves|work gloves|roller skates|swimming trunks|underwear|curtain|blinds|drumsticks|measuring spoons|nail clippers|reading glasses|wire cutters|secateurs|Quran|sea|night sky|autumn leaves)$/i;
const PLURAL = /^(?:scissors|glasses|sunglasses|headphones|earbuds|jeans|trousers|shorts|leggings|tights|pyjamas|pajamas|pliers|tweezers|binoculars|goggles|shears|tongs|swimming trunks|reading glasses|swimming goggles|nail clippers|wire cutters)$/i;
export const a = (n: string) => (PLURAL.test(n) ? `a pair of ${n}` : /^(?:a|an|the|some) /i.test(n) || NO_A.test(n) ? n : `${/^(?:[aeiou]|hour|x-?ray|led |usb-?a)/i.test(n) && !/^(?:uni|use|usb|eu|one|ukulele)/i.test(n) ? "an" : "a"} ${n}`);
export const many = (n: string, k: number) => {
  if (k === 1) return n === "person" ? "one person" : a(n);
  if (n === "person") return `${k} people`;
  if (NO_A.test(n) || /(?:s|sheep|fish|people)$/.test(n) && !/(?:glass|bus|dress|cactus|compass|mattress)$/.test(n)) return `${k} ${n}`;
  return `${k} ${n.replace(/(?:s|x|ch|sh)$/, "$&e").replace(/([^aeiou])y$/, "$1ie").replace(/(?:kni|shel|lea)fe?$/, (m) => m.replace(/fe?$/, "ve"))}s`;
};
export const and = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

/** One thing, as sure as she is of it. Null when she isn't. */
export function nameIt(list: Thing[] | null | undefined, held: boolean): string | null {
  const [top, next] = list ?? [];
  if (!top || top.score < 0.16) return null;
  if (top.score >= 0.5) return held ? `That's ${a(top.name)}.` : `It looks like ${a(top.name)}.`;
  if (next && next.score > top.score * 0.55) return `I think that's ${a(top.name)}, or maybe ${a(next.name)}.`;
  return `I think that's ${a(top.name)}.`;
}

/** The things she can point at, counted, most certain first. */
export function counted(things: Thing[]): string[] {
  const n = new Map<string, number>();
  for (const t of things) n.set(t.name, (n.get(t.name) ?? 0) + 1);
  return [...n].slice(0, 7).map(([k, v]) => many(k, v));
}

export function where(b: [number, number, number, number]): string {
  const x = b[0] + b[2] / 2, y = b[1] + b[3] / 2;
  const side = x < 0.36 ? "on the left" : x > 0.64 ? "on the right" : "in the middle";
  return y < 0.3 ? `${side}, near the top` : y > 0.72 ? `${side}, near the bottom` : side;
}

const SAME: Record<string, string[]> = {
  person: ["people", "persons", "person", "man", "woman", "someone", "somebody", "anyone", "men", "women"],
  "cell phone": ["phone", "mobile", "smartphone", "iphone", "cell phone", "phones"],
  tv: ["tv", "television", "screen", "monitor"],
  laptop: ["laptop", "computer", "macbook", "notebook"],
  cup: ["cup", "mug", "coffee", "tea", "cups", "mugs"],
  bottle: ["bottle", "water", "bottles"],
  couch: ["sofa", "couch", "settee"],
  "potted plant": ["plant", "plants", "flower"],
  "dining table": ["table", "desk"],
  remote: ["remote", "remote control", "controller"],
  mouse: ["mouse", "computer mouse"],
  book: ["book", "books", "notebook"],
  chair: ["chair", "chairs", "seat"],
  cat: ["cat", "cats", "kitten"],
  dog: ["dog", "dogs", "puppy"],
};
/** Which of the things are what was asked for ("my phone" is what the detector calls a cell phone). */
export function matching(things: Thing[], of: string): Thing[] {
  const w = of.toLowerCase().replace(/^(?:my|the|a|an|any|some) /, "").trim(), one = w.replace(/ies$/, "y").replace(/([^s])s$/, "$1");
  return things.filter((t) => {
    const n = t.name.toLowerCase();
    return n === w || n === one || (one.length > 3 && (n.includes(one) || one.includes(n))) || (SAME[n] ?? []).some((x) => x === w || x === one);
  });
}

/** An answer from names and boxes alone. `sure` is false when a model that really looks would do better. */
export function sayQuick(kind: string, of: string, s: Saw): { text: string; sure: boolean } {
  const own = s.own?.items?.length ? s.own.items : null;
  if (s.own?.text && kind !== "count" && kind !== "find") return { text: s.own.text, sure: true };
  const things = own && own.some((t) => t.box) ? own : s.things;
  if (kind === "count") {
    const n = matching(things, of).length;
    return { text: n ? `I can see ${many(matching(things, of)[0].name, n)}.` : `I can't see any ${of}.`, sure: n > 0 };
  }
  if (kind === "find") {
    const hit = matching(things, of).filter((t) => t.box).sort((x, y) => y.score - x.score)[0];
    return hit ? { text: `Yes: ${where(hit.box!)} of the picture.`, sure: true } : { text: `I can't see ${/^(?:my|the)\b/.test(of) ? of : `your ${of}`} from here.`, sure: false };
  }
  if (kind === "what") {
    const list = own && !own.some((t) => t.box) ? own : s.held ?? s.whole, said = nameIt(list, !!s.held);
    if (said) return { text: said, sure: (list?.[0]?.score ?? 0) >= 0.5 };
    const near = s.things.filter((t) => t.name !== "person").sort((x, y) => y.score - x.score)[0];
    return near && near.score > 0.6 ? { text: `It looks like ${a(near.name)}.`, sure: false } : { text: "I can't tell what that is. Hold it closer to the camera, in good light, and ask me again.", sure: false };
  }
  const list = counted(things.slice().sort((x, y) => y.score - x.score));
  const scene = nameIt(s.whole, false);
  if (list.length) return { text: `I can see ${and(list)}.`, sure: kind === "see" };
  return scene ? { text: scene, sure: false } : { text: "I can't make anything out. A bit more light might help.", sure: false };
}

/** What a window sent, made safe: names are words, numbers are numbers, and a picture is a picture. */
export function sightOf(x: any): Saw {
  const n = (v: unknown, most = 1) => Math.min(most, Math.max(0, Number(v) || 0));
  const list = (l: unknown): Thing[] =>
    (Array.isArray(l) ? l : []).slice(0, 60).map((t: any) => ({
      name: String(t?.name ?? "").replace(/[^\p{L}\p{N} .,'()\/&+-]/gu, "").slice(0, 80),
      score: n(t?.score),
      ...(Array.isArray(t?.box) && t.box.length === 4 ? { box: t.box.map((v: unknown) => n(v)) as [number, number, number, number] } : {}),
    })).filter((t) => t.name);
  const own = x?.own && typeof x.own === "object" ? { task: String(x.own.task ?? "").slice(0, 40), name: String(x.own.name ?? "").slice(0, 120), items: list(x.own.items), ...(typeof x.own.text === "string" ? { text: x.own.text.slice(0, 2000) } : {}) } : null;
  return { things: list(x?.things), whole: list(x?.whole), held: x?.held ? list(x.held) : null, own, w: n(x?.w, 20000), h: n(x?.h, 20000), ...(typeof x?.jpg === "string" && /^[A-Za-z0-9+/=]+$/.test(x.jpg) ? { jpg: x.jpg } : {}) };
}
