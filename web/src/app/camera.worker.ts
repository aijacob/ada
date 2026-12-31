/// <reference lib="webworker" />
/**
 * ADA's sight, in a worker so her window stays smooth. Pictures arrive one at a time, are looked
 * at once by small vision models running right here, and are thrown away. Only points and scores
 * go back: where a face and hands are, the shape of the hand, how the face moves.
 *
 * MediaPipe (Apache-2.0), kept at 0.10.35: from version 1.0 on, the library reports usage to Google.
 */
import { FaceLandmarker, GestureRecognizer, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { SeenFrame } from "../../../src/sight";

const WEB = "https://storage.googleapis.com/mediapipe-models";
const MODELS = {
  hands: ["gesture_recognizer.task", `${WEB}/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`],
  face: ["face_landmarker.task", `${WEB}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`],
  body: ["pose_landmarker_lite.task", `${WEB}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`],
} as const;

/** The copy that came with the app, or (from source or npm) downloaded once and kept by the browser. */
async function model([file, web]: readonly [string, string]): Promise<Uint8Array> {
  for (const url of [`/models/vision/${file}`, web]) {
    try {
      const cache = url === web ? await caches.open("ada-vision").catch(() => null) : null;
      const hit = await cache?.match(url);
      const r = hit ?? (await fetch(url));
      if (!r.ok) continue;
      if (!hit) await cache?.put(url, r.clone()).catch(() => {});
      return new Uint8Array(await r.arrayBuffer());
    } catch {
      /* the next place */
    }
  }
  throw new Error("couldn't get the vision model: no internet?");
}

let face: FaceLandmarker | null = null,
  hands: GestureRecognizer | null = null,
  body: PoseLandmarker | null = null;
let bodyLoading = false;

/**
 * The library loads its runtime with importScripts, which a module worker doesn't have, so the
 * runtime is brought in here and handed over. It uses each one up, so every model asks again.
 */
async function runtime() {
  const url = "/vision/vision_wasm_module_internal.js";
  (self as any).ModuleFactory = (await import(/* @vite-ignore */ url)).default;
  return { wasmBinaryPath: "/vision/vision_wasm_module_internal.wasm" } as any;
}

async function open() {
  const base = async (m: readonly [string, string]) => ({ modelAssetBuffer: await model(m), delegate: "CPU" as const });
  const [faceFile, handsFile] = [await base(MODELS.face), await base(MODELS.hands)];
  face = await FaceLandmarker.createFromOptions(await runtime(), { baseOptions: faceFile, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true });
  hands = await GestureRecognizer.createFromOptions(await runtime(), { baseOptions: handsFile, runningMode: "VIDEO", numHands: 2, minHandDetectionConfidence: 0.55 });
}
/** Only fetched when there is a picture with nobody close enough for the face model. */
async function openBody() {
  if (body || bodyLoading) return;
  bodyLoading = true;
  try {
    const file = await model(MODELS.body);
    body = await PoseLandmarker.createFromOptions(await runtime(), { baseOptions: { modelAssetBuffer: file, delegate: "CPU" }, runningMode: "VIDEO", numPoses: 1 });
  } catch {
    /* she follows faces and hands without it; tried again next time the camera starts */
  }
}

/** her hand is the mouse: every picture is looked at for the hand first, and its points go back too */
let points = false;

let tick = 0,
  handSeen = -1e9,
  faceSeen = -1e9;
let lastFace: SeenFrame["face"] = null,
  lastHands: SeenFrame["hands"] = [],
  lastBody: SeenFrame["body"] = null;

function look(img: ImageBitmap, at: number): SeenFrame {
  tick++;
  const ratio = img.width / img.height;
  // hands need the most pictures when one is up, faces otherwise: never everything every time
  const handUp = at - handSeen < 1200;
  if (points || handUp || tick % 2 === 0) {
    const r = hands!.recognizeForVideo(img, at);
    lastHands = r.landmarks.map((pts, i) => {
      const xs = pts.map((p) => p.x),
        ys = pts.map((p) => p.y);
      const g = r.gestures[i]?.[0];
      return {
        // the middle of the palm: steadier than a fingertip
        x: 1 - (pts[0].x + pts[5].x + pts[17].x) / 3,
        y: (pts[0].y + pts[5].y + pts[17].y) / 3,
        size: Math.max((Math.max(...xs) - Math.min(...xs)) * ratio, Math.max(...ys) - Math.min(...ys)),
        gesture: g?.categoryName,
        score: g?.score,
        ...(points ? { pts: pts.flatMap((p) => [1 - p.x, p.y, p.z]), world: (r.worldLandmarks[i] ?? []).flatMap((p) => [-p.x, p.y, p.z]) } : {}),
      };
    });
    if (lastHands.length) handSeen = at;
  }
  if (points && handUp ? tick % 8 === 0 : !handUp || tick % 3 === 0) {
    const r = face!.detectForVideo(img, at);
    const pts = r.faceLandmarks[0];
    if (pts) {
      const top = pts[10],
        chin = pts[152],
        a = pts[33],
        b = pts[263];
      lastFace = {
        x: 1 - pts[1].x,
        y: (top.y + chin.y) / 2,
        size: Math.hypot((top.x - chin.x) * ratio, top.y - chin.y),
        roll: -Math.atan2(b.y - a.y, (b.x - a.x) * ratio),
        shapes: Object.fromEntries((r.faceBlendshapes[0]?.categories ?? []).map((c) => [c.categoryName, c.score])),
      };
      faceSeen = at;
      lastBody = null;
    } else lastFace = null;
  }
  if (at - faceSeen > 900) {
    if (!body) void openBody();
    else if (tick % 3 === 1) {
      const p = body.detectForVideo(img, at).landmarks[0];
      const nose = p?.[0];
      lastBody = nose && (nose.visibility ?? 1) > 0.5 ? { x: 1 - nose.x, y: nose.y, size: Math.abs(p[11].y - nose.y) * 1.1 } : null;
    }
  }
  return { at, face: lastFace, hands: lastHands, body: lastBody };
}

let last = 0;
self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  if (m.type === "open") {
    try {
      await open();
      postMessage({ type: "ready" });
    } catch (err) {
      postMessage({ type: "failed", error: String((err as Error)?.message ?? err) });
    }
  } else if (m.type === "points") {
    points = !!m.on;
  } else if (m.type === "picture") {
    const img = m.img as ImageBitmap;
    const t0 = performance.now();
    try {
      last = Math.max(last + 1, m.at); // the models insist on time moving forward
      const frame = look(img, last);
      postMessage({ type: "seen", frame, ms: performance.now() - t0 });
    } catch (err) {
      postMessage({ type: "seen", frame: { at: m.at, face: null, hands: [], body: null }, ms: performance.now() - t0, error: String((err as Error)?.message ?? err) });
    } finally {
      img.close();
    }
  }
};
