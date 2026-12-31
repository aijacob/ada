/**
 * A very small picture puppet renderer: pieces of a painted character, each on a mesh of little
 * squares that bends with the bones under it. One drawing pass, a few thousand points, so she
 * costs the computer next to nothing.
 */
import type { HandMeta } from "./fingers";

export type M = [number, number, number, number, number, number];
export const ONE: M = [1, 0, 0, 1, 0, 0];
/** p after q */
export const mul = (p: M, q: M): M => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
export const move = (x: number, y: number): M => [1, 0, 0, 1, x, y];
export const turn = (a: number, x = 0, y = 0): M => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y];
};
export const grow = (sx: number, sy: number, x = 0, y = 0): M => [sx, 0, 0, sy, x - sx * x, y - sy * y];
export const at = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** Carries the line from a to b onto the line from p to q, a little wider or narrower if asked. */
export function bone(a: [number, number], b: [number, number], p: [number, number], q: [number, number], wide = 1): M {
  const r0 = Math.atan2(b[1] - a[1], b[0] - a[0]), r1 = Math.atan2(q[1] - p[1], q[0] - p[0]);
  const k = Math.hypot(q[0] - p[0], q[1] - p[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
  const t = (r: number): M => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
  return mul(move(p[0], p[1]), mul(t(r1), mul(grow(k, wide), mul(t(-r0), move(-a[0], -a[1])))));
}

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Her painted expressions on one net: see mask.ts. */
export interface MaskMeta { names: string[]; size: [number, number]; tris: number; extra: Record<string, [number, number, number, number]>; iris: number; up: number[]; low: number[]; eyes: Record<"L" | "R", [number[], number[]]>; oval: number[]; turn: [number[], number[]] }
export interface Sheet { size: [number, number]; parts: Record<string, [number, number, number, number, number, number, number, string]>; /** her face: the net all her expressions share */ face: MaskMeta; /** her hand: joints and what they turn about */ hand: HandMeta }

/** Which bones a point listens to, and how much. */
export type Weigh = (x: number, y: number) => [number, number][];

export class Mesh {
  readonly n: number;
  /** where each point is on the painting */
  readonly rest: Float32Array;
  readonly uv: Float32Array;
  readonly index: Uint16Array;
  readonly bones: Uint8Array;
  readonly weights: Float32Array;
  /** where it is now */
  readonly now: Float32Array;
  constructor(sheet: Sheet, readonly name: string, weigh?: Weigh, readonly dynamic = false) {
    const [sx, sy, w, h, ox, oy, k, bits] = sheet.parts[name];
    const cols = Math.ceil(w / k), rows = Math.ceil(h / k);
    const on = BigInt("0x" + bits).toString(2).slice(1);
    const id = new Map<number, number>();
    const rest: number[] = [], uv: number[] = [], idx: number[] = [];
    const point = (i: number, j: number) => {
      const key = j * (cols + 1) + i;
      let v = id.get(key);
      if (v === undefined) {
        id.set(key, (v = rest.length / 2));
        const x = Math.min(w, i * k), y = Math.min(h, j * k);
        rest.push(ox + x, oy + y);
        uv.push((sx + x) / sheet.size[0], (sy + y) / sheet.size[1]);
      }
      return v;
    };
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        if (on[j * cols + i] !== "1") continue;
        const a = point(i, j), b = point(i + 1, j), c = point(i, j + 1), d = point(i + 1, j + 1);
        idx.push(a, b, c, b, d, c);
      }
    this.n = rest.length / 2;
    this.rest = new Float32Array(rest);
    this.uv = new Float32Array(uv);
    this.index = new Uint16Array(idx);
    this.now = new Float32Array(rest);
    this.bones = new Uint8Array(this.n * 3);
    this.weights = new Float32Array(this.n * 3);
    this.weigh(weigh ?? (() => [[0, 1]]));
  }
  weigh(f: Weigh) {
    for (let i = 0; i < this.n; i++) {
      const w = f(this.rest[i * 2], this.rest[i * 2 + 1]).filter((x) => x[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 3);
      const sum = w.reduce((n, x) => n + x[1], 0) || 1;
      for (let j = 0; j < 3; j++) (this.bones[i * 3 + j] = w[j]?.[0] ?? 0), (this.weights[i * 3 + j] = (w[j]?.[1] ?? 0) / sum);
    }
  }
  /** Bend it: first the soft movement of its own (hair, breath), then the bones. */
  pose(bones: M[], soft?: (x: number, y: number, out: [number, number]) => void) {
    const { rest, now, n } = this;
    for (let i = 0; i < n; i++) {
      let x = rest[i * 2], y = rest[i * 2 + 1];
      if (soft) {
        tmp[0] = x; tmp[1] = y;
        soft(x, y, tmp);
        x = tmp[0]; y = tmp[1];
      }
      let X = 0, Y = 0;
      for (let j = 0; j < 3; j++) {
        const w = this.weights[i * 3 + j];
        if (!w) continue;
        const m = bones[this.bones[i * 3 + j]];
        X += w * (m[0] * x + m[2] * y + m[4]);
        Y += w * (m[1] * x + m[3] * y + m[5]);
      }
      now[i * 2] = X; now[i * 2 + 1] = Y;
    }
    return this;
  }
}
const tmp: [number, number] = [0, 0];

const VERT = `#version 300 es
in vec2 p; in vec2 t; in vec4 c; uniform vec2 size; out vec2 uv; out vec4 tint;
void main(){ uv=t; tint=c; gl_Position=vec4(p.x/size.x*2.-1., 1.-p.y/size.y*2., 0., 1.); }`;
const FRAG = `#version 300 es
precision mediump float; in vec2 uv; in vec4 tint; uniform sampler2D tex; uniform float bias; out vec4 o;
void main(){ vec4 k=texture(tex,uv,bias); o=vec4(k.rgb*tint.rgb,k.a)*tint.a; }`;

// soft copies of the whole picture: a blur in two passes, then laid down in one colour
const FLAT = `#version 300 es
in vec4 q; uniform vec2 size; out vec2 uv; out float up;
void main(){ uv=q.zw; up=q.w; gl_Position=vec4(q.x/size.x*2.-1., 1.-q.y/size.y*2., 0., 1.); }`;
const BLUR = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D tex; uniform vec2 way; out vec4 o;
void main(){ float a=texture(tex,uv).a*.2; a+=(texture(tex,uv+way).a+texture(tex,uv-way).a)*.17; a+=(texture(tex,uv+way*2.).a+texture(tex,uv-way*2.).a)*.12; a+=(texture(tex,uv+way*3.).a+texture(tex,uv-way*3.).a)*.07; a+=(texture(tex,uv+way*4.).a+texture(tex,uv-way*4.).a)*.04; o=vec4(a); }`;
const TINT = `#version 300 es
precision mediump float; in vec2 uv; in float up; uniform sampler2D tex; uniform vec4 tint; uniform vec2 fade; out vec4 o;
void main(){ float a=texture(tex,uv).a*tint.a; a*=mix(1., smoothstep(fade.x, fade.y, up), fade.y>fade.x?1.:0.); o=vec4(tint.rgb*a,a); }`;

/** A soft copy of the figures: where it lies (four corners), its colour, and where up her body it fades out. */
export interface Soft { corners: [number, number][]; tint: [number, number, number, number]; fade?: [number, number] }

/** Points with a colour each; `count` says how much of the index is in use. */
export interface Shaded { n: number; now: Float32Array; uv: Float32Array; col: Float32Array; index: Uint16Array; count: number }

const STRIDE = 8, MOST = 16000;
export class Painter {
  readonly gl: WebGL2RenderingContext;
  private data = new Float32Array(MOST * STRIDE);
  private idx = new Uint16Array(66000);
  private nv = 0;
  private ni = 0;
  private cuts: { from: number; tex: number }[] = [];
  private tex: WebGLTexture[] = [];
  private u: { size: WebGLUniformLocation; bias: WebGLUniformLocation };
  private main!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private flat!: { vao: WebGLVertexArrayObject; buf: WebGLBuffer; blur: WebGLProgram; tint: WebGLProgram; at: Record<string, WebGLUniformLocation | null> };
  private soft: { w: number; h: number; t: WebGLTexture[]; f: WebGLFramebuffer[] } | null = null;
  private vbo!: WebGLBuffer;
  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: "low-power", depth: false, stencil: false });
    if (!gl) throw new Error("this window can't draw her (no WebGL)");
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const link = (v: string, f: string) => {
      const p = gl.createProgram()!;
      gl.attachShader(p, sh(gl.VERTEX_SHADER, v));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "she can't be drawn here");
      return p;
    };
    const p = (this.main = link(VERT, FRAG));
    // the soft copies have their own four corners
    const fv = gl.createVertexArray()!, fb = gl.createBuffer()!, blur = link(FLAT, BLUR), tint = link(FLAT, TINT);
    gl.bindVertexArray(fv);
    gl.bindBuffer(gl.ARRAY_BUFFER, fb);
    for (const x of [blur, tint]) {
      const l = gl.getAttribLocation(x, "q");
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 0, 0);
    }
    this.flat = { vao: fv, buf: fb, blur, tint, at: { bs: gl.getUniformLocation(blur, "size"), way: gl.getUniformLocation(blur, "way"), ts: gl.getUniformLocation(tint, "size"), tint: gl.getUniformLocation(tint, "tint"), fade: gl.getUniformLocation(tint, "fade") } };
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.useProgram(p);
    this.u = { size: gl.getUniformLocation(p, "size")!, bias: gl.getUniformLocation(p, "bias")! };
    gl.bindBuffer(gl.ARRAY_BUFFER, (this.vbo = gl.createBuffer()!));
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    ([["p", 2, 0], ["t", 2, 2], ["c", 4, 4]] as [string, number, number][]).forEach(([n, size, off]) => {
      const l = gl.getAttribLocation(p, n);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, off * 4);
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }
  texture(slot: number, src: TexImageSource, mips: boolean) {
    const gl = this.gl;
    const made = !!this.tex[slot];
    this.tex[slot] ??= gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[slot]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    if (made) return;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  begin() {
    this.nv = this.ni = this.floorTo = 0;
    this.cuts = [];
  }
  /** Lay a piece down: `to` carries it from the painting to the window. */
  add(m: { n: number; now: Float32Array; uv: Float32Array; index: Uint16Array }, to: M, light = 1, alpha = 1, tex = 0) {
    if (this.nv + m.n > MOST || this.ni + m.index.length > this.idx.length) return;
    if (this.cuts.at(-1)?.tex !== tex) this.cuts.push({ from: this.ni, tex });
    const d = this.data;
    let o = this.nv * STRIDE;
    for (let i = 0; i < m.n; i++) {
      const x = m.now[i * 2], y = m.now[i * 2 + 1];
      d[o] = to[0] * x + to[2] * y + to[4];
      d[o + 1] = to[1] * x + to[3] * y + to[5];
      d[o + 2] = m.uv[i * 2];
      d[o + 3] = m.uv[i * 2 + 1];
      d[o + 4] = light; d[o + 5] = light; d[o + 6] = light * (light < 1 ? 1.03 : 1); d[o + 7] = alpha;
      o += STRIDE;
    }
    for (let i = 0; i < m.index.length; i++) this.idx[this.ni + i] = m.index[i] + this.nv;
    this.nv += m.n;
    this.ni += m.index.length;
  }
  /** The same for a piece whose every point has its own colour and its own say in how much of it shows. */
  shaded(m: Shaded, to: M, tex: number) {
    if (this.nv + m.n > MOST || this.ni + m.count > this.idx.length || !m.count) return;
    if (this.cuts.at(-1)?.tex !== tex) this.cuts.push({ from: this.ni, tex });
    const d = this.data;
    let o = this.nv * STRIDE;
    for (let i = 0; i < m.n; i++) {
      const x = m.now[i * 2], y = m.now[i * 2 + 1];
      d[o] = to[0] * x + to[2] * y + to[4];
      d[o + 1] = to[1] * x + to[3] * y + to[5];
      d[o + 2] = m.uv[i * 2];
      d[o + 3] = m.uv[i * 2 + 1];
      d[o + 4] = m.col[i * 4]; d[o + 5] = m.col[i * 4 + 1]; d[o + 6] = m.col[i * 4 + 2]; d[o + 7] = m.col[i * 4 + 3];
      o += STRIDE;
    }
    for (let i = 0; i < m.count; i++) this.idx[this.ni + i] = m.index[i] + this.nv;
    this.nv += m.n;
    this.ni += m.count;
  }
  /** what has been laid down so far belongs under everything, soft copies too (the spots under her feet) */
  under() {
    this.floorTo = this.ni;
  }
  private floorTo = 0;

  /** Quarter-size copies are plenty for something blurred, and cost almost nothing. */
  private copies() {
    const gl = this.gl, w = Math.max(2, Math.ceil(this.canvas.width / 4)), h = Math.max(2, Math.ceil(this.canvas.height / 4));
    if (this.soft && this.soft.w === w && this.soft.h === h) return this.soft;
    this.soft?.t.forEach((t) => gl.deleteTexture(t));
    this.soft?.f.forEach((f) => gl.deleteFramebuffer(f));
    const t = [0, 1].map(() => gl.createTexture()!), f = [0, 1].map(() => gl.createFramebuffer()!);
    t.forEach((x, i) => {
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f[i]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0);
    });
    return (this.soft = { w, h, t, f });
  }
  private quad(c: [number, number][]) {
    const gl = this.gl;
    gl.bindVertexArray(this.flat.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flat.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...c[0], 0, 1, ...c[1], 1, 1, ...c[2], 0, 0, ...c[3], 1, 0]), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  end(soft: Soft[] = []) {
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    gl.clearColor(0, 0, 0, 0);
    gl.bindVertexArray(this.vao);
    gl.useProgram(this.main);
    gl.uniform2f(this.u.size, W, H);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (this.ni) {
      gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.nv * STRIDE), gl.STREAM_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.idx.subarray(0, this.ni), gl.STREAM_DRAW);
    }
    const s = soft.length && this.ni > this.floorTo ? this.copies() : null;
    if (s) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.f[0]);
      gl.viewport(0, 0, s.w, s.h);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.pieces(this.floorTo, this.ni);
      gl.disable(gl.BLEND);
      gl.useProgram(this.flat.blur);
      gl.uniform2f(this.flat.at.bs, s.w, s.h);
      const all: [number, number][] = [[0, 0], [s.w, 0], [0, s.h], [s.w, s.h]];
      for (const [i, x, y] of [[0, 1.25 / s.w, 0], [1, 0, 1.25 / s.h]]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, s.f[1 - i]);
        gl.bindTexture(gl.TEXTURE_2D, s.t[i]);
        gl.uniform2f(this.flat.at.way, x, y);
        this.quad(all);
      }
      gl.enable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, W, H);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (s) {
      gl.useProgram(this.flat.tint);
      gl.uniform2f(this.flat.at.ts, W, H);
      gl.bindTexture(gl.TEXTURE_2D, s.t[0]);
      for (const x of soft) {
        gl.uniform4f(this.flat.at.tint, ...x.tint);
        gl.uniform2f(this.flat.at.fade, ...(x.fade ?? [0, 0]));
        this.quad(x.corners);
      }
      gl.bindVertexArray(this.vao);
      gl.useProgram(this.main);
    }
    this.pieces(0, this.ni);
  }
  private pieces(from: number, to: number) {
    const gl = this.gl;
    this.cuts.forEach((c, i) => {
      gl.bindTexture(gl.TEXTURE_2D, this.tex[c.tex]);
      gl.uniform1f(this.u.bias, c.tex ? -0.5 : -0.7);
      const a = Math.max(from, c.from), b = Math.min(to, this.cuts[i + 1]?.from ?? this.ni);
      if (b > a) gl.drawElements(gl.TRIANGLES, b - a, gl.UNSIGNED_SHORT, a * 2);
    });
  }
  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** A flat rectangle of a texture, bent like the piece it lies on. */
export function patch(x: number, y: number, w: number, h: number, u: [number, number, number, number], cols = 6, rows = 6) {
  const n = (cols + 1) * (rows + 1), rest = new Float32Array(n * 2), uv = new Float32Array(n * 2), idx: number[] = [];
  for (let j = 0, i = 0; j <= rows; j++)
    for (let c = 0; c <= cols; c++, i++) {
      rest[i * 2] = x + (w * c) / cols; rest[i * 2 + 1] = y + (h * j) / rows;
      uv[i * 2] = u[0] + ((u[2] - u[0]) * c) / cols; uv[i * 2 + 1] = u[1] + ((u[3] - u[1]) * j) / rows;
      if (c < cols && j < rows) idx.push(i, i + 1, i + cols + 1, i + 1, i + cols + 2, i + cols + 1);
    }
  return { n, rest, uv, now: new Float32Array(rest), index: new Uint16Array(idx) };
}

/** Something that follows its target the way a light thing on a spring does. */
export class Spring {
  v = 0;
  constructor(public x = 0, public stiff = 90, public damp = 14) {}
  to(target: number, dt: number) {
    for (let left = dt; left > 0; left -= 0.012) {
      const h = Math.min(0.012, left);
      this.v += ((target - this.x) * this.stiff - this.v * this.damp) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  set(x: number) {
    this.x = x;
    this.v = 0;
  }
}
