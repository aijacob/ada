/**
 * Her name, the way you say it. ADA's recogniser writes what it hears, and an accent can turn
 * "Ada" into "Adha", "Ader" or "Atha". Here you say her name a few times, she keeps however the
 * recogniser spelled it, and from then on she answers to those spellings too. Only the spellings
 * are kept (on this computer); the recordings are thrown away.
 */
import { h, store, toast } from "./dom";
import { micCapture } from "./voice";

const KEY = "wakeNames";
const MAX = 12;

// greetings, fillers and what the recogniser invents for silence: never a name
const NOT_A_NAME = new Set(
  "hey hi hay hai hello helo ok okay yo um uh uhh hmm mm oh ah eh so and the a an to you thank thanks bye yes yeah no please sorry what is it i me my we".split(" "),
);

export function learnedNames(): string[] {
  const v = store.get<string[]>(KEY, []);
  return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
}

export function forgetNames() {
  store.set(KEY, []);
}

/**
 * How the recogniser wrote her name: "Hey, Adha." gives ["adha"], "Ah da." gives ["ah da"]
 * (an accent can split it in two), and greetings or silence give nothing.
 */
export function nameWords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}' ]+/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter(Boolean);
  // drop a greeting in front ("hey", "hi", "ok"), unless what's left is too short to be her name ("ah da")
  while (words.length > 1 && NOT_A_NAME.has(words[0]) && words[1].length >= 3) words.shift();
  if (!words.length || words.every((w) => NOT_A_NAME.has(w))) return [];
  const phrase = words.slice(0, 2).join(" ");
  if (words.length <= 2 && phrase.length >= 2 && phrase.length <= 14) return [phrase];
  return words.filter((w) => w.length >= 2 && w.length <= 12 && !NOT_A_NAME.has(w)).slice(0, 1);
}

/** Record a short clip from the microphone at 16 kHz. */
export async function recordClip(ms = 2200): Promise<Float32Array> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext({ sampleRate: 16000 });
  if (ctx.state === "suspended") await ctx.resume().catch(() => {});
  const chunks: Float32Array[] = [];
  const node = await micCapture(ctx, stream, (d) => chunks.push(d));
  await new Promise((r) => setTimeout(r, ms));
  node.disconnect();
  stream.getTracks().forEach((t) => t.stop());
  void ctx.close();
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) (out.set(c, o), (o += c.length));
  return out;
}

/**
 * The "Teach ADA your voice" control: three tries of saying her name, then the spellings she'll answer to.
 * `listener` is ADA's listener (paused meanwhile, so the tries aren't taken as requests).
 */
export function teachNameControl(listener: { setPaused(p: boolean): void; transcribePcm(pcm: Float32Array): Promise<string> }): HTMLElement {
  const status = h("p", { class: "muted" });
  const show = () => {
    const names = learnedNames();
    status.textContent = names.length ? `She also answers to: ${names.join(", ")}` : "Say her name the way you normally do; she learns how her recogniser hears you.";
  };
  const btn = h("button", { class: "b", type: "button" }, "Teach ADA how you say her name") as HTMLButtonElement;
  const forget = h("button", { class: "b ghost", type: "button", onclick: () => (forgetNames(), show(), toast("Forgotten. She answers to “Ada” and its usual spellings.")) }, "Forget");
  btn.onclick = async () => {
    btn.disabled = true;
    listener.setPaused(true);
    const heard: string[] = [];
    try {
      for (let i = 1; i <= 3; i++) {
        status.textContent = `${i} of 3: say “Ada” now…`;
        const pcm = await recordClip(2200);
        status.textContent = `${i} of 3: listening back…`;
        const text = await listener.transcribePcm(pcm).catch(() => "");
        heard.push(...nameWords(text));
        await new Promise((r) => setTimeout(r, 300));
      }
    } catch (e) {
      toast(`Couldn't use the microphone: ${(e as Error).message}`);
    } finally {
      listener.setPaused(false);
      btn.disabled = false;
    }
    if (!heard.length) {
      status.textContent = "I didn't catch anything. Try again a little closer to the microphone.";
      return;
    }
    const names = [...new Set([...heard, ...learnedNames()])].slice(0, MAX);
    store.set(KEY, names);
    show();
    toast(`Got it. I'll answer to ${[...new Set(heard)].join(", ")}.`, "mem");
  };
  show();
  return h("div", { class: "teach-name" }, h("div", { class: "rowx" }, btn, forget), status);
}

/** Letters apart (edits to turn one word into the other). */
function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return d[b.length];
}

// real words one letter away from "Ada" (and friends) that start ordinary sentences
const NOT_HER = new Set("and add had odd aid age ago are art ate aha adam adams dad day sad bad mad made fade jade wade dada ad an at as ask any area idea need did old anna anne ella emma else eye ode dude done dome dose".split(" "));
const FILLER = new Set("hey hi hay ok okay um uh uhh so well oh hello yo".split(" "));

/**
 * Her name as the recogniser sometimes garbles it: one letter off ("data", "oda", "adda") or split in
 * two ("a data", "ah da"). Returns what was said after the name, or null if it doesn't start with her name.
 * Only the real names count here (not every spelling), and common words that start sentences never do.
 */
export function fuzzyName(text: string, names: string[]): string | null {
  const words = text.trim().split(/\s+/);
  const clean = (w: string) => w.toLowerCase().replace(/[^\p{L}]/gu, "");
  let i = 0;
  while (i < words.length - 1 && i < 2 && FILLER.has(clean(words[i]))) i++;
  const w1 = clean(words[i] ?? ""), w2 = clean(words[i + 1] ?? "");
  const near = (w: string) =>
    w.length >= 3 &&
    w.length <= 5 &&
    !NOT_HER.has(w) &&
    (names.some((n) => n.length >= 3 && distance(w, n) <= 1) ||
      // two letters off, shaped like her name: "data", "odda", "adha"
      (w.length >= 4 && /^[aeiod][a-z]*[aeh]$/.test(w) && distance(w, "ada") <= 2));
  // split in two: "a data", "ah da", "uh dah"
  if (/^(a|ah|aa|uh|eh|oh|e)$/.test(w1) && /^(da|dah|dha|ta|tha|data|dar|der)$/.test(w2)) return words.slice(i + 2).join(" ").replace(/^[\s,.:;!?-]+/, "");
  if (near(w1)) return words.slice(i + 1).join(" ").replace(/^[\s,.:;!?-]+/, "");
  return null;
}
