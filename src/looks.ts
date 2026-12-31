/**
 * What ADA and Mint can wear: colours for the clothes they have (the top, and what is below it). One list, so the
 * window can draw it and she can say what she has on. Pure.
 */
export interface Outfit {
  id: string;
  name: string;
  /** the top and the trousers, 0 to 1 in each of red, green and blue; null keeps the cloth as it was made */
  top: [number, number, number] | null;
  legs: [number, number, number] | null;
  /** in words: the colour of the top, then of the trousers */
  says: [string, string] | null;
}
export const OUTFITS: Outfit[] = [
  { id: "usual", name: "As always", top: null, legs: null, says: null },
  { id: "forest", name: "Forest", top: [0.13, 0.27, 0.2], legs: [0.52, 0.44, 0.32], says: ["deep green", "sand-coloured"] },
  { id: "wine", name: "Wine", top: [0.36, 0.08, 0.14], legs: [0.1, 0.1, 0.13], says: ["wine red", "black"] },
  { id: "navy", name: "Navy", top: [0.09, 0.15, 0.33], legs: [0.4, 0.42, 0.46], says: ["navy", "grey"] },
  { id: "rust", name: "Rust", top: [0.55, 0.23, 0.11], legs: [0.11, 0.14, 0.24], says: ["rust-orange", "dark blue"] },
  { id: "teal", name: "Teal", top: [0.06, 0.33, 0.35], legs: [0.13, 0.13, 0.16], says: ["teal", "charcoal"] },
  { id: "slate", name: "Slate", top: [0.27, 0.32, 0.4], legs: [0.13, 0.17, 0.3], says: ["slate grey", "dark blue"] },
  { id: "plum", name: "Plum", top: [0.29, 0.13, 0.37], legs: [0.12, 0.1, 0.16], says: ["plum", "nearly black"] },
];
export const outfit = (id: unknown): Outfit => OUTFITS.find((o) => o.id === id) ?? OUTFITS[0];

/** What she has on, in words, for her to know about. */
export function wearing(who: string, id: unknown): string {
  const o = outfit(id), [a, b] = o.says ?? (who === "mint" ? ["black", "black"] : ["black", "dark blue"]);
  return who === "mint" ? `a ${a} hoodie, ${b} joggers and trainers` : `a ${a} jacket over a white printed T-shirt, ${b} ${o.says ? "trousers" : "jeans"} and white trainers`;
}

/** The places she can be seen in, face to face. */
export const PLACES: [string, string][] = [["day", "The time of day"], ["studio", "Studio"], ["sunrise", "Sunrise"], ["dusk", "Dusk"], ["mountains", "Mountains"], ["night", "City at night"], ["plain", "Plain"]];
export const FRAMES = ["body", "portrait", "close"] as const;
export type Frame = (typeof FRAMES)[number];
