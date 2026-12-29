/**
 * Her face, put together fresh whenever it changes from her painted expressions: lids that bend down
 * over the eye with their lashes on and melt into the painted closed eye, irises that look about,
 * brows, and her real mouths. Only while she talks is the mouth drawn, for the shapes of speech.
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

export interface Look {
  /** upper lids: 1 as painted, 0 closed, a little over 1 wide */
  openL: number;
  openR: number;
  /** cheeks pushing the lower lids up (a real smile) */
  cheek: number;
  /** closed eyes curve up (happy) or down (asleep) */
  happy: number;
  gx: number;
  gy: number;
  pupil: number;
  browL: number;
  browR: number;
  /** inner ends up (worried) or down (cross) */
  worry: number;
  blush: number;
  tear: number;
  eyes: "" | "heart" | "star" | "dizzy";
  mouth: Mouth;
  /** her painted mouths: the one she comes from, the one she goes to ("" is the drawn one), and how far she is */
  lips: [string, string, number];
}
export const LOOK: Look = { openL: 1, openR: 1, cheek: 0, happy: 0, gx: 0, gy: 0, pupil: 1, browL: 0, browR: 0, worry: 0, blush: 0, tear: 0, eyes: "", mouth: MOUTH, lips: ["smile", "smile", 1] };

type P = [number, number];
/** One eye: which one of the painting it is, how that is stretched to lie here, and its iris. */
interface Eye { side: "L" | "R"; ax: number; bx: number; dy: number; at: P; rx: number; ry: number; outer: -1 | 1 }
export interface FaceSpec { box: [number, number, number, number]; eyes: [Eye, Eye]; browAt: [P, P]; mouth: P; mw: [number, number]; cheeks: [P, P]; cheekR: number; /** across the middle of the face: how the front is squeezed to lie here */ mid: [number, number] }

/** The front of her face, and three quarters (the same pieces, squeezed to lie on it). */
export const FRONT: FaceSpec = {
  box: [262, 222, 204, 204],
  eyes: [
    { side: "L", ax: 1, bx: 0, dy: 0, at: [318.6, 290.8], rx: 15.4, ry: 15.8, outer: -1 },
    { side: "R", ax: 1, bx: 0, dy: 0, at: [405.4, 290.8], rx: 15.4, ry: 15.8, outer: 1 },
  ],
  browAt: [[313, 247], [411, 247]], mouth: [363, 364], mw: [1, 1], cheeks: [[299, 325], [430, 325]], cheekR: 25, mid: [1, 0],
};
export const THREE_Q: FaceSpec = {
  box: [960, 222, 172, 204],
  eyes: [
    { side: "L", ax: 1.069, bx: 673.6, dy: 0.4, at: [1018.6, 290], rx: 14.8, ry: 15.8, outer: -1 },
    { side: "R", ax: 0.673, bx: 815.8, dy: 0.6, at: [1091, 291], rx: 12.2, ry: 15.8, outer: 1 },
  ],
  browAt: [[1015, 247], [1096, 247]], mouth: [1058, 365], mw: [1.0, 0.84], cheeks: [[985, 325], [1105, 326]], cheekR: 22, mid: [0.86, 1058 - 362 * 0.86],
};

/* The edges of her left eye, measured on the paintings (the right one is its mirror image): the upper
 * lid open, the lower lid, where the lashes end when it is shut, and when it is shut with a laugh. */
const row = (points: P[]) => {
  const t = new Float32Array(180);
  for (let i = 0, k = 0; i < t.length; i++) {
    const x = 268 + i * 0.5;
    while (k < points.length - 2 && x > points[k + 1][0]) k++;
    const a = points[Math.max(0, k - 1)], b = points[k], c = points[k + 1], d = points[Math.min(points.length - 1, k + 2)];
    const u = clamp((x - b[0]) / (c[0] - b[0])), w = c[0] - b[0];
    // a smooth curve through the points, and flat beyond the last of them
    const m0 = k ? ((c[1] - a[1]) / (c[0] - a[0])) * w : c[1] - b[1], m1 = k < points.length - 2 ? ((d[1] - b[1]) / (d[0] - b[0])) * w : c[1] - b[1];
    t[i] = (2 * u ** 3 - 3 * u * u + 1) * b[1] + (u ** 3 - 2 * u * u + u) * m0 + (3 * u * u - 2 * u ** 3) * c[1] + (u ** 3 - u * u) * m1;
  }
  return (x: number) => {
    const f = clamp((x - 268) * 2, 0, 178.99), i = Math.floor(f);
    return t[i] + (t[i + 1] - t[i]) * (f - i);
  };
};
const UPPER = row([[270, 291], [288.4, 291], [289.2, 287.5], [291, 284], [296, 277.4], [302, 273.4], [309, 271], [316, 270.2], [323, 271.3], [329, 274.8], [334, 280.6], [337, 287.6], [338.8, 296], [339.4, 300.4], [356, 300.4]]);
const LOWER = row([[270, 291], [288.4, 291], [290, 296], [294, 300.6], [300, 303.5], [307, 305], [315, 305.7], [324, 305.5], [331, 304.5], [336, 302.8], [339.4, 300.4], [356, 300.4]]);
const ASLEEP = row([[270, 296], [283, 299], [288, 302.2], [294, 304.3], [302, 305.4], [310, 305.6], [318, 305], [326, 303.6], [332, 302.2], [338, 301], [356, 301]]);
const LAUGHS = row([[270, 285], [283, 286.6], [289, 287.4], [294, 285.6], [300, 283.3], [307, 281.8], [314, 281.4], [321, 282.4], [328, 284.9], [334, 288.4], [338.5, 291.2], [356, 292]]);

/** The pieces are this much finer than the painting she is made of. */
const FINE = 1.5, MIRROR = 724;

/** Which of her painted mouths says what these numbers mean; "" when it takes a drawn one. */
export function lipsFor(m: Partial<Mouth>): string {
  const { o = 0, s = MOUTH.s, sk = 0, up = 0, r = 0, t = 0, p = 0, w = 0 } = m;
  if (t > 0.5 || (r > 0.6 && o < 0.3) || (w < -0.3 && r < 0.4)) return "";
  if (o > 0.4 && r > 0.5) return "oh";
  if (up > 0.5 && o > 0.08) return o > 0.5 ? "laugh" : sk > 0.3 ? "wink" : "teeth";
  if (o > 0.09) return "";
  if (sk >= 0.5) return "smirk";
  if (s > 0.12) return "smile";
  if (s < -0.1) return p > 0.25 && s > -0.7 ? "cross" : "frown";
  return "";
}

/** Her eye from the side. It is painted on already; only the lid that comes down over it is drawn. */
export const SIDE = {
  box: [1646, 246, 66, 80] as [number, number, number, number],
  up: [[1660.5, 292], [1664, 284.5], [1669, 277.5], [1675, 272], [1681.5, 268.6], [1687, 267.4], [1692, 268], [1696.5, 270.6], [1698, 275]] as P[],
  low: [[1660.5, 292], [1665, 296.2], [1670.5, 299.8], [1676, 302.6], [1681, 304.4], [1685.5, 305.2], [1689, 305], [1692, 303.8], [1694, 301.6]] as P[],
  shut: [[1660.5, 290.5], [1664, 293.6], [1668.5, 296.4], [1673.5, 298.8], [1679, 300.6], [1684, 301.6], [1688.5, 301.8], [1692.5, 301.2], [1696, 299.8]] as P[],
  grin: [[1661, 295], [1664.5, 291.4], [1669, 288.4], [1674, 286.4], [1679.5, 285.6], [1684.5, 286.2], [1689, 288], [1693, 291], [1696, 294.6]] as P[],
};
export function paintSideLid(g: CanvasRenderingContext2D, k: number, f: Look, sheet: Sheet, art: CanvasImageSource) {
  const [bx, by, bw, bh] = SIDE.box, shut = clamp(1 - Math.min(1, f.openL));
  g.save();
  g.clearRect(0, 0, bw * k + 8, bh * k + 8);
  if (shut > 0.02) {
    g.beginPath();
    g.rect(0, 0, bw * k, bh * k);
    g.clip();
    g.scale(k, k);
    g.translate(-bx, -by);
    g.lineJoin = g.lineCap = "round";
    const line = SIDE.up.map(([x, y], i): P => [mix(x, mix(SIDE.shut[i][0], SIDE.grin[i][0], f.happy), shut), mix(y, mix(SIDE.shut[i][1], SIDE.grin[i][1], f.happy), shut)]);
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
    paintLid(g, "S", 1, f.happy * shut, sheet, art);
    g.restore();
    paintLashes(g, [...line].reverse(), Math.max(0.001, shut), f.happy, 1, true);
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

export function paintFace(g: CanvasRenderingContext2D, spec: FaceSpec, k: number, f: Look, sheet: Sheet, art: CanvasImageSource) {
  const F = sheet.faces, [mx, mb] = spec.mid;
  /** a piece of a painted face, laid where the middle of this one is */
  const piece = (name: string, alpha: number) => {
    if (alpha < 0.01 || !F[name]) return;
    const [sx, sy, w, h, ux, uy] = F[name];
    g.save();
    g.globalAlpha = Math.min(1, alpha);
    g.drawImage(art, sx, sy, w, h, ux * mx + mb, uy, (w / FINE) * mx, h / FINE);
    g.restore();
  };
  const [bx, by, bw, bh] = spec.box;
  g.save();
  g.beginPath();
  g.rect(0, 0, bw * k, bh * k);
  g.clip();
  g.clearRect(0, 0, bw * k, bh * k);
  g.scale(k, k);
  g.translate(-bx, -by);
  g.lineJoin = g.lineCap = "round";
  if (f.blush > 0.02)
    for (const [x, y] of spec.cheeks) {
      const r = spec.cheekR, c = g.createRadialGradient(x, y, 0, x, y, r);
      c.addColorStop(0, `rgba(232,84,78,${0.42 * f.blush})`);
      c.addColorStop(1, "rgba(232,84,78,0)");
      g.fillStyle = c;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  piece(f.worry > 0 ? "worry" : "anger", Math.abs(f.worry) * 1.1);
  spec.eyes.forEach((e, i) => paintEye(g, e, spec.box, k, i ? f.openR : f.openL, f, F, art));
  // the brows, moved
  spec.eyes.forEach((e, i) => {
    const [sx, sy, w, h, ux, uy] = F["brow" + e.side], side = i ? 1 : -1, lift = i ? f.browR : f.browL, [cx, cy] = spec.browAt[i];
    g.save();
    g.translate(cx + side * (f.worry > 0 ? f.worry * 1.5 : f.worry * 3), cy - lift * 8 + Math.max(0, -f.worry) * 12.5);
    g.rotate(side * f.worry * (f.worry > 0 ? 0.38 : 0.45));
    g.scale(1, 1 - Math.max(0, lift) * 0.06);
    g.drawImage(art, sx, sy, w, h, ux * e.ax + e.bx - cx, uy - cy, (w / FINE) * e.ax, h / FINE);
    g.restore();
  });
  const [from, to, far] = f.lips;
  if ((!to && far > 0.02) || !from) paintMouth(g, spec, k, f.mouth, sheet, art);
  if (from !== to && far < 1) piece(from, to ? 1 : 1 - far);
  piece(to, from === to ? 1 : far);
  if (f.tear > 0.02) {
    const e = spec.eyes[0], x = 300 * e.ax + e.bx, y = 306 + f.tear * 34;
    g.fillStyle = "rgba(190,226,255,0.85)";
    g.beginPath();
    g.moveTo(x, y - 9);
    g.quadraticCurveTo(x + 6, y, x, y + 4);
    g.quadraticCurveTo(x - 6, y, x, y - 9);
    g.fill();
  }
  g.restore();
}

/** One eye: painted open, painted shut, and everything between them. */
function paintEye(g: CanvasRenderingContext2D, e: Eye, box: number[], k: number, open: number, f: Look, F: Sheet["faces"], art: CanvasImageSource) {
  const left = e.side === "L", own = (x: number) => (left ? (x - e.bx) / e.ax : MIRROR - (x - e.bx) / e.ax);
  // looking down brings the lid along; wide eyes lift it
  const s = clamp(1 - Math.min(1, open) * (1 - 0.2 * Math.max(0, f.gy))), wide = Math.max(0, open - 1), h = clamp(f.happy);
  const arch = (x: number) => { const u = clamp((x - 288.4) / 51); return Math.sin(Math.PI * u); };
  /** the edge of the upper lid now, and of the lower one; x on the painting of the left eye */
  const upper = (x: number) => mix(UPPER(x) - wide * 9 * arch(x), mix(ASLEEP(x), LAUGHS(x), h), s) - 6 * s * (1 - s) * arch(x);
  const up = Math.max(s * h * 0.8, f.cheek * 0.36 * (1 - s)), lower = (x: number) => mix(LOWER(x), mix(ASLEEP(x), LAUGHS(x), h), up);
  const lay = (name: string, alpha: number) => {
    if (alpha < 0.01) return;
    const [sx, sy, w, hh, ux, uy] = F[name + e.side];
    g.save();
    g.globalAlpha = Math.min(1, alpha);
    g.drawImage(art, sx, sy, w, hh, ux * e.ax + e.bx, uy + e.dy, (w / FINE) * e.ax, hh / FINE);
    g.restore();
  };
  const shut = (alpha: number) => (lay("shut", h > 0.99 ? 0 : alpha), lay("grin", alpha * (h > 0.99 ? 1 : h)));
  if (s > 0.97) return shut(1);

  const [sx, sy, w, hh, ux, uy] = F["open" + e.side], [lx, ly] = F["hair" + e.side], x0 = ux * e.ax + e.bx, x1 = x0 + (w / FINE) * e.ax, y1 = uy + hh / FINE, still = s < 0.015 && wide < 0.02 && up < 0.015;
  /** the painted open eye, column by column, each piece of it moved to where the lids are now */
  const bend = (what: "skin" | "lash" | "below") => {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (let px = Math.floor((x0 - box[0]) * k), end = Math.ceil((x1 - box[0]) * k); px < end; px++) {
      const x = (px + 0.5) / k + box[0], c = own(x), from = ((x - x0) / (x1 - x0)) * w - 0.5;
      if (from < 0 || from > w - 1) continue;
      const U = UPPER(c), V = upper(c), out = c < 288.6 || c > 339, low = lower(c) - 2, over = out ? 0 : Math.max(0, V + 0.6 - low), cut = out ? U + 1.4 : LOWER(c) - 2 + over, cutTo = out ? V + 1.4 : low + over;
      // the lashes keep their length, the skin above them stretches
      const [a, b, p, q] = what === "skin" ? [uy, out ? U + 1.6 : U, uy, out ? V + 1.6 : V] : what === "lash" ? [U - 26, U + 2, V - 26, V + 2] : [cut, y1, cutTo, y1];
      if (b <= a || q <= p) continue;
      g.drawImage(art, (what === "lash" ? lx : sx) + from, (what === "lash" ? ly : sy) + (a - uy) * FINE, 1, (b - a) * FINE, px, (p + e.dy - box[1]) * k, 1, (q - p) * k);
    }
    g.restore();
  };
  if (!still) {
    bend("skin");
    // the lid that comes down is the lid of the closed eye
    g.save();
    g.beginPath();
    g.moveTo(x0, uy - 2);
    for (let x = x0; x <= x1; x += 1) g.lineTo(x, upper(own(x)) + e.dy);
    g.lineTo(x1, uy - 2);
    g.closePath();
    g.clip();
    shut(step(0.02, 0.4, s));
    g.restore();
    bend("below");
  }

  // the eyeball, between the lids
  g.save();
  g.beginPath();
  const [cl, cr] = [288 * e.ax + e.bx, 340 * e.ax + e.bx], a = left ? cl : (MIRROR - 340) * e.ax + e.bx, b = left ? cr : (MIRROR - 288) * e.ax + e.bx;
  for (let x = a; x <= b; x += 0.75) g.lineTo(x, upper(own(x)) + e.dy - 0.8);
  for (let x = b; x >= a; x -= 0.75) g.lineTo(x, Math.max(upper(own(x)), lower(own(x))) + e.dy + 0.8);
  g.closePath();
  g.clip();
  const lid = upper(314) + e.dy, white = g.createLinearGradient(0, lid, 0, 306);
  white.addColorStop(0, left ? "#a89f9b" : "#b9b0ab");
  white.addColorStop(0.4, left ? "#d9d3cf" : "#e9e4e0");
  white.addColorStop(1, left ? "#e6e1dd" : "#f0ece9");
  g.fillStyle = white;
  g.fillRect(a - 2, lid - 30, b - a + 4, 80);
  // it is round: darker into its outer corner
  const round = g.createLinearGradient(left ? a : b, 0, left ? a + 20 * e.ax : b - 20 * e.ax, 0);
  round.addColorStop(0, left ? "rgba(92,72,66,0.5)" : "rgba(122,98,90,0.3)");
  round.addColorStop(1, "rgba(120,96,88,0)");
  g.fillStyle = round;
  g.fillRect(a - 2, lid - 30, b - a + 4, 80);
  const x = e.at[0] + f.gx * 8 * e.ax, y = e.at[1] + f.gy * 5.5;
  if (f.eyes === "heart") heart(g, x, y + 1, 15);
  else if (f.eyes === "star") star(g, x, y, 15);
  else {
    const [ix, iy, iw, ih] = F["iris" + e.side], q = (0.5 + 0.5 * f.pupil) * (18 / 15.4);
    g.drawImage(art, ix, iy, iw, ih, x - e.rx * q, y - e.ry * (18 / 15.8) * (0.5 + 0.5 * f.pupil), e.rx * q * 2, e.ry * (18 / 15.8) * (0.5 + 0.5 * f.pupil) * 2);
    if (f.eyes === "dizzy") {
      g.strokeStyle = "#f3ebe7";
      g.lineWidth = 2;
      g.beginPath();
      for (let t = 0; t < 15; t += 0.3) g.lineTo(x + Math.cos(t) * t * 0.9, y + Math.sin(t) * t * 0.9);
      g.stroke();
    }
  }
  // the lid and its lashes throw a shadow on it
  g.filter = "blur(2px)";
  g.strokeStyle = `rgba(48,24,18,${0.3 + 0.35 * s})`;
  g.lineWidth = 5 + 3 * s;
  g.beginPath();
  for (let t = a; t <= b; t += 2) g.lineTo(t, upper(own(t)) + e.dy);
  g.stroke();
  g.restore();

  if (still) return lay("open", 1);
  bend("lash");
  shut(step(0.82, 0.97, s));
}

/** her lips are as full as painted here, in the painting's units */
const FULL = { smile: { up: 9.6, low: 10.8 }, oh: { up: 11.6, low: 14.4 } };
/**
 * Her mouth while she talks: her own painted lips, pulled straight beforehand and bent into the shape of
 * each sound, with her teeth sliding out from behind the upper one.
 */
function paintMouth(g: CanvasRenderingContext2D, spec: FaceSpec, k: number, m: Mouth, sheet: Sheet, art: CanvasImageSource) {
  const F = sheet.faces, s = m.s, r = clamp(m.r), wide = clamp(s, 0, 1), [kl, kr] = spec.mw, [mx, my] = spec.mouth;
  const half = Math.max(12, mix(30, 41, wide) + m.w * 6 - r * (13 - m.o * 9) - m.p * 2), H = m.o * 32 + (m.f > 0 ? m.f * 3 : 0);
  const uy = 4 - m.o * 6 - (1 - wide) * 2 * (1 - r), ly = uy + H;
  // rounded lips are round: the corners sit half way down, not up in a smile
  const corner = mix(uy - s * 13 + m.o * 5, uy + H * 0.5, r * 0.9), c0 = corner - m.sk * 5, c1 = corner + m.sk * 5;
  const thU = mix(9.2, 10.4, r) * (1 - 0.45 * m.p) * (1 - 0.14 * m.o), thL = mix(10.4, 12.4, r) * (1 - 0.42 * m.p) * (1 - 0.1 * m.o) * (1 - 0.45 * m.f);
  const L = mx - half * kl, R = mx + half * kr, open = clamp(H / 7);
  const bow = (u: number, p: number) => Math.pow(Math.max(0, Math.sin(Math.PI * u)), p), pU = mix(0.78, 0.62, Math.max(r, open * 0.35)), pL = mix(pU, 0.66, open);
  const upper = (u: number) => { const c = mix(c0, c1, u); return my + c + (uy - c) * bow(u, pU); }, lower = (u: number) => { const c = mix(c0, c1, u); return my + c + (ly - c) * bow(u, pL); };
  const full = (part: "up" | "low", u: number) => { const f = clamp(u) * 32, i = Math.min(31, Math.floor(f)), t = f - i, of = (n: "smile" | "oh") => mix(sheet.lips[n][part][i], sheet.lips[n][part][i + 1], t) / FULL[n][part]; return mix(of("smile"), of("oh"), Math.max(r, open * 0.3)); };

  g.save();
  // the shade under the lower lip, so that the mouth sits in the face
  const sy = my + ly + thL + 2.5, sh = g.createRadialGradient(0, 0, 0, 0, 0, half * 0.6);
  sh.addColorStop(0, "rgba(140,72,48,0.3)");
  sh.addColorStop(1, "rgba(140,72,48,0)");
  g.save();
  g.translate(mx, sy);
  g.scale(1, 0.3);
  g.fillStyle = sh;
  g.fillRect(-60, -60, 120, 120);
  g.restore();
  // inside
  if (H > 0.6) {
    g.save();
    g.beginPath();
    for (let u = 0; u <= 1.001; u += 0.04) g.lineTo(mix(L, R, u), upper(u) - 0.6);
    for (let u = 1; u >= -0.001; u -= 0.04) g.lineTo(mix(L, R, u), lower(u) + 0.6);
    g.closePath();
    g.clip();
    const top = my + uy, ins = g.createLinearGradient(0, top, 0, my + ly);
    ins.addColorStop(0, "#120605");
    ins.addColorStop(0.55, "#260d0b");
    ins.addColorStop(1, "#4a1c19");
    g.fillStyle = ins;
    g.fillRect(L - 2, top - 30, R - L + 4, 90);
    if (m.o > 0.18 || m.t > 0.2) {
      // the tongue: low for "ah", up behind the teeth for "l" and "n", between them for "th"
      const ty = mix(my + ly + 3, my + uy + 8, clamp(m.t)), tg = g.createLinearGradient(0, ty - 7, 0, ty + 12);
      tg.addColorStop(0, "#a8554c");
      tg.addColorStop(1, "#6a2c28");
      g.fillStyle = tg;
      g.beginPath();
      g.ellipse(mx, ty + 6, half * 0.58, 10 + m.o * 4, 0, 0, 7);
      g.fill();
    }
    // the teeth keep their size: how much of them shows is how far they come out from behind the lip
    const [tx, tyy, tw, th] = F.teethrow, row = (up: boolean, out: number, dim: number) => {
      const tall = 11.5 * clamp(half / 40, 0.72, 1.05), a = up ? 0.09 : 0.2, x0 = mix(L, R, a), x1 = mix(L, R, 1 - a);
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = dim;
      for (let px = Math.floor((x0 - spec.box[0]) * k), end = Math.ceil((x1 - spec.box[0]) * k); px < end; px++) {
        const x = (px + 0.5) / k + spec.box[0], v = (x - x0) / (x1 - x0), u = (x - L) / (R - L);
        if (v < 0 || v > 1) continue;
        if (up) g.drawImage(art, tx + v * (tw - 1), tyy, 1, th, px, (upper(u) - 0.8 - (1 - out) * tall - spec.box[1]) * k, 1, tall * k);
        else {
          const y = (lower(u) + 1 - tall * 0.62 * out - spec.box[1]) * k;
          g.save();
          g.translate(0, y + tall * 0.75 * k);
          g.scale(1, -1);
          g.drawImage(art, tx + v * (tw - 1), tyy, 1, th, px, 0, 1, tall * 0.75 * k);
          g.restore();
        }
      }
      g.restore();
    };
    if (m.lo > 0.05) row(false, m.lo, 0.82);
    if (m.up > 0.05) row(true, clamp(0.3 + 0.7 * m.up), 1);
    g.restore();
  }
  // the lips, column by column
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (let px = Math.floor((L - spec.box[0]) * k), end = Math.ceil((R - spec.box[0]) * k); px < end; px++) {
    const u = clamp(((px + 0.5) / k + spec.box[0] - L) / (R - L));
    for (const [n, a] of [["smile", 1], ["oh", step(0.2, 0.75, r)]] as const) {
      if (a < 0.02) continue;
      g.globalAlpha = a;
      const v = mix(u, 0.13 + 0.74 * u, open), y0 = upper(u), y1 = lower(u), hU = thU * full("up", u), hL = thL * full("low", u);
      const [ax, ay, aw, ah] = F["low_" + n], [bx, by, bw, bh] = F["up_" + n];
      g.drawImage(art, ax + v * (aw - 1), ay, 1, ah, px, (y1 - 0.4 - spec.box[1]) * k, 1, (hL + 1) * k);
      g.drawImage(art, bx + v * (bw - 1), by, 1, bh, px, (y0 - hU - 0.5 - spec.box[1]) * k, 1, (hU + 1) * k);
    }
  }
  g.restore();
}

function heart(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = "#e5344f";
  g.beginPath();
  g.moveTo(x, y + r * 0.85);
  g.bezierCurveTo(x - r * 1.5, y - r * 0.2, x - r * 0.7, y - r * 1.1, x, y - r * 0.35);
  g.bezierCurveTo(x + r * 0.7, y - r * 1.1, x + r * 1.5, y - r * 0.2, x, y + r * 0.85);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.7)";
  g.beginPath();
  g.ellipse(x - r * 0.45, y - r * 0.35, r * 0.16, r * 0.24, 0.6, 0, 7);
  g.fill();
}
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = "#f7b531";
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.48 : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.75)";
  g.beginPath();
  g.arc(x - r * 0.2, y - r * 0.25, r * 0.15, 0, 7);
  g.fill();
}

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
