/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * Hears an out-breath through the microphone (the soft rush of air), so a breathing exercise can answer to you.
 * The sound is looked at as it arrives and thrown away: nothing is recorded, kept or sent.
 *
 * A microphone has its own gain, so a fixed loudness threshold fails. This measures the energy in the breath band
 * above a slowly adapting floor of the room, and how flat the spectrum is: breath is noise and flat, speech and
 * music are tonal.
 */
export interface BreathSense {
  exhaling: () => boolean;
  level: () => number;
  ready: () => boolean;
  stop: () => void;
}

export async function breathSense(margin = 6.5): Promise<BreathSense> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }).catch(() => navigator.mediaDevices.getUserMedia({ audio: true }));
  const c = new AudioContext();
  await c.resume().catch(() => {});
  const src = c.createMediaStreamSource(stream);
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 70;
  const an = c.createAnalyser();
  an.fftSize = 2048;
  an.smoothingTimeConstant = 0.25;
  src.connect(hp);
  hp.connect(an); // never to the speakers
  const bins = new Float32Array(an.frequencyBinCount);
  const hz = c.sampleRate / an.fftSize;
  const lo = Math.max(1, Math.round(120 / hz));
  const hi = Math.min(bins.length - 1, Math.round(5500 / hz));
  const flo = Math.round(300 / hz);
  const fhi = Math.min(bins.length - 1, Math.round(4000 / hz));
  const t0 = performance.now();
  const calib: number[] = [];
  let floor: number | null = null;
  let e = -120;
  let out = false;
  let above = 0;
  let below = 0;
  const tick = setInterval(() => {
    an.getFloatFrequencyData(bins);
    let p = 0;
    let lg = 0;
    let ar = 0;
    let fn = 0;
    for (let i = lo; i <= hi; i++) {
      const pw = 10 ** ((Number.isFinite(bins[i]) ? bins[i] : -140) / 10);
      p += pw;
      if (i >= flo && i <= fhi) (lg += Math.log(pw + 1e-14)), (ar += pw), fn++;
    }
    e = 10 * Math.log10(p / (hi - lo + 1) + 1e-14);
    const flat = fn ? Math.exp(lg / fn) / (ar / fn + 1e-14) : 0; // 0 tonal, 1 white noise
    if (performance.now() - t0 < 1500) return void calib.push(e);
    if (floor === null) floor = calib.sort((a, b) => a - b)[Math.floor(calib.length / 2)] ?? e;
    const thr = floor + margin;
    if (e > thr && flat > 0.06) {
      above += 50;
      below = 0;
      if (above >= 100) out = true;
    } else {
      above = 0;
      below += 50;
      if (e < thr - 1.5 && below >= 250) out = false;
    }
    // the floor follows the room: down quickly, up very slowly, and never while breathing out
    if (e < floor) floor += (e - floor) * 0.08;
    else if (!out && e < floor + 3) floor += (e - floor) * 0.01;
  }, 50);
  return {
    exhaling: () => out,
    level: () => (floor === null ? 0 : Math.max(0, Math.min(1, (e - floor) / (margin * 1.7)))),
    ready: () => floor !== null,
    stop: () => {
      clearInterval(tick);
      stream.getTracks().forEach((t) => t.stop());
      void c.close();
    },
  };
}
