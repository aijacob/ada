/// <reference lib="webworker" />
/**
 * What is in a picture from a camera at home: a person, a car, a dog. One small model (EfficientDet-Lite0, Apache-2.0)
 * running right here. It knows kinds of things; it has no idea who anyone is, and nothing leaves this computer.
 */
import { ObjectDetector } from "@mediapipe/tasks-vision";

const FILE = "efficientdet_lite0.tflite";
const WEB = `https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/${FILE}`;
async function model(): Promise<Uint8Array> {
  for (const url of [`/models/vision/${FILE}`, WEB]) {
    try {
      const cache = url === WEB ? await caches.open("ada-vision").catch(() => null) : null;
      const hit = await cache?.match(url);
      const r = hit ?? (await fetch(url));
      if (!r.ok) continue;
      if (!hit) await cache?.put(url, r.clone()).catch(() => {});
      return new Uint8Array(await r.arrayBuffer());
    } catch {
      /* the next place */
    }
  }
  throw new Error("couldn't get the model");
}
let det: Promise<ObjectDetector> | null = null;
const open = () =>
  (det ??= (async () => {
    const url = "/vision/vision_wasm_module_internal.js";
    (self as any).ModuleFactory = (await import(/* @vite-ignore */ url)).default;
    return ObjectDetector.createFromOptions({ wasmBinaryPath: "/vision/vision_wasm_module_internal.wasm" } as any, { baseOptions: { modelAssetBuffer: await model(), delegate: "CPU" }, runningMode: "IMAGE", scoreThreshold: 0.42, maxResults: 24 });
  })().catch((e) => ((det = null), Promise.reject(e))));

const SEES = new Set(["person", "car", "motorcycle", "bicycle", "truck", "bus", "dog", "cat", "bird"]);
self.onmessage = async (e: MessageEvent<{ id: number; jpg: Blob }>) => {
  const { id, jpg } = e.data;
  try {
    const d = await open();
    const bmp = await createImageBitmap(jpg);
    const found = d.detect(bmp).detections;
    const area = bmp.width * bmp.height;
    bmp.close();
    // a speck in the distance is usually a mistake
    const what = found.filter((x) => SEES.has(x.categories[0]?.categoryName) && (x.boundingBox ? x.boundingBox.width * x.boundingBox.height > area * 0.0025 : true)).map((x) => x.categories[0].categoryName);
    self.postMessage({ id, what });
  } catch (err) {
    self.postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
