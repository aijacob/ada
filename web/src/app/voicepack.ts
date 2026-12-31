/** One of her voices as the installer carries it (desktop/scripts/voicepack.mjs), back to the table her voice model reads. */
export function unpackVoice(packed: ArrayBuffer): Float32Array {
  const COLS = 256, scale = new Float32Array(packed, 0, COLS), n = (packed.byteLength - COLS * 4) / 2, rows = n / COLS, low = new Uint8Array(packed, COLS * 4, n), high = new Uint8Array(packed, COLS * 4 + n, n), out = new Float32Array(n);
  for (let c = 0, k = 0; c < COLS; c++) {
    let v = 0;
    for (let r = 0; r < rows; r++, k++) {
      v = ((v + low[k] + high[k] * 256) << 16) >> 16;
      out[r * COLS + c] = (v / 32767) * scale[c];
    }
  }
  return out;
}
