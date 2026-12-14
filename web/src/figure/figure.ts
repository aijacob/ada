import * as THREE from "three";
import type { Appearance, Mood } from "../../../src/types";
import { generateFigure, pointInPolygon, rng, type FigureGeometry, type Vec2 } from "./genome";
import { dustFrag, dustVert, fillFrag, fillVert, strokeFrag, strokeVert } from "./shaders";
import { linesFromSvg } from "./svg";

export interface StrokeItem {
  pts: Vec2[];
  width: number;
  tint: number;
  sway: number;
  head: number[];
  delay: number;
  brightness: number;
  group: number;
  feature?: number;
  anchor?: Vec2;
}

/** Build ribbon geometry for lines of light (packed into a few vec4 attributes). */
export function strokeGeometry(items: StrokeItem[], dist: (p: Vec2) => number, baseWidth = 0.016): THREE.BufferGeometry {
  const pos: number[] = [],
    geom: number[] = [],
    line: number[] = [],
    motion: number[] = [],
    meta: number[] = [],
    anchor: number[] = [],
    index: number[] = [];
  let base = 0;
  for (const ln of items) {
    const n = ln.pts.length;
    if (n < 2) continue;
    for (let i = 0; i < n; i++) {
      const a = ln.pts[Math.max(0, i - 1)],
        b = ln.pts[Math.min(n - 1, i + 1)];
      const tx = b[0] - a[0],
        ty = b[1] - a[1];
      const len = Math.hypot(tx, ty) || 1;
      const t = i / (n - 1);
      const taper = Math.min(1, t * 8, (1 - t) * 8) * 0.6 + 0.4;
      const d = dist(ln.pts[i]);
      for (const s of [-1, 1]) {
        pos.push(ln.pts[i][0], ln.pts[i][1], 0);
        geom.push(ln.pts[i][0], ln.pts[i][1], tx / len, ty / len);
        line.push(s, t, baseWidth * ln.width * taper, ln.tint);
        motion.push(ln.sway, ln.head[i] ?? 0, ln.delay, ln.brightness);
        meta.push(d, ln.group, ln.feature ?? 0, 0);
        anchor.push(ln.anchor?.[0] ?? 0, ln.anchor?.[1] ?? 0);
      }
      if (i < n - 1) {
        const k = base + i * 2;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    base += n * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aGeom", new THREE.Float32BufferAttribute(geom, 4));
  g.setAttribute("aLine", new THREE.Float32BufferAttribute(line, 4));
  g.setAttribute("aMotion", new THREE.Float32BufferAttribute(motion, 4));
  g.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 4));
  g.setAttribute("aAnchor", new THREE.Float32BufferAttribute(anchor, 2));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 5);
  return g;
}

export type FigureState = "idle" | "listening" | "thinking" | "talking";

const GROUP_ID = { outline: 0, face: 1, hair: 2, inner: 3, halo: 4 } as const;

const MOODS: Record<Mood, { bright: number; sway: number; roll: number; pitch: number }> = {
  calm: { bright: 1, sway: 1, roll: 0, pitch: 0 },
  joy: { bright: 1.22, sway: 1.25, roll: 0.03, pitch: -0.05 },
  curious: { bright: 1.05, sway: 1, roll: 0.1, pitch: -0.03 },
  focused: { bright: 1.12, sway: 0.6, roll: 0, pitch: 0.03 },
  concerned: { bright: 0.82, sway: 0.8, roll: -0.04, pitch: 0.1 },
  playful: { bright: 1.15, sway: 1.7, roll: 0.06, pitch: -0.04 },
};

const color = (hex: string) => new THREE.Color(hex);
const approach = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

/**
 * One character's body of light: glowing strokes, a cloud of dust and a dark
 * fill. It starts as an orb, weaves itself out from the heart on summon(),
 * breathes while idle, brightens when listening, sparks while thinking and
 * pulses from the heart while it talks.
 */
export class LightFigure extends THREE.Group {
  readonly charId: string;
  appearance: Appearance;
  geo!: FigureGeometry;
  private strokes?: THREE.Mesh;
  private dust?: THREE.Points;
  private fill?: THREE.Mesh;
  private uniforms: Record<string, THREE.IUniform>;
  private born = -1; // seconds since summon; -1 = still an orb
  private summoned = false;
  state: FigureState = "idle";
  private mood: Mood = "calm";
  private moodUntil = 0;
  private gesture: { kind: string; t: number } | null = null;
  private lookTarget = { yaw: 0, pitch: 0 };
  private lookHold = 0;
  private gaze = { yaw: 0, pitch: 0 };
  private talk = 0;
  private talkTarget = 0;
  focus = 1;
  private focusTarget = 1;
  private nextBlink = 2 + Math.random() * 3;
  private blinkT = -1;

  constructor(id: string, appearance: Appearance) {
    super();
    this.charId = id;
    this.appearance = appearance;
    const p = appearance.palette;
    this.uniforms = {
      uTime: { value: 0 },
      uBorn: { value: -1 },
      uYaw: { value: 0 },
      uPitch: { value: 0 },
      uRoll: { value: 0 },
      uBreath: { value: 0 },
      uSwayAmt: { value: 1 },
      uHeadC: { value: new THREE.Vector2(0, 0.6) },
      uHeadR: { value: 0.25 },
      uHeart: { value: new THREE.Vector2(0, -0.16) },
      uNeckY: { value: 0.2 },
      uChinY: { value: 0.35 },
      uThick: { value: 1 },
      uCore: { value: color(p.core) },
      uPrimary: { value: color(p.primary) },
      uAccent: { value: color(p.accent) },
      uBg: { value: color(p.background) },
      uDim: { value: 1 },
      uTalk: { value: 0 },
      uListen: { value: 0 },
      uThink: { value: 0 },
      uPulse: { value: 0 },
      uMoodBright: { value: 1 },
      uGlow: { value: appearance.glow },
      uPx: { value: 300 },
      uBlink: { value: 0 },
      uMouth: { value: 0 },
    };
    this.build(appearance);
  }

  /** (Re)generate geometry. Cheap enough to call on every Studio slider change. */
  build(appearance: Appearance) {
    this.appearance = appearance;
    for (const o of [this.strokes, this.dust, this.fill]) if (o) (this.remove(o), o.geometry.dispose());
    this.geo = appearance.svgPaths?.length ? linesFromSvg(appearance.svgPaths) : generateFigure(appearance, this.charId);
    const p = appearance.palette;
    this.uniforms.uCore.value = color(p.core);
    this.uniforms.uPrimary.value = color(p.primary);
    this.uniforms.uAccent.value = color(p.accent);
    this.uniforms.uBg.value = color(p.background);
    this.uniforms.uGlow.value = appearance.glow;
    this.uniforms.uHeadC.value.set(...this.geo.headCenter);
    this.uniforms.uHeadR.value = this.geo.headRadius;
    this.uniforms.uHeart.value.set(...this.geo.heart);
    this.uniforms.uNeckY.value = this.geo.neckY;
    this.uniforms.uChinY.value = this.geo.chinY;

    this.fill = this.buildFill(this.geo.silhouette);
    this.strokes = this.buildStrokes();
    this.dust = this.buildDust(appearance);
    this.fill.renderOrder = 1;
    this.strokes.renderOrder = 2;
    this.dust.renderOrder = 3;
    this.add(this.fill, this.strokes, this.dust);
  }

  private material(vertexShader: string, fragmentShader: string, additive = true) {
    return new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
  }

  private buildFill(poly: Vec2[]) {
    const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.Mesh(new THREE.ShapeGeometry(shape, 1), this.material(fillVert, fillFrag, false));
  }

  private buildStrokes() {
    const heart = this.geo.heart;
    const g = strokeGeometry(this.geo.lines.map((ln) => ({ ...ln, group: GROUP_ID[ln.group] })), (p) => Math.hypot(p[0] - heart[0], p[1] - heart[1]));
    const m = new THREE.Mesh(g, this.material(strokeVert, strokeFrag));
    m.frustumCulled = false;
    return m;
  }

  private buildDust(a: Appearance) {
    const r = rng(this.charId + "dust");
    const lines = this.geo.lines;
    const total = Math.round(2600 + a.dust * 6500);
    const target: number[] = [],
      seed: number[] = [],
      size: number[] = [],
      tint: number[] = [],
      head: number[] = [],
      sway: number[] = [],
      dist: number[] = [],
      pos: number[] = [];
    const heart = this.geo.heart;
    const poly = this.geo.silhouette;
    const push = (x: number, y: number, t: number, h: number, s: number, sz: number) => {
      target.push(x, y);
      pos.push(heart[0], heart[1], 0);
      seed.push(r());
      size.push(sz);
      tint.push(t);
      head.push(h);
      sway.push(s);
      dist.push(Math.hypot(x - heart[0], y - heart[1]));
    };
    const neck = this.geo.neckY,
      chin = this.geo.chinY;
    const hw = (y: number) => Math.max(0, Math.min(1, (y - (neck + 0.02)) / (chin - neck)));
    // 62% beads of light along the lines (weighted by length), 30% inside the body, 8% loose aura
    const lens = lines.map((l) => l.pts.length * (l.group === "face" ? 0.6 : 1));
    const sum = lens.reduce((a, b) => a + b, 0);
    for (let i = 0; i < total * 0.62; i++) {
      let pick = r() * sum,
        li = 0;
      while (pick > lens[li] && li < lens.length - 1) pick -= lens[li++];
      const ln = lines[li];
      const k = Math.floor(r() * ln.pts.length);
      const [x, y] = ln.pts[k];
      const spread = r() < 0.7 ? 0.006 : 0.028;
      push(x + (r() - 0.5) * spread, y + (r() - 0.5) * spread, ln.tint, ln.head[k] ?? 0, ln.sway, 0.6 + r() * 1.5);
    }
    let guard = 0;
    for (let i = 0; i < total * 0.3 && guard < total * 20; guard++) {
      const x = (r() - 0.5) * 1.8,
        y = -1.3 + r() * 2.3;
      if (!pointInPolygon([x, y], poly)) continue;
      push(x, y, r() < 0.3 ? 2 : r() < 0.6 ? 1 : 0, hw(y), 0, 0.35 + r() * 0.8);
      i++;
    }
    for (let i = 0; i < total * 0.08; i++) {
      const ang = r() * Math.PI * 2,
        rad = 0.4 + r() * 0.8;
      push(Math.cos(ang) * rad * 1.1, 0.1 + Math.sin(ang) * rad, 1, 0, 1, 0.4 + r() * 0.7);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aTarget", new THREE.Float32BufferAttribute(target, 2));
    const f1 = (name: string, arr: number[]) => g.setAttribute(name, new THREE.Float32BufferAttribute(arr, 1));
    f1("aSeed", seed);
    f1("aSize", size);
    f1("aTint", tint);
    f1("aHead", head);
    f1("aSway", sway);
    f1("aDist", dist);
    const p = new THREE.Points(g, this.material(dustVert, dustFrag));
    p.frustumCulled = false;
    return p;
  }

  /* ---------- behaviour ---------- */

  summon(skip = false) {
    this.summoned = true;
    this.born = skip ? 30 : 0;
  }

  dismiss() {
    this.summoned = false;
    this.born = -1;
  }

  get isSummoned() {
    return this.summoned;
  }

  /** Seconds until the weave finishes. */
  get weaving() {
    return this.summoned && this.born < 4.5;
  }

  setState(s: FigureState) {
    this.state = s;
  }

  setMood(m: string, holdSeconds = 12) {
    if (m in MOODS) {
      this.mood = m as Mood;
      this.moodUntil = performance.now() / 1000 + holdSeconds;
    }
  }

  doGesture(kind: string) {
    this.gesture = { kind, t: 0 };
  }

  /** Look somewhere. yaw/pitch in radians; positive yaw = the figure's left (screen right). */
  look(where: string | { yaw: number; pitch: number }, holdSeconds = 4) {
    const map: Record<string, { yaw: number; pitch: number }> = {
      left: { yaw: -0.55, pitch: 0 },
      right: { yaw: 0.55, pitch: 0 },
      up: { yaw: 0, pitch: -0.35 },
      down: { yaw: 0, pitch: 0.35 },
      user: { yaw: 0, pitch: 0 },
      center: { yaw: 0, pitch: 0 },
    };
    const t = typeof where === "string" ? map[where] : where;
    if (!t) return;
    this.lookTarget = { ...t };
    this.lookHold = holdSeconds;
  }

  /** Soft gaze (cursor or face tracking) used when no explicit look is held. */
  gazeAt(yaw: number, pitch: number) {
    this.gaze = { yaw, pitch };
  }

  setTalk(level: number) {
    this.talkTarget = Math.max(0, Math.min(1, level));
  }

  setFocus(f: number) {
    this.focusTarget = f;
  }

  setPixelScale(pxPerUnit: number) {
    this.uniforms.uPx.value = pxPerUnit / 110;
  }

  update(dt: number, time: number) {
    const u = this.uniforms;
    u.uTime.value = time;
    if (this.summoned) this.born += dt;
    u.uBorn.value = this.born;

    if (performance.now() / 1000 > this.moodUntil) this.mood = "calm";
    const mood = MOODS[this.mood];

    // look: explicit target first, then soft gaze
    if (this.lookHold > 0) this.lookHold -= dt;
    const want = this.lookHold > 0 ? this.lookTarget : { yaw: this.gaze.yaw * 0.6, pitch: this.gaze.pitch * 0.5 };
    let yaw = approach(u.uYaw.value, want.yaw, 4, dt);
    let pitch = approach(u.uPitch.value, want.pitch + mood.pitch, 4, dt);
    let roll = approach(u.uRoll.value, mood.roll + (this.mood === "playful" ? Math.sin(time * 1.3) * 0.05 : 0), 3, dt);

    // gestures layer on top
    let pulse = 0;
    if (this.gesture) {
      const g = this.gesture;
      g.t += dt;
      const env = Math.sin(Math.min(1, g.t / 1.1) * Math.PI);
      if (g.kind === "nod") pitch += Math.sin(g.t * Math.PI * 3.2) * 0.2 * env;
      else if (g.kind === "shake") yaw += Math.sin(g.t * Math.PI * 4) * 0.28 * env;
      else if (g.kind === "bow") pitch += 0.32 * env;
      else if (g.kind === "glow" || g.kind === "pulse") pulse = g.t * 0.9;
      if (g.t > 1.6) this.gesture = null;
    }
    u.uYaw.value = yaw;
    u.uPitch.value = pitch;
    u.uRoll.value = roll;
    u.uPulse.value = pulse;

    // state blends
    u.uListen.value = approach(u.uListen.value, this.state === "listening" ? 1 : 0, 5, dt);
    u.uThink.value = approach(u.uThink.value, this.state === "thinking" ? 1 : 0, 4, dt);
    this.talk = approach(this.talk, this.state === "talking" ? this.talkTarget : 0, 18, dt);
    u.uTalk.value = this.talk;
    u.uBreath.value = Math.sin(time * 1.4) * (this.state === "talking" ? 0.6 : 1);
    u.uSwayAmt.value = approach(u.uSwayAmt.value, mood.sway, 2, dt);
    u.uMoodBright.value = approach(u.uMoodBright.value, mood.bright, 2, dt);
    this.focus = approach(this.focus, this.focusTarget, 3, dt);
    u.uDim.value = this.focus;

    // blink every few seconds, sometimes twice
    this.nextBlink -= dt;
    if (this.nextBlink <= 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.nextBlink = 2.5 + Math.random() * 4 + (Math.random() < 0.2 ? -2.2 : 0);
    }
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      u.uBlink.value = Math.sin(Math.min(1, this.blinkT / 0.16) * Math.PI);
      if (this.blinkT > 0.16) (this.blinkT = -1), (u.uBlink.value = 0);
    }
    // the mouth follows the voice, with a little jitter so it doesn't look mechanical
    const open = this.state === "talking" ? this.talk * (0.75 + 0.25 * Math.sin(time * 23)) : 0;
    u.uMouth.value = approach(u.uMouth.value, open, 25, dt);
  }

  dispose() {
    for (const o of [this.strokes, this.dust, this.fill]) {
      o?.geometry.dispose();
      (o?.material as THREE.Material | undefined)?.dispose();
    }
  }
}
