import * as THREE from "three";
import type { Appearance, Mood } from "../../../src/types";
import { generateFigure, rng, type FigureGeometry, type Vec2 } from "./genome";
import { bodyColumn, bustGeometry, sculptParams, surfaceZ } from "./sculpt";
import { bodyFrag, bodyVert, dustFrag, dustVert, hairFrag, hairVert, strokeFrag, strokeVert } from "./shaders";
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
  vis?: number[];
  /** Depth of each point (hair wraps round the head in 3D). */
  z?: number[];
  /** Which way the surface under the line faces (hair only). */
  face?: [number, number, number][];
}

/** Build ribbon geometry for lines of light (packed into a few vec4 attributes). */
export function strokeGeometry(items: StrokeItem[], dist: (p: Vec2) => number, baseWidth = 0.016): THREE.BufferGeometry {
  const pos: number[] = [],
    geom: number[] = [],
    line: number[] = [],
    motion: number[] = [],
    meta: number[] = [],
    index: number[] = [];
  let base = 0;
  for (const ln of items) {
    const n = ln.pts.length;
    if (n < 2) continue;
    for (let i = 0; i < n; i++) {
      const ia = Math.max(0, i - 1),
        ib = Math.min(n - 1, i + 1);
      const a = ln.pts[ia],
        b = ln.pts[ib];
      const tx = b[0] - a[0],
        ty = b[1] - a[1],
        tz = (ln.z?.[ib] ?? 0) - (ln.z?.[ia] ?? 0);
      const len = Math.hypot(tx, ty, tz) || 1;
      const t = i / (n - 1);
      const taper = Math.min(1, t * 8, (1 - t) * 8) * 0.6 + 0.4;
      const d = dist(ln.pts[i]);
      // the shader takes the point itself from aGeom, so this slot carries the direction it faces
      const f = ln.face?.[i];
      for (const s of [-1, 1]) {
        pos.push(f?.[0] ?? 0, f?.[1] ?? 0, f?.[2] ?? 0);
        geom.push(ln.pts[i][0], ln.pts[i][1], tx / len, ty / len);
        line.push(s, t, baseWidth * ln.width * taper, ln.tint);
        motion.push(ln.sway, ln.head[i] ?? 0, ln.delay, ln.brightness);
        meta.push(d, ln.group, tz / len, ln.z?.[i] ?? 0);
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
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 5);
  return g;
}

export type FigureState = "idle" | "listening" | "thinking" | "talking";

const GESTURE_SECONDS: Record<string, number> = { bow: 2.2, spin: 3.2, profile: 4.2, back: 4.2 };
const smooth01 = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

const GROUP_ID = { outline: 0, face: 1, hair: 2, inner: 3, halo: 4 } as const;

const MOODS: Record<Mood, { bright: number; sway: number; roll: number; pitch: number }> = {
  calm: { bright: 1, sway: 1, roll: 0, pitch: 0 },
  joy: { bright: 1.22, sway: 1.25, roll: 0.03, pitch: -0.05 },
  curious: { bright: 1.05, sway: 1, roll: 0.1, pitch: -0.03 },
  focused: { bright: 1.12, sway: 0.6, roll: 0, pitch: 0.03 },
  concerned: { bright: 0.82, sway: 0.8, roll: -0.04, pitch: 0.1 },
  playful: { bright: 1.15, sway: 1.7, roll: 0.06, pitch: -0.04 },
};

/** Every third strand of hair, with half the points: the same shape for a sixth of the work. */
function thinned(lines: FigureGeometry["lines"]): FigureGeometry["lines"] {
  let n = 0;
  return lines
    .filter((l) => l.group !== "hair" || n++ % 3 === 0)
    .map((l) => {
      if (l.group !== "hair" || l.pts.length < 12) return l;
      const keep = <T>(a?: T[]) => a?.filter((_, i) => i % 2 === 0 || i === a.length - 1);
      return { ...l, pts: keep(l.pts)!, head: keep(l.head)!, z: keep(l.z), vis: keep(l.vis), face: keep(l.face), width: l.width * 1.5, brightness: l.brightness * 1.6 };
    });
}

const color = (hex: string) => new THREE.Color(hex);
const approach = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

/**
 * One character's body of light: glowing strokes, a cloud of dust and a dark
 * fill. It starts as an orb, weaves itself out from the heart on summon(),
 * breathes while idle, brightens when listening, sparks while thinking and
 * pulses from the heart while it talks.
 */
export class LightFigure extends THREE.Group {
  /** "low" where the processor draws every pixel: fewer strands and grains, a little brighter each */
  static detail: "high" | "low" = "high";
  readonly charId: string;
  appearance: Appearance;
  geo!: FigureGeometry;
  private strokes?: THREE.Mesh;
  private dust?: THREE.Points;
  private fill?: THREE.Group;
  private uniforms: Record<string, THREE.IUniform>;
  private born = -1; // seconds since summon; -1 = still an orb
  private summoned = false;
  state: FigureState = "idle";
  private mood: Mood = "calm";
  private moodUntil = 0;
  private gesture: { kind: string; t: number } | null = null;
  /** Extra body turn in radians (Studio's turntable, screenshots). */
  turn = 0;
  /** Someone in front of the camera to turn to: head first, then the body. */
  private follow: { yaw: number; pitch: number; roll: number } | null = null;
  private lookTarget = { yaw: 0, pitch: 0 };
  private lookHold = 0;
  private gaze = { yaw: 0, pitch: 0 };
  // hair inertia: a damped spring pushed by how fast the head and body move
  private swing = { x: 0, y: 0, vx: 0, vy: 0 };
  private prev = { yaw: 0, pitch: 0, body: 0, lean: 0, bow: 0 };
  private gustImpulse = 0;
  /** Wind strength 0..1, set from Studio or the scene. */
  wind = 0.5;
  private talk = 0;
  private talkTarget = 0;
  focus = 1;
  private focusTarget = 1;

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
      uBodyYaw: { value: 0 },
      uLean: { value: 0 },
      uBow: { value: 0 },
      uWind: { value: new THREE.Vector2(0.35, 0) },
      uShape: { value: new THREE.Vector4(1, 1, 1, 1) },
      uMasc: { value: 0 },
      uSwing: { value: new THREE.Vector2(0, 0) },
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
    };
    this.build(appearance);
  }

  /** (Re)generate geometry. Cheap enough to call on every Studio slider change. */
  build(appearance: Appearance) {
    this.appearance = appearance;
    for (const o of [this.strokes, this.dust]) if (o) (this.remove(o), o.geometry.dispose());
    if (this.fill) (this.remove(this.fill), this.disposeGroup(this.fill));
    this.geo = appearance.svgPaths?.length ? linesFromSvg(appearance.svgPaths) : generateFigure(appearance, this.charId);
    if (LightFigure.detail === "low") this.geo.lines = thinned(this.geo.lines);
    const p = appearance.palette;
    this.uniforms.uCore.value = color(p.core);
    this.uniforms.uPrimary.value = color(p.primary);
    this.uniforms.uAccent.value = color(p.accent);
    this.uniforms.uBg.value = color(p.background);
    this.uniforms.uGlow.value = appearance.glow;
    this.wind = appearance.wind ?? 0.5;
    this.uniforms.uHeadC.value.set(...this.geo.headCenter);
    this.uniforms.uHeadR.value = this.geo.headRadius;
    this.uniforms.uHeart.value.set(...this.geo.heart);
    this.uniforms.uNeckY.value = this.geo.neckY;
    this.uniforms.uChinY.value = this.geo.chinY;
    const sp = sculptParams(appearance);
    this.uniforms.uShape.value.set(sp.shoulders, sp.head, sp.bust, sp.neck);
    this.uniforms.uMasc.value = sp.masc;

    this.fill = this.buildBody(sp);
    this.addHairVolume(this.fill);
    this.fill.visible = !appearance.svgPaths?.length; // a custom silhouette replaces the sculpted body
    this.strokes = this.buildStrokes();
    this.dust = this.buildDust(appearance);
    // the body first, then the hair over it: the other way round the sky would show through a hairline
    this.fill.children.forEach((c) => (c.renderOrder = c.userData.hair ? 1.5 : 1));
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
      // real depth: strands and lines that pass behind the body are hidden by it
      depthTest: true,
      side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
  }

  /** The human bust, plus a slightly inflated back-face shell that glows just past its edge. */
  private buildBody(sp: ReturnType<typeof sculptParams>) {
    const geo = bustGeometry(sp);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uInflate: { value: 0 }, uShell: { value: 0 } },
      vertexShader: bodyVert,
      fragmentShader: bodyFrag,
      transparent: true,
      depthWrite: true,
      depthTest: true,
      side: THREE.FrontSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const body = new THREE.Mesh(geo, mat);
    body.frustumCulled = false;
    const shellMat = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uInflate: { value: 0.012 }, uShell: { value: 1 } },
      vertexShader: bodyVert,
      fragmentShader: bodyFrag,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const shell = new THREE.Mesh(geo, shellMat);
    shell.frustumCulled = false;
    shell.renderOrder = 0;
    const g = new THREE.Group();
    g.add(shell, body);
    return g;
  }

  /** The dark volume the strands lie on: it hides what is behind the hair. */
  private addHairVolume(to: THREE.Group) {
    for (const s of this.geo.sheets ?? []) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(s.pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(s.normal, 3));
      g.setAttribute("aT", new THREE.Float32BufferAttribute(s.t, 1));
      g.setAttribute("aHead", new THREE.Float32BufferAttribute(s.head, 1));
      g.setIndex(s.index);
      const m = new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uSwayOf: { value: s.sway } }, vertexShader: hairVert, fragmentShader: hairFrag, side: THREE.DoubleSide, transparent: true, depthWrite: true, depthTest: true }),
      );
      m.frustumCulled = false;
      m.userData.hair = true;
      to.add(m);
    }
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
    const total = Math.round((4000 + a.dust * 10000) * (LightFigure.detail === "low" ? 0.4 : 1));
    const target: number[] = [],
      zs: number[] = [],
      seed: number[] = [],
      size: number[] = [],
      tint: number[] = [],
      head: number[] = [],
      sway: number[] = [],
      dist: number[] = [],
      pos: number[] = [];
    const heart = this.geo.heart;
    const push = (x: number, y: number, t: number, h: number, s: number, sz: number, z = 0) => {
      target.push(x, y);
      zs.push(z);
      pos.push(heart[0], heart[1], 0);
      seed.push(r());
      size.push(sz);
      tint.push(t);
      head.push(h);
      sway.push(s);
      dist.push(Math.hypot(x - heart[0], y - heart[1]));
    };
    const hw = (y: number) => {
      const t = Math.max(0, Math.min(1, (y - 0.06) / 0.24));
      return t * t * (3 - 2 * t);
    };
    // 45% beads along the hair, 50% on the sculpted surface, 5% loose aura
    const lens = lines.map((l) => l.pts.length);
    const sum = lens.reduce((a, b) => a + b, 0);
    for (let i = 0; i < (lines.length ? total * 0.45 : 0); i++) {
      let pick = r() * sum,
        li = 0;
      while (pick > lens[li] && li < lens.length - 1) pick -= lens[li++];
      const ln = lines[li];
      const k = Math.floor(r() * ln.pts.length);
      const [x, y] = ln.pts[k];
      const spread = r() < 0.7 ? 0.006 : 0.028;
      push(x + (r() - 0.5) * spread, y + (r() - 0.5) * spread, ln.tint, ln.head[k] ?? 0, ln.sway, 0.5 + r() * 1.3, ln.z?.[k] ?? 0);
    }
    // grains resting on the real surface of the body, denser towards the edges
    const sp = sculptParams(a);
    let guard = 0;
    for (let i = 0; i < total * 0.5 && guard < total * 12; guard++) {
      const x = (r() - 0.5) * 2.0,
        y = -1.5 + r() * 2.5;
      const z = surfaceZ(x, y, sp);
      if (z === null) continue;
      const edgeBias = Math.min(1, Math.abs(x) / (0.75 * sp.shoulders)) ** 2;
      if (r() > 0.35 + 0.65 * edgeBias && y < 0.1) continue;
      // most grains on the front, some on the back so the figure is whole from every side
      const col = r() < 0.72 ? z : bodyColumn(x, y, sp)?.back ?? z;
      push(x, y, r() < 0.3 ? 2 : r() < 0.65 ? 1 : 0, hw(y), 0, 0.35 + r() * 0.9, col);
      i++;
    }
    for (let i = 0; i < total * 0.05; i++) {
      const ang = r() * Math.PI * 2,
        rad = 0.4 + r() * 0.8;
      push(Math.cos(ang) * rad * 1.1, 0.1 + Math.sin(ang) * rad, 1, 0, 1, 0.4 + r() * 0.7);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aTarget", new THREE.Float32BufferAttribute(target, 2));
    g.setAttribute("aZ", new THREE.Float32BufferAttribute(zs, 1));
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

  /** whoever else wants to know what she is told to do (the painted ADA) */
  tell?: (what: "state" | "mood" | "gesture" | "look" | "talk", value: string | number) => void;
  setState(s: FigureState) {
    this.tell?.("state", s);
    this.state = s;
  }

  setMood(m: string, holdSeconds = 12) {
    this.tell?.("mood", m);
    if (m in MOODS) {
      this.mood = m as Mood;
      this.moodUntil = performance.now() / 1000 + holdSeconds;
    }
  }

  doGesture(kind: string) {
    this.tell?.("gesture", kind);
    this.gesture = { kind, t: 0 };
  }

  /** Look somewhere. yaw/pitch in radians; positive yaw = the figure's left (screen right). */
  look(where: string | { yaw: number; pitch: number }, holdSeconds = 4) {
    if (typeof where === "string") this.tell?.("look", where);
    const map: Record<string, { yaw: number; pitch: number }> = {
      left: { yaw: -0.26, pitch: 0 },
      right: { yaw: 0.26, pitch: 0 },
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

  /** Turn to someone the camera sees (radians), or back to the front with null. */
  followTo(f: { yaw: number; pitch: number; roll: number } | null) {
    this.follow = f;
  }

  /** How strongly she is speaking right now, 0..1 (the ring and the mountains follow it). */
  get voice() {
    return Math.min(1, this.talk);
  }

  setTalk(level: number) {
    this.tell?.("talk", level);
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
    const fo = this.lookHold > 0 ? null : this.follow;
    const want = this.lookHold > 0 ? this.lookTarget : fo ? { yaw: Math.max(-0.5, Math.min(0.5, fo.yaw * 0.6)), pitch: Math.max(-0.3, Math.min(0.3, fo.pitch)) } : { yaw: this.gaze.yaw * 0.6, pitch: this.gaze.pitch * 0.5 };
    let yaw = approach(u.uYaw.value, want.yaw, fo ? 6 : 4, dt);
    let pitch = approach(u.uPitch.value, want.pitch + mood.pitch, fo ? 6 : 4, dt);
    let roll = approach(u.uRoll.value, mood.roll + (fo ? Math.max(-0.14, Math.min(0.14, fo.roll * -0.35)) : 0) + (this.mood === "playful" ? Math.sin(time * 1.3) * 0.05 : 0), 3, dt);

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
      if (g.t > (GESTURE_SECONDS[g.kind] ?? 1.6)) {
        // a full spin ends where it started: drop the extra turn so it doesn't unwind
        if (g.kind === "spin") u.uBodyYaw.value -= Math.PI * 2;
        this.gesture = null;
      }
    }

    // body: turns after the head, leans with mood, bows on command
    const g = this.gesture;
    const env = g ? Math.sin(Math.min(1, g.t / (GESTURE_SECONDS[g.kind] ?? 1.6)) * Math.PI) : 0;
    // turning the whole body: a held profile, the back, or a full spin
    const hold = g ? smooth01(g.t / 0.7) * (1 - smooth01((g.t - (GESTURE_SECONDS[g.kind] ?? 1.6) + 0.8) / 0.8)) : 0;
    const turnWant =
      g?.kind === "profile" ? 1.45 * hold : g?.kind === "back" ? Math.PI * hold : g?.kind === "spin" ? Math.PI * 2 * smooth01(g.t / (GESTURE_SECONDS.spin - 0.3)) : 0;
    const bodyWant = (fo ? Math.max(-0.6, Math.min(0.6, fo.yaw * 0.55)) : yaw * 0.45) + turnWant + this.turn;
    const leanWant =
      (this.mood === "curious" ? 0.02 : this.mood === "playful" ? Math.sin(time * 1.1) * 0.035 : 0) +
      (g?.kind === "lean-left" ? 0.11 * env : g?.kind === "lean-right" ? -0.11 * env : 0) +
      (this.state === "talking" ? Math.sin(time * 1.6) * 0.008 * (0.5 + this.talk) : Math.sin(time * 0.45) * 0.006);
    const bowWant = g?.kind === "bow" ? env : g?.kind === "nod" ? 0.18 * env : 0;
    u.uBodyYaw.value = g?.kind === "spin" ? bodyWant : approach(u.uBodyYaw.value, bodyWant, 2.6, dt);
    u.uLean.value = approach(u.uLean.value, leanWant, 3, dt);
    u.uBow.value = approach(u.uBow.value, bowWant, 5, dt);

    // hair: spring towards rest, kicked by head and body motion (it lags, then settles)
    if (g?.kind === "hair" && g.t < dt * 1.5) {
      this.gustImpulse = 1;
      this.swing.vx += 1.4; // a flick that swings out, then settles
      this.swing.vy -= 0.4;
    }
    const sp = this.swing;
    const inv = 1 / Math.max(dt, 1e-3);
    const vYaw = (yaw - this.prev.yaw) * inv + (u.uBodyYaw.value - this.prev.body) * inv * 0.8 + (u.uLean.value - this.prev.lean) * inv * -1.2;
    const vPitch = (pitch - this.prev.pitch) * inv + (u.uBow.value - this.prev.bow) * inv * 0.6;
    const K = 26,
      D = 5.2;
    sp.vx += (-K * sp.x - D * sp.vx - vYaw * 1.3) * dt;
    sp.vy += (-K * sp.y - D * sp.vy + vPitch * 0.5) * dt;
    sp.x = Math.max(-0.17, Math.min(0.17, sp.x + sp.vx * dt));
    sp.y = Math.max(-0.08, Math.min(0.08, sp.y + sp.vy * dt));
    u.uSwing.value.set(sp.x, sp.y);
    this.prev = { yaw, pitch, body: u.uBodyYaw.value, lean: u.uLean.value, bow: u.uBow.value };

    // wind: a steady breeze with slow gusts, livelier when the mood is up
    const gusts = 0.5 + 0.5 * Math.sin(time * 0.23 + this.charId.length) * Math.sin(time * 0.61 + 1.7);
    const moodWind = this.mood === "playful" || this.mood === "joy" ? 1.35 : this.mood === "focused" ? 0.7 : 1;
    this.gustImpulse = Math.max(0, this.gustImpulse - dt * 0.9);
    u.uWind.value.set(this.wind * moodWind * (0.55 + 0.7 * gusts), Math.sin(this.gustImpulse * Math.PI) * 0.9);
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

  }

  private disposeGroup(g: THREE.Group) {
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }

  dispose() {
    for (const o of [this.strokes, this.dust]) {
      o?.geometry.dispose();
      (o?.material as THREE.Material | undefined)?.dispose();
    }
    if (this.fill) this.disposeGroup(this.fill);
  }
}
