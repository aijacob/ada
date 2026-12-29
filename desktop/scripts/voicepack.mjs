// Her voices, packed for the installer. Each is a table of 510 rows (one for every length of sentence) and
// 256 numbers; a row hardly differs from the one before it. So: the largest number of each column, then for
// each column the steps from row to row in 16 bits, all low bytes first and then all high ones. That packs to
// an eighth of the size, and what comes out is within 1/65000 of a column's range. web/src/app/voicepack.ts
// puts them together again.
const COLS = 256;
export function packVoice(buffer) {
  const a = new Float32Array(buffer), rows = a.length / COLS, scale = new Float32Array(COLS), low = new Uint8Array(a.length), high = new Uint8Array(a.length);
  if (!Number.isInteger(rows)) throw new Error("not a voice");
  for (let i = 0; i < a.length; i++) scale[i % COLS] = Math.max(scale[i % COLS], Math.abs(a[i]));
  for (let c = 0, k = 0; c < COLS; c++) {
    let was = 0;
    for (let r = 0; r < rows; r++, k++) {
      const v = scale[c] ? Math.round((a[r * COLS + c] / scale[c]) * 32767) : 0, d = (v - was) & 0xffff;
      low[k] = d & 255;
      high[k] = d >> 8;
      was = v;
    }
  }
  return Buffer.concat([Buffer.from(scale.buffer), low, high]);
}
