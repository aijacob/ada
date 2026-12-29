/**
 * What her face says: how much of each painted expression goes into her brows, her lids and her mouth,
 * and which of them make the shapes of speech. The net that bends the paintings is in mask.ts; what is
 * still drawn by hand (the lid that comes down when you see her from the side, the cat) is here.
 */
import { clamp, mix, step, type Sheet } from "./gl";

/** The shape of a mouth. Everything 0 is a small closed mouth. */
export interface Mouth {
  /** how far open, 0 to 1 */
  o: number;
  /** wide (1) or narrow (-1) */
  w: number;
  /** rounded and pushed forward, as in "oo" */
  r: number;
  /** upper and lower teeth showing */
  up: number;
  lo: number;
  /** the tongue: 0 down, 1 between the teeth */
  t: number;
  /** lower lip under the upper teeth, as in "f" */
  f: number;
  /** lips pressed together, as in "m" */
  p: number;
  /** corners up (1) or down (-1) */
  s: number;
  /** one corner higher than the other */
  sk: number;
}
export const MOUTH: Mouth = { o: 0, w: 0, r: 0, up: 0, lo: 0, t: 0, f: 0, p: 0, s: 0.45, sk: 0 };

/** Her painted expressions. Every face she makes is one of them, or a blend of a few. */
export const PAINTED = ["smile", "grin", "content", "wink", "surprised", "laugh", "sad", "angry", "skeptical", "sleepy", "confused", "excited", "disgusted", "scared", "smug"] as const;
export type Painted = (typeof PAINTED)[number];
export type Blend = Painted | Partial<Record<Painted, number>>;
const ID = Object.fromEntries(PAINTED.map((n, i) => [n, i])) as Record<Painted, number>;
/** how much of each painting, adding up to one */
export type Mix = Float32Array;

export interface Look {
  /** brows and forehead, the lids of each eye, and the mouth: each with its own blend of the paintings */
  top: Mix;
  lidL: Mix;
  lidR: Mix;
  lips: Mix;
  /** lids coming down on top of that: 0 not at all, 1 shut */
  shutL: number;
  shutR: number;
  gx: number;
  gy: number;
  pupil: number;
  /** a brow lifted a little more (1) or less (-1) */
  browL: number;
  browR: number;
  blush: number;
  tear: number;
  eyes: "" | "heart" | "star" | "dizzy";
  mouth: Mouth;
}
export const mixOf = (b: Blend): Mix => {
  const m = new Float32Array(PAINTED.length);
  if (typeof b === "string") return (m[ID[b]] = 1), m;
  let sum = 0;
  for (const [n, w] of Object.entries(b)) (m[ID[n as Painted]] = w!), (sum += w!);
  return m.map((x) => x / (sum || 1));
};
export const newLook = (): Look => ({ top: mixOf("smile"), lidL: mixOf("smile"), lidR: mixOf("smile"), lips: mixOf("content"), shutL: 0, shutR: 0, gx: 0, gy: 0, pupil: 1, browL: 0, browR: 0, blush: 0, tear: 0, eyes: "", mouth: { ...MOUTH } });

/** how far the eyes are open on each painting (1 as she normally looks at you), and which mouths are open */
const OPEN: Record<Painted, number> = { smile: 1, grin: 1, content: 0, wink: 0.9, surprised: 1.35, laugh: 0, sad: 1, angry: 0.85, skeptical: 0.75, sleepy: 0.34, confused: 1.1, excited: 1.3, disgusted: 0.6, scared: 1.35, smug: 0.42 };
export const OPEN_MOUTH: readonly Painted[] = ["smile", "grin", "surprised", "laugh", "excited", "disgusted", "scared"];
/** what a side view needs to know: how open her eye is, and whether it smiles while it closes */
export const openness = (lids: Mix, shut: number) => PAINTED.reduce((n, p, i) => n + OPEN[p] * lids[i], 0) * (1 - shut);

/** Lids this far open (1 as normal, 0 shut): on the way down they pass through the heavy, sleepy ones. */
export function lidsAt(open: number, from: Mix = mixOf("smile"), to: Painted = "content"): Mix {
  const m = new Float32Array(PAINTED.length), o = clamp(open), half = to === "content" ? OPEN.sleepy : 0;
  const up = o >= half ? (half ? (o - half) / (1 - half) : o) : 0, mid = half ? (o >= half ? 1 - up : o / half) : 0;
  for (let i = 0; i < m.length; i++) m[i] = from[i] * up;
  m[ID.sleepy] += mid;
  m[ID[to]] += 1 - up - mid;
  return m;
}

/**
 * Which of her painted mouths make this shape. The closed one is the mood she speaks in: the open
 * ones follow it, so that sad words don't come out of a grin.
 */
export function lipsOf(m: Partial<Mouth>, closed: Mix = mixOf("content"), toothy: Painted = "smile", alsoOpen?: Painted): Mix {
  const { o = 0, w = 0, r = 0, up = 0, lo = 0, f = 0 } = m, out = new Float32Array(PAINTED.length);
  const gloomy = clamp(closed[ID.sad] + closed[ID.angry] + closed[ID.confused] * 0.6 + closed[ID.disgusted] + closed[ID.scared]), glad = 1 - gloomy;
  let round = clamp(r) * clamp(0.08 + o * 1.5), jaw = (1 - clamp(r)) * clamp(o * 1.15);
  const most = Math.max(1, round + jaw);
  round /= most;
  jaw /= most;
  let left = 1 - round - jaw;
  const teeth = left * clamp(Math.max(up, lo * 0.8, f * 0.45) * clamp(0.42 + 0.6 * w)) * 0.8;
  left -= teeth;
  const pout = left * clamp(r + Math.max(0, -w) * 0.6);
  left -= pout;
  // an "ah" in plain speech is part open laugh, part open oh
  out[ID.surprised] += round + jaw * glad * 0.35;
  out[ID.excited] += jaw * glad * 0.65;
  out[ID.scared] += jaw * gloomy + teeth * gloomy;
  out[ID[toothy]] += teeth * glad;
  out[ID.confused] += pout;
  let shut = 0;
  for (const [i, n] of PAINTED.entries()) if (!OPEN_MOUTH.includes(n) && n !== alsoOpen) shut += closed[i];
  if (shut > 0.05) for (const [i, n] of PAINTED.entries()) if (!OPEN_MOUTH.includes(n) && n !== alsoOpen) out[i] += (left * closed[i]) / shut;
  if (shut <= 0.05) out[gloomy > 0.5 ? ID.sad : ID.content] += left;
  return out;
}

type P = [number, number];

/** Her eye from the side. It is painted on already; only the lid that comes down over it is drawn. */
export const SIDE = {
  box: [1646, 246, 66, 80] as [number, number, number, number],
  up: [[1660.5, 292], [1664, 284.5], [1669, 277.5], [1675, 272], [1681.5, 268.6], [1687, 267.4], [1692, 268], [1696.5, 270.6], [1698, 275]] as P[],
  low: [[1660.5, 292], [1665, 296.2], [1670.5, 299.8], [1676, 302.6], [1681, 304.4], [1685.5, 305.2], [1689, 305], [1692, 303.8], [1694, 301.6]] as P[],
  shut: [[1660.5, 290.5], [1664, 293.6], [1668.5, 296.4], [1673.5, 298.8], [1679, 300.6], [1684, 301.6], [1688.5, 301.8], [1692.5, 301.2], [1696, 299.8]] as P[],
  grin: [[1661, 295], [1664.5, 291.4], [1669, 288.4], [1674, 286.4], [1679.5, 285.6], [1684.5, 286.2], [1689, 288], [1693, 291], [1696, 294.6]] as P[],
};
export function paintSideLid(g: CanvasRenderingContext2D, k: number, open: number, happy: number, sheet: Sheet, art: CanvasImageSource) {
  const [bx, by, bw, bh] = SIDE.box, shut = clamp(1 - Math.min(1, open));
  g.save();
  g.clearRect(0, 0, bw * k + 8, bh * k + 8);
  if (shut > 0.02) {
    g.beginPath();
    g.rect(0, 0, bw * k, bh * k);
    g.clip();
    g.scale(k, k);
    g.translate(-bx, -by);
    g.lineJoin = g.lineCap = "round";
    const line = SIDE.up.map(([x, y], i): P => [mix(x, mix(SIDE.shut[i][0], SIDE.grin[i][0], happy), shut), mix(y, mix(SIDE.shut[i][1], SIDE.grin[i][1], happy), shut)]);
    // everything but what still shows of the eye
    g.save();
    if (shut < 0.97) {
      const low = SIDE.low.slice(0, 8).map(([x, y], i): P => [i > 5 ? x - 1 : x, y + 1.2]), edge = line.slice(0, 7);
      g.beginPath();
      g.rect(bx, by, bw, bh);
      g.moveTo(line[0][0], line[0][1]);
      along(g, edge, false);
      g.lineTo(low[7][0], low[7][1]);
      along(g, [...low].reverse(), false);
      g.closePath();
      g.clip("evenodd");
    }
    paintLid(g, "S", 1, happy * shut, sheet, art);
    g.restore();
    paintLashes(g, [...line].reverse(), Math.max(0.001, shut), happy, 1, true);
  }
  g.restore();
}

/** A spot this far along a row of points, and which way the row runs there. */
function on(p: P[], t: number): { x: number; y: number; nx: number; ny: number } {
  const u = clamp(t) * (p.length - 1), i = Math.min(p.length - 2, Math.floor(u)), k = u - i, a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
  const q = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k * k * k);
  const dx = mix(c[0] - a[0], d[0] - b[0], k), dy = mix(c[1] - a[1], d[1] - b[1], k), l = (Math.hypot(dx, dy) || 1) * (dx < 0 ? -1 : 1);
  // the way down from the line, square to it
  return { x: q(0), y: q(1), nx: -dy / l, ny: dx / l };
}

/**
 * Her closed lid: skin over the round of the eye, sculpted and lit beforehand and kept in the sheet,
 * soft at every edge so it melts into the brow, the temple and the cheek. One for sleep, one for a smile.
 */
function paintLid(g: CanvasRenderingContext2D, name: string, alpha: number, happy: number, sheet: Sheet, art: CanvasImageSource) {
  for (const [part, a] of [["lid" + name, alpha], ["grin" + name, alpha * happy]] as const) {
    if (a < 0.01) continue;
    const [sx, sy, w, h, ox, oy] = sheet.parts[part];
    g.save();
    g.globalAlpha *= a;
    g.drawImage(art, sx, sy, w, h, ox, oy, w, h);
    g.restore();
  }
}

/**
 * Her lashes, along the edge of the lid. Not a comb of single hairs: they grow so close together that
 * they make one dark fringe, thin at the nose and full toward the outside, which only breaks into
 * points at its tips. It stands up while the eye is open, comes toward you (so it looks short) as
 * the lid drops, and hangs over the cheek with a soft shadow under it when the eye is shut.
 */
function paintLashes(g: CanvasRenderingContext2D, line: P[], shut: number, happy: number, outer: -1 | 1, side = false) {
  const N = 28, s = clamp(shut), arch = happy * s, down = mix(-1, 1, s) * (1 - arch) - arch * 0.8;
  // how heavy the line is from the outer corner (0) to the nose (1)
  const heavy = (t: number) => (side ? mix(3.3, 1, Math.pow(t, 0.7)) : mix(mix(4.7, 1.3, Math.pow(t, 0.72)), 3.3 * Math.pow(Math.sin(Math.PI * clamp(0.16 + t * 0.8)), 0.8) + 0.5, s)) * Math.min(1, 0.3 + t * 8) * (1 + 0.28 * arch);
  const edge = Array.from({ length: N + 1 }, (_, i) => on(line, i / N));
  const fringe = (dy: number, grow: number) => {
    // the edge of the lid, running on a little past the outer corner
    const o = edge[0], reach = side ? 1.6 : mix(4.6, 4.2, s), lift = mix(-1.7, -0.6, s) + arch * 1.8;
    g.beginPath();
    g.moveTo(o.x + outer * reach, o.y + lift + dy);
    for (const [i, e] of edge.entries()) {
      const w = (heavy(i / N) + grow) * mix(0.06, 0.55, s * (1 - arch * 0.5));
      g.lineTo(e.x + e.nx * w, e.y + e.ny * w + dy);
    }
    for (let i = N; i >= 0; i--) {
      const e = edge[i], w = (heavy(i / N) + grow) * mix(0.94, 0.45, s * (1 - arch * 0.5));
      g.lineTo(e.x - e.nx * w, e.y - e.ny * w + dy);
    }
    g.closePath();
    g.fill();
    // the tips
    const many = side ? 6 : Math.round(mix(mix(8, 14, s), 3, arch)), until = side ? 0.5 - 0.3 * arch : mix(0.62, 0.9, s) * (1 - arch * 0.78), seen = Math.max(0.4, Math.abs(down));
    for (let i = 0; i < many; i++) {
      const k = i / (many - 1), t = k * until + 0.005, e = on(line, t);
      const full = side ? mix(8.8, 4.6, k) : mix(Math.sin(Math.PI * clamp(0.36 + 0.64 * k)) * 9.8 + 1.2, mix(9, 3.6, k), 1 - s);
      const len = (full + grow) * seen * (1 + 0.13 * Math.sin(i * 2.4 + 1)) * (1 - 0.3 * arch), lean = outer * (side ? mix(1.5, 0.7, k) : mix(1.25 + 0.7 * arch, -0.06, Math.pow(k, 0.75))), way = Math.hypot(lean, 1), dir = down < 0 ? -1 : 1;
      const ux = lean / way, uy = dir / way, b = (side ? 1.15 : mix(0.95, 2.15, s * (1 - arch))) * mix(1, 0.72, k) + grow * 0.3;
      const x = e.x, y = e.y + dy - (dir < 0 ? heavy(t) * 0.6 : 0);
      // out along the skin first, then curling up at the end
      const tx = x + ux * len * 1.05, ty = y + uy * len * (dir > 0 ? 0.88 : 0.95), mx = x + ux * len * 0.36, my = y + uy * len * 0.72;
      g.beginPath();
      g.moveTo(x - b, y - dir * 0.6);
      g.quadraticCurveTo(mx - b * 0.75, my + (dir > 0 ? 0.5 : 0), tx, ty);
      g.quadraticCurveTo(mx + b * 0.75, my - dir * 0.7, x + b, y - dir * 0.6);
      g.closePath();
      g.fill();
    }
  };
  g.save();
  const lying = clamp((s - 0.5) * 2.4);
  if (lying > 0) {
    g.save();
    g.filter = "blur(1.7px)";
    g.fillStyle = `rgba(112,52,36,${0.42 * lying * (1 - 0.35 * arch)})`;
    fringe(side ? 1.8 : 2.6, 0.7);
    g.restore();
  }
  g.fillStyle = "#21120d";
  fringe(0, 0);
  g.restore();
}

const along = (g: CanvasRenderingContext2D, p: P[], first = true) => {
  if (first) g.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
    if (i === p.length - 2) g.quadraticCurveTo(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]);
    else g.quadraticCurveTo(p[i][0], p[i][1], mx, my);
  }
};

/* ---------------- the cat ---------------- */

export interface CatLook { open: number; happy: number; gx: number; gy: number; pupil: number; meow: number }
export const CAT_BOX: [number, number, number, number] = [522, 1120, 104, 84];

export function paintCat(g: CanvasRenderingContext2D, ox: number, k: number, f: CatLook) {
  const [bx, by, bw, bh] = CAT_BOX;
  g.save();
  g.beginPath();
  g.rect(ox, 0, bw * k, bh * k);
  g.clip();
  g.clearRect(ox, 0, bw * k, bh * k);
  g.translate(ox, 0);
  g.scale(k, k);
  g.translate(-bx, -by);
  g.lineCap = "round";
  for (const [x, y, rx, ry, px, side] of [[545, 1144.6, 15.4, 15, 548.4, -1], [602, 1144.6, 15.8, 15, 598.6, 1]]) {
    if (f.open > 0.1) {
      g.save();
      g.beginPath();
      g.rect(x - 24, y + ry - 2 * ry * 1.12 * f.open, 48, 60);
      g.clip();
      g.fillStyle = "#3a2110";
      g.beginPath();
      g.ellipse(x, y, rx + 1.8, ry + 1.8, 0, 0, 7);
      g.fill();
      const c = g.createRadialGradient(x, y + 5, 2, x, y, rx);
      c.addColorStop(0, "#ffe08a");
      c.addColorStop(0.7, "#f1b548");
      c.addColorStop(1, "#c98325");
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, 7);
      g.fill();
      g.clip();
      const X = mix(x, px, 0.85) + f.gx * 4.5, Y = y + 0.6 + f.gy * 3.2;
      g.fillStyle = "#0d0c0b";
      g.beginPath();
      g.ellipse(X, Y, 11.6 * f.pupil, 12.6 * mix(1, f.pupil, 0.25), 0, 0, 7);
      g.fill();
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(X + 3.6, Y - 5.2, 3, 0, 7);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.35)";
      g.beginPath();
      g.arc(X - 4, Y + 5, 1.8, 0, 7);
      g.fill();
      g.restore();
    }
    if (f.open < 0.55) {
      g.globalAlpha = clamp((0.55 - f.open) * 4);
      g.strokeStyle = "#4a2812";
      g.lineWidth = 2.6;
      const b = f.happy ? -8 : 7;
      g.beginPath();
      g.moveTo(x - 12, y + 3);
      g.quadraticCurveTo(x, y + 3 + b * 1.4, x + 12, y + 3);
      g.stroke();
      g.globalAlpha = 1;
    }
    void side;
  }
  if (f.meow > 0.05) {
    const h = 13 * f.meow;
    g.fillStyle = "#5a1f1c";
    g.beginPath();
    g.moveTo(563, 1179);
    g.quadraticCurveTo(573, 1181, 583, 1179);
    g.quadraticCurveTo(582, 1181 + h, 573, 1182 + h);
    g.quadraticCurveTo(564, 1181 + h, 563, 1179);
    g.fill();
    g.fillStyle = "#e58a86";
    g.beginPath();
    g.ellipse(573, 1181 + h * 0.78, 6, h * 0.3, 0, 0, 7);
    g.fill();
    g.fillStyle = "#fff";
    for (const x of [566.5, 579.5]) (g.beginPath(), g.moveTo(x - 1.6, 1180), g.lineTo(x + 1.6, 1180), g.lineTo(x, 1184), g.fill());
  }
  g.restore();
}
