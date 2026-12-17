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
