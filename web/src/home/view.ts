import { api } from "../app/api";
import { h, icon } from "../app/dom";

/** The cameras at home in ADA's window: a wall of up to nine, one large, and the quiet watching in the background. */
export interface CamRef { id: string; name: string }

export class HomeCams {
  readonly el = h("section", { class: "homecams", "aria-label": "Your cameras", hidden: true });
  private worker: Worker | null = null;
  private seq = 0;
  private waits = new Map<number, (w: string[] | null) => void>();
  private watched: CamRef[] = [];
  private turn = 0;
  private busy = false;
  private hide = 0;

  constructor() {
    // every watched camera is looked at in turn, one every second and a half
    window.setInterval(() => void this.patrol(), 1500);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(cams: CamRef[]) {
    clearTimeout(this.hide);
    this.el.hidden = false;
    this.el.classList.toggle("one", cams.length === 1);
    this.el.replaceChildren(
      h("header", null, h("h2", null, cams.length === 1 ? cams[0].name : "Your cameras"), h("button", { class: "ib", type: "button", title: "Close", "aria-label": "Close the cameras", onclick: () => this.close() }, icon("close"))),
      h("div", { class: "homecams-grid", style: `--n:${cams.length === 1 ? 1 : cams.length <= 4 ? 2 : 3}` },
        ...cams.map((c) => {
          const says = h("small", null, "Connecting…");
          const img = h("img", { alt: `${c.name}, live`, src: `/api/home/cams/${encodeURIComponent(c.id)}/live?t=${Date.now()}`, onload: () => (says.textContent = "Live"), onerror: () => (says.textContent = "Not answering") }) as HTMLImageElement;
          // a camera that can't be opened says why
          const t = window.setTimeout(() => says.textContent === "Connecting…" && void fetch(`/api/home/cams/${encodeURIComponent(c.id)}/still`).then(async (r) => (r.ok ? null : (says.textContent = (await r.json()).error))).catch(() => {}), 6000);
          img.addEventListener("load", () => clearTimeout(t), { once: true });
          return h("button", { class: "homecam", type: "button", title: cams.length > 1 ? `Make ${c.name} large` : "", onclick: () => cams.length > 1 && this.show([c]) }, img, h("span", null, h("b", null, c.name), says));
        }),
      ),
    );
  }

  close() {
    this.el.hidden = true;
    // taking the pictures away closes their streams
    for (const i of this.el.querySelectorAll("img")) i.src = "";
    this.el.replaceChildren();
  }

  /** Someone came: their picture for a few seconds, unless something is open already. */
  seen(m: { id: string; name: string }) {
    if (this.open) return;
    this.el.hidden = false;
    this.el.classList.add("one");
    this.el.replaceChildren(h("header", null, h("h2", null, m.name), h("button", { class: "ib", type: "button", title: "Close", "aria-label": "Close", onclick: () => this.close() }, icon("close"))), h("div", { class: "homecams-grid", style: "--n:1" }, h("div", { class: "homecam" }, h("img", { alt: `What the camera saw at ${m.name}`, src: `/api/home/seen/${encodeURIComponent(m.id)}` }))));
    this.hide = window.setTimeout(() => this.close(), 15_000);
  }

  /** Which cameras to keep an eye on. */
  async refresh() {
    try {
      const v = await api.get("home");
      this.watched = v.cams.filter((c: any) => c.watch.length);
    } catch {
      this.watched = [];
    }
  }

  /** What is in this picture? Null when the model can't run here. */
  private detect(jpg: Blob): Promise<string[] | null> {
    if (!this.worker) {
      this.worker = new Worker(new URL("./detect.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e) => (this.waits.get(e.data.id)?.(e.data.what ?? null), this.waits.delete(e.data.id));
      this.worker.onerror = () => (this.waits.forEach((f) => f(null)), this.waits.clear());
    }
    const id = ++this.seq;
    return new Promise((ok) => {
      this.waits.set(id, ok);
      setTimeout(() => this.waits.has(id) && (this.waits.delete(id), ok(null)), 20_000);
      this.worker!.postMessage({ id, jpg });
    });
  }
  private async still(id: string): Promise<Blob> {
    const r = await fetch(`/api/home/cams/${encodeURIComponent(id)}/still`);
    if (!r.ok) throw new Error("no picture");
    return r.blob();
  }

  /** ADA was asked what is there now. */
  async look(ask: string, cam: string) {
    const what = await this.still(cam).then((j) => this.detect(j), () => null);
    await api.post("home/saw", { ask, what }).catch(() => {});
  }

  private async patrol() {
    if (this.busy || !this.watched.length) return;
    this.busy = true;
    const c = this.watched[this.turn++ % this.watched.length];
    try {
      const jpg = await this.still(c.id);
      const what = await this.detect(jpg);
      if (what?.length) await fetch(`/api/home/seen/${encodeURIComponent(c.id)}?what=${what.map(encodeURIComponent).join(",")}`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: jpg });
    } catch {
      // not answering: leave it alone for a while
      await new Promise((r) => setTimeout(r, 4000));
    } finally {
      this.busy = false;
    }
  }
}
