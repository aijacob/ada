/**
 * How somebody is built: where the joints are on their painting. Everything that was once measured on ADA (a grip, the height at which
 * cloth starts to give) is asked for by her heights and translated to the one it is drawn on.
 */
export type P = [number, number];
export interface Build {
  /** facing you: middle, waist, neck; shoulders, elbows, wrists; hips, knees, ankles (1 on your left, 2 on your right) */
  F: Record<"root" | "waist" | "neck" | "s1" | "e1" | "w1" | "s2" | "e2" | "w2" | "h1" | "k1" | "a1" | "h2" | "k2" | "a2", P>;
  /** from the side, and what of the foot touches the floor */
  D: Record<"hip" | "waist" | "neck" | "sh" | "el" | "wr" | "knee" | "ankle" | "heel" | "ball" | "toe", P>;
  /** the middle of each of the four paintings */
  mid: Record<"F" | "T" | "S" | "B", number>;
  /** the neck when turned */
  neckT: P;
  /** the middle of the face: facing you, turned, from the side */
  face: Record<"F" | "T" | "S", P>;
  /** heights on ADA, and where the same place is on this one */
  y: [ada: number, here: number][];
  /** each hair piece: its middle, where it starts to hang free and where it ends, and the face it stays clear of */
  mane: Record<string, { mid: number; top: number; end: number; face: [number, number, number, number] | null }>;
  /** how much of the hair moves: long curls all of it, a short cut a little */
  loose: number;
  /** from the wrist to the tip of the middle finger */
  palm: number;
  /** a chin's width to either side of the neck that turns with the head */
  neck: number;
  /** half as wide as her sleeve is, and how far below the shoulder it leaves her side */
  sleeve: number;
  pit: number;
  /** her face on the painting, measured from ADA's: scale and place, facing you, turned and from the side */
  fit?: Record<"F" | "T" | "S", [number, number, number, number, number, number]>;
  /** the whole step fitted to these legs, where it isn't ADA's */
  walk?: import("./moves").Walk;
  /** in the light and in the shade, for the hands */
  skin?: [number, number, number][];
  /** which of the painted mouths shows teeth without being open */
  teeth?: "smile" | "grin";
  /** a painting whose mouth is open here, though it is shut on ADA's */
  gapes?: "wink";
}

export const ADA: Build = {
  F: { root: [362, 846], waist: [362, 768], neck: [363, 446], s1: [241, 512], e1: [221, 671], w1: [214, 829], s2: [485, 512], e2: [507, 671], w2: [512, 829], h1: [302, 846], k1: [309, 1080], a1: [313, 1286], h2: [423, 846], k2: [415, 1080], a2: [413, 1286] },
  D: { hip: [1597, 836], waist: [1602, 766], neck: [1604, 446], sh: [1562, 506], el: [1560, 672], wr: [1592, 832], knee: [1592, 1076], ankle: [1571, 1294], heel: [1548, 1366], ball: [1645, 1366], toe: [1695, 1366] },
  mid: { F: 362, T: 1004, S: 1606, B: 2222 },
  neckT: [1010, 446],
  face: { F: [363, 300], T: [1048, 300], S: [1640, 300] },
  y: [[0, 0], [1400, 1400]],
  mane: {
    hair: { mid: 362, top: 235, end: 545, face: [363, 300, 92, 112] }, hairT: { mid: 1004, top: 235, end: 560, face: [1048, 300, 74, 112] },
    hairS: { mid: 1560, top: 235, end: 610, face: [1690, 300, 62, 118] }, hairB: { mid: 2222, top: 250, end: 610, face: null },
  },
  loose: 1,
  palm: 128,
  neck: 50,
  sleeve: 18,
  pit: 54,
};
/** Mint: a little shorter in the arm, wider in her clothes, a short cut and glasses. */
export const MINT: Build = {
  F: { root: [362, 848], waist: [362, 796], neck: [362, 402], s1: [226, 467], e1: [207, 652], w1: [190, 822], s2: [498, 467], e2: [517, 652], w2: [534, 822], h1: [298, 850], k1: [290, 1085], a1: [291, 1282], h2: [427, 850], k2: [434, 1085], a2: [433, 1282] },
  D: { hip: [1599, 850], waist: [1602, 792], neck: [1604, 402], sh: [1568, 488], el: [1563, 652], wr: [1602, 826], knee: [1578, 1085], ankle: [1561, 1286], heel: [1533, 1360], ball: [1650, 1366], toe: [1700, 1362] },
  mid: { F: 362, T: 1004, S: 1606, B: 2222 },
  neckT: [1004, 402],
  face: { F: [364, 279], T: [1043, 279], S: [1662, 268] },
  y: [[0, 0], [115, 112], [412, 372], [446, 402], [512, 468], [671, 652], [768, 780], [829, 822], [846, 850], [1080, 1085], [1286, 1282], [1368, 1368]],
  mane: {
    hair: { mid: 362, top: 215, end: 372, face: [363, 262, 76, 96] }, hairT: { mid: 1003, top: 215, end: 376, face: [1043, 262, 64, 96] },
    hairS: { mid: 1560, top: 215, end: 372, face: [1690, 270, 56, 100] }, hairB: { mid: 2222, top: 225, end: 376, face: null },
  },
  loose: 0.34,
  palm: 112,
  neck: 46,
  sleeve: 29,
  pit: 46,
  fit: { F: [0.8401, 0.0, 0.0, 0.8401, 58.8713, 26.7459], T: [0.8401, 0.0, 0.0, 0.8401, 162.8293, 26.7824], S: [0.567, 0, 0, 0.555, 724, 103.6] },
  skin: [[110, 66, 46], [180, 123, 91], [206, 148, 112]],
  teeth: "grin",
  gapes: "wink",
  walk: {hip: [14.2, 13.4, 13.1, 12.9, 12.8, 12.7, 12.5, 12.2, 11.8, 11.2, 10.6, 9.9, 9.1, 8.2, 7.1, 6.0, 4.7, 3.3, 1.8, 0.3, -1.1, -2.4, -3.5, -4.4, -5.2, -5.8, -6.3, -6.9, -7.6, -8.7, -9.8, -10.8, -11.5, -11.6, -11.3, -10.3, -8.7, -6.5, -3.9, -1.4, 0.7, 2.0, 2.8, 3.4, 4.4, 6.1, 8.5, 11.3, 14.3, 17.3, 20.0, 22.3, 23.8, 24.6, 24.7, 24.3, 23.7, 22.9, 22.1, 21.0, 19.8, 18.3, 16.8, 15.3], knee: [4.8, 4.8, 5.4, 6.3, 7.3, 8.4, 9.5, 10.5, 11.5, 12.4, 13.1, 13.6, 13.8, 13.9, 13.8, 13.5, 12.9, 11.9, 10.8, 9.6, 8.6, 7.9, 7.5, 7.4, 7.6, 8.1, 8.6, 9.0, 9.1, 8.7, 8.3, 8.2, 8.9, 10.9, 14.0, 18.2, 23.2, 28.9, 34.9, 40.6, 45.6, 49.5, 52.5, 55.0, 57.4, 60.1, 62.6, 64.5, 65.1, 64.1, 61.5, 57.5, 52.3, 46.2, 39.7, 33.4, 27.7, 23.1, 19.2, 15.7, 12.5, 9.6, 7.3, 5.7], ankle: [3.4, 2.6, 1.5, 0.5, -0.3, -0.8, -0.6, 0.1, 1.2, 2.6, 4.0, 5.4, 6.7, 7.8, 8.7, 9.5, 10.2, 10.6, 11.0, 11.2, 11.5, 11.6, 11.7, 11.7, 11.5, 11.2, 10.8, 10.3, 9.6, 9.0, 8.7, 9.3, 11.2, 14.5, 18.0, 20.3, 20.2, 16.8, 10.8, 3.5, -3.9, -10.2, -14.5, -16.5, -16.0, -12.9, -8.0, -2.4, 3.1, 7.5, 10.5, 12.1, 12.1, 10.4, 7.8, 4.8, 2.3, 0.9, 0.5, 0.9, 1.6, 2.5, 3.2, 3.6], toe: [14.0, 11.9, 9.2, 6.5, 4.3, 2.6, 1.4, 0.6, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1, 0.4, 1.0, 1.7, 2.7, 3.9, 5.4, 7.1, 9.1, 11.3, 13.8, 16.5, 19.3, 22.2, 25.1, 27.3, 28.3, 27.6, 24.9, 21.2, 17.6, 14.4, 11.7, 9.5, 7.7, 6.4, 5.5, 5.0, 4.8, 4.9, 5.2, 5.7, 6.3, 7.1, 7.9, 8.8, 9.8, 10.9, 12.2, 13.4, 14.4, 15.1, 15.0], px: [4.0, 3.3, 2.6, 1.8, 1.0, 0.2, -0.6, -1.3, -2.1, -2.9, -3.6, -4.3, -4.9, -5.5, -6.1, -6.6, -7.0, -7.4, -7.6, -7.9, -8.0, -8.1, -8.0, -8.0, -7.8, -7.5, -7.2, -6.8, -6.4, -5.9, -5.3, -4.7, -4.0, -3.3, -2.6, -1.8, -1.0, -0.2, 0.6, 1.3, 2.1, 2.9, 3.6, 4.3, 4.9, 5.5, 6.1, 6.6, 7.0, 7.4, 7.6, 7.9, 8.0, 8.1, 8.0, 8.0, 7.8, 7.5, 7.2, 6.8, 6.4, 5.9, 5.3, 4.7], py: [5.0, 5.5, 5.9, 6.2, 6.5, 6.8, 6.9, 7.0, 7.1, 7.0, 6.9, 6.8, 6.5, 6.2, 5.9, 5.5, 5.0, 4.5, 3.9, 3.3, 2.7, 2.1, 1.4, 0.7, 0.0, -0.7, -1.4, -2.1, -2.7, -3.3, -3.9, -4.5, -5.0, -5.5, -5.9, -6.2, -6.5, -6.8, -6.9, -7.0, -7.1, -7.0, -6.9, -6.8, -6.5, -6.2, -5.9, -5.5, -5.0, -4.5, -3.9, -3.3, -2.7, -2.1, -1.4, -0.7, -0.0, 0.7, 1.4, 2.1, 2.7, 3.3, 3.9, 4.5], stride: 1.136, lean: [-3.17, -2.84, -2.22, -1.57, -0.86, -0.2, 0.2, 0.41, 0.49, 0.45, 0.3, 0.05, -0.24, -0.48, -0.6, -0.63, -0.57, -0.21, 0.38, 0.9, 1.31, 1.52, 1.51, 1.52, 1.55, 1.44, 1.15, 0.76, 0.3, -0.16, -0.51, -0.63], head: [4.63, 4.63, 4.55, 4.41, 3.85, 3.03, 2.48, 2.09, 1.58, 0.98, 0.48, 0.19, 0.04, -0.05, -0.07, -0.01, 0.03, -0.17, -0.5, -0.81, -1.33, -1.81, -1.97, -2.25, -2.86, -3.34, -3.46, -3.29, -2.93, -2.5, -2.14, -1.96], sn: [19.5, 19.2, 18.3, 16.9, 15.2, 13.4, 11.4, 8.9, 5.8, 2.7, 0.1, -2.1, -3.7, -5.0, -5.8, -6.1, -5.8, -4.8, -3.4, -1.6, 0.3, 1.8, 3.1, 4.1, 5.1, 6.5, 8.5, 10.9, 13.1, 14.9, 16.0, 16.5], en: [-13.6, -12.4, -11.0, -9.6, -9.0, -9.7, -11.1, -11.8, -11.8, -11.7, -12.6, -14.7, -17.7, -21.2, -24.6, -27.3, -29.0, -29.1, -27.5, -24.2, -20.1, -16.0, -12.3, -9.0, -6.7, -6.2, -7.4, -9.7, -11.9, -13.3, -13.7, -13.3], sx: [-4.4, -3.4, -2.0, -0.3, 1.6, 3.1, 4.2, 5.1, 6.2, 7.6, 9.4, 11.4, 13.4, 15.1, 16.3, 16.7, 16.2, 15.0, 13.5, 11.8, 9.9, 8.1, 6.2, 4.0, 1.6, -0.9, -3.1, -4.9, -6.2, -7.1, -7.5, -7.4], ex: [-36.4, -32.9, -27.8, -22.1, -16.6, -11.8, -8.1, -5.8, -5.2, -6.5, -9.0, -12.0, -14.6, -16.0, -15.9, -14.1, -10.8, -7.0, -3.8, -1.8, -1.6, -3.6, -7.0, -10.9, -14.7, -18.5, -22.6, -27.0, -31.4, -35.2, -37.9, -38.9]},
};
/** ADA's height as it is on somebody else */
export function heightOn(b: Build): (y: number) => number {
  const m = b.y;
  return (y) => {
    let i = 0;
    while (i < m.length - 2 && y > m[i + 1][0]) i++;
    const [a0, h0] = m[i], [a1, h1] = m[i + 1];
    return h0 + ((y - a0) / (a1 - a0)) * (h1 - h0);
  };
}
