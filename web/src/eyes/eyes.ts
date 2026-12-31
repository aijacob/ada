import { api } from "../app/api";
import type { Camera } from "../app/camera";
import type { OwnModel } from "../../../src/eyes/index";
import type { Saw } from "../../../src/eyes/say";

/** ADA's recognition in the window: takes the picture, has the worker look, and hands the names back. */
export class Eyes {
  private worker: Worker | null = null;
  private waits = new Map<number, { ok: (s: Saw) => void; no: (e: Error) => void }>();
  private seq = 0;
  private own: OwnModel | null | undefined;
  /** how long the last look took, in milliseconds */
  lastMs = 0;

  /** `recognised` gets the names of what was found, the surest and nearest first. */
  constructor(private camera: () => Camera, private recognised: (names: string[]) => void = () => {}) {}

  /** The person's own model changed (or went). */
  forgetOwn() {
    this.own = undefined;
  }
  private async ownModel(): Promise<OwnModel | null> {
    if (this.own === undefined) this.own = await api.get("eyes").then((v: any) => (v.useOwn ? v.own : null), () => null);
    return this.own ?? null;
  }

  async see(img: ImageBitmap, o: { hand?: { x: number; y: number; size: number } | null; kind?: string; of?: string } = {}): Promise<Saw> {
    if (!this.worker) {
      const w = (this.worker = new Worker(new URL("./eyes.worker.ts", import.meta.url), { type: "module" }));
      w.onmessage = (e) => {
        const x = this.waits.get(e.data.id);
        this.waits.delete(e.data.id);
        if (e.data.saw) (this.lastMs = e.data.ms), x?.ok(e.data.saw);
        else x?.no(new Error(e.data.error));
      };
      w.onerror = (e) => {
        for (const x of this.waits.values()) x.no(new Error(e.message || "the models didn't start"));
        this.waits.clear();
        w.terminate();
        this.worker = null;
      };
    }
    const id = ++this.seq, own = await this.ownModel();
    return new Promise<Saw>((ok, no) => {
      this.waits.set(id, { ok, no });
      this.worker!.postMessage({ id, img, hand: o.hand ?? null, kind: o.kind ?? "see", of: o.of ?? "", own }, [img]);
    }).then((saw) => {
      // the painted ones hear of it: they may have one of those as well (web/src/ada/crew.ts)
      const sure = (l: Saw["things"] | null | undefined, from: number) => (l ?? []).filter((t) => t.score >= from).map((t) => t.name);
      this.recognised([...sure(saw.held?.slice(0, 1), 0.16), ...sure(saw.own?.items?.slice(0, 1), 0.5), ...(o.hand ? [] : [...sure(saw.things, 0.6), ...sure(saw.whole.slice(0, 1), 0.3)])]);
      return saw;
    });
  }

  /** ADA was asked to look, at what the camera shows or at a picture she has. */
  async answer(m: { ask: string; source: "camera" | "picture"; url?: string; kind: string; of?: string }) {
    const say = (body: object) => api.post("eyes/saw", { ask: m.ask, ...body }).catch(() => {});
    try {
      let img: ImageBitmap, hand: { x: number; y: number; size: number } | null = null;
      if (m.source === "camera") {
        const s = await this.camera().still();
        if (!s) return void say({ error: "off" });
        this.camera().flash("looking");
        img = s.img;
        hand = m.kind === "what" || m.kind === "tell" ? s.hand : null;
      } else {
        const r = await fetch(m.url!);
        if (!r.ok) return; // another window had it
        img = await createImageBitmap(await r.blob(), { imageOrientation: "from-image" });
      }
      await say({ saw: await this.see(img, { hand, kind: m.kind, of: m.of }) });
    } catch (e) {
      await say({ error: (e as Error).message });
    }
  }
}
