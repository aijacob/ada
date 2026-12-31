/**
 * Her as a body in space: a model with a skeleton, drawn from wherever she is looked at. She turns for real,
 * an arm that comes toward you comes toward you, and a knee that bends goes forward.
 *
 * What she does is still decided where it always was. This only takes where her joints should be (in her own
 * frame: x to her left, y up, z the way she faces) and puts her bones there: the pelvis where it is told, each
 * foot on its mark with the knee finding its place, every other bone turned the shortest way to its direction.
 */
import { Bone, type Camera, DirectionalLight, HemisphereLight, Matrix4, Mesh, MeshStandardMaterial, Object3D, OrthographicCamera, Quaternion, Scene, SkinnedMesh, SRGBColorSpace, Vector3, WebGLRenderer, BufferAttribute, TextureLoader, Vector4, type IUniform, type Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Look } from "./face";
import { FaceRig } from "./facerig";

export type V3 = [number, number, number];
/** an arm: where upper arm, forearm and hand point, as her chest sees it; and how far each finger is curled */
export interface Arm3 { u: V3; f: V3; h: V3; /** which way the palm faces */ palm?: V3 }
/** a leg: where the ankle is (in painting pixels from where it stands at rest), which way the knee goes, and the foot */
export interface Leg3 { at: V3; hint: V3; pitch: number; turn: number }
export interface Joints3 {
  /** the pelvis, in painting pixels from where it is when she stands: to her left, up, forward */
  pelvis: V3;
  /** each in degrees: bowing forward, leaning to her left, turning to her left */
  pelvisRot: V3;
  chestRot: V3;
  /** the head, on top of what the chest does */
  headRot: V3;
  /** her right arm, then her left */
  arms: [Arm3, Arm3];
  legs: [Leg3, Leg3];
  shrug: number;
  /** each hand's fingers: for each from the thumb, first joint, the others, lean (degrees) */
  fingers: [ArrayLike<number>, ArrayLike<number>];
  /** the whole of her squashed or stretched */
  squash: number;
}

const FORWARD = new Vector3(0, 0, 1), BACKWARD = new Vector3(0, 0, -1);
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), RAD = Math.PI / 180;
/** bowing forward, leaning to her left, turning to her left */
const turned = (r: V3, k = 1, out = new Quaternion()) => {
  const a = new Quaternion().setFromAxisAngle(Y, r[2] * RAD * k), b = new Quaternion().setFromAxisAngle(X, r[0] * RAD * k), c = new Quaternion().setFromAxisAngle(Z, -r[1] * RAD * k);
  return out.copy(a).multiply(b).multiply(c);
};
export const mix3 = (a: V3, b: V3, w: number): V3 => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
const unit = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** Part of the way from one way of standing to another. */
export function blend3(a: Joints3, b: Joints3, w: number): Joints3 {
  if (w <= 0) return a;
  if (w >= 1) return b;
  const arm = (p: Arm3, q: Arm3): Arm3 => ({ u: unit(mix3(p.u, q.u, w)), f: unit(mix3(p.f, q.f, w)), h: unit(mix3(p.h, q.h, w)), palm: p.palm && q.palm ? unit(mix3(p.palm, q.palm, w)) : (q.palm ?? p.palm) });
  const leg = (p: Leg3, q: Leg3): Leg3 => ({ at: mix3(p.at, q.at, w), hint: mix3(p.hint, q.hint, w), pitch: p.pitch + (q.pitch - p.pitch) * w, turn: p.turn + (q.turn - p.turn) * w });
  const curl = (p: ArrayLike<number>, q: ArrayLike<number>) => Array.from(p, (x, i) => x + ((q[i] ?? x) - x) * w);
  return {
    pelvis: mix3(a.pelvis, b.pelvis, w), pelvisRot: mix3(a.pelvisRot, b.pelvisRot, w), chestRot: mix3(a.chestRot, b.chestRot, w), headRot: mix3(a.headRot, b.headRot, w),
    arms: [arm(a.arms[0], b.arms[0]), arm(a.arms[1], b.arms[1])], legs: [leg(a.legs[0], b.legs[0]), leg(a.legs[1], b.legs[1])],
    shrug: a.shrug + (b.shrug - a.shrug) * w, fingers: [curl(a.fingers[0], b.fingers[0]), curl(a.fingers[1], b.fingers[1])], squash: a.squash + (b.squash - a.squash) * w,
  };
}

/**
 * Whether this computer draws in space with its graphics chip. Where it would have to do so by arithmetic alone
 * (no chip, or a driver that is switched off) a body in space costs more than it should: there she stays painted.
 */
export function drawsInSpace(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_debug_renderer_info"), name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render|softpipe/i.test(name);
  } catch {
    return false;
  }
}

/** one place to draw for everybody: a model is drawn, and the picture handed on */
let shared: { r: WebGLRenderer; canvas: HTMLCanvasElement } | null = null;
const renderer = () => {
  if (shared) return shared;
  const canvas = document.createElement("canvas"), r = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "low-power" });
  r.outputColorSpace = SRGBColorSpace;
  r.setClearColor(0, 0);
  return (shared = { r, canvas });
};

const NAMES = ["Hips", "Spine02", "Spine01", "Spine", "neck", "Head", "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand", "RightShoulder", "RightArm", "RightForeArm", "RightHand", "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase"] as const;
type Name = (typeof NAMES)[number];
/** the bone each one points along */
const NEXT: Partial<Record<Name, string>> = { LeftArm: "LeftForeArm", LeftForeArm: "LeftHand", LeftHand: "LeftHand_End", RightArm: "RightForeArm", RightForeArm: "RightHand", RightHand: "RightHand_End", LeftUpLeg: "LeftLeg", LeftLeg: "LeftFoot", RightUpLeg: "RightLeg", RightLeg: "RightFoot" };

interface Part { bone: Bone; parent: Name | null; restQ: Quaternion; restP: Vector3; restWQ: Quaternion; restWP: Vector3; axis: Vector3; /** which way its joint bends, as she stands at rest */ restBend: Vector3; q: Quaternion; p: Vector3 }

/**
 * How far each joint goes (degrees). A limb is asked to be somewhere; it goes there only as far as a body could.
 * Nothing here moves a joint from its place: bones turn about their own joints and never slide, so no limb can come off.
 */
export const LIMITS = {
  /** an elbow is a hinge: from nearly straight to folded, never the other way */
  elbow: [2, 148],
  /** a knee the same */
  knee: [0, 150],
  /** a forearm rolls so far each way (palm up to palm down), and a wrist takes what is left as far as a wrist bends */
  roll: 80, wrist: 62,
  /** an upper arm reaches behind her only so far */
  armBack: 42,
  /** an upper arm turns round itself so far from where it rests, a thigh so far */
  armTwist: 105, thighTwist: 72,
  /** a foot tips up and down, and turns out and in */
  footUp: 32, footDown: 50, footTurn: 48,
  /** her head, from her chest: nod, tilt, turn */
  nod: 38, tilt: 28, turn: 78,
  /** her chest, from her hips: bend, lean, twist */
  bend: 42, lean: 26, twist: 40,
} as const;

interface Dyes { [k: string]: IUniform; dyeTop: IUniform<Vector4>; dyeLegs: IUniform<Vector3>; dyeAir: IUniform<Vector3>; dyeHem: IUniform<number> }
/**
 * Skin lets light in: where the lamp leaves it the shade is warm and never black, and it glows a little at its edges.
 * Hair and cloth get a thin cool light along the outline, as if a lamp stood behind her.
 */
function soften(m: MeshStandardMaterial, dyes: Dyes) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, dyes);
    // other clothes: which points are her top and which her trousers is written in the model (`_cloth`), and the cloth is
    // dyed with every fold and seam left in it; what is bright or skin there (a zip, a button, a wrist) stays as it is
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec4 dyeTop;\nuniform vec3 dyeLegs;\nuniform vec3 dyeAir;\nuniform float dyeHem;\nvarying vec3 vCloth;").replace("#include <map_fragment>", `#include <map_fragment>
      if (dyeTop.w > 0.5) {
        vec3 c = diffuseColor.rgb;
        vec2 part = vCloth.xy;
        // a hoodie and trousers of one cloth: its hem is a line, sharper than the points of the model
        if (dyeHem > 0.0) { float all = clamp(part.x + part.y, 0.0, 1.0), up = smoothstep(dyeHem - 0.002, dyeHem + 0.002, vCloth.z); part = vec2(all * up, all * (1.0 - up)); }
        float l = dot(c, vec3(0.3, 0.59, 0.11)), top = part.x * (1.0 - smoothstep(0.07, 0.13, l)), legs = part.y * (1.0 - smoothstep(0.17, 0.27, l));
        // (a light cloth shows less of its weave than a dark one)
        float lt = dot(dyeTop.rgb, vec3(0.3, 0.59, 0.11));
        c = mix(c, dyeTop.rgb * clamp(pow(l / 0.0165, mix(0.6, 0.2, smoothstep(0.03, 0.3, lt))), 0.45, 1.9), top);
        c = mix(c, dyeLegs * clamp(pow(l / 0.022, 0.34), 0.5, 1.6), legs * (1.0 - top));
        diffuseColor.rgb = c;
      }`);
    sh.vertexShader = sh.vertexShader.replace("void main() {", "attribute vec4 _cloth;\nvarying vec3 vCloth;\nvoid main() {\n  vCloth = vec3(_cloth.xy, position.y);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 base = diffuseColor.rgb;
      float light = dot(base, vec3(0.3, 0.59, 0.11));
      float skin = smoothstep(1.25, 1.75, base.r / max(base.b, 0.02)) * smoothstep(0.12, 0.3, light);
      // (she is drawn without perspective: the eye is straight ahead of every point of her)
      float edge = pow(1.0 - clamp(normalize(vNormal).z, 0.0, 1.0), 2.6);
      float lit = clamp(dot(normalize(vNormal), normalize(vec3(-0.38, 0.55, 0.74))), -1.0, 1.0);
      float wrap = clamp((lit + 0.55) / 1.55, 0.0, 1.0);
      outgoingLight = mix(outgoingLight, base * mix(vec3(0.80, 0.55, 0.50), vec3(1.06, 1.03, 1.0), wrap), skin * 0.6);
      outgoingLight += skin * base * vec3(0.30, 0.12, 0.07) * edge;
      outgoingLight *= dyeAir;
      outgoingLight += (1.0 - skin) * edge * smoothstep(-0.5, 0.8, vNormal.y) * (base * 1.4 + 0.022) * vec3(0.86, 0.88, 1.0);
      #include <opaque_fragment>`);
  };
}

export class Solid {
  readonly scene = new Scene();
  private flatCam = new OrthographicCamera();
  /** who looks at her: from straight ahead without perspective, or a camera of somebody's own (`eye`) */
  private cam: Camera = this.flatCam;
  /** Face to face she is drawn by somebody else's camera, straight onto their picture. */
  eye: ((yaw: number) => { cam: Camera; w: number; h: number; canvas: HTMLCanvasElement }) | null = null;
  readonly root: Object3D;
  /** her two lamps: the sky, and the sun from the upper left */
  readonly lamps: { sky: HemisphereLight; sun: DirectionalLight };
  private dyes: Dyes = { dyeTop: { value: new Vector4() }, dyeLegs: { value: new Vector3() }, dyeAir: { value: new Vector3(1, 1, 1) }, dyeHem: { value: 0 } };
  /** Dress her: the colours of an outfit (src/looks.ts), or her own clothes as they were made. */
  wear(o: { top: [number, number, number] | null; legs: [number, number, number] | null }, hem = 0) {
    const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    if (o.top) this.dyes.dyeTop.value.set(lin(o.top[0]), lin(o.top[1]), lin(o.top[2]), 1);
    else this.dyes.dyeTop.value.w = 0;
    const l = o.legs ?? [0.1, 0.1, 0.1];
    this.dyes.dyeHem.value = hem ? this.part.Hips.restWP.y - hem : 0;
    this.dyes.dyeLegs.value.set(lin(l[0]), lin(l[1]), lin(l[2]));
  }
  /** The colour of the light where she is. */
  air(r: number, g: number, b: number) {
    this.dyes.dyeAir.value.set(r, g, b);
  }
  private part = {} as Record<Name, Part>;
  /** metres to a painting pixel: she is as tall here as she is painted */
  readonly k: number;
  /** the same for how high her hips and feet are: her legs are their own length, and a painting's sitting down must bring these hips to the floor too */
  readonly kl: number;
  readonly tall: number;
  private thigh: number;
  private shin: number;
  /** the picture of her: its size, and where in it the floor under her middle is */
  frame = { w: 2, h: 2, x: 1, y: 1 };
  private mesh: SkinnedMesh | null = null;
  private fingersOf: Fingers | null = null;

  /** where her painted face lies on this head: the point between her eyes (as she stands at rest), and metres to a painting pixel there */
  face: { at: V3; k: number; /** the same point on her painting, and how far from it the picture of her face reaches */ p168?: [number, number]; half?: number } | null = null;
  /** what moves her face: her own skin, eyes and mouth (null: a model without one) */
  private rig: FaceRig | null = null;
  static async load(url: string, paintedTall: number, paintedHip: number): Promise<Solid> {
    const [g, more] = await Promise.all([new GLTFLoader().loadAsync(url), fetch(url.replace(/\.glb$/, ".json")).then((r) => (r.ok ? r.json() : null), () => null)]);
    const so = new Solid(g.scene, paintedTall, paintedHip);
    so.face = more?.face ?? null;
    // her face moves by itself, from the model: see facerig.ts
    if (more?.rig && so.mesh) {
      const near = (f: string) => url.replace(/[^/]+$/, f);
      const [bin, eyes] = await Promise.all([fetch(near("rig.bin")).then((r) => (r.ok ? r.arrayBuffer() : null), () => null), new TextureLoader().loadAsync(near("eyes.webp")).catch(() => null)]);
      if (bin && eyes) so.rig = new FaceRig(more.rig, bin, so.mesh, eyes);
    }
    // her head as large against her body as it is painted
    if (typeof more?.head === "number" && more.head > 0.8 && more.head < 1.25) so.part.Head.bone.scale.setScalar(more.head);
    return so;
  }
  /** Make a face: brows, lids, eyes and lips, all her own. */
  express(l: Look) {
    this.rig?.set(l);
  }
  /**
   * Her head as the eye sees it now, for the face that is painted on it: where the point between her eyes is in the
   * picture, how many picture pixels a painting pixel is there, how the head is turned (a painting's x, y and depth
   * toward you, turned), how much it faces you, and whether a hand is before it.
   */
  plate(scale: number) {
    const f = this.face;
    if (!f) return null;
    const h = this.part.Head, local = new Vector3(...f.at).sub(h.restWP).applyQuaternion(h.restWQ.clone().invert());
    const view = new Matrix4().copy(this.cam.matrixWorldInverse).multiply(new Matrix4().makeRotationY(this.root.rotation.y));
    const at = local.clone().applyQuaternion(h.q).add(h.p), seen = at.clone().applyMatrix4(view);
    const r = new Matrix4().extractRotation(view).multiply(new Matrix4().makeRotationFromQuaternion(h.q.clone().multiply(h.restWQ.clone().invert()))).elements;
    const ppm = scale / this.k, p = seen.clone().applyMatrix4(this.cam.projectionMatrix);
    let hidden = false;
    for (const n of ["LeftHand", "RightHand"] as const) {
      const b = this.part[n], w = b.p.clone().add(new Vector3(0, 0.06, 0).applyQuaternion(b.q)).applyMatrix4(view);
      if (Math.hypot(w.x - seen.x, w.y - (seen.y - 0.03)) < 0.13 && w.z > seen.z - 0.05) hidden = true;
    }
    // painting: x to the right, y down, depth away from you. The model: x to the right, y up, z toward you
    const R = [r[0], -r[4], -r[8], -r[1], r[5], r[9]];
    return { x: (p.x * 0.5 + 0.5) * this.frame.w, y: (0.5 - p.y * 0.5) * this.frame.h, k: f.k * ppm, R, facing: r[10], hidden };
  }

  constructor(model: Object3D, paintedTall: number, paintedHip: number) {
    this.root = model;
    this.scene.add(model);
    // lit like a figure in an animated film: a warm lamp from one side, a cool sky, and a soft light behind her
    const sky = new HemisphereLight(0xfbf6ff, 0xa58fb0, 1.75);
    this.scene.add(sky);
    const sun = new DirectionalLight(0xffefdc, 1.75);
    sun.position.set(-1.3, 1.9, 2.6);
    this.scene.add(sun);
    this.lamps = { sky, sun };
    model.updateMatrixWorld(true);
    const bones: Record<string, Object3D> = {};
    model.traverse((o) => {
      bones[o.name] = o;
      if ((o as SkinnedMesh).isSkinnedMesh) this.mesh = o as SkinnedMesh;
      if ((o as Mesh).isMesh) {
        const m = (o as Mesh).material as MeshStandardMaterial;
        m.roughness = 0.78; m.metalness = 0;
        soften(m, this.dyes);
        (o as Mesh).frustumCulled = false;
      }
    });
    for (const n of NAMES) {
      const b = bones[n] as Bone, parent = (NAMES as readonly string[]).includes(b.parent?.name ?? "") ? (b.parent!.name as Name) : null;
      const restWQ = b.getWorldQuaternion(new Quaternion()), restWP = b.getWorldPosition(new Vector3());
      const next = NEXT[n] ? bones[NEXT[n]!] : null, axis = next ? next.getWorldPosition(new Vector3()).sub(restWP).normalize().applyQuaternion(restWQ.clone().invert()) : new Vector3(0, 1, 0);
      this.part[n] = { bone: b, parent, restQ: b.quaternion.clone(), restP: b.position.clone(), restWQ, restWP, axis, restBend: /UpLeg/.test(n) ? BACKWARD.clone() : FORWARD.clone(), q: restWQ.clone(), p: restWP.clone() };
    }
    // a bone's place among the named ones (the armature above them stands still)
    for (const n of NAMES) if (!this.part[n].parent) (this.part[n].restP = this.part[n].restWP.clone()), (this.part[n].restQ = this.part[n].restWQ.clone());
    const P = this.part;
    this.thigh = P.LeftUpLeg.restWP.distanceTo(P.LeftLeg.restWP);
    this.shin = P.LeftLeg.restWP.distanceTo(P.LeftFoot.restWP);
    this.tall = (bones.head_end ?? bones.Head).getWorldPosition(new Vector3()).y;
    this.k = this.tall / paintedTall;
    this.kl = P.LeftUpLeg.restWP.y / paintedHip;
    if (this.mesh) this.split(this.mesh);
    if (this.mesh) this.fingersOf = Fingers.make(this.mesh, bones);
  }

  /** the helper bones that spread a limb's turn round itself along its length */
  private helper: Partial<Record<Name, Bone>> = {};
  /**
   * A limb that turns round its own length must not wring its skin at one joint. So each upper arm, forearm and thigh
   * gets a second bone at the same joint, and the skin along the limb is shared between the two by how far along it
   * lies: a forearm's roll grows from nothing at the elbow to all of it at the wrist, and an upper arm's or a thigh's
   * turn grows from nothing at the shoulder or hip to all of it at the elbow or knee.
   */
  private split(mesh: SkinnedMesh) {
    const sk = mesh.skeleton, g = mesh.geometry, pos = g.getAttribute("position"), si = g.getAttribute("skinIndex"), sw = g.getAttribute("skinWeight");
    if (!sk || !pos || !si || !sw) return;
    const index = Uint16Array.from(si.array as ArrayLike<number>), weight = Float32Array.from(sw.array as ArrayLike<number>);
    const ramp = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const P = this.part, p = new Vector3();
    // [the limb, the joint at its far end, whether the helper takes the far end (a forearm) or the near one (an upper arm, a thigh)]
    const limbs: [Name, Name, boolean][] = [["RightArm", "RightForeArm", false], ["LeftArm", "LeftForeArm", false], ["RightForeArm", "RightHand", true], ["LeftForeArm", "LeftHand", true], ["RightUpLeg", "RightLeg", false], ["LeftUpLeg", "LeftLeg", false]];
    for (const [n, next, farEnd] of limbs) {
      const bi = sk.bones.indexOf(P[n].bone);
      if (bi < 0) continue;
      const t = new Bone();
      t.name = `${n}Turn`;
      P[n].bone.add(t);
      t.updateMatrixWorld(true);
      sk.bones.push(t);
      sk.boneInverses.push(sk.boneInverses[bi].clone());
      const ti = sk.bones.length - 1, a = P[n].restWP, d = P[next].restWP.clone().sub(a), l2 = d.lengthSq();
      this.helper[n] = t;
      for (let v = 0; v < pos.count; v++) {
        let slot = -1;
        for (let c = 0; c < 4; c++) if (index[v * 4 + c] === bi && weight[v * 4 + c] > 0) slot = c;
        if (slot < 0) continue;
        p.fromBufferAttribute(pos, v).applyMatrix4(mesh.matrixWorld);
        const u = p.sub(a).dot(d) / l2, share = farEnd ? ramp(0.12, 0.95, u) : 1 - ramp(0.08, 0.8, u), w = weight[v * 4 + slot], move = w * share;
        if (move < 0.004) continue;
        if (share > 0.996) { index[v * 4 + slot] = ti; continue; }
        // a free place among this point's four, or the least of them if it is less than what moves
        let free = -1, least = 9;
        for (let c = 0; c < 4; c++) if (c !== slot && weight[v * 4 + c] < least) (least = weight[v * 4 + c]), (free = c);
        if (free < 0 || least >= move) continue;
        weight[v * 4 + slot] = w - move; index[v * 4 + free] = ti; weight[v * 4 + free] = move;
        let sum = 0;
        for (let c = 0; c < 4; c++) sum += weight[v * 4 + c];
        if (sum > 0) for (let c = 0; c < 4; c++) weight[v * 4 + c] /= sum;
      }
    }
    g.setAttribute("skinIndex", new BufferAttribute(index, 4));
    g.setAttribute("skinWeight", new BufferAttribute(weight, 4));
    sk.boneMatrices = new Float32Array(sk.bones.length * 16);
    sk.boneTexture?.dispose();
    sk.boneTexture = null;
    (sk as unknown as { init?: () => void }).init?.();
  }
  /** the near end of an upper arm or a thigh: it points where the limb points, without the limb's turn round itself */
  private unturned(n: Name, to: Vector3) {
    const t = this.helper[n];
    if (!t) return;
    const b = this.part[n], q = this.carried(n, new Quaternion()), now = b.axis.clone().applyQuaternion(q);
    t.quaternion.copy(b.q).invert().multiply(q.premultiply(new Quaternion().setFromUnitVectors(now, to)));
  }

  /** what the bone would be if it only went along with the one above it */
  private carried(n: Name, out: Quaternion) {
    const b = this.part[n];
    return b.parent ? out.copy(this.part[b.parent].q).multiply(b.restQ) : out.copy(b.restQ);
  }
  private put(n: Name, world: Quaternion) {
    const b = this.part[n];
    b.q.copy(world);
    if (b.parent) {
      const up = this.part[b.parent];
      b.bone.quaternion.copy(up.q).invert().multiply(world);
      b.p.copy(b.restP).applyQuaternion(up.q).add(up.p);
    } else b.bone.quaternion.copy(world);
  }
  /** which way each limb's joint bends now, square to the limb: it goes on from where it was, never jumping round */
  private bend: Partial<Record<Name, Vector3>> = {};
  /**
   * Point a limb there, turned round itself so that its joint bends the way it should. An elbow bends toward where the
   * forearm goes (`then`); a straight limb says nothing about that, so it keeps the turn it has, drawn gently to where
   * such a joint rests (`rests`: forward for an elbow's fold, back for a knee's). The turn stays within what a shoulder
   * or a hip allows (`most`) and is reached in a moment, not at once: so nothing ever spins round its own length.
   */
  private limb(n: Name, to: Vector3, then: Vector3, rests: Vector3, most: number, dt: number) {
    const b = this.part[n], ax = b.axis.clone().applyQuaternion(b.restWQ), square = (v: Vector3, on: Vector3) => v.clone().addScaledVector(on, -v.dot(on));
    const r0 = square(b.restBend, ax).normalize(), home = square(rests, to), hl = home.length(), bent = square(then, to), bl = bent.length();
    let now = this.bend[n] ? square(this.bend[n]!, to) : home.clone();
    if (now.lengthSq() < 1e-8) now = hl > 1e-4 ? home.clone() : square(Math.abs(to.y) < 0.9 ? Y : X, to);
    now.normalize();
    const round = (a: Vector3, c: Vector3) => Math.atan2(new Vector3().crossVectors(a, c).dot(to), a.dot(c));
    let want = 0, pull = 0;
    if (bl > 0.12) {
      const sure = Math.min(1, (bl - 0.12) / 0.4);
      want = round(now, bent.clone().normalize());
      // a shoulder only turns so far from where it rests
      if (hl > 0.35) {
        const from = round(home.clone().normalize(), bent.clone().normalize()), over = Math.abs(from) - most;
        if (over > 0) want = round(now, home.clone().normalize().applyAxisAngle(to, Math.sign(from) * most));
      }
      pull = sure * sure * (3 - 2 * sure);
    }
    if (hl > 0.35 && pull < 1) {
      // straight, it drifts back to where it rests
      const back = round(now, home.clone().normalize()), w = (1 - pull) * Math.min(1, (hl - 0.35) / 0.4) * 0.35;
      want = (want * pull + back * w) / (pull + w);
      pull = Math.min(1, pull + w);
    }
    now.applyAxisAngle(to, want * pull * (dt > 0 ? 1 - Math.exp(-dt / 0.08) : 1));
    this.bend[n] = now;
    const m = (x: Vector3, y: Vector3) => new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y));
    const turn = new Quaternion().setFromRotationMatrix(m(to, now).multiply(m(ax, r0).transpose()));
    this.put(n, turn.multiply(b.restWQ));
  }
  /** Turn a bone the shortest way from where the one above carries it, so that it points there. */
  private aim(n: Name, to: Vector3) {
    const b = this.part[n], q = this.carried(n, new Quaternion()), now = b.axis.clone().applyQuaternion(q);
    this.put(n, q.premultiply(new Quaternion().setFromUnitVectors(now, to)));
  }

  /** how far each forearm is rolled (radians) */
  private roll = [0, 0];
  /** what was asked of her joints in the last pose, and what they gave (degrees; right, left) */
  asked = { elbow: [0, 0], knee: [0, 0], roll: [0, 0], wrist: [0, 0] };
  got = { elbow: [0, 0], knee: [0, 0], roll: [0, 0], wrist: [0, 0] };
  /** where a joint is now, in metres (her own space) */
  joint(n: string): V3 {
    const p = this.part[n as Name]?.p;
    return p ? [p.x, p.y, p.z] : [0, 0, 0];
  }
  /** how high a joint is while she stands at rest */
  standing(n: string): number {
    return this.part[n as Name]?.restWP.y ?? 0;
  }
  /** her joints, by name */
  static readonly JOINTS = NAMES;
  /** where her limbs pointed and her feet stood a moment ago: nothing gets from one place to another in no time */
  private was: { arms: Vector3[][]; legs: Vector3[] } | null = null;
  pose(j: Joints3, dt = 0) {
    const P = this.part, k = this.k;
    // no arm swings faster than about two turns a second, and no foot is anywhere else from one picture to the next
    const turnMost = dt > 0 ? 760 * RAD * dt : 9, goMost = dt > 0 ? 2400 * dt : 1e9, old = this.was;
    const slow = (to: Vector3, from: Vector3 | undefined) => {
      if (!from) return to;
      const a = from.angleTo(to);
      if (a <= turnMost || a < 1e-5) return to;
      const axis = new Vector3().crossVectors(from, to);
      if (axis.lengthSq() < 1e-10) return to;
      return from.clone().applyAxisAngle(axis.normalize(), turnMost);
    };
    const now: { arms: Vector3[][]; legs: Vector3[] } = { arms: [[], []], legs: [] };
    const L = LIMITS, cl = (x: number, m: number) => Math.max(-m, Math.min(m, x));
    // her chest goes only so far from her hips, her head only so far from her chest
    const cr = j.chestRot, pr = j.pelvisRot, hr0 = j.headRot;
    const chest: V3 = [pr[0] + cl(cr[0] - pr[0], L.bend), pr[1] + cl(cr[1] - pr[1], L.lean), pr[2] + cl(cr[2] - pr[2], L.twist)], headR: V3 = [cl(hr0[0], L.nod), cl(hr0[1], L.tilt), cl(hr0[2], L.turn)];
    const qp = turned(j.pelvisRot), qc = turned(chest), qh = turned(headR);
    /** turn `v` no further than `most` (radians) from `from` */
    const within = (v: Vector3, from: Vector3, least: number, most: number) => {
      const a = from.angleTo(v);
      if (a >= least && a <= most) return v;
      const axis = new Vector3().crossVectors(from, v);
      if (axis.lengthSq() < 1e-10) axis.set(1, 0, 0).cross(from);
      if (axis.lengthSq() < 1e-10) axis.set(0, 0, 1).cross(from);
      return from.clone().applyAxisAngle(axis.normalize(), a < least ? least : most);
    };
    this.asked = { elbow: [0, 0], knee: [0, 0], roll: [0, 0], wrist: [0, 0] };
    this.got = { elbow: [0, 0], knee: [0, 0], roll: [0, 0], wrist: [0, 0] };
    const hips = P.Hips;
    hips.p.set(hips.restWP.x + j.pelvis[0] * k, hips.restWP.y + j.pelvis[1] * this.kl, hips.restWP.z + j.pelvis[2] * k);
    hips.q.copy(qp).multiply(hips.restWQ);
    hips.bone.quaternion.copy(hips.q);
    hips.bone.position.copy(hips.p);
    const sp = (n: Name, w: number) => this.put(n, new Quaternion().copy(qp).slerp(qc, w).multiply(P[n].restWQ));
    sp("Spine02", 0.34); sp("Spine01", 0.67); sp("Spine", 1);
    this.put("neck", new Quaternion().copy(qc).multiply(turned(headR, 0.4)).multiply(P.neck.restWQ));
    this.put("Head", new Quaternion().copy(qc).multiply(qh).multiply(P.Head.restWQ));
    const v = (a: V3) => new Vector3(a[0], a[1], a[2]).normalize();
    for (const [i, side] of [[0, "Right"], [1, "Left"]] as const) {
      const a = j.arms[i], sd = i ? 1 : -1, u = slow(v(a.u), old?.arms[i][0]);
      // a shoulder: the arm goes behind her only so far
      const back = Math.sin(L.armBack * RAD);
      if (u.z < -back) u.set(u.x, u.y, 0).setLength(Math.cos(L.armBack * RAD)).setZ(-back).normalize();
      // an elbow: a hinge between nearly straight and folded
      const f0 = slow(v(a.f), old?.arms[i][1]), f = within(f0, u, L.elbow[0] * RAD, L.elbow[1] * RAD);
      // a wrist: the hand stays within what a wrist bends from the forearm
      const h0 = slow(v(a.h), old?.arms[i][2]), h = within(h0, f, 0, L.wrist * RAD);
      this.asked.elbow[i] = u.angleTo(f0) / RAD; this.got.elbow[i] = u.angleTo(f) / RAD;
      this.asked.wrist[i] = f.angleTo(h0) / RAD; this.got.wrist[i] = f.angleTo(h) / RAD;
      now.arms[i] = [u.clone(), f.clone(), h.clone()];
      u.applyQuaternion(qc); f.applyQuaternion(qc); h.applyQuaternion(qc);
      // a shoulder goes up with its arm, and with a shrug
      // and comes down with an arm that hangs: she was made with her arms held out, and shoulders held up for it
      // A third of the way an arm rises is the shoulder girdle's: level, it has risen a little; overhead, a great deal.
      // It also comes forward with an arm that reaches forward.
      const up = Math.asin(Math.max(-1, Math.min(1, a.u[1]))) / RAD, rise = Math.max(0, Math.min(1, (up + 40) / 130));
      const lift = rise * rise * (3 - 2 * rise) * 40 + j.shrug * 13 - Math.max(0, -a.u[1] - 0.55) * 20, fore_ = Math.max(-0.3, Math.min(1, a.u[2])) * 14;
      this.put(`${side}Shoulder` as Name, new Quaternion().copy(qc).multiply(new Quaternion().setFromAxisAngle(Y, -sd * fore_ * RAD)).multiply(new Quaternion().setFromAxisAngle(Z, sd * lift * RAD)).multiply(P[`${side}Shoulder` as Name].restWQ));
      // a hand goes to her face, never into it
      {
        const sh = P[`${side}Shoulder` as Name], up_ = P[`${side}Arm` as Name], fo = P[`${side}ForeArm` as Name], ha = P[`${side}Hand` as Name];
        const elbow = up_.restP.clone().applyQuaternion(sh.q).add(sh.p).addScaledVector(u, fo.restWP.distanceTo(up_.restWP)), wrist = elbow.clone().addScaledVector(f, ha.restWP.distanceTo(fo.restWP));
        const head = new Vector3(0, 0.125, 0.045).applyQuaternion(new Quaternion().copy(qc).multiply(qh)).add(P.Head.p);
        let deep = 0;
        const out = new Vector3();
        for (const [along, r] of [[0, 0.16], [0.055, 0.175], [0.11, 0.17]] as const) {
          const v = wrist.clone().addScaledVector(h, along).sub(head), d = v.length();
          if (r - d > deep) (deep = r - d), out.copy(v);
        }
        if (deep > 0) {
          // out toward you rather than through the back of her head
          out.normalize().add(new Vector3(0, -0.15, 0.5).applyQuaternion(qc)).normalize();
          f.copy(wrist.addScaledVector(out, deep * 1.15).sub(elbow)).normalize();
        }
      }
      this.limb(`${side}Arm` as Name, u, f, FORWARD.clone().applyQuaternion(qc), L.armTwist * RAD, dt);
      this.unturned(`${side}Arm` as Name, u);
      this.aim(`${side}ForeArm` as Name, f);
      this.helper[`${side}ForeArm` as Name]?.quaternion.identity();
      const hn = `${side}Hand` as Name, hr = this.fingersOf?.rest[i];
      if (a.palm && hr) {
        // the hand lies as it is told (which way the fingers point, which way the palm faces), and the forearm rolls most of the way with it
        const hb = P[hn], fore = P[`${side}ForeArm` as Name], square = (x: Vector3, on: Vector3) => x.clone().addScaledVector(on, -x.dot(on));
        const palm = square(slow(v(a.palm), old?.arms[i][3]), h.clone().applyQuaternion(qc.clone().invert()));
        now.arms[i][3] = palm.clone().normalize();
        palm.applyQuaternion(qc);
        if (palm.lengthSq() > 1e-6) {
          palm.normalize();
          const m = (x: Vector3, y: Vector3) => new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y));
          const want = new Quaternion().setFromRotationMatrix(m(h, palm).multiply(m(hr.along, hr.palm).transpose())).multiply(hb.restWQ);
          const carriedPalm = square(hr.palm.clone().applyQuaternion(hb.restWQ.clone().invert()).applyQuaternion(this.carried(hn, new Quaternion())), f), goal = square(palm, f);
          let roll = this.roll[i];
          if (carriedPalm.lengthSq() > 1e-4 && goal.lengthSq() > 1e-4) {
            let ang = Math.atan2(new Vector3().crossVectors(carriedPalm, goal).dot(f), carriedPalm.dot(goal));
            if (ang - roll > Math.PI) ang -= 2 * Math.PI;
            else if (roll - ang > Math.PI) ang += 2 * Math.PI;
            this.asked.roll[i] = ang / RAD;
            roll += (cl(ang, L.roll * RAD) - roll) * (dt > 0 ? 1 - Math.exp(-dt / 0.1) : 1);
          }
          this.roll[i] = roll;
          this.got.roll[i] = roll / RAD;
          // the roll is the far end's: none at the elbow, all of it at the wrist
          this.helper[`${side}ForeArm` as Name]?.quaternion.setFromAxisAngle(fore.axis, roll);
          // the wrist takes the rest, as far as a wrist goes
          const carried = new Quaternion().setFromAxisAngle(f, roll).multiply(fore.q).multiply(hb.restQ), far = carried.angleTo(want);
          const most = L.wrist * RAD;
          this.put(hn, far > most ? carried.slerp(want, most / far) : want);
        } else this.aim(hn, h);
      } else this.aim(hn, h);
    }
    for (const [i, side] of [[0, "Right"], [1, "Left"]] as const) {
      const l = j.legs[i], up = `${side}UpLeg` as Name, lo = `${side}Leg` as Name, ft = `${side}Foot` as Name, toe = `${side}ToeBase` as Name;
      const off = new Vector3(l.at[0], l.at[1], l.at[2]), before = old?.legs[i];
      if (before && off.distanceTo(before) > goMost) off.sub(before).setLength(goMost).add(before);
      now.legs[i] = off.clone();
      const hip = P[up].restP.clone().applyQuaternion(hips.q).add(hips.p), to = P[ft].restWP.clone().add(off.multiply(new Vector3(k, this.kl, this.kl)));
      const d = to.clone().sub(hip), far = this.thigh + this.shin;
      let len = d.length();
      // a leg is as long as it is: further than that the foot leaves its mark
      if (len > far * 0.9995) d.multiplyScalar((far * 0.9995) / len), (len = far * 0.9995);
      // a knee folds only so far: the foot comes no nearer to the hip than that
      const fold = (180 - L.knee[1]) * RAD, least = Math.sqrt(this.thigh * this.thigh + this.shin * this.shin - 2 * this.thigh * this.shin * Math.cos(fold));
      this.asked.knee[i] = 180 - Math.acos(Math.max(-1, Math.min(1, (this.thigh * this.thigh + this.shin * this.shin - len * len) / (2 * this.thigh * this.shin)))) / RAD;
      if (len < least) d.lengthSq() > 1e-10 ? d.setLength((len = least)) : d.set(0, -least, 0), (len = least);
      const along = d.clone().normalize(), a = (this.thigh * this.thigh - this.shin * this.shin + len * len) / (2 * len), high = Math.sqrt(Math.max(0, this.thigh * this.thigh - a * a));
      const bend = new Vector3(l.hint[0], l.hint[1], l.hint[2]);
      bend.addScaledVector(along, -bend.dot(along));
      // a knee never points behind her: it bends forward, or out to her side
      const fwd = new Vector3(0, 0, 1).applyQuaternion(qp), behind = bend.dot(fwd);
      if (behind < 0) bend.addScaledVector(fwd, -behind).addScaledVector(along, -bend.dot(along));
      if (bend.lengthSq() < 1e-6) bend.copy(fwd).addScaledVector(along, -along.dot(fwd));
      bend.normalize();
      const knee = hip.clone().addScaledVector(along, a).addScaledVector(bend, high), ankle = hip.clone().add(d);
      const t1 = knee.clone().sub(hip).normalize(), t2 = ankle.clone().sub(knee).normalize();
      this.got.knee[i] = t1.angleTo(t2) / RAD;
      this.limb(up, t1, t2, BACKWARD.clone().applyAxisAngle(Y, cl(l.turn, L.footTurn) * RAD).applyQuaternion(qp), L.thighTwist * RAD, dt);
      this.unturned(up, t1);
      this.aim(lo, t2);
      // a foot lies as it is told, whatever the shin does
      this.put(ft, new Quaternion().setFromAxisAngle(Y, cl(l.turn, L.footTurn) * RAD).multiply(new Quaternion().setFromAxisAngle(X, Math.max(-L.footDown, Math.min(L.footUp, l.pitch)) * RAD)).multiply(P[ft].restWQ));
      this.put(toe, this.carried(toe, new Quaternion()));
    }
    this.was = now;
    this.fingersOf?.curl(j.fingers);
    this.root.scale.set(1 - j.squash * 0.6, 1 + j.squash, 1 - j.squash * 0.6);
  }

  /**
   * Draw her, turned this far (degrees; 90 looks to your right), at so many screen pixels to a painting pixel.
   * The picture is on the shared canvas until the next one is drawn.
   */
  draw(yaw: number, scale: number): HTMLCanvasElement {
    if (this.eye) {
      this.root.rotation.y = yaw * RAD;
      const e = this.eye(yaw);
      this.cam = e.cam;
      this.frame = { w: e.w, h: e.h, x: 0, y: 0 };
      return e.canvas;
    }
    const { r, canvas } = renderer(), ppm = scale / this.k, wide = this.tall * 2.5, high = this.tall * 1.5, under = this.tall * 0.14;
    const w = Math.ceil(wide * ppm), h = Math.ceil(high * ppm);
    if (canvas.width !== w || canvas.height !== h) r.setSize(w, h, false);
    const c = (this.cam = this.flatCam);
    c.left = -wide / 2; c.right = wide / 2; c.top = high - under; c.bottom = -under; c.near = -10; c.far = 10;
    // from a little above, the way one looks at somebody standing on a desk
    c.position.set(0, 0, 0);
    c.rotation.set(-4 * RAD, 0, 0);
    c.updateProjectionMatrix();
    this.root.rotation.y = yaw * RAD;
    r.render(this.scene, c);
    this.frame = { w, h, x: w / 2, y: h - under * ppm };
    return canvas;
  }

  /** where a point of her is in that picture: a bone, and a little way from it in the bone's own measure */
  spot(n: Name, off?: V3): [number, number] {
    const b = this.part[n], p = b.p.clone();
    if (off) p.add(new Vector3(...off).applyQuaternion(b.q));
    p.applyMatrix4(new Matrix4().makeRotationY(this.root.rotation.y)).applyMatrix4(this.cam.matrixWorldInverse).applyMatrix4(this.cam.projectionMatrix);
    return [(p.x * 0.5 + 0.5) * this.frame.w, (0.5 - p.y * 0.5) * this.frame.h];
  }
  /**
   * Where a point that belongs to one of her bones is in the picture now. The point is given as it lies when she stands
   * at rest (metres, her own space); it goes wherever that bone goes, as everything nested in the bone does.
   */
  pinned(n: Name, rest: V3): [number, number] {
    const b = this.part[n], p = new Vector3(...rest).sub(b.restWP).applyQuaternion(b.restWQ.clone().invert()).applyQuaternion(b.q).add(b.p);
    p.applyMatrix4(new Matrix4().makeRotationY(this.root.rotation.y)).applyMatrix4(this.cam.matrixWorldInverse).applyMatrix4(this.cam.projectionMatrix);
    return [(p.x * 0.5 + 0.5) * this.frame.w, (0.5 - p.y * 0.5) * this.frame.h];
  }
  get texture(): Texture | null {
    return (this.mesh?.material as MeshStandardMaterial | undefined)?.map ?? null;
  }
  get skinned() {
    return this.mesh;
  }
}

/**
 * Fingers. The model comes with a hand in one piece, so each hand gets its own joints here: the points of the
 * hand are sorted into thumb and four fingers by where they lie across the palm, and every finger gets three
 * joints along its length. Closing a hand then rolls each finger up from its knuckle to its tip.
 */
export class Fingers {
  private bones: [Bone[][], Bone[][]] = [[], []];
  private axes: [Vector3[], Vector3[]] = [[], []];
  /** each hand as she stands at rest: where its fingers point, and which way its palm faces */
  rest: { along: Vector3; palm: Vector3 }[] = [];
  static make(mesh: SkinnedMesh, bones: Record<string, Object3D>): Fingers | null {
    try {
      return new Fingers(mesh, bones);
    } catch {
      return null;
    }
  }
  constructor(mesh: SkinnedMesh, all: Record<string, Object3D>) {
    const g = mesh.geometry, pos = g.getAttribute("position") as BufferAttribute, si = g.getAttribute("skinIndex") as BufferAttribute, sw = g.getAttribute("skinWeight") as BufferAttribute, sk = mesh.skeleton;
    const index = new Uint16Array(si.count * 4), weight = new Float32Array(sw.count * 4);
    for (let i = 0; i < si.count; i++) for (let c = 0; c < 4; c++) (index[i * 4 + c] = si.getComponent(i, c)), (weight[i * 4 + c] = sw.getComponent(i, c));
    const toWorld = mesh.matrixWorld;
    ["Right", "Left"].forEach((side, s) => {
      const hand = all[`${side}Hand`] as Bone, fore = all[`${side}ForeArm`] as Bone, hi = sk.bones.indexOf(hand);
      const wp = hand.getWorldPosition(new Vector3()), along = wp.clone().sub(fore.getWorldPosition(new Vector3())).normalize();
      // the points that belong to the hand, as the hand lies: along it, across it, through it
      const mine: number[] = [], P: Vector3[] = [];
      for (let i = 0; i < pos.count; i++) {
        let w = 0;
        for (let c = 0; c < 4; c++) if (index[i * 4 + c] === hi) w += weight[i * 4 + c];
        if (w < 0.5) continue;
        mine.push(i);
        P.push(new Vector3().fromBufferAttribute(pos, i).applyMatrix4(toWorld).sub(wp));
      }
      if (mine.length < 200) throw new Error("no hand");
      // across the palm: the direction, square to the arm, in which the hand is widest
      let best = new Vector3(), most = 0;
      for (let a = 0; a < 180; a += 5) {
        const ref = Math.abs(along.y) < 0.9 ? Y : X, e1 = new Vector3().crossVectors(along, ref).normalize(), e2 = new Vector3().crossVectors(along, e1), d = e1.clone().multiplyScalar(Math.cos(a * RAD)).addScaledVector(e2, Math.sin(a * RAD));
        let lo = 1e9, hiV = -1e9;
        for (const p of P) { const x = p.dot(d); if (x < lo) lo = x; if (x > hiV) hiV = x; }
        if (hiV - lo > most) (most = hiV - lo), (best = d);
      }
      const across = best, through = new Vector3().crossVectors(along, across).normalize();
      const L = Math.max(...P.map((p) => p.dot(along)));
      // fingers start where the hand stops being one piece: past the middle of its length
      const knuckle = L * 0.5, tips = P.map((p, i) => ({ i, t: p.dot(along), x: p.dot(across) })).filter((p) => p.t > knuckle * 1.25);
      if (tips.length < 60) throw new Error("no fingers");
      // four fingers side by side: four clusters across the palm
      const xs = tips.map((p) => p.x).sort((a, b) => a - b), lo = xs[Math.floor(xs.length * 0.02)], hiX = xs[Math.floor(xs.length * 0.98)];
      let centres = [0.125, 0.375, 0.625, 0.875].map((f) => lo + (hiX - lo) * f);
      for (let it = 0; it < 12; it++) {
        const sum = [0, 0, 0, 0], n = [0, 0, 0, 0];
        for (const p of tips) { let b = 0; for (let c = 1; c < 4; c++) if (Math.abs(p.x - centres[c]) < Math.abs(p.x - centres[b])) b = c; sum[b] += p.x; n[b]++; }
        centres = centres.map((c, i) => (n[i] ? sum[i] / n[i] : c));
      }
      // the thumb leaves the hand early and to one side: the side on which points lie far out before the knuckles
      const early = P.map((p) => ({ t: p.dot(along), x: p.dot(across) })).filter((p) => p.t > knuckle * 0.3 && p.t < knuckle * 0.95);
      const left = Math.min(...early.map((p) => p.x)) - centres[0], right = Math.max(...early.map((p) => p.x)) - centres[3];
      // ...and, as she stands with her arms held out and her palms down, it is the side that is forward
      const seen = Math.abs(left) > Math.abs(right) ? -1 : 1, thumbSide = Math.abs(across.z) > 0.35 ? (across.z > 0 ? 1 : -1) : seen;
      const edge = thumbSide < 0 ? centres[0] - (centres[1] - centres[0]) * 0.75 : centres[3] + (centres[3] - centres[2]) * 0.75;
      // joints: every finger bends round the line across the palm, at its knuckle and twice more on the way to its tip
      const made: Bone[][] = [], inv = sk.boneInverses, handInvW = hand.getWorldQuaternion(new Quaternion()).invert();
      // her palm: fingers along, thumb to its side. (She faces +z with her left at +x.)
      const thumbV = across.clone().multiplyScalar(thumbSide), palmV = (s ? new Vector3().crossVectors(along, thumbV) : new Vector3().crossVectors(thumbV, along)).addScaledVector(along, 0).normalize();
      // fingers close toward the palm: round the line that turns "along" into "palm"
      const bend = new Vector3().crossVectors(along, palmV).normalize();
      const cuts = (len: number) => [knuckle, knuckle + (len - knuckle) * 0.42, knuckle + (len - knuckle) * 0.72];
      const lens = [0, 1, 2, 3].map((f) => Math.max(...tips.filter((p) => Math.abs(p.x - centres[f]) < (centres[1] - centres[0]) * 0.5).map((p) => p.t), knuckle * 1.5));
      const add = (at: Vector3, parent: Bone) => {
        const b = new Bone();
        parent.add(b);
        b.position.copy(parent.worldToLocal(at.clone()));
        b.updateMatrixWorld(true);
        sk.bones.push(b);
        inv.push(b.matrixWorld.clone().invert());
        return b;
      };
      for (let f = 0; f < 4; f++) {
        let parent: Bone = hand;
        const row: Bone[] = [];
        for (const t of cuts(lens[f])) row.push((parent = add(wp.clone().addScaledVector(along, t).addScaledVector(across, centres[f]), parent)));
        made.push(row);
      }
      // the thumb: from the heel of the hand out to its side
      const thumbAt = wp.clone().addScaledVector(along, knuckle * 0.35).addScaledVector(across, (thumbSide < 0 ? centres[0] : centres[3]) + thumbSide * (centres[1] - centres[0]) * 0.2);
      const t1 = add(thumbAt, hand), t2 = add(thumbAt.clone().addScaledVector(along, knuckle * 0.5).addScaledVector(across, thumbSide * (centres[1] - centres[0]) * 0.9), t1);
      made.push([t1, t2]);
      // every point of the hand goes with the joints of its finger, softly from one to the next
      const soft = (L - knuckle) * 0.07, half = (centres[1] - centres[0]) * 0.5;
      mine.forEach((vi, n) => {
        const p = P[n], t = p.dot(along), x = p.dot(across);
        const isThumb = thumbSide < 0 ? x < edge + (knuckle - t) * 0.2 : x > edge - (knuckle - t) * 0.2;
        const put = (pairs: [Bone, number][]) => {
          const live = pairs.filter((q) => q[1] > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = live.reduce((s2, q) => s2 + q[1], 0) || 1;
          for (let c = 0; c < 4; c++) (index[vi * 4 + c] = live[c] ? sk.bones.indexOf(live[c][0]) : 0), (weight[vi * 4 + c] = live[c] ? live[c][1] / sum : 0);
        };
        const ramp = (a: number, v: number) => Math.min(1, Math.max(0, (v - a) / (2 * soft) + 0.5));
        if (isThumb && t > knuckle * 0.2 && t < knuckle * 1.5) {
          const far = (thumbSide < 0 ? edge - x : x - edge) / (half * 2), w2 = Math.min(1, Math.max(0, far - 0.5)), w1 = Math.min(1, Math.max(0, (far + 0.4) / 0.8)) * (1 - w2);
          return put([[hand, 1 - w1 - w2], [t1, w1], [t2, w2]]);
        }
        if (t < knuckle - soft) return;
        let f = 0;
        for (let c = 1; c < 4; c++) if (Math.abs(x - centres[c]) < Math.abs(x - centres[f])) f = c;
        const c3 = cuts(lens[f]), a = ramp(c3[0], t), b = ramp(c3[1], t), c = ramp(c3[2], t);
        put([[hand, 1 - a], [made[f][0], a * (1 - b)], [made[f][1], b * (1 - c)], [made[f][2], c]]);
      });
      this.bones[s] = made;
      // the palm: with the fingers up and the thumb to one side, it is the side that faces you on a right hand
      this.rest[s] = { along: along.clone(), palm: palmV.clone().addScaledVector(along, -palmV.dot(along)).normalize() };
      this.order[s] = thumbSide < 0 ? [0, 1, 2, 3] : [3, 2, 1, 0];
      this.thumbWay[s] = thumbSide;
      // bending is round the line across the palm, as each joint sees it
      this.axes[s] = [bend.clone().applyQuaternion(handInvW).normalize(), through.clone().applyQuaternion(handInvW).normalize()];
    });
    g.setAttribute("skinIndex", new BufferAttribute(index, 4));
    g.setAttribute("skinWeight", new BufferAttribute(weight, 4));
    sk.boneMatrices = new Float32Array(sk.bones.length * 16);
    sk.boneTexture?.dispose();
    sk.boneTexture = null;
    sk.init?.();
    this.sign = [1, 1];
  }
  /** which way a hand closes: toward its palm. Found by trying (the palm is the hollow side). */
  sign: [number, number];
  /** Bend each hand's fingers: for each finger from the thumb, its first joint, its others, and how far it leans (degrees). */
  curl(c: [ArrayLike<number>, ArrayLike<number>]) {
    for (const s of [0, 1] as const) {
      const row = this.bones[s], ax = this.axes[s], a = c[s], k = this.sign[s] * RAD;
      if (!row.length || !a) continue;
      for (let f = 1; f < 5; f++) {
        const b = row[this.order[s][f - 1]];
        b[0].quaternion.setFromAxisAngle(ax[0], a[f * 3] * k);
        b[1].quaternion.setFromAxisAngle(ax[0], a[f * 3 + 1] * k);
        b[2].quaternion.setFromAxisAngle(ax[0], a[f * 3 + 1] * 0.7 * k);
      }
      row[4][0].quaternion.setFromAxisAngle(ax[1], (a[2] - 10) * this.thumbWay[s] * this.lean[s] * RAD).multiply(new Quaternion().setFromAxisAngle(ax[0], a[0] * 0.6 * k));
      row[4][1].quaternion.setFromAxisAngle(ax[0], a[1] * 0.8 * k);
    }
  }
  lean: [number, number] = [1, 1];
  /** index, middle, ring, little: which cluster each is, counted across the palm from the thumb's side */
  order: [number[], number[]] = [[0, 1, 2, 3], [0, 1, 2, 3]];
  thumbWay: [number, number] = [1, 1];
}
