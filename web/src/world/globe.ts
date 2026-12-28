import * as THREE from "three";

/**
 * The Earth as a globe of light: land as points, coasts as fine lines, day and night where they are now, and what is
 * happening on it. Drawn only while it is open. The land is Natural Earth (public domain), by way of Marsad.
 */
export interface Mark { id: string; lat: number; lon: number; severity: number; kind: string }
const R = 1;
const place = (lat: number, lon: number, r = R) => {
  const a = (lat * Math.PI) / 180, b = (lon * Math.PI) / 180;
  return new THREE.Vector3(r * Math.cos(a) * Math.sin(b), r * Math.sin(a), r * Math.cos(a) * Math.cos(b));
};
export const KIND_COLOR: Record<string, string> = { earthquake: "#ffb347", tsunami: "#4dd8ff", storm: "#a5b8ff", wildfire: "#ff6a3d", volcano: "#ff4d6d", flood: "#5aa9ff", drought: "#d8b26a", landslide: "#c49a6c", ice: "#cfefff", other: "#c9b8ff", disaster: "#ff6a3d", conflict: "#ff4d6d", protest: "#ffb347", crime: "#d07cff", health: "#5ef0b0", politics: "#8fb4ff", economy: "#f4e27a" };

let land: Promise<{ dots: Float32Array; lines: Float32Array }> | null = null;
/** Land as evenly spaced points: a spiral over the sphere, kept where the map says land. */
function loadLand() {
  land ??= (async () => {
    const geo = await (await fetch("/geo/land.json")).json();
    const W = 1440, H = 720;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    const lines: number[] = [];
    for (const f of geo.features) {
      const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
      g.beginPath();
      for (const rings of polys)
        for (const ring of rings) {
          ring.forEach(([lon, lat]: [number, number], i: number) => {
            const x = ((lon + 180) / 360) * W, y = ((90 - lat) / 180) * H;
            if (i) g.lineTo(x, y);
            else g.moveTo(x, y);
            const n = ring[i + 1];
            // the seam at 180 degrees and the edge along the south pole are not coasts
            if (n && Math.abs(n[0] - lon) < 90 && !(Math.abs(lon) > 179.9 && Math.abs(n[0]) > 179.9) && !(lat < -89.5 && n[1] < -89.5)) {
              const a = place(lat, lon, R * 1.001), b = place(n[1], n[0], R * 1.001);
              lines.push(a.x, a.y, a.z, b.x, b.y, b.z);
            }
          });
          g.closePath();
        }
      g.fill("evenodd");
    }
    const px = g.getImageData(0, 0, W, H).data;
    const N = 52_000, gold = Math.PI * (3 - Math.sqrt(5));
    const dots: number[] = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N, lat = (Math.asin(y) * 180) / Math.PI, lon = (((i * gold) % (2 * Math.PI)) * 180) / Math.PI - 180;
      if (px[(Math.min(H - 1, Math.floor(((90 - lat) / 180) * H)) * W + Math.min(W - 1, Math.floor(((lon + 180) / 360) * W))) * 4 + 3] > 127) {
        const p = place(lat, lon);
        dots.push(p.x, p.y, p.z);
      }
    }
    return { dots: new Float32Array(dots), lines: new Float32Array(lines) };
  })();
  land.catch(() => (land = null));
  return land;
}

const DOTS_V = `uniform float size; uniform vec3 sun; uniform vec3 eye; varying float vDay; varying float vFace;
void main(){ vec3 n = normalize(position); vec4 w = modelMatrix * vec4(position,1.); vDay = smoothstep(-.12,.25,dot(n,sun)); vFace = dot(normalize(mat3(modelMatrix)*n), normalize(eye - w.xyz)); vec4 m = viewMatrix * w; gl_Position = projectionMatrix * m; gl_PointSize = size * (vFace > 0. ? 1. : .7) / -m.z; }`;
const DOTS_F = `uniform vec3 night; uniform vec3 day; varying float vDay; varying float vFace;
void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; float a = vFace > 0. ? mix(.5, 1., smoothstep(0.,.45,vFace)) : .07; gl_FragColor = vec4(mix(night, day, vDay), a * smoothstep(.5,.2,d)); }`;
const MARK_V = `attribute vec3 color; attribute float power; attribute float phase; uniform float t; uniform float size; uniform vec3 eye; varying vec3 vC; varying float vA; varying float vP;
void main(){ vec4 w = modelMatrix * vec4(position,1.); float f = dot(normalize(w.xyz), normalize(eye - w.xyz)); vC = color; vP = fract(t * .45 + phase); vA = smoothstep(-.02,.12,f); vec4 m = viewMatrix * w; gl_Position = projectionMatrix * m; gl_PointSize = size * power / -m.z; }`;
const MARK_F = `varying vec3 vC; varying float vA; varying float vP;
void main(){ float d = length(gl_PointCoord - .5) * 2.; float core = smoothstep(.26,.14,d); float ring = smoothstep(.09,0.,abs(d - (.25 + .7 * vP))) * (1. - vP); float glow = smoothstep(.7,0.,d) * .28; float a = (core + ring * .9 + glow) * vA; if (a < .01) discard; gl_FragColor = vec4(mix(vC, vec3(1.), core * .55), a); }`;

export class Globe {
  readonly el = document.createElement("canvas");
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
  private spin = new THREE.Group();
  private dots?: THREE.Points;
  private marks?: THREE.Points;
  private orbit?: THREE.Line;
  private ship?: THREE.Points;
  private raf = 0;
  private last = 0;
  private lat = 18;
  private lon = 55;
  private dist = 4.4;
  private to: { lat: number; lon: number; dist: number } | null = null;
  private idle = 0;
  private list: Mark[] = [];
  private path: { t: number; lat: number; lon: number }[] = [];
  private sun = new THREE.Vector3(0, 0, 1);
  private u = { size: { value: 9 }, sun: { value: this.sun }, eye: { value: new THREE.Vector3() }, night: { value: new THREE.Color("#4a2f86") }, day: { value: new THREE.Color("#c9a9ff") } };
  private m = { t: { value: 0 }, size: { value: 120 }, eye: this.u.eye };
  onPick: (id: string | null) => void = () => {};
  /** where the station is on screen, for its label */
  onFrame: () => void = () => {};

  constructor(accent = "#9b5cff") {
    this.r = new THREE.WebGLRenderer({ canvas: this.el, alpha: true, antialias: true, powerPreference: "low-power" });
    this.r.setPixelRatio(Math.min(1.75, devicePixelRatio));
    const a = new THREE.Color(accent);
    this.u.night.value = a.clone().lerp(new THREE.Color("#ffffff"), 0.12);
    this.u.day.value = a.clone().lerp(new THREE.Color("#ffffff"), 0.6);
    this.scene.add(this.spin);
    // the ball itself: hides the far side softly, and glows at the rim
    this.spin.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.985, 64, 48), new THREE.MeshBasicMaterial({ color: "#0b0519", transparent: true, opacity: 0.93, depthWrite: true })));
    const rim = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.16, 64, 48),
      new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: a } }, vertexShader: "varying vec3 n; varying vec3 v; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }", fragmentShader: "uniform vec3 c; varying vec3 n; varying vec3 v; void main(){ float f = pow(max(0., dot(-n, v)), 3.2); gl_FragColor = vec4(c, f * 1.5); }" }),
    );
    this.scene.add(rim);
    this.lines(this.graticule(), a.clone().multiplyScalar(0.8), 0.13);
    void loadLand().then(({ dots, lines }) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(dots, 3));
      this.dots = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: DOTS_V, fragmentShader: DOTS_F }));
      this.spin.add(this.dots);
      this.lines(lines, a.clone().lerp(new THREE.Color("#ffffff"), 0.35), 0.5);
    }, () => {});
    this.pointer();
  }

  private lines(pos: Float32Array, color: THREE.Color, opacity: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.spin.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })));
  }
  private graticule(): Float32Array {
    const p: number[] = [];
    const seg = (a: THREE.Vector3, b: THREE.Vector3) => p.push(a.x, a.y, a.z, b.x, b.y, b.z);
    for (let lon = -180; lon < 180; lon += 30) for (let lat = -80; lat < 80; lat += 4) seg(place(lat, lon), place(lat + 4, lon));
    for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon < 180; lon += 4) seg(place(lat, lon), place(lat, lon + 4));
    return new Float32Array(p);
  }

  /** What is happening, as pulsing lights: bigger is more serious. */
  events(list: Mark[]) {
    this.list = list.slice(0, 900);
    if (this.marks) this.spin.remove(this.marks), this.marks.geometry.dispose();
    const g = new THREE.BufferGeometry();
    const pos: number[] = [], col: number[] = [], pow: number[] = [], ph: number[] = [];
    for (const e of this.list) {
      const v = place(e.lat, e.lon, R * 1.006), c = new THREE.Color(KIND_COLOR[e.kind] ?? KIND_COLOR.other);
      pos.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
      pow.push([0.34, 0.6, 1, 1.5][e.severity] ?? 0.4);
      ph.push(((e.lat * 7 + e.lon * 13) % 10) / 10);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("power", new THREE.Float32BufferAttribute(pow, 1));
    g.setAttribute("phase", new THREE.Float32BufferAttribute(ph, 1));
    this.marks = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.m, vertexShader: MARK_V, fragmentShader: MARK_F }));
    this.spin.add(this.marks);
  }

  /** The space station and the path it flies. */
  station(path: { t: number; lat: number; lon: number }[]) {
    this.path = path;
    for (const o of [this.orbit, this.ship]) if (o) this.spin.remove(o as THREE.Object3D), (o as THREE.Points).geometry.dispose();
    this.orbit = this.ship = undefined;
    if (!path.length) return;
    this.orbit = new THREE.Line(new THREE.BufferGeometry().setFromPoints(path.map((p) => place(p.lat, p.lon, R * 1.066))), new THREE.LineBasicMaterial({ color: "#7df0ff", transparent: true, opacity: 0.55, depthWrite: false }));
    this.ship = new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]), new THREE.PointsMaterial({ color: "#eaffff", size: 13, sizeAttenuation: false, transparent: true, map: spark(), depthWrite: false, blending: THREE.AdditiveBlending }));
    this.spin.add(this.orbit, this.ship);
  }
  /** Where the station is right now, between the spots we were given. */
  shipAt(now = Date.now()): { lat: number; lon: number } | null {
    const i = this.path.findIndex((p) => p.t > now);
    if (i < 1) return null;
    const [a, b] = [this.path[i - 1], this.path[i]];
    const f = (now - a.t) / (b.t - a.t);
    const v = place(a.lat, a.lon).lerp(place(b.lat, b.lon), f).normalize();
    return { lat: (Math.asin(v.y) * 180) / Math.PI, lon: (Math.atan2(v.x, v.z) * 180) / Math.PI };
  }

  fly(lat: number, lon: number, wide = false) {
    this.to = { lat, lon, dist: wide ? 3.7 : 2.7 };
    this.idle = 0;
  }
  home() {
    this.to = { lat: 18, lon: this.lon, dist: 4.5 };
  }

  /** A point on the ground, on screen; null when it is round the back. */
  screen(lat: number, lon: number): { x: number; y: number } | null {
    const v = this.spin.localToWorld(place(lat, lon, R * 1.01));
    if (v.clone().normalize().dot(this.cam.position.clone().sub(v).normalize()) < 0.05) return null;
    v.project(this.cam);
    const b = this.el.getBoundingClientRect();
    return { x: ((v.x + 1) / 2) * b.width, y: ((1 - v.y) / 2) * b.height };
  }

  private pointer() {
    let down: { x: number; y: number; lat: number; lon: number; moved: boolean } | null = null;
    this.el.addEventListener("pointerdown", (e) => {
      down = { x: e.clientX, y: e.clientY, lat: this.lat, lon: this.lon, moved: false };
      this.to = null;
      this.idle = 0;
      this.el.setPointerCapture(e.pointerId);
    });
    this.el.addEventListener("pointermove", (e) => {
      if (!down) return;
      const k = 0.09 * (this.dist - 0.9);
      const [dx, dy] = [e.clientX - down.x, e.clientY - down.y];
      if (Math.hypot(dx, dy) > 4) down.moved = true;
      this.lon = down.lon - dx * k;
      this.lat = Math.max(-85, Math.min(85, down.lat + dy * k));
      this.idle = 0;
    });
    this.el.addEventListener("pointerup", (e) => {
      if (down && !down.moved) {
        const b = this.el.getBoundingClientRect();
        let best: { id: string; d: number } | null = null;
        for (const m of this.list) {
          const s = this.screen(m.lat, m.lon);
          const d = s ? Math.hypot(s.x - (e.clientX - b.left), s.y - (e.clientY - b.top)) : 99;
          if (d < 22 && (!best || d < best.d)) best = { id: m.id, d };
        }
        this.onPick(best?.id ?? null);
      }
      down = null;
    });
    this.el.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.to = null;
      this.idle = 0;
      this.dist = Math.max(1.6, Math.min(5.5, this.dist * Math.exp(e.deltaY * 0.0011)));
    }, { passive: false });
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.el.parentElement ?? this.el;
    if (!w || !h) return;
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.u.size.value = (h / 720) * 13 * this.r.getPixelRatio();
    this.m.size.value = (h / 720) * 170 * this.r.getPixelRatio();
  }

  start() {
    cancelAnimationFrame(this.raf);
    this.resize();
    this.last = performance.now();
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = (now: number) => {
      this.raf = requestAnimationFrame(step);
      // 30 pictures a second is plenty for a turning globe
      if (now - this.last < 30) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (this.to) {
        const k = still ? 1 : 1 - Math.exp(-dt * 2.6);
        const d = ((this.to.lon - this.lon + 540) % 360) - 180;
        this.lon += d * k;
        this.lat += (this.to.lat - this.lat) * k;
        this.dist += (this.to.dist - this.dist) * k;
        if (Math.abs(d) < 0.05 && Math.abs(this.to.dist - this.dist) < 0.005) (this.to = null), (this.idle = -12);
      } else if (!still && (this.idle += dt) > 4) this.lon += dt * 2.2;
      const a = (this.lat * Math.PI) / 180;
      this.cam.position.set(0, Math.sin(a) * this.dist, Math.cos(a) * this.dist);
      this.cam.lookAt(0, 0, 0);
      this.spin.rotation.y = (-this.lon * Math.PI) / 180;
      this.u.eye.value.copy(this.cam.position);
      this.m.t.value = now / 1000;
      this.sunNow();
      const s = this.ship && this.shipAt();
      if (s) (this.ship!.geometry.attributes.position as THREE.BufferAttribute).setXYZ(0, ...(place(s.lat, s.lon, R * 1.066).toArray() as [number, number, number])), (this.ship!.geometry.attributes.position.needsUpdate = true);
      this.r.render(this.scene, this.cam);
      this.onFrame();
    };
    this.raf = requestAnimationFrame(step);
  }
  stop() {
    cancelAnimationFrame(this.raf);
  }
  dispose() {
    this.stop();
    this.scene.traverse((o: any) => (o.geometry?.dispose?.(), o.material?.dispose?.()));
    this.r.dispose();
    this.r.forceContextLoss();
  }
  /** Straight under the sun, right now. */
  private sunNow() {
    const n = Date.now() / 86_400_000 + 2440587.5 - 2451545;
    const g = ((357.528 + 0.9856003 * n) * Math.PI) / 180;
    const l = ((280.46 + 0.9856474 * n + 1.915 * Math.sin(g)) * Math.PI) / 180;
    const dec = (Math.asin(Math.sin((23.439 * Math.PI) / 180) * Math.sin(l)) * 180) / Math.PI;
    const d = new Date();
    const eq = ((280.46 + 0.9856474 * n - (Math.atan2(Math.cos((23.439 * Math.PI) / 180) * Math.sin(l), Math.cos(l)) * 180) / Math.PI + 540) % 360) - 180;
    this.sun.copy(place(dec, -15 * (d.getUTCHours() + d.getUTCMinutes() / 60 - 12) - eq));
  }
}

let sparkTex: THREE.Texture | null = null;
function spark() {
  if (sparkTex) return sparkTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.25, "rgba(200,250,255,.9)");
  r.addColorStop(1, "rgba(120,230,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return (sparkTex = new THREE.CanvasTexture(c));
}
