/**
 * A face that moves, made of the model itself. Nothing is painted on it: her lids are her own skin sliding down over
 * her own eyes, her lips part along a cut in her own mesh, and behind them are teeth and a tongue. What each muscle
 * does to each point of her was worked out from the model once (body.json and rig.bin); this only says how hard each
 * of them pulls. The faces she makes are the same as ever (see face.ts); here each is a handful of muscles.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, SRGBColorSpace, type SkinnedMesh, type Texture } from "three";
import { PAINTED, openness, type Look, type Mix, type Painted } from "./face";
import { clamp, mix } from "./gl";

export interface RigMeta {
  /** the points that move: where they begin in the model, and how many there are */
  first: number;
  count: number;
  /** the plane the face is measured in: metres to her left at its left edge, its top, and metres to a unit */
  px: [number, number, number];
  /** how far forward her face stands: columns, rows, units to a cell, metres to the full scale */
  height: [number, number, number, number];
  /** each muscle: its name, how many points it moves, and its largest reach (metres for a pull of one) */
  fields: [string, number, number][];
  /** R is her right eye, on your left */
  eyes: Record<"R" | "L", { box: [number, number, number, number]; iris: [number, number, number] }>;
  mouth: { x: number[]; u: number[]; l: number[] };
}
type Pull = Partial<Record<string, number>>;

/** Each face as muscles, for lips, in units a quarter of a millimetre wide. `teeth` is how much of her open smile shows. */
const LIPS: Record<Painted, { teeth?: number; jaw?: number; wide?: number; raise?: number; /** her right corner more than her left */ skew?: number; purse?: number; up?: number; down?: number; cheeks?: number; nose?: number }> = {
  smile: { teeth: 0.85, raise: 2, cheeks: 5 },
  grin: { teeth: 1, wide: 6, raise: 6, cheeks: 9 },
  content: {},
  wink: { teeth: 0.6, raise: 3, skew: 5, cheeks: 6 },
  surprised: { jaw: 50, wide: -48, raise: -14, purse: 0.3 },
  laugh: { teeth: 0.9, jaw: 44, wide: 4, raise: 8, cheeks: 13 },
  sad: { raise: -26, wide: -10 },
  angry: { raise: -21, wide: -4, nose: 5 },
  skeptical: { raise: -12, skew: 9 },
  sleepy: { raise: -9, jaw: 3 },
  confused: { raise: -15, wide: -26, purse: 0.5 },
  excited: { teeth: 0.8, jaw: 38, raise: 5, cheeks: 9 },
  disgusted: { raise: -18, up: 7, nose: 11, cheeks: 5 },
  scared: { teeth: 0.3, jaw: 22, wide: 9, raise: -18 },
  smug: { raise: 0, skew: 10 },
};
/** The same for brows: inner and outer end up, and drawn together; her right one and her left one. */
const BROWS: Record<Painted, [inR: number, outR: number, inL: number, outL: number, frown: number]> = {
  smile: [0, 0, 0, 0, 0], grin: [6, 8, 6, 8, 0], content: [4, 4, 4, 4, 0], wink: [-4, -4, 8, 12, 0], surprised: [32, 32, 32, 32, 0], laugh: [10, 10, 10, 10, 0],
  sad: [30, -8, 30, -8, 6], angry: [-30, 6, -30, 6, 16], skeptical: [-16, -10, 14, 28, 4], sleepy: [-3, -10, -3, -10, 0], confused: [20, 14, -16, -4, 8], excited: [24, 26, 24, 26, 0],
  disgusted: [-20, -6, -20, -6, 10], scared: [34, 10, 34, 10, 6], smug: [-6, -2, 10, 20, 0],
};
const MERRY = PAINTED.indexOf("laugh");

/** What each muscle does for a look, in the units of the plane. `size` is this face's size against ADA's; `made` how she was made: smiling with her teeth (1) or with her lips closed (0). Pure. */
export function pulls(l: Look, size: number, made: 0 | 1, rest: { lids: number; raise: number }): Pull {
  const p: Pull = {}, add = (k: string, v: number) => (p[k] = (p[k] ?? 0) + v);
  const sum = { teeth: 0, jaw: 0, wide: 0, raise: 0, skew: 0, purse: 0, up: 0, down: 0, cheeks: 0, nose: 0 };
  let shy = 0;
  PAINTED.forEach((n, i) => {
    const f = LIPS[n], w = l.lips[i];
    for (const k in f) sum[k as keyof typeof sum] += (f as Record<string, number>)[k] * w;
    if (!f.teeth) shy += w;
    const b = BROWS[n], t = l.top[i] * size;
    add("browInR", b[0] * t), add("browOutR", b[1] * t), add("browInL", b[2] * t), add("browOutL", b[3] * t), add("frownR", b[4] * t), add("frownL", b[4] * t);
  });
  if (made) p.close = 1.05 * (1 - sum.teeth);
  else (sum.up += 11 * sum.teeth), (sum.down += 25 * sum.teeth), (sum.wide += 9 * sum.teeth), (sum.raise += 9 * sum.teeth);
  sum.raise += rest.raise * shy;
  for (const k of ["jaw", "up", "down", "cheeks", "nose"] as const) p[k] = sum[k] * size;
  p.teeth = sum.teeth;
  p.purse = Math.max(0, sum.purse) * size * 100;
  p.wideR = p.wideL = sum.wide * size;
  // she was made smiling: to look sad her mouth has further to go
  if (made && sum.raise < 0) sum.raise *= 2.1;
  p.raiseR = (sum.raise + sum.skew) * size;
  p.raiseL = (sum.raise - sum.skew) * size;
  // the names on the look are as you see her: L is the eye on your left, which is her right one
  for (const [side, lids, shut, brow] of [["R", l.lidL, l.shutL, l.browL], ["L", l.lidR, l.shutR, l.browR]] as [string, Mix, number, number][]) {
    const open = openness(lids, clamp(shut)), merry = clamp(lids[MERRY] * 1.4) * (1 - clamp(shut)) + clamp(lids[MERRY]) * clamp(shut), wide = Math.max(0, open - 1);
    const c = open >= 1 ? rest.lids * (1 - clamp(wide / 0.35)) - 0.05 * clamp(wide / 0.35) : 1 - open * (1 - rest.lids), low = mix(0.17, 0.52, merry);
    p[`shut${side}`] = c * (1 - low);
    p[`low${side}`] = c * low;
    add(`browIn${side}`, brow * 15 * size), add(`browOut${side}`, brow * 17 * size);
  }
  return p;
}

/** where an iris is in the picture of her eyes, a hair inside its edge so that nothing beside it bleeds in */
const IRIS = (u: number, v: number, n: number): [number, number] => [0.504 + u * 0.367, n * 0.5 + 0.005 + v * 0.49];

export class FaceRig {
  private base: Float32Array;
  private sum: Float32Array;
  private at: BufferAttribute;
  private fields = new Map<string, { ids: Uint16Array; d: Float32Array }>();
  private high: Uint16Array;
  private lids: Uint8Array;
  private group = new Group();
  private eyes: { side: "R" | "L"; iris: Mesh; rest: Float32Array }[] = [];
  private inner: { at: BufferAttribute; rest: Float32Array; low: number; deep?: true }[] = [];
  private art = new Map<string, Texture>();
  private irisArt: MeshBasicMaterial[] = [];
  private shown = "";
  private made: 0 | 1;
  private size: number;

  constructor(private m: RigMeta, bin: ArrayBuffer, mesh: SkinnedMesh, eyes: Texture, private rest = { lids: 0.12, raise: -7 }) {
    const [cols, rows] = m.height;
    let o = cols * rows * 2;
    this.high = new Uint16Array(bin.slice(0, o));
    for (const [name, n, top] of m.fields) {
      const ids = new Uint16Array(bin.slice(o, (o += n * 2))), q = new Int16Array(bin.slice(o, (o += n * 6)));
      this.fields.set(name, { ids, d: Float32Array.from(q, (v) => (v / 32767) * top) });
    }
    this.lids = new Uint8Array(bin, o, m.count);
    this.at = mesh.geometry.getAttribute("position") as BufferAttribute;
    this.base = (this.at.array as Float32Array).slice(m.first * 3, (m.first + m.count) * 3);
    this.sum = new Float32Array(this.base.length);
    this.made = (this.fields.get("close")?.ids.length ?? 0) > 0 ? 1 : 0;
    this.size = (m.mouth.x.at(-1)! - m.mouth.x[0]) / 340;
    // eyes and teeth belong to her head and go where it goes
    const i = mesh.skeleton.bones.findIndex((b) => b.name === "Head");
    this.group.matrixAutoUpdate = false;
    this.group.matrix.copy(mesh.skeleton.boneInverses[i]);
    mesh.skeleton.bones[i].add(this.group);
    eyes.colorSpace = SRGBColorSpace;
    eyes.flipY = false;
    (["R", "L"] as const).forEach((side, n) => this.eye(side, n, eyes));
    this.mouth();
  }

  /** how far forward her face stands at a point of the plane, in metres */
  private z(x: number, y: number): number {
    const [cols, rows, cell, full] = this.m.height, u = clamp(x / cell, 0, cols - 1.001), v = clamp(y / cell, 0, rows - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, h = this.high, k = j * cols + i;
    return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + cols] * (1 - a) + h[k + cols + 1] * a) * b) * (full / 65535);
  }
  /**
   * How far back something lies that is `by` under her skin there. Where her face turns away toward the temple, straight
   * back is mostly along the skin: it has to go further, or it comes through when she is seen from the side.
   */
  private under(x: number, y: number, by: number): number {
    const e = 7, r = this.m.px[2] * e * 2, dx = (this.z(x + e, y) - this.z(x - e, y)) / r, dy = (this.z(x, y + e) - this.z(x, y - e)) / r;
    return by * Math.min(5, Math.sqrt(1 + (dx * dx + dy * dy) * 1.6));
  }
  private put(out: Float32Array | number[], i: number, x: number, y: number, z: number) {
    const [x0, top, r] = this.m.px;
    out[i * 3] = x0 + (x + 0.5) * r; out[i * 3 + 1] = top - (y + 0.5) * r; out[i * 3 + 2] = z;
  }
  private sheet(cols: number, rows: number, at: (u: number, v: number) => [number, number, number], material: MeshBasicMaterial, uv?: (u: number, v: number) => [number, number], shade?: (u: number, v: number) => [number, number, number]): Mesh {
    const n = cols * rows, p = new Float32Array(n * 3), t = new Float32Array(n * 2), c = shade ? new Float32Array(n * 3) : null, ix: number[] = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i, u = i / (cols - 1), v = j / (rows - 1), q = at(u, v);
        this.put(p, k, q[0], q[1], q[2]);
        if (uv) t.set(uv(u, v), k * 2);
        if (c) c.set(shade!(u, v), k * 3);
        if (i < cols - 1 && j < rows - 1) ix.push(k, k + cols, k + 1, k + 1, k + cols, k + cols + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(p, 3));
    if (uv) g.setAttribute("uv", new BufferAttribute(t, 2));
    if (c) g.setAttribute("color", new BufferAttribute(c, 3));
    g.setIndex(ix);
    const mesh = new Mesh(g, material);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  /** The white of an eye, and the iris that glides over it: both lie just behind her lids, and the lids hide what they cover. */
  private eye(side: "R" | "L", n: number, art: Texture) {
    const e = this.m.eyes[side], [x0, y0, x1, y1] = e.box, [cx, cy, q] = e.iris, v0 = n * 0.5;
    this.sheet(31, 23, (u, v) => { const x = mix(x0, x1, u), y = mix(y0, y1, v); return [x, y, this.z(x, y) - this.under(x, y, 0.0021)]; }, new MeshBasicMaterial({ map: art }), (u, v) => [u * 0.496 + 0.002, v0 + v * 0.496 + 0.002]);
    const m = new MeshBasicMaterial({ map: art, transparent: true, depthWrite: false });
    const iris = this.sheet(11, 11, (u, v) => { const x = cx + (u * 2 - 1) * q, y = cy + (v * 2 - 1) * q; return [x, y, this.z(x, y) - this.under(x, y, 0.0012)]; }, m, (u, v) => IRIS(u, v, n));
    this.irisArt.push(m);
    this.eyes.push({ side, iris, rest: new Float32Array([cx, cy, q]) });
  }

  /** The inside of her mouth. The lower teeth and the tongue go down with her jaw. */
  private mouth() {
    const { x, u: up, l: low } = this.m.mouth, a = x[0], b = x.at(-1)!, s = this.size;
    const line = (list: number[]) => (t: number) => { const k = clamp(t) * (list.length - 1), i = Math.min(list.length - 2, k | 0); return mix(list[i], list[i + 1], k - i); };
    const U = line(up), L = line(low), front = (t: number) => this.z(mix(a, b, t), (U(t) + L(t)) / 2), plain = () => new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
    const lin = (r: number, g: number, bl: number): [number, number, number] => [(r / 255) ** 2.2, (g / 255) ** 2.2, (bl / 255) ** 2.2];
    const throat = this.sheet(17, 7, (t, v) => [mix(a - 2, b + 2, t), mix(U(t) - 18 * s, L(t) + 16 * s, v), front(t) - 0.015 - 0.012 * Math.sin(Math.PI * t)], plain(), undefined, (_t, v) => lin(mix(58, 88, v), mix(16, 26, v), mix(20, 32, v)));
    const arc = (t: number) => 1 - (2 * t - 1) ** 2, tooth = (k: number, side: number) => { const c = (1 - 0.34 * side ** 4) * k; return lin(250 * c, 246 * c, 240 * c); };
    // the upper row: as deep as her smile shows it, shallower toward the corners
    const T = (t: number) => mix(0.045, 0.955, t);
    const row = this.sheet(23, 5, (t, v) => { const q = T(t), top = U(q) - 12 * s; return [mix(a, b, q), mix(top, U(q) + Math.min(44 * s, L(q) - U(q) > 4 ? L(q) - U(q) + 9 : 32 * s * arc(q) ** 0.35 + 2), v), front(q) - 0.0052 - 0.004 * (1 - arc(q))]; }, plain(), undefined, (t, v) => tooth(mix(0.93, 1, v), Math.abs(2 * t - 1)));
    const down: Mesh[] = [
      this.sheet(21, 4, (t, v) => { const q = mix(0.13, 0.87, t), y = L(q) - 20 * s; return [mix(a, b, q), mix(y, y + 26 * s, v), front(q) - 0.0095 - 0.003 * (1 - arc(q))]; }, plain(), undefined, (t, v) => tooth(mix(0.94, 0.84, v), Math.abs(2 * t - 1))),
      this.sheet(13, 7, (t, v) => { const q = mix(0.24, 0.76, t), r = Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)); return [mix(a, b, q), L(0.5) + mix(4 - 17 * r, 18, v) * s, front(0.5) - 0.0135 + 0.004 * Math.sin(Math.PI * v) * r]; }, plain(), undefined, (t, v) => { const k = 1 - 0.16 * Math.abs(2 * t - 1) - 0.1 * v; return lin(206 * k, 104 * k, 104 * k); }),
    ];
    for (const d of [throat, row, ...down]) { const at = d.geometry.getAttribute("position") as BufferAttribute; this.inner.push({ at, rest: (at.array as Float32Array).slice(), low: d === row ? 0 : 1, ...(d === throat ? { deep: true as const } : {}) }); }
  }

  /** hearts, stars and dizzy rings in her eyes, drawn when they are first wanted */
  private odd(kind: "heart" | "star" | "dizzy"): Texture {
    let t = this.art.get(kind);
    if (t) return t;
    const c = document.createElement("canvas"), g = c.getContext("2d")!;
    c.width = c.height = 128;
    g.translate(64, 64);
    g.beginPath();
    if (kind === "heart") (g.moveTo(0, 46), g.bezierCurveTo(-74, -6, -44, -58, 0, -24), g.bezierCurveTo(44, -58, 74, -6, 0, 46), (g.fillStyle = "#e8385f"), g.fill());
    else if (kind === "star") { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 24 : 56; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fillStyle = "#f6b83c"; g.fill(); }
    else { for (let a = 0; a < 18; a += 0.15) g.lineTo(Math.cos(a) * a * 3, Math.sin(a) * a * 3); g.strokeStyle = "#3a2018"; g.lineWidth = 7; g.stroke(); }
    t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.flipY = false;
    this.art.set(kind, t);
    return t;
  }

  /** Make this face. */
  set(l: Look) {
    const p = pulls(l, this.size, this.made, this.rest), { base, sum, m } = this, out = this.at.array as Float32Array, f = m.first * 3;
    sum.fill(0);
    for (const [name, { ids, d }] of this.fields) {
      const k = p[name] ?? 0;
      if (Math.abs(k) < 1e-4) continue;
      for (let i = 0; i < ids.length; i++) { const v = ids[i] * 3, w = i * 3; sum[v] += d[w] * k; sum[v + 1] += d[w + 1] * k; sum[v + 2] += d[w + 2] * k; }
    }
    const [x0, top, r] = m.px;
    for (let v = 0; v < m.count; v++) {
      const i = v * 3, x = base[i], y = base[i + 1], dx = sum[i], dy = sum[i + 1];
      let z = base[i + 2] + sum[i + 2];
      // a lid slides over the round of the eye, it doesn't fall straight down in front of it; and skin drawn sideways follows the round of her cheek
      const how = this.lids[v];
      if (how && (dx || (how & 1 && dy))) z += this.z((x + dx - x0) / r - 0.5, (top - y - (how & 1 ? dy : 0)) / r - 0.5) - this.z((x - x0) / r - 0.5, (top - y) / r - 0.5);
      out[f + i] = x + dx; out[f + i + 1] = y + dy; out[f + i + 2] = z;
    }
    this.at.addUpdateRange(f, m.count * 3);
    this.at.needsUpdate = true;
    for (const e of this.eyes) {
      const [cx, cy, q] = e.rest, a = e.iris.geometry.getAttribute("position") as BufferAttribute, big = l.eyes ? 1 : mix(1, l.pupil, 0.4), X = cx + clamp(l.gx, -1, 1) * q * 0.3, Y = cy + clamp(l.gy, -1, 1) * q * 0.2;
      for (let j = 0; j < 11; j++) for (let i = 0; i < 11; i++) { const x = X + (i / 5 - 1) * q * big, y = Y + (j / 5 - 1) * q * big; this.put(a.array as Float32Array, j * 11 + i, x, y, this.z(x, y) - this.under(x, y, 0.0012)); }
      a.needsUpdate = true;
    }
    if (l.eyes !== this.shown) {
      this.shown = l.eyes;
      const own = this.own ??= this.irisArt[0].map!;
      this.irisArt.forEach((mat, n) => {
        mat.map = l.eyes ? this.odd(l.eyes) : own;
        const uv = this.eyes[n].iris.geometry.getAttribute("uv") as BufferAttribute;
        for (let j = 0; j < 11; j++) for (let i = 0; i < 11; i++) l.eyes ? uv.setXY(j * 11 + i, i / 10, j / 10) : uv.setXY(j * 11 + i, ...IRIS(i / 10, j / 10, n));
        uv.needsUpdate = true;
        mat.needsUpdate = true;
      });
    }
    // behind closed lips the teeth keep back; the lower ones go down with her jaw, and a small round mouth shows few of them
    const jaw = p.jaw ?? 0, gap = this.made ? 1 - (p.close ?? 0) : (p.down ?? 0) / 25, back = 0.012 * (1 - clamp(gap * 6 + jaw / 6)), narrow = clamp(1 + ((p.wideR ?? 0) * 0.95) / (170 * this.size), 0.45, 1.03), tuck = (1 - clamp((p.teeth ?? 0) * 1.4)) * 30 * this.size * r;
    const mx = x0 + ((m.mouth.x[0] + m.mouth.x.at(-1)!) / 2 + 0.5) * r, drop = Math.max(0, jaw + (this.made ? -(p.close ?? 0) * 10 : 0)) * r;
    for (const t of this.inner) {
      const a = t.at.array as Float32Array;
      for (let i = 0; i < a.length; i += 3) { a[i] = mx + (t.rest[i] - mx) * narrow; a[i + 1] = t.rest[i + 1] + (t.deep ? -drop * (((i / 51) | 0) / 6) : t.low ? -drop - tuck * 0.6 : tuck); a[i + 2] = t.rest[i + 2] - back; }
      t.at.needsUpdate = true;
    }
  }
  private own?: Texture;
}
