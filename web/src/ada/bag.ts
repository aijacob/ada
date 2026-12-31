/**
 * Her beanbag. It is drawn once in grey and dyed here;
 * it lies in two layers, one behind her and its near side in front, so she sinks into it. It gives
 * when she drops into it and fills out again when she gets up.
 */
import { clamp, Spring, step } from "./gl";

/** where each picture is on bag.webp: x, y, width, height */
export const BAG: Record<string, [number, number, number, number]> = { bag: [0, 0, 800, 640], sat: [805, 0, 800, 640], front: [0, 645, 800, 640] };
/** the ground, the middle of the seat, and how high the seat is, on its picture */
const GROUND = 596, SEAT = 448;
export const BAG_COLOURS: Record<string, [string, [number, number, number]]> = { violet: ["Violet", [116, 78, 190]], clay: ["Clay", [206, 108, 78]], teal: ["Teal", [46, 128, 130]], mustard: ["Mustard", [222, 168, 62]], slate: ["Slate", [92, 98, 120]] };
/** painting pixels to a pixel of the bag's picture */
export const BAG_K = 1.02;

export class Bag {
  private back = document.createElement("canvas");
  private front = document.createElement("canvas");
  private shade = document.createElement("div");
  private art: HTMLImageElement;
  private dyed: Record<string, HTMLCanvasElement> = {};
  private colour = "";
  private k = 0;
  /** how deep it is pressed: 0 empty, 1 she is in it */
  private deep = new Spring(0, 90, 13);
  private sq = new Spring(0, 260, 11);
  private was = "";
  /** the middle of the bag on the floor, in the host's pixels */
  x = 0;
  /** how far it is off the floor, and how it tips while somebody carries it (degrees) */
  lift = 0;
  lean = 0;
  /** which way she faces when she sits in it: 1 right, -1 left */
  dir: 1 | -1 = -1;

  constructor(host: HTMLElement, art: HTMLImageElement, before: HTMLElement) {
    this.art = art;
    this.shade.className = "bag-shade";
    Object.assign(this.shade.style, { position: "absolute", left: "0", top: "0", borderRadius: "50%", background: "radial-gradient(closest-side, rgba(6,0,18,.62), rgba(6,0,18,.3) 62%, transparent)", pointerEvents: "none" });
    for (const c of [this.back, this.front]) Object.assign(c.style, { position: "absolute", left: "0", top: "0", pointerEvents: "none", transformOrigin: `50% ${(GROUND / 640) * 100}%` });
    this.back.className = "bag-back";
    this.front.className = "bag-front";
    for (const [e, z] of [[this.shade, 1], [this.back, 1], [this.front, 5]] as [HTMLElement, number][]) e.style.zIndex = String(z);
    host.insertBefore(this.shade, before);
    host.insertBefore(this.back, before);
    before.after(this.front);
  }
  dispose() {
    for (const e of [this.back, this.front, this.shade]) e.remove();
  }

  /** The grey becomes a colour: deep in the folds, a little lighter where the light falls. */
  private dye(name: string) {
    const c = (BAG_COLOURS[name] ?? BAG_COLOURS.violet)[1].map((v) => v / 255), M = 0.808;
    for (const part of ["bag", "sat", "front"]) {
      const [x, y, w, h] = BAG[part], e = document.createElement("canvas");
      e.width = w; e.height = h;
      const g = e.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(this.art, x, y, w, h, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h), px = d.data;
      const table = Array.from({ length: 256 }, (_, i) => {
        const s = i / 255, k = 0.42 + 0.58 * Math.pow(clamp(s / M), 1.1), up = Math.pow(clamp((s - M) / (1 - M)), 1.3) * 0.42;
        return c.map((v) => Math.round((v * k + (1 - v) * up) * 255));
      });
      for (let i = 0; i < px.length; i += 4) if (px[i + 3]) [px[i], px[i + 1], px[i + 2]] = table[px[i]];
      g.putImageData(d, 0, 0);
      this.dyed[part] = e;
    }
    this.colour = name;
    this.was = "";
  }

  /** Something lands on it, or leaves it. */
  thump(hard: number) {
    this.sq.v -= hard;
  }
  get width() {
    return 620 * this.k;
  }
  hit(px: number, py: number, floor: number): boolean {
    const u = Math.abs(px - this.x) / (this.width / 2), v = (floor - py) / (430 * this.k);
    return v > 0 && u < 0.92 && v < 0.98 - 0.55 * clamp(((px - this.x) * this.dir) / (this.width / 2) + 0.35);
  }

  /** `s` is host pixels for a pixel of her painting; `full`: she (or the cat) is in it. */
  draw(dt: number, s: number, floor: number, colour: string, full: number, dpr: number, on: boolean) {
    for (const e of [this.back, this.front, this.shade]) e.style.display = on ? "" : "none";
    if (!on) return;
    if (colour !== this.colour) this.dye(colour);
    this.k = s * BAG_K;
    const deep = clamp(this.deep.to(full, dt)), sq = this.sq.to(0, dt), w = Math.ceil(800 * this.k), h = Math.ceil(640 * this.k);
    const key = `${w} ${Math.round(deep * 40)} ${dpr}`;
    if (key !== this.was) {
      this.was = key;
      for (const [c, parts] of [[this.back, [["bag", 1 - step(0.2, 0.9, deep)], ["sat", step(0, 0.7, deep)]]], [this.front, [["front", step(0.15, 0.6, deep)]]]] as [HTMLCanvasElement, [string, number][]][]) {
        c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
        c.style.width = `${w}px`; c.style.height = `${h}px`;
        const g = c.getContext("2d")!;
        g.imageSmoothingQuality = "high";
        for (const [n, a] of parts) if (a > 0.01) (g.globalAlpha = a), g.drawImage(this.dyed[n], 0, 0, c.width, c.height);
      }
    }
    const wide = 1 - sq * 0.55, tall = 1 + sq, at = `translate(${this.x - w / 2}px, ${floor - this.lift - GROUND * this.k}px) rotate(${this.lean.toFixed(2)}deg) scale(${(this.dir * wide).toFixed(4)}, ${tall.toFixed(4)})`;
    this.back.style.transform = this.front.style.transform = at;
    // the higher it is, the fainter and wider its shadow on the floor
    const up = Math.min(1, this.lift / (900 * this.k)), sw = 700 * this.k * wide * (1 + up * 0.25), sh = 74 * this.k;
    this.shade.style.opacity = String(1 - 0.75 * up);
    this.shade.style.width = `${sw}px`;
    this.shade.style.height = `${sh}px`;
    this.shade.style.transform = `translate(${this.x - sw / 2 + 16 * this.k}px, ${floor - sh * 0.62}px)`;
  }
  /** from the middle of the bag to where the middle of her seat is */
  get seat() {
    return (SEAT - 400) * this.k * this.dir;
  }
}
