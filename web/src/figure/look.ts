/**
 * ADA's look: what stands behind her, whether she is a figure or an orb, and every number of it.
 * Kept in this browser window's storage; the Design dial changes it live, and a look can be
 * copied out as text and loaded again somewhere else.
 */
export interface Look {
  scenery: "himalaya" | "nebula";
  /** the painted ADA with her cat, the figure of light, or an orb */
  body: "ada" | "figure" | "orb";
  ring: boolean;
  // the ring
  ringSize: number;
  ringHeight: number;
  ringLight: number;
  threads: number;
  pace: number;
  smoke: number;
  dust: number;
  // the mountains
  peaks: number;
  contours: number;
  contourLight: number;
  snow: number;
  sunset: number;
  mist: number;
  drift: number;
  // everything
  reaction: number;
  stars: number;
  glow: number;
  size: number;
}

export interface Dial {
  key: { [K in keyof Look]: Look[K] extends number ? K : never }[keyof Look];
  name: string;
  min: number;
  max: number;
  step: number;
}

export const LOOK: Look = {
  scenery: "himalaya",
  body: "figure",
  ring: true,
  ringSize: 1,
  ringHeight: 0,
  ringLight: 1,
  threads: 1,
  pace: 1,
  smoke: 1,
  dust: 1,
  peaks: 1,
  contours: 22,
  contourLight: 1,
  snow: 1,
  sunset: 1,
  mist: 1,
  drift: 1,
  reaction: 1,
  stars: 1,
  glow: 1,
  size: 1,
};

export const DIALS: { group: string; dials: Dial[] }[] = [
  {
    group: "Ring of light",
    dials: [
      { key: "ringSize", name: "Size", min: 0.6, max: 1.5, step: 0.01 },
      { key: "ringHeight", name: "Height", min: -0.4, max: 0.4, step: 0.01 },
      { key: "ringLight", name: "Brightness", min: 0, max: 2, step: 0.02 },
      { key: "threads", name: "How far the threads wander", min: 0, max: 2, step: 0.02 },
      { key: "pace", name: "Speed", min: 0, max: 3, step: 0.05 },
      { key: "smoke", name: "Smoke", min: 0, max: 2.5, step: 0.05 },
      { key: "dust", name: "Star dust", min: 0, max: 2, step: 0.05 },
    ],
  },
  {
    group: "Mountains",
    dials: [
      { key: "peaks", name: "Height", min: 0.4, max: 1.5, step: 0.01 },
      { key: "contours", name: "Contour lines", min: 8, max: 44, step: 1 },
      { key: "contourLight", name: "Line brightness", min: 0, max: 2.5, step: 0.05 },
      { key: "snow", name: "Snow", min: 0, max: 2, step: 0.05 },
      { key: "sunset", name: "Sunset on the summits", min: 0, max: 2, step: 0.05 },
      { key: "mist", name: "Valley mist", min: 0, max: 2, step: 0.05 },
      { key: "drift", name: "Drift", min: 0, max: 3, step: 0.05 },
    ],
  },
  {
    group: "ADA and the whole picture",
    dials: [
      { key: "size", name: "ADA's size", min: 0.7, max: 1.25, step: 0.01 },
      { key: "reaction", name: "Reaction to voices", min: 0, max: 2, step: 0.05 },
      { key: "glow", name: "Glow", min: 0, max: 2, step: 0.05 },
      { key: "stars", name: "Stars", min: 0, max: 3, step: 0.05 },
    ],
  },
];

/** Anything read back (storage, pasted text) becomes a complete, in-range look. */
export function normLook(x: unknown): Look {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const out: Look = { ...LOOK };
  if (o.scenery === "nebula" || o.scenery === "himalaya") out.scenery = o.scenery;
  if (o.body === "orb" || o.body === "figure" || o.body === "ada") out.body = o.body;
  if (typeof o.ring === "boolean") out.ring = o.ring;
  for (const g of DIALS)
    for (const d of g.dials) {
      const v = o[d.key];
      if (typeof v === "number" && Number.isFinite(v)) out[d.key] = Math.min(d.max, Math.max(d.min, v));
    }
  return out;
}

/** Only what differs from the standard look, as text to copy. */
export function lookText(l: Look): string {
  const diff = Object.fromEntries(Object.entries(l).filter(([k, v]) => v !== LOOK[k as keyof Look]));
  return JSON.stringify(diff, null, 1);
}
