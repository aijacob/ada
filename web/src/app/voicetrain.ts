import { accuracy, compare, lessons, micAdvice, micRead, trainingSet, trainingSummary, type Compared, type MicRead } from "../../../src/voice/train";
import { fixWords, normWords, type Word } from "../../../src/voice/words";
import { h, toast } from "./dom";
import type { Listener } from "./voice";
import { recordClip } from "./wakename";

/**
 * Voice training: read a few sentences, and she learns how YOU say your names and terms, and tells you how well the
 * microphone hears you. What she learns is added to "Your words" (which you can read and edit); the recordings are
 * thrown away as soon as each one has been listened to. Nothing leaves this computer.
 */
export interface TrainDeps {
  listener: Listener;
  /** the words she already writes your way */
  words: () => Word[];
  /** keep the new list */
  save: (words: Word[]) => Promise<void>;
  /** say a line aloud, in her voice */
  say: (line: string) => void;
  /** for tests: a recording instead of the microphone */
  record?: (ms: number) => Promise<Float32Array>;
}

export function voiceTrainControl(d: TrainDeps): HTMLElement {
  const box = h("div", { class: "voice-train" });
  const status = h("p", { class: "muted", "aria-live": "polite" });
  const read = h("p", { class: "say-this", hidden: true });
  const meter = h("div", { class: "setup-meter", hidden: true }, h("i", { class: "setup-meter-fill", style: "width:0%" }));
  const result = h("div", { class: "train-result" });
  const mine = h("input", { class: "in", placeholder: "Gautham, Old Port, Kochi", "aria-label": "Names and words you say a lot" }) as HTMLInputElement;
  mine.value = d.words().map((w) => w.write).slice(0, 6).join(", ");
  let stop = false;
  let running = false;

  async function run(btn: HTMLButtonElement) {
    if (running) return void (stop = true);
    running = true;
    stop = false;
    btn.textContent = "Stop";
    result.replaceChildren();
    const personal = mine.value.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    const set = trainingSet(personal);
    const rounds: Compared[] = [];
    const mics: MicRead[] = [];
    const have = d.words();
    d.listener.setPaused(true);
    meter.hidden = false;
    try {
      for (let i = 0; i < set.length && !stop; i++) {
        read.hidden = false;
        read.textContent = `“${set[i]}”`;
        status.textContent = `${i + 1} of ${set.length}: read this out loud now`;
        (meter.firstElementChild as HTMLElement).style.width = `${Math.round((i / set.length) * 100)}%`;
        const pcm = await (d.record ?? recordClip)(Math.min(7500, 2600 + set[i].split(/\s+/).length * 380));
        d.listener.setPaused(true);
        if (stop) break;
        const mic = micRead(pcm);
        mics.push(mic);
        if (mic.voice < 0.0025) {
          if (mics.filter((m) => m.voice < 0.0025).length >= 2) throw new Error(micAdvice(mics).say);
          continue;
        }
        status.textContent = `${i + 1} of ${set.length}: listening back…`;
        const heard = fixWords((await d.listener.transcribePcm(pcm)).trim(), have);
        if (heard) rounds.push(compare(set[i], heard));
      }
      if (rounds.length < 3) throw new Error(stop ? "Stopped. Nothing was changed." : "I didn't hear enough to learn from. Check the microphone and try again.");
      const got = lessons(rounds, personal, have);
      const before = accuracy(rounds);
      const after = accuracy(rounds.map((r) => compare(r.said, fixWords(r.heard, got.words))));
      const mic = micAdvice(mics);
      if (got.learned.length) await d.save(got.words);
      const line = trainingSummary(before, after, got.learned, mic);
      status.textContent = line;
      d.say(line);
      result.replaceChildren(
        ...(got.learned.length
          ? [
              h("p", null, h("b", null, "Learned: "), got.learned.map((w) => `${w.write} (heard as “${w.hear.split(",").pop()!.trim()}”)`).join("; "), "."),
              h("button", { class: "b small", type: "button", onclick: () => void d.save(normWords(have)).then(() => (toast("Taken back."), result.replaceChildren())) }, "Take that back"),
            ]
          : []),
        ...(mic.ok ? [] : [h("p", { class: "warn" }, mic.say)]),
      );
    } catch (e) {
      status.textContent = (e as Error).message;
    } finally {
      read.hidden = true;
      meter.hidden = true;
      running = false;
      stop = false;
      btn.textContent = "Train again";
      d.listener.setPaused(false);
    }
  }

  status.textContent = "About two minutes. You read ten short sentences, plus two for each name or word you add here.";
  const btn = h("button", { class: "b primary", type: "button", onclick: () => void run(btn) }, "Start voice training") as HTMLButtonElement;
  box.append(h("label", { class: "f" }, h("span", null, "Names and words you say a lot (she learns how you say them)"), mine), read, meter, status, h("div", { class: "rowx" }, btn), result);
  return box;
}
