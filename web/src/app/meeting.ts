import { api } from "./api";
import { h, icon, toast } from "./dom";
import { Segments } from "./segments";
import { micCapture, micProblem } from "./voice";

/**
 * Meeting notes: your microphone is "Me", the computer's sound (the other people on the call) is
 * "Them". Both are turned into words here, by the recogniser on this computer; the sound itself is
 * thrown away as it goes. While it runs there is always a sign on the screen saying so.
 */
export interface MeetingHost {
  transcribe(pcm: Float32Array): Promise<string>;
  /** ADA is talking: her own voice isn't part of the meeting */
  busy(): boolean;
  /** something you said that was meant for ADA ("Ada, what time is it?"): true when she took it */
  mine(text: string): boolean;
  say(text: string): void;
  /** the meeting started or ended: the ordinary listening steps aside meanwhile */
  changed(on: boolean): void;
}

const JUNK = /^\[.*\]$|^\(.*\)$|^(?:you|thank you|thanks for watching|bye|okay|uh|um|hmm|mm)[.!]?$|\b((?:[\p{L}']+[\s,]+){0,2}[\p{L}']+)\b(?:[\s,.!?-]+\1\b){3,}/iu;

export class MeetingNotes {
  on = false;
  busy = false;
  /** the others can be heard (the computer's sound is being read) */
  others = false;
  words = 0;
  private id = "";
  private started = 0;
  private ends: (() => void)[] = [];
  private cuts: Segments[] = [];
  private queue: { who: "me" | "them"; pcm: Float32Array; at: number }[] = [];
  private working: Promise<void> | null = null;
  private lines: { at: number; who: "me" | "them"; text: string }[] = [];
  private timer = 0;
  private flushing: Promise<unknown> = Promise.resolve();
  private clock = h("b", null, "0:00");
  private last = h("span", { class: "meet-last" });
  private side = h("small");
  private endBtn = h("button", { class: "b primary", type: "button", onclick: () => void this.stop() }, "End and write up") as HTMLButtonElement;
  readonly el = h("aside", { class: "meeting", role: "status", hidden: true }, h("i", { class: "rec" }), h("div", { class: "meet-text" }, h("div", null, "Taking notes ", this.clock), this.last, this.side), this.endBtn, h("button", { class: "b", type: "button", title: "Stop and throw these notes away", "aria-label": "Throw these notes away", onclick: () => void this.drop() }, icon("trash")));

  constructor(private host: MeetingHost) {}

  async start(): Promise<void> {
    if (this.on || this.busy) return;
    this.busy = true;
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const r = await api.post("meetings/start", {}).catch((e) => (mic.getTracks().forEach((t) => t.stop()), Promise.reject(e)));
      this.id = r.id;
      this.started = performance.now();
      this.words = 0;
      this.lines = [];
      this.queue = [];
      this.on = true;
      this.host.changed(true);
      await this.listen(mic, "me");
      this.others = await this.computerSound();
    } catch (e) {
      if (this.on) await this.close();
      this.busy = false;
      this.host.say(micProblem(e));
      return;
    }
    this.busy = false;
    this.el.hidden = false;
    this.endBtn.disabled = false;
    this.endBtn.textContent = "End and write up";
    this.last.textContent = "";
    this.side.textContent = this.others ? "Your microphone and the computer's sound. Tell the others you're taking notes." : "Only your microphone: I can't hear the computer's sound here. Tell the others you're taking notes.";
    this.tick();
    this.timer = window.setInterval(() => (this.tick(), void this.flush()), 1000);
    this.host.say(this.others ? "I'm taking notes. Let the others know." : "I'm taking notes from your microphone. I can't hear the computer's sound, so the others are only noted if they're in the room. Let them know.");
  }

  private tick() {
    const s = Math.floor((performance.now() - this.started) / 1000);
    this.clock.textContent = `${s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}` : Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  private async listen(stream: MediaStream, who: "me" | "them") {
    const ctx = new AudioContext({ sampleRate: 16000 });
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const cut = new Segments((pcm, at) => {
      this.queue.push({ who, pcm, at });
      // a slow computer falls behind: the oldest waiting stretch goes, not the whole meeting
      if (this.queue.length > 60) this.queue.shift();
      this.working ??= this.work().finally(() => (this.working = null));
    });
    this.cuts.push(cut);
    // this side's clock starts when it does
    cut.skip(((performance.now() - this.started) / 1000) * 16000);
    this.ends.push(() => (stream.getTracks().forEach((t) => t.stop()), void ctx.close().catch(() => {})));
    await micCapture(ctx, stream, (d) => (this.host.busy() ? cut.skip(d.length) : cut.push(d)));
  }

  /** What the computer is playing, in the desktop app. Only the sound: the picture that comes with it is dropped at once. */
  private async computerSound(): Promise<boolean> {
    const w = window as any;
    if (!w.adaDesktop?.meetingSound) return false;
    let stream: MediaStream | null = null;
    // the desktop app calls this back, and answers the browser's question about what to share
    w.__adaSound = async () => {
      stream = await navigator.mediaDevices.getDisplayMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as MediaTrackConstraints, video: { width: 16, height: 16, frameRate: 1 } });
      return true;
    };
    const ok = await w.adaDesktop.meetingSound().catch(() => false);
    delete w.__adaSound;
    const s = stream as MediaStream | null;
    if (!ok || !s) return false;
    for (const v of s.getVideoTracks()) (v.stop(), s.removeTrack(v));
    const track = s.getAudioTracks()[0];
    // on a Mac that hasn't allowed it, the track is there but has already ended
    if (!track || track.readyState === "ended") return track?.stop(), false;
    await this.listen(new MediaStream([track]), "them");
    return true;
  }

  private async work() {
    for (let next = this.queue.shift(); next; next = this.queue.shift()) {
      const text = (await this.host.transcribe(next.pcm).catch(() => "")).trim();
      if (!text || JUNK.test(text)) continue;
      if (next.who === "me" && this.host.mine(text)) continue;
      this.lines.push({ at: next.at, who: next.who, text });
      this.words += text.split(/\s+/).length;
      this.last.textContent = `${next.who === "me" ? "Me" : "Them"}: ${text}`;
    }
  }

  /** Send what's been written so far, so a crash loses seconds and not the meeting. */
  private flush() {
    return (this.flushing = this.flushing.then(async () => {
      const lines = this.lines.splice(0);
      if (!lines.length) return;
      try {
        await api.post(`meetings/${this.id}/lines`, { lines });
      } catch {
        this.lines.unshift(...lines);
      }
    }));
  }

  private async close() {
    clearInterval(this.timer);
    for (const c of this.cuts.splice(0)) c.end();
    for (const f of this.ends.splice(0)) f();
    this.on = false;
    this.others = false;
    this.host.changed(false);
  }

  async stop(): Promise<void> {
    if (!this.on || this.busy) return;
    this.busy = true;
    this.endBtn.disabled = true;
    this.endBtn.textContent = "Writing it up…";
    await this.close();
    await this.working;
    await this.flush();
    try {
      const r = await api.post(`meetings/${this.id}/end`, {});
      if (!r.meeting) this.host.say("I didn't hear anyone speak, so there's nothing to write up.");
      // (what she says about it comes from the server, with the offer to keep the follow-ups)
      else toast(`Meeting notes saved: ${r.meeting.title}`, "mem");
    } catch (e) {
      toast(`Couldn't write up the meeting: ${(e as Error).message}. The words are kept in Console › Meetings.`);
    }
    this.busy = false;
    this.el.hidden = true;
  }

  async drop(): Promise<void> {
    if (!this.on || this.busy) return;
    this.busy = true;
    await this.close();
    this.queue = [];
    await this.working;
    await this.flushing;
    this.lines = [];
    await api.del(`meetings/${this.id}`).catch(() => {});
    this.busy = false;
    this.el.hidden = true;
    toast("Those notes are gone.");
  }
}
