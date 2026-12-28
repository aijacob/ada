import { voiceFrom, type Strictness } from "../../../src/voice/whose";
import { h, store, toast } from "./dom";
import type { Listener } from "./voice";
import { recordClip } from "./wakename";

/**
 * "Only answer my voice": three sentences teach ADA how you sound; after that, hands-free listening
 * ignores the TV and other people. What she keeps is a list of numbers in this window's own
 * settings, on this computer. It is never sent anywhere, and Forget deletes it.
 */
interface Mine {
  v: number[];
  on: boolean;
  how: Strictness;
  at: number;
}
const read = (): Mine | null => {
  const m = store.get<Mine | null>("myVoice", null);
  return m && Array.isArray(m.v) && m.v.length > 50 ? { ...m, how: m.how === "strict" ? "strict" : "normal" } : null;
};

/** Hand the listener your voice (or take it away). */
export function applyMyVoice(listener: Listener) {
  const m = read();
  listener.me = m?.on ? { v: m.v, how: m.how } : null;
}

const SENTENCES = ["Ada, what's the weather like tomorrow morning?", "Please open my documents and find the invoice from last week.", "Remind me to call the office before lunch, and add coffee to my shopping list."];

export function voiceIdControl(listener: Listener): HTMLElement {
  const box = h("div", { class: "voice-id" });
  const save = (m: Mine | null) => (store.set("myVoice", m), applyMyVoice(listener), draw());
  const say = h("p", { class: "muted", "aria-live": "polite" });
  const read1 = h("p", { class: "say-this", hidden: true });

  async function teach(btn: HTMLButtonElement) {
    btn.disabled = true;
    listener.setPaused(true);
    const got: number[][] = [];
    try {
      for (let i = 0; i < SENTENCES.length; i++) {
        read1.hidden = false;
        read1.textContent = `“${SENTENCES[i]}”`;
        say.textContent = `${i + 1} of ${SENTENCES.length}: read this out loud now`;
        const pcm = await recordClip(5500);
        // a pause for the listener's own safety timer, which would switch it back on
        listener.setPaused(true);
        let sum = 0;
        for (const v of pcm) sum += v * v;
        if (Math.sqrt(sum / pcm.length) < 0.0015) throw new Error("I couldn't hear anything. Check the microphone and try again.");
        say.textContent = `${i + 1} of ${SENTENCES.length}: listening back…`;
        got.push(await listener.voiceOf(pcm));
      }
      const v = voiceFrom(got);
      if (!v) throw new Error("Those three didn't sound like one person. Try again somewhere quieter, a little closer to the microphone.");
      toast("I know your voice now.", "mem");
      save({ v, on: true, how: read()?.how ?? "normal", at: Date.now() });
    } catch (e) {
      say.textContent = (e as Error).message;
      read1.hidden = true;
    } finally {
      listener.setPaused(false);
      btn.disabled = false;
    }
  }

  function draw() {
    const m = read();
    read1.hidden = true;
    say.textContent = m ? (m.on ? "She answers to your voice only. Anyone can still say “stop”, and the microphone button works for everybody." : "She knows your voice, but answers everyone for now.") : "Read three short sentences. After that the TV and other people can't give her orders.";
    const btn = h("button", { class: `b ${m ? "" : "primary"}`, type: "button", onclick: () => void teach(btn) }, m ? "Teach her again" : "Teach ADA my voice") as HTMLButtonElement;
    box.replaceChildren(
      ...([
        m ? h("label", { class: "tog" }, h("input", { type: "checkbox", checked: m.on, onchange: (e: Event) => save({ ...m, on: (e.target as HTMLInputElement).checked }) }), h("span", null, "Only answer my voice")) : null,
        m ? h("label", { class: "tog" }, h("input", { type: "checkbox", checked: m.how === "strict", onchange: (e: Event) => save({ ...m, how: (e.target as HTMLInputElement).checked ? "strict" : "normal" }) }), h("span", null, "Be strict (for busy rooms; she may ask you to repeat yourself)")) : null,
        read1,
        say,
        h("div", { class: "rowx" }, btn, m ? h("button", { class: "b ghost", type: "button", onclick: () => (save(null), toast("Forgotten. She answers everyone.")) }, "Forget my voice") : null),
      ].filter(Boolean) as HTMLElement[]),
    );
  }
  draw();
  return box;
}
