/**
 * Her face, painted fresh whenever it changes: eyes that look around and blink, brows, and a mouth
 * that makes the shapes of speech. Drawn over the skin of the painting, in the painting's own colours.
 */
import { clamp, mix, type Sheet } from "./gl";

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
}
export const LOOK: Look = { openL: 1, openR: 1, cheek: 0, happy: 0, gx: 0, gy: 0, pupil: 1, browL: 0, browR: 0, worry: 0, blush: 0, tear: 0, eyes: "", mouth: MOUTH };

type P = [number, number];
interface Eye { up: P[]; low: P[]; at: P; rx: number; ry: number; outer: -1 | 1 }
export interface FaceSpec { box: [number, number, number, number]; eyes: [Eye, Eye]; brows: [string, string]; browAt: [P, P]; mouth: P; mw: [number, number]; cheeks: [P, P]; cheekR: number }

/** The front of her face, and three quarters: measured on the painting. */
export const FRONT: FaceSpec = {
  box: [262, 222, 204, 182],
  eyes: [
    { up: [[288, 292], [291, 283], [298, 276], [307, 272.3], [316, 271.4], [325, 273.6], [332, 279], [337, 286.5], [340, 299]], low: [[288, 292], [291.5, 299], [297, 303.6], [305, 306.4], [314, 307.8], [323, 308.2], [331, 307], [337, 304.4], [340, 299]], at: [319, 290.6], rx: 16, ry: 16, outer: -1 },
    { up: [[436, 292], [433, 283], [426, 276.5], [417.5, 272.4], [409, 271.2], [400, 273.4], [392.5, 279], [387, 287], [384, 300]], low: [[436, 292], [432.5, 299.6], [427, 304.2], [419, 307], [410, 308], [401, 308.2], [393, 307], [387, 304.6], [384, 300]], at: [404.8, 290.6], rx: 16, ry: 16, outer: 1 },
  ],
  brows: ["browL", "browR"], browAt: [[313, 241], [411, 241]],
  mouth: [363, 364], mw: [1, 1], cheeks: [[299, 325], [430, 325]], cheekR: 25,
};
export const THREE_Q: FaceSpec = {
  box: [960, 222, 172, 182],
  eyes: [
    { up: [[982, 291], [986, 284], [993, 277], [1001, 272.8], [1010, 270.8], [1019, 272], [1027, 276], [1033, 284], [1036, 299]], low: [[982, 291], [987, 297.4], [994, 301.8], [1003, 304.6], [1012, 306], [1021, 306.4], [1028, 305.6], [1033, 303.4], [1036, 299]], at: [1019, 289.6], rx: 14.2, ry: 16, outer: -1 },
    { up: [[1109, 297], [1108.6, 288], [1106, 281], [1101, 275.6], [1094.5, 273.4], [1087.5, 275], [1081.5, 281], [1077, 290], [1075, 300]], low: [[1109, 297], [1106.5, 301.6], [1102, 304.6], [1097, 306.4], [1091.5, 306.8], [1086, 306], [1081.5, 304.6], [1077.5, 302.6], [1075, 300]], at: [1091, 291], rx: 12.4, ry: 16, outer: 1 },
  ],
  brows: ["browLT", "browRT"], browAt: [[1015, 241], [1096, 241]],
  mouth: [1058, 365], mw: [1.0, 0.84], cheeks: [[985, 325], [1105, 326]], cheekR: 22,
};

const along = (g: CanvasRenderingContext2D, p: P[], first = true) => {
  if (first) g.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
    if (i === p.length - 2) g.quadraticCurveTo(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]);
    else g.quadraticCurveTo(p[i][0], p[i][1], mx, my);
  }
};

export function paintFace(g: CanvasRenderingContext2D, spec: FaceSpec, k: number, f: Look, sheet: Sheet, art: CanvasImageSource) {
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
  spec.eyes.forEach((e, i) => paintEye(g, e, i ? f.openR : f.openL, f));
  // the brows are the painted ones, moved
  spec.brows.forEach((name, i) => {
    const [sx, sy, w, h, ox, oy] = sheet.parts[name], side = i ? 1 : -1, lift = i ? f.browR : f.browL;
    const [cx, cy] = spec.browAt[i];
    g.save();
    g.translate(cx, cy - lift * 9 + Math.max(0, -f.worry) * 3);
    g.rotate(side * f.worry * 0.3);
    g.scale(1, 1 - Math.max(0, lift) * 0.08);
    g.drawImage(art, sx, sy, w, h, ox - cx, oy - cy, w, h);
    g.restore();
  });
  paintMouth(g, spec, f.mouth);
  if (f.tear > 0.02) {
    const e = spec.eyes[0], x = e.low[3][0], y = e.low[4][1] + f.tear * 34;
    g.fillStyle = "rgba(190,226,255,0.85)";
    g.beginPath();
    g.moveTo(x, y - 9);
    g.quadraticCurveTo(x + 6, y, x, y + 4);
    g.quadraticCurveTo(x - 6, y, x, y - 9);
    g.fill();
  }
  g.restore();
}

function paintEye(g: CanvasRenderingContext2D, e: Eye, open: number, f: Look) {
  const n = e.up.length;
  const shut = clamp(1 - open), wide = Math.max(0, open - 1);
  const midY = (e.up[4][1] + e.low[4][1]) / 2;
  // where the lids meet: low for sleep, an arch for a happy squint
  const meet = e.low.map(([x, y], i): P => {
    const t = i / (n - 1), arch = Math.sin(Math.PI * t);
    return [x, mix(y - 3.5 * arch, mix(e.low[0][1], e.low[n - 1][1], t) + 3 - 15 * arch, f.happy)];
  });
  const up = e.up.map(([x, y], i): P => [x, mix(y - wide * 9 * Math.sin((Math.PI * i) / (n - 1)), meet[i][1], shut)]);
  const low = e.low.map(([x, y], i): P => [x, mix(y, meet[i][1], clamp(Math.max(shut * f.happy, f.cheek * 0.42)))]);
  if (open > 0.06) {
    g.save();
    g.beginPath();
    along(g, up);
    along(g, [...low].reverse(), false);
    g.closePath();
    g.clip();
    const s = g.createLinearGradient(0, up[4][1], 0, e.low[4][1]);
    s.addColorStop(0, "#b3a49f");
    s.addColorStop(0.34, "#eee8e5");
    s.addColorStop(1, "#f8f5f3");
    g.fillStyle = s;
    g.fillRect(e.at[0] - 60, e.at[1] - 50, 120, 100);
    const x = e.at[0] + f.gx * 7.5 - e.outer * -1 * 0, y = e.at[1] + f.gy * 5;
    if (f.eyes === "heart") heart(g, x, y + 1, 15);
    else if (f.eyes === "star") star(g, x, y, 15);
    else {
      const iris = (r: number, c: string | CanvasGradient) => {
        g.fillStyle = c;
        g.beginPath();
        g.ellipse(x, y, e.rx * r, e.ry * r, 0, 0, Math.PI * 2);
        g.fill();
      };
      iris(1, "#2b1712");
      const c = g.createLinearGradient(0, y - e.ry, 0, y + e.ry);
      c.addColorStop(0, "#4b2c21");
      c.addColorStop(0.55, "#7a5042");
      c.addColorStop(1, "#a77965");
      iris(0.87, c);
      iris(0.63 * f.pupil, "#0d0807");
      g.fillStyle = "rgba(255,255,255,0.96)";
      g.beginPath();
      g.arc(x + e.rx * 0.4, y - e.ry * 0.38, 3.3, 0, 7);
      g.fill();
      g.fillStyle = "rgba(255,240,230,0.34)";
      g.beginPath();
      g.arc(x - e.rx * 0.36, y + e.ry * 0.42, 2.4, 0, 7);
      g.fill();
      if (f.eyes === "dizzy") {
        g.strokeStyle = "#f3ebe7";
        g.lineWidth = 2;
        g.beginPath();
        for (let a = 0; a < 15; a += 0.3) g.lineTo(x + Math.cos(a) * a * 0.9, y + Math.sin(a) * a * 0.9);
        g.stroke();
      }
    }
    g.restore();
    // the thin line under the eye, stronger at the outer corner
    g.strokeStyle = "rgba(48,24,17,0.85)";
    g.lineWidth = 1.5;
    g.beginPath();
    along(g, low.slice(0, 7));
    g.stroke();
  }
  // the upper lashes: thick at the outer corner, thinning toward the nose
  const thick = (i: number) => mix(6.6, 1.7, Math.pow(i / (n - 1), 0.75)) * mix(1, 0.62, shut);
  const top = up.map(([x, y], i): P => [x + (i === 0 ? e.outer * 5 * (1 - shut * 0.5) : 0), y - thick(i) + (i === 0 ? mix(-1, 3, shut) : 0)]);
  g.fillStyle = "#1d110d";
  g.beginPath();
  along(g, up);
  along(g, [...top].reverse(), false);
  g.closePath();
  g.fill();
  g.strokeStyle = "#1d110d";
  g.lineWidth = 1.5;
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = top[Math.min(4, Math.floor(i * 0.75))], b = top[Math.min(5, Math.floor(i * 0.75) + 1)], t = (i * 0.75) % 1;
    const x = mix(a[0], b[0], t), y = mix(a[1], b[1], t) + 1, out = 1 - i / 6;
    const down = shut * (1 - f.happy);
    g.moveTo(x, y + down * 3);
    g.lineTo(x + e.outer * (2 + 5 * out), y + mix(-4.4 + out * 1.4, 5, down));
  }
  g.stroke();
  void midY;
}

const LIP_UP = ["#b0695b", "#9a5246"], LIP_LOW = ["#c97a6d", "#d98d82", "#b9685b"];

function paintMouth(g: CanvasRenderingContext2D, spec: FaceSpec, m: Mouth) {
  const s = m.s, r = clamp(m.r), wide = clamp(s, 0, 1);
  const half = Math.max(11, mix(29, 41, wide) + m.w * 6 - r * (13 - m.o * 9) - m.p * 2);
  const H = m.o * 33 + (m.f > 0 ? m.f * 3 : 0);
  const uy = -1 - m.o * 3 + wide * 1.5 * (1 - r) + r * 1, ly = uy + H;
  // rounded lips are round: the corners sit half way down, not up in a smile
  const corner = mix(-s * 12.5 + m.o * 4, uy + H * 0.46, r * 0.88);
  const c0 = corner - m.sk * 5, c1 = corner + m.sk * 5, cm = corner;
  const thU = mix(6.6, 8.4, r) * (1 - 0.4 * m.p) * (1 - 0.18 * m.o), thL = mix(10.4, 11.4, r) * (1 - 0.38 * m.p) * (1 - 0.12 * m.o) * (1 - 0.45 * m.f);
  const [kl, kr] = spec.mw;
  g.save();
  g.translate(spec.mouth[0], spec.mouth[1]);
  const L = -half * kl, R = half * kr, cx = mix(0.52, 0.98, r * clamp(m.o * 3));
  const ky = (y: number) => (y - 0.25 * cm) / 0.75;
  const curve = (y: number, back = false) => {
    const k = ky(y);
    if (back) g.bezierCurveTo(R * cx, k, L * cx, k, L, c0);
    else g.bezierCurveTo(L * cx, k, R * cx, k, R, c1);
  };
  // a soft shade under the lower lip and at the corners, so the mouth sits in the face
  const sh = g.createRadialGradient(0, ly + thL + 3, 1, 0, ly + thL + 3, half * 0.75);
  sh.addColorStop(0, "rgba(140,72,48,0.34)");
  sh.addColorStop(1, "rgba(140,72,48,0)");
  g.save();
  g.translate(0, (ly + thL + 3) * 0.62);
  g.scale(1, 0.38);
  g.fillStyle = sh;
  g.fillRect(-60, -80, 120, 220);
  g.restore();
  g.fillStyle = "rgba(112,52,36,0.3)";
  for (const [x, y] of [[L, c0], [R, c1]]) {
    g.beginPath();
    g.ellipse(x + Math.sign(x) * 1.5, y, 4.2, 3, 0, 0, 7);
    g.fill();
  }
  // inside
  if (H > 0.8) {
    g.save();
    g.beginPath();
    g.moveTo(L, c0);
    curve(uy);
    curve(ly, true);
    g.closePath();
    const ins = g.createLinearGradient(0, uy, 0, ly);
    ins.addColorStop(0, "#3a1210");
    ins.addColorStop(1, "#6b2521");
    g.fillStyle = ins;
    g.fill();
    g.clip();
    if (m.o > 0.18 || m.t > 0.2) {
      // the tongue: low for "ah", up behind the teeth for "l" and "n", between them for "th"
      const ty = mix(ly + 4, uy + 7, clamp(m.t));
      const tg = g.createLinearGradient(0, ty - 8, 0, ty + 12);
      tg.addColorStop(0, "#d27a74");
      tg.addColorStop(1, "#a34c49");
      g.fillStyle = tg;
      g.beginPath();
      g.ellipse(0, ty + 5, half * 0.56, 10 + m.o * 4, 0, 0, 7);
      g.fill();
    }
    const teeth = (y: number, h: number, dir: 1 | -1) => {
      const t = g.createLinearGradient(L, 0, R, 0);
      t.addColorStop(0, "#a9978f");
      t.addColorStop(0.22, "#efe9e5");
      t.addColorStop(0.5, "#fffdfb");
      t.addColorStop(0.78, "#efe9e5");
      t.addColorStop(1, "#a9978f");
      g.fillStyle = t;
      g.beginPath();
      g.moveTo(L * 0.94, c0);
      const a = ky(y), b = ky(y + dir * h);
      g.bezierCurveTo(L * cx, a - dir * 5, R * cx, a - dir * 5, R * 0.94, c1);
      g.bezierCurveTo(R * cx, b, L * cx, b, L * 0.94, c0);
      g.fill();
      g.strokeStyle = "rgba(150,120,110,0.22)";
      g.lineWidth = 0.7;
      for (let i = -3; i <= 3; i++) (g.beginPath(), g.moveTo(i * half * 0.17, y - dir * 3), g.lineTo(i * half * 0.165, y + dir * h * 0.92), g.stroke());
    };
    if (m.lo > 0.05) teeth(ly, 6.5 * m.lo, -1);
    if (m.up > 0.05) teeth(uy, (7 + 3 * wide) * m.up, 1);
    g.restore();
  }
  // lower lip
  const lg = g.createLinearGradient(0, ly - 1, 0, ly + thL);
  lg.addColorStop(0, LIP_LOW[0]);
  lg.addColorStop(0.42, LIP_LOW[1]);
  lg.addColorStop(1, LIP_LOW[2]);
  g.fillStyle = lg;
  g.beginPath();
  g.moveTo(L, c0);
  curve(ly);
  g.bezierCurveTo(R * cx * 0.96, ky(ly + thL), L * cx * 0.96, ky(ly + thL), L, c0);
  g.fill();
  g.strokeStyle = "rgba(255,222,214,0.3)";
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(-half * 0.3, ly + thL * 0.45);
  g.quadraticCurveTo(0, ly + thL * 0.58, half * 0.3, ly + thL * 0.45);
  g.stroke();
  // upper lip, with its bow
  const ug = g.createLinearGradient(0, uy - thU, 0, uy);
  ug.addColorStop(0, LIP_UP[0]);
  ug.addColorStop(1, LIP_UP[1]);
  g.fillStyle = ug;
  g.beginPath();
  g.moveTo(L, c0);
  g.bezierCurveTo(L * 0.62, mix(c0, uy - thU, 0.72), L * 0.3, uy - thU - 1.2, L * 0.13, uy - thU - 0.6);
  g.quadraticCurveTo(0, uy - thU + 2.4, R * 0.13, uy - thU - 0.6);
  g.bezierCurveTo(R * 0.3, uy - thU - 1.2, R * 0.62, mix(c1, uy - thU, 0.72), R, c1);
  curve(uy, true);
  g.fill();
  // the line where they meet
  g.strokeStyle = H > 0.8 ? "rgba(70,22,18,0.55)" : "rgba(92,34,27,0.9)";
  g.lineWidth = H > 0.8 ? 1 : 1.5;
  g.beginPath();
  g.moveTo(L - 1, c0 - 0.4);
  curve(uy);
  g.lineTo(R + 1, c1 - 0.4);
  g.stroke();
  // "f" and "v": the upper teeth rest on the lower lip
  if (m.f > 0.15) {
    g.fillStyle = `rgba(247,241,238,${clamp(m.f * 1.2)})`;
    g.beginPath();
    g.moveTo(-half * 0.55, uy + 0.4);
    g.quadraticCurveTo(0, uy + 2.5, half * 0.55, uy + 0.4);
    g.quadraticCurveTo(half * 0.4, uy + 6.5, 0, uy + 7);
    g.quadraticCurveTo(-half * 0.4, uy + 6.5, -half * 0.55, uy + 0.4);
    g.fill();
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
