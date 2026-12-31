import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Appearance } from "../../../src/types";
import { LightFigure, strokeGeometry, type StrokeItem } from "./figure";
import { cubic, resample, rng } from "./genome";
import { skyFrag, skyVert, strokeFrag, strokeVert } from "./shaders";
import { Backdrop } from "./backdrop";
import { LOOK, type Look } from "./look";

const WORLD_H = 2.5; // visible world units, top to bottom

export type PerfMode = "light" | "balanced" | "full";
type Perf = { dpr: number; maxWidth: number; fps: number; idleFps: number; bgFps: number; power: "low-power" | "high-performance" };
/** Light keeps the computer responsive; full is for a strong graphics card. */
export const PERF: Record<PerfMode | "software", Perf> = {
  light: { dpr: 1, maxWidth: 1600, fps: 30, idleFps: 12, bgFps: 3, power: "low-power" },
  balanced: { dpr: 1.5, maxWidth: 2400, fps: 45, idleFps: 24, bgFps: 6, power: "high-performance" },
  full: { dpr: 2, maxWidth: 4000, fps: 60, idleFps: 60, bgFps: 20, power: "high-performance" },
  // no graphics card in use (a missing driver gives Windows' "Basic Render Driver"): the processor
  // draws every pixel (a full frame took about a second), so a small picture redrawn a couple of
  // times a second keeps typing and the rest of the PC responsive
  software: { dpr: 0.5, maxWidth: 400, fps: 2, idleFps: 0.5, bgFps: 0.2, power: "low-power" },
};

/**
 * The stage, back to front: a nebula sky, a digital Himalaya, a ring of light,
 * and one to four light figures laid out side by side, with bloom over it all. Inactive characters dim and turn
 * toward whoever is speaking.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private sky: THREE.Mesh;
  private skyU: Record<string, THREE.IUniform>;
  private ribbons?: THREE.Mesh;
  private ribbonU: Record<string, THREE.IUniform>;
  figures = new Map<string, LightFigure>();
  private order: string[] = [];
  private active: string | null = null;
  private clock = new THREE.Clock();
  private pointer = { x: 0, y: 0, at: 0 };
  private externalGaze: { x: number; y: number; at: number } | null = null;
  /** who the camera sees, and how far she has stepped after them */
  private watching: { x: number; y: number; roll: number; walk: boolean; at: number } | null = null;
  private wander = 0;
  /** how long one picture takes without a graphics card, in milliseconds */
  private cost = 100;
  private pixel = new Uint8Array(4);
  private raf = 0;
  private bgTarget = new THREE.Color("#0a0414");
  private primaryTarget = new THREE.Color("#9b5cff");
  private accentTarget = new THREE.Color("#ffb347");
  quality: "high" | "low" = "high";
  private insetPx = 0;
  private shift = 0;
  private perf: Perf = PERF.light;
  /** drawn by the processor, not a graphics card */
  readonly software: boolean;
  private activeUntil = 0;
  private focused = true;
  private lastFrame = 0;
  private backdrop: Backdrop;
  private look: Look = LOOK;
  private compact = false;
  private previewing = 0;
  private pretend: (() => number) | null = null;

  /** Keep figures centred in the visible area when a side panel covers part of the screen. */
  get inset() {
    return this.insetPx;
  }
  setInset(rightPx: number) {
    this.insetPx = rightPx;
  }

  constructor(private host: HTMLElement) {
    // a real graphics card keeps each finished frame on screen (some Intel drivers otherwise show black
    // between the gently paced frames, a flicker); without one, keeping frames costs too much
    const soft = softwareGL();
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: this.perf.power, preserveDrawingBuffer: !soft });
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.toneMapping = THREE.NeutralToneMapping; // keeps saturated light saturated (ACES bleaches it toward white)
    this.renderer.toneMappingExposure = 1.22;
    host.appendChild(this.renderer.domElement);
    this.software = isSoftware(this.renderer);
    if (this.software) this.perf = PERF.software;
    LightFigure.detail = this.software ? "low" : "high";
    // the page around her keeps still too: every moving glow would repaint the whole window
    document.body.classList.toggle("no-gpu", this.software);
    this.camera = new THREE.OrthographicCamera(-1, 1, WORLD_H / 2, -WORLD_H / 2, -10, 10);
    this.camera.position.z = 5;

    this.skyU = {
      uTime: { value: 0 },
      uBg: { value: new THREE.Color("#0a0414") },
      uPrimary: { value: new THREE.Color("#9b5cff") },
      uAccent: { value: new THREE.Color("#ffb347") },
      uAspect: { value: 1 },
      uEnergy: { value: 1 },
      uStars: { value: 1 },
      uHalo: { value: new THREE.Vector4(0, 0.3, 0.6, 0) },
      uDawn: { value: 1 },
    };
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: skyVert, fragmentShader: skyFrag, depthWrite: false, depthTest: false }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);

    this.ribbonU = {
      uTime: this.skyU.uTime,
      uBorn: { value: 99 },
      uYaw: { value: 0 },
      uPitch: { value: 0 },
      uRoll: { value: 0 },
      uBreath: { value: 0 },
      uSwayAmt: { value: 6 },
      uBodyYaw: { value: 0 },
      uLean: { value: 0 },
      uBow: { value: 0 },
      uWind: { value: new THREE.Vector2(0.25, 0) },
      uSwing: { value: new THREE.Vector2(0, 0) },
      uHeadC: { value: new THREE.Vector2(0, 99) },
      uHeadR: { value: 0.01 },
      uThick: { value: 1 },
      uCore: { value: new THREE.Color("#ffffff") },
      uPrimary: this.skyU.uPrimary,
      uAccent: this.skyU.uAccent,
      uDim: { value: 0.32 },
      uTalk: { value: 0 },
      uListen: { value: 0 },
      uThink: { value: 0 },
      uPulse: { value: 0 },
      uMoodBright: { value: 1 },
      uGlow: { value: 0.3 },
    };

    this.backdrop = new Backdrop({ bg: this.skyU.uBg, primary: this.skyU.uPrimary, accent: this.skyU.uAccent, time: this.skyU.uTime }, this.software ? "low" : "high");
    this.skyU.uHalo.value = this.backdrop.halo;
    this.scene.add(this.backdrop.group);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.2, 0.34);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    window.addEventListener("resize", () => this.resize());
    window.addEventListener("pointermove", (e) => {
      this.pointer = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1, at: performance.now() };
      this.poke(1500);
    });
    this.resize();
  }

  private buildRibbons(aspect: number) {
    if (this.ribbons) (this.scene.remove(this.ribbons), this.ribbons.geometry.dispose());
    const r = rng("ribbons");
    const w = (WORLD_H * aspect) / 2 + 0.4;
    const items: StrokeItem[] = [];
    for (let k = 0; k < 6; k++) {
      const y0 = -1.1 + r() * 2.2,
        y1 = -1.1 + r() * 2.2;
      const pts = resample(cubic([-w, y0], [-w * 0.3, y0 + (r() - 0.5) * 1.6], [w * 0.3, y1 + (r() - 0.5) * 1.6], [w, y1], 60), 0.03);
      items.push({ pts, width: 0.4, tint: k % 3 === 0 ? 2 : 1, sway: 1, head: pts.map(() => 0), delay: k * 0.37, brightness: 0.35 + (k % 2) * 0.25, group: 5 });
    }
    const g = strokeGeometry(items, () => 9);
    this.ribbons = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.ribbonU, vertexShader: strokeVert, fragmentShader: strokeFrag, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.ribbons.frustumCulled = false;
    this.ribbons.renderOrder = -5;
    this.scene.add(this.ribbons);
  }

  /** How sharp to draw: capped, and never wider than the performance mode allows. */
  private pixelRatio() {
    const w = this.host.clientWidth || window.innerWidth;
    return Math.max(0.5, Math.min(window.devicePixelRatio, this.perf.dpr, this.perf.maxWidth / Math.max(1, w)));
  }

  /** Light (the default), balanced or full: how hard ADA's window works the graphics card. */
  setPerformance(mode: PerfMode) {
    // without a graphics card, every mode is the software one
    this.perf = this.software ? PERF.software : (PERF[mode] ?? PERF.light);
    this.renderer.setPixelRatio(this.pixelRatio());
    this.resize();
  }

  /** The look: scenery, ring, figure or orb, and every slider of the Design dial. */
  setLook(look: Look) {
    this.look = look;
    this.applyLook();
    this.layout();
    this.poke(1500);
  }

  /** In the small corner window ADA stands alone: no mountains there. */
  setCompact(on: boolean) {
    this.compact = on;
    this.applyLook();
  }

  private applyLook() {
    const look = this.compact ? { ...this.look, scenery: "nebula" as const, ring: false } : this.look;
    this.backdrop.apply(look);
    // the drifting silk lines belong to the plain sky; over the mountains they'd only clutter
    if (this.ribbons) this.ribbons.visible = look.scenery === "nebula";
    this.skyU.uStars.value = look.stars;
    this.skyU.uDawn.value = look.scenery === "himalaya" ? 1 : 0;
    for (const f of this.figures.values()) f.visible = look.body !== "orb" && !this.stoodIn;
  }

  /** Someone else is ADA on this screen (the painted one): the figure of light steps aside. */
  setStoodIn(on: boolean) {
    if (on === this.stoodIn) return;
    this.stoodIn = on;
    this.applyLook();
    this.poke(400);
  }
  private stoodIn = false;
  private covered = false;
  /** Face to face fills the window: the stage rests. */
  setCovered(on: boolean) {
    this.covered = on;
    if (!on) this.poke(600);
  }
  onTell: (id: string, what: string, value: string | number) => void = () => {};

  /** How loud the microphone is right now (0..1), while ADA listens. */
  mic: () => number = () => 0;

  /** The loudness on show: the microphone, or a made-up voice while the Look panel tries one. */
  get hearing(): number {
    return (this.pretend ?? this.mic)();
  }

  /** The ring's middle and size on the screen, in pixels (the live map is drawn around it). */
  ringOnScreen(): { x: number; y: number; r: number; inset: number } {
    const w = this.host.clientWidth || window.innerWidth,
      height = this.host.clientHeight || window.innerHeight;
    return { x: (w - this.insetPx) / 2, y: height * 0.42, r: Math.min(height * 0.3, (w - this.insetPx) * 0.3), inset: this.insetPx };
  }

  /** Show one of her states for a few seconds (the Look panel's "Try it"). */
  preview(state: "idle" | "listening" | "thinking" | "talking", seconds = 5) {
    const f = this.figures.get(this.active ?? "") ?? this.figures.get(this.order[0] ?? "");
    if (!f) return;
    clearInterval(this.previewing);
    const before = f.state === state ? "idle" : f.state;
    const until = performance.now() + seconds * 1000;
    f.setState(state);
    this.poke(seconds * 1000 + 500);
    // a made-up voice: syllables inside phrases
    const voice = () => Math.max(0, Math.sin(performance.now() / 700) * 0.5 + 0.6) * (0.35 + 0.65 * Math.abs(Math.sin(performance.now() / 95) * Math.sin(performance.now() / 61)));
    this.pretend = state === "listening" ? voice : null;
    this.previewing = window.setInterval(() => {
      if (state === "talking") f.setTalk(voice());
      if (performance.now() < until && f.state === state) return;
      clearInterval(this.previewing);
      this.pretend = null;
      f.setTalk(0);
      if (f.state === state) f.setState(before);
    }, 50);
  }

  /** Something is happening (talking, listening, the pointer moved): draw at full rate for a while. */
  poke(ms = 3000) {
    this.activeUntil = Math.max(this.activeUntil, performance.now() + ms);
  }

  /** ADA's window is in front or not; behind other apps she barely draws. */
  setFocused(on: boolean) {
    this.focused = on;
    if (on) this.poke(1500);
  }

  resize() {
    this.renderer.setPixelRatio(this.pixelRatio());
    const w = this.host.clientWidth || window.innerWidth,
      h = this.host.clientHeight || window.innerHeight;
    const aspect = w / h;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.composer.setSize(w, h);
    const scale = this.quality === "high" ? 0.5 : 0.33;
    this.bloom.resolution.set(w * scale, h * scale);
    this.camera.left = (-WORLD_H * aspect) / 2;
    this.camera.right = (WORLD_H * aspect) / 2;
    this.camera.updateProjectionMatrix();
    this.skyU.uAspect.value = aspect;
    this.buildRibbons(aspect);
    this.applyLook();
    this.layout();
  }

  /** Put figures in order, left to right, scaled to fit. */
  layout() {
    const n = this.order.length;
    if (!n) return;
    const aspect = this.camera.right / (WORLD_H / 2);
    const worldW = WORLD_H * aspect;
    // alone, she stands a little further back: the whole head, shoulders and chest in view,
    // clear of the top bar and the talk bar, instead of a close-up that fills the screen
    const scale = (n === 1 ? (aspect < 0.8 ? 0.8 : 0.98) : Math.min(0.9, ((worldW / n) * 0.96) / 1.95)) * this.look.size;
    // a large figure blooms more, so the glow is eased off to keep her lines crisp
    // over the mountains there is more light already
    this.bloom.strength = (n === 1 ? 0.62 : 0.8) * this.look.glow * (this.look.scenery === "himalaya" ? 0.82 : 1);
    const spacing = Math.min(worldW / n, 1.6 * scale + 0.15);
    this.order.forEach((id, i) => {
      const f = this.figures.get(id);
      if (!f) return;
      f.scale.setScalar(scale);
      f.position.set((i - (n - 1) / 2) * spacing + this.shift + this.wander, n === 1 ? -0.06 : -0.18, 0);
      f.setPixelScale(((this.renderer.domElement.height / WORLD_H) * scale) / (window.devicePixelRatio > 1 ? 1 : 1));
    });
  }

  setCast(characters: { id: string; appearance: Appearance }[]) {
    const ids = characters.map((c) => c.id);
    for (const [id, f] of this.figures)
      if (!ids.includes(id)) {
        this.scene.remove(f);
        f.dispose();
        this.figures.delete(id);
      }
    for (const c of characters) {
      let f = this.figures.get(c.id);
      if (!f) {
        f = new LightFigure(c.id, c.appearance);
        f.tell = (what, value) => this.onTell(c.id, what, value);
        this.figures.set(c.id, f);
        this.scene.add(f);
      }
    }
    this.order = ids;
    if (!this.active || !ids.includes(this.active)) this.active = ids[0] ?? null;
    this.applyLook();
    this.layout();
    this.applyFocus();
  }

  rebuild(id: string, appearance: Appearance) {
    this.figures.get(id)?.build(appearance);
    if (id === this.active) this.setPaletteFrom(appearance);
  }

  get(id: string) {
    return this.figures.get(id);
  }

  setActive(id: string | null) {
    this.active = id;
    this.applyFocus();
  }

  private applyFocus() {
    const n = this.order.length;
    const activeIdx = this.order.indexOf(this.active ?? "");
    this.order.forEach((id, i) => {
      const f = this.figures.get(id)!;
      f.setFocus(n === 1 || id === this.active ? 1 : 0.5);
      // others turn to look at the speaker
      if (n > 1 && id !== this.active && activeIdx >= 0) f.look(i < activeIdx ? "right" : "left", 6);
    });
    const af = this.active ? this.figures.get(this.active) : undefined;
    if (af) this.setPaletteFrom(af.appearance);
  }

  setPaletteFrom(a: Appearance) {
    this.bgTarget.set(a.palette.background);
    this.primaryTarget.set(a.palette.primary);
    this.accentTarget.set(a.palette.accent);
  }

  /** Face tracking or any other source of "where the user is" (-1..1 screen coords). */
  setGaze(x: number, y: number) {
    this.externalGaze = { x, y, at: performance.now() };
  }

  /**
   * Someone (or a hand) the camera sees: x and y from -1 to 1 as in a mirror. Everyone on stage
   * turns to them, and with `walk` they step to the side with you. null: nobody there.
   */
  setWatch(w: { x: number; y: number; roll?: number; walk?: boolean } | null) {
    if (!w) return void (this.watching = null);
    const moved = !this.watching || Math.hypot(w.x - this.watching.x, w.y - this.watching.y) > 0.012;
    this.watching = { x: w.x, y: w.y, roll: w.roll ?? 0, walk: w.walk !== false, at: performance.now() };
    // smooth while you move, the gentle idle rate while you stand still
    if (moved) this.poke(700);
  }

  summonAll(skip = false) {
    let i = 0;
    if (!this.order.some((id) => this.figures.get(id)?.isSummoned)) this.backdrop.restart(skip);
    for (const id of this.order) {
      const f = this.figures.get(id)!;
      if (f.isSummoned) continue;
      if (skip) f.summon(true);
      else setTimeout(() => f.isSummoned || f.summon(), i++ * 650);
    }
  }

  start() {
    // the frame rate follows what's happening: full while ADA talks or listens, a gentle idle
    // rate otherwise, and only a few frames a second when her window is behind other apps
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop);
      // something else fills the window: nothing here is seen, so nothing is drawn
      if (this.covered) return;
      const fps = !this.focused ? this.perf.bgFps : t < this.activeUntil || this.busy() ? this.perf.fps : this.perf.idleFps;
      // drawn by the processor: never more than about a third of its time, however slow it is
      const rest = this.software ? this.cost / (fps >= this.perf.fps ? 0.35 : 0.1) : 0;
      if (t - this.lastFrame < Math.max(1000 / fps - 4, rest)) return;
      this.lastFrame = t;
      this.frame();
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Any figure doing something (talking, listening, thinking, weaving in)? */
  private busy() {
    for (const f of this.figures.values()) if ((f as any).state && (f as any).state !== "idle") return true;
    return false;
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  frame(dtOverride?: number) {
    // at a low frame rate the time step is bigger; the figures still move in small steps
    const total = Math.min(0.5, dtOverride ?? this.clock.getDelta());
    const steps = Math.max(1, Math.ceil(total / 0.05));
    for (let n = 0; n < steps - 1; n++) this.step(total / steps, false);
    this.step(total / steps, true);
  }

  private step(dt: number, render: boolean) {
    const time = (this.skyU.uTime.value as number) + dt;
    this.skyU.uTime.value = time;
    const k = 1 - Math.exp(-dt * 1.5);
    this.skyU.uBg.value.lerp(this.bgTarget, k);
    this.skyU.uPrimary.value.lerp(this.primaryTarget, k);
    this.skyU.uAccent.value.lerp(this.accentTarget, k);

    // glide toward the visible centre when a panel opens or closes
    const w = this.renderer.domElement.clientWidth || 1;
    const targetShift = -(this.insetPx / w) * (this.camera.right - this.camera.left) * 0.5;
    if (Math.abs(targetShift - this.shift) > 1e-4) {
      const prev = this.shift;
      this.shift += (targetShift - this.shift) * (1 - Math.exp(-dt * 6));
      for (const f of this.figures.values()) f.position.x += this.shift - prev;
    }
    const seen = this.watching && performance.now() - this.watching.at < 2500 ? this.watching : null;
    // she steps after you, as far as the room beside her allows
    const count = this.order.length;
    const room = Math.max(0, Math.min(count === 1 ? 0.42 : 0.1, this.camera.right * (count === 1 ? 0.3 : 0.06)));
    const wanderTo = seen?.walk && this.look.body !== "orb" && !this.stoodIn ? seen.x * room : 0;
    if (Math.abs(wanderTo - this.wander) > 1e-4) {
      const prev = this.wander;
      this.wander += (wanderTo - this.wander) * (1 - Math.exp(-dt * 1.8));
      for (const f of this.figures.values()) f.position.x += this.wander - prev;
    }
    const g = seen ?? (this.externalGaze && performance.now() - this.externalGaze.at < 1500 ? this.externalGaze : performance.now() - this.pointer.at < 4000 ? this.pointer : { x: 0, y: 0 });
    let i = 0;
    for (const id of this.order) {
      const f = this.figures.get(id)!;
      const fx = f.position.x / (this.camera.right || 1);
      // you stand in front of the screen, not on it: how far to turn depends on where she stands
      f.followTo(seen ? { yaw: Math.atan2(seen.x * 1.15 - f.position.x * 0.5, 1.2), pitch: Math.max(-0.3, Math.min(0.3, seen.y * 0.3)), roll: seen.roll } : null);
      f.gazeAt(Math.max(-0.5, Math.min(0.5, (g.x - fx) * 0.45)), Math.max(-0.3, Math.min(0.3, g.y * 0.3)));
      f.update(dt, time + i++ * 0.7);
    }
    const lead = this.figures.get(this.active ?? "") ?? this.figures.get(this.order[0] ?? "");
    this.backdrop.update(
      {
        dt,
        time,
        voice: lead?.voice ?? 0,
        hear: lead?.state === "listening" ? this.hearing : 0,
        think: lead?.state === "thinking" ? 1 : 0,
        gaze: g,
        at: lead ? { x: this.look.body === "orb" || this.stoodIn ? this.shift : lead.position.x, y: lead.position.y, scale: lead.scale.x } : { x: this.shift, y: 0, scale: 1 },
        crowd: this.order.length,
        pixels: this.renderer.domElement.height,
        aspect: this.skyU.uAspect.value as number,
        summoned: !!lead?.isSummoned,
      },
      this.look,
    );
    if (render) this.draw();
  }

  private draw() {
    // without a graphics card the glow passes cost more than the figure itself: drawn plain
    if (this.software) {
      const t0 = performance.now();
      this.renderer.render(this.scene, this.camera);
      // asking for one pixel waits until the picture is really done, so the time is the true cost
      const gl = this.renderer.getContext();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixel);
      this.cost += (Math.min(3000, performance.now() - t0) - this.cost) * 0.4;
    } else this.composer.render();
  }

  // drawn fresh and read straight away: keeping every frame around for this (preserveDrawingBuffer)
  // made the graphics card copy each frame and slowed the whole window
  snapshot(): string {
    this.draw();
    return this.renderer.domElement.toDataURL("image/png");
  }
}

/** The same question asked of a throwaway context, before the real one is made. */
function softwareGL(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|softpipe|basic render|software|microsoft basic/i.test(name);
  } catch {
    return false;
  }
}

/** Is WebGL running on the processor instead of a graphics card? */
function isSoftware(r: THREE.WebGLRenderer): boolean {
  try {
    const gl = r.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    return /swiftshader|llvmpipe|softpipe|basic render|software|microsoft basic/i.test(name);
  } catch {
    return false;
  }
}
