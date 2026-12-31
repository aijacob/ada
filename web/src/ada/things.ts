/**
 * What she keeps by her for quiet moments: a games console, her phone, books, a tablet to draw on, a
 * laptop, headphones, a ukulele, a puzzle cube, and something to eat and drink. Every picture is drawn
 * for her from the side (she sits in the beanbag) and from the front (what you see is its back).
 */
import type { Face } from "./acts";
import { moved, type HandLike } from "./fingers";
import type { Pose } from "./her";
import { mix, step } from "./gl";

/** where each picture is on things.webp: x, y, width, height, in the painting's own pixels */
export const THINGS: Record<string, [number, number, number, number]> = { book2F: [462, 268, 226, 163], book2S: [388, 444, 128, 156], book3F: [692, 268, 226, 163], book3S: [520, 444, 128, 156], bookF: [232, 268, 226, 163], bookS: [256, 444, 128, 156], bowl: [826, 444, 133, 156], consoleF: [756, 605, 204, 95], consoleS: [463, 605, 112, 112], cube: [2, 763, 74, 78], drink: [762, 444, 60, 156], glass: [687, 605, 65, 96], laptopF: [2, 444, 250, 157], laptopS: [2, 268, 226, 172], mug: [579, 605, 104, 100], phoneF: [392, 605, 67, 128], phoneS: [345, 605, 43, 132], phonesF: [578, 2, 268, 245], phonesS: [2, 2, 138, 262], popcorn: [2, 605, 129, 154], tabletF: [135, 605, 206, 143], tabletS: [652, 444, 106, 156], uke: [144, 2, 430, 261] };
export const THINGS_SIZE: [number, number] = [1024, 843];

export type Where = "bag" | "floor" | "edge" | "stand";
/** How she holds it from the front: the middle of the thing, and where each wrist goes (all on her chest, in painting pixels). */
export interface Grip { at: [number, number]; w1: [number, number]; w2: [number, number]; h1?: number; h2?: number; /** forearms rolled and wrists bent, when it isn't the usual way */ r1?: number; b1?: number; r2?: number; b2?: number; /** what her fingers do */ hands?: [HandLike, HandLike]; /** fingers behind it, thumbs in front */ wrap?: boolean; tilt?: number; size?: number; flip?: boolean; /** drawn over her hands instead of under them */ over?: boolean }
export interface Pastime {
  id: string;
  label: string;
  /** the picture, without its S (side) or F (front); several to choose from, or none */
  art: string[];
  /** how often she reaches for it by herself, and where it can be done */
  often: number;
  where: Where[];
  /** lying in the bag */
  bag: (t: number) => Partial<Pose>;
  /** what her fingers do with it: the right hand, the left */
  fingers?: (t: number) => [HandLike, HandLike];
  /** the same in the beanbag, where you see the back of her right hand */
  side?: (t: number) => [HandLike, HandLike];
  /** seen from the front: t seconds, and how far down her lap is (0 standing, 1 sitting) */
  front?: (t: number, lap: number) => { grip: Grip; pose?: Partial<Pose> };
  face?: (t: number) => Face;
  /** her eyes are on it */
  eyes?: boolean;
  /** what rises off it now and then */
  puff?: "note" | "spark" | "heart";
  /** now and then something happens in it */
  moment?: { face: string; say: string[]; puff?: "note" | "spark" | "heart" }[];
}
const two = (at: [number, number], half: number, down: number, more: Partial<Grip> = {}): Grip => ({ at, w1: [at[0] - half, at[1] + down], w2: [at[0] + half, at[1] + down], ...more });
const S = Math.sin;
/** a sip now and then: 0 to 1 */
const sips = (t: number, every = 9) => { const u = (t % every) / every; return step(0.52, 0.6, u) * (1 - step(0.76, 0.84, u)); };
/** one hand to her mouth with a drink, the other at rest */
const drinkFront = (high: number) => (t: number, lap: number): { grip: Grip; pose?: Partial<Pose> } => {
  const k = sips(t), y = mix(mix(660, 640, lap), high, k), x = mix(462, 398, k);
  return { grip: { at: [x, y], w1: [mix(232, 300, lap), mix(826, 742, lap)], w2: [x + 60, y + 24], h2: -8, tilt: -k * 7 }, pose: { tilt: -k * 3, nod: -k * 0.8, look: k * 0.15 } };
};
const drinkBag = (t: number): Partial<Pose> => {
  const k = sips(t);
  return { bag: 1, s1: 34 + k * 24, e1: 78 + k * 40, h1: -6 * k, s2: -16, e2: 44, tilt: k * -5 + S(t * 0.8), nod: 0.4 * (1 - k) };
};
const drinking = (t: number): Face => (sips(t) > 0.5 ? { open: 0.2, mouth: { o: 0.08, r: 0.9 } } : { lips: { content: 0.8, smile: 0.2 } });

/** Hands on either side of a thing she looks at: you see its back, and her fingers lying on it. */
const SIDES: Partial<Grip> = { r1: 60, r2: 60, b1: 52, b2: 52 };
/** 0 to 1 and back, quickly, now and then: a key, a button, a string */
const tap = (t: number, pace: number, k: number) => Math.max(0, S(t * pace + k) * S(t * pace * 0.37 + k * 2.3)) ** 2;
/** Typing: every finger comes down in its own time. */
const keys = (t: number, k: number): HandLike => moved("easy", [1, 26 * tap(t, 9.1, k), 12], [2, 26 * tap(t, 7.7, k + 1.4), 10], [3, 24 * tap(t, 8.3, k + 2.9), 8], [4, 20 * tap(t, 6.1, k + 4.2), 6], [0, 10 * tap(t, 3.1, k + 5), 0]);

export const PASTIMES: Pastime[] = [
  {
    id: "console", label: "Games console", art: ["console"], often: 3.4, where: ["bag", "floor", "edge"], eyes: true,
    fingers: (t) => [moved("easy", [0, 14 * tap(t, 8.3, 0) - 10, 22 * tap(t, 8.3, 0), 8 * S(t * 3.1)], [1, 14 + 16 * tap(t, 5.1, 2), 14], [2, 10, 10], [3, 8, 8], [4, 8, 6]), moved("easy", [0, 14 * tap(t, 9.7, 1) - 10, 22 * tap(t, 9.7, 1), 8 * S(t * 2.3)], [1, 14 + 16 * tap(t, 4.3, 5), 14], [2, 10, 10], [3, 8, 8], [4, 8, 6])],
    side: (t) => [moved("hold", [0, 16 * tap(t, 8.3, 0), 18 * tap(t, 8.3, 0)], [1, 14 * tap(t, 5.1, 2), 0]), "hold"],
    // thumbs going, leaning into the corners
    bag: (t) => ({ bag: 1, s1: 50 + S(t * 1.1) * 2, e1: 62 + S(t * 7.3) * 1.5, h1: 8 + S(t * 9.1) * 4, s2: 45, e2: 66, tilt: 8 + S(t * 1.1) * 3, nod: 1 }),
    front: (t, lap) => ({ grip: two([362 + S(t * 1.1) * 7, mix(700, 655, lap)], 132, 16, { ...SIDES, h1: -14 + S(t * 8.3) * 3, h2: -14 + S(t * 9.7) * 3, tilt: S(t * 1.1) * 5 }), pose: { nod: 1.7, tilt: S(t * 1.1) * 3.2, lean: S(t * 1.1) * 1.6 } }),
    face: (t) => (S(t * 0.37) > 0.55 ? { top: { angry: 0.45, smile: 0.55 }, lips: { confused: 0.55, surprised: 0.25, content: 0.2 } } : { top: { angry: 0.25, smile: 0.75 }, lips: { content: 0.6, confused: 0.4 } }),
    moment: [{ face: "grin", say: ["Yes! New high score!", "Got it!", "Level up!"], puff: "spark" }, { face: "worried", say: ["Nooo, so close.", "One more try."] }],
  },
  {
    id: "phone", label: "Phone", art: ["phone"], often: 3, where: ["bag", "floor", "edge", "stand"], eyes: true,
    fingers: (t) => ["easy", moved("easy", [0, 16 * step(0.3, 0.9, S(t * 1.9)) - 10, 16 * step(0.3, 0.9, S(t * 1.9)), 6]) ],
    side: (t) => [moved("hold", [0, 18 * step(0.3, 0.9, S(t * 1.9)), 14 * step(0.3, 0.9, S(t * 1.9))]), "hold"],
    bag: (t) => { const up = step(0.92, 0.99, S(t * 0.31)); return { bag: 1, s1: 52, e1: 62 + S(t * 5.2) * 1.2, h1: 6 + S(t * 6.1) * 3, s2: 46, e2: 66, tilt: 7 - up * 9 + S(t * 0.8), nod: 1 - up }; },
    front: (t, lap) => ({ grip: two([362, mix(660, 640, lap)], 84, 40, { ...SIDES, h1: -24, h2: -24 + S(t * 1.9) * 3 }), pose: { nod: 1.6, tilt: 3 + S(t * 0.5) * 1.6 } }),
    face: (t) => (S(t * 0.29) > 0.6 ? { as: "smile", blush: 0.2 } : { lips: "content" }),
    moment: [{ face: "laugh", say: ["Haha, this cat video!", "Hehe."] }, { face: "love", say: ["Aww, look at this one."], puff: "heart" }],
  },
  {
    id: "book", label: "Book", art: ["book", "book2", "book3"], often: 3.2, where: ["bag", "floor", "edge"], eyes: true,
    fingers: (t) => { const page = Math.max(0, S(t * 0.42) - 0.93) * 14; return ["flat", moved("flat", [1, 26 * page, 20 * page], [2, 20 * page, 16 * page])]; },
    bag: (t) => { const page = Math.max(0, S(t * 0.42) - 0.93) * 14; return { bag: 1, s1: 56 - page * 8, e1: 58 + page * 12, h1: 4, s2: 50, e2: 64, tilt: 5 + S(t * 0.35) * 1.4, nod: 0.9 }; },
    front: (t, lap) => { const page = Math.max(0, S(t * 0.42) - 0.93) * 14; return { grip: two([362, mix(690, 640, lap)], 136, 36, { ...SIDES, h1: -24, h2: -24 + page * 34, tilt: S(t * 0.4) * 1.2 }), pose: { nod: 1.6, tilt: S(t * 0.33) * 2.4 } }; },
    face: (t) => ({ gx: S(t * 1.25) * 0.4, gy: 0.75, open: 0.86, lips: S(t * 0.21) > 0.4 ? { content: 0.7, smile: 0.3 } : { content: 0.8, confused: 0.2 } }),
    moment: [{ face: "surprised", say: ["Ooh, plot twist."] }, { face: "tender", say: ["This is such a good chapter."] }],
  },
  {
    id: "tablet", label: "Drawing tablet", art: ["tablet"], often: 1.8, where: ["bag", "floor"], eyes: true,
    fingers: (t) => ["flat", moved("flat", [1, 6 * S(t * 3.7), 5 * S(t * 4.9)])],
    bag: (t) => ({ bag: 1, s1: 46 + S(t * 2.3) * 2, e1: 64 + S(t * 3.7) * 4, h1: 8 + S(t * 4.9) * 6, s2: 44, e2: 66, tilt: 8 + S(t * 0.6) * 2, nod: 1 }),
    front: (t) => ({ grip: { at: [352, 650], w1: [226, 676], w2: [492 + S(t * 2.3) * 5, 676 + S(t * 3.7) * 5], ...SIDES, h1: -14, h2: -20 + S(t * 4.9) * 4, tilt: -4 }, pose: { nod: 1.7, tilt: 4 + S(t * 0.6) * 2 } }),
    face: (t) => (S(t * 0.33) > 0.3 ? { open: 0.88, top: { angry: 0.2, smile: 0.8 }, lips: { skeptical: 0.6, confused: 0.4 } } : { lips: "content" }),
    moment: [{ face: "happy", say: ["I drew the cat!"], puff: "heart" }],
  },
  {
    id: "laptop", label: "Laptop", art: ["laptop"], often: 1.4, where: ["bag", "floor"], eyes: true,
    fingers: (t) => [keys(t, 0), keys(t, 7)],
    side: (t) => [keys(t, 0), keys(t, 7)],
    bag: (t) => ({ bag: 1, s1: 30, e1: 10 + S(t * 8.3) * 1.2, h1: -12, b1: 14, s2: 26, e2: 8, h2: -10, b2: 14, tilt: 6 + S(t * 0.5), nod: 0.9 }),
    front: (t) => ({ grip: { at: [362, 628], w1: [286, 652 + S(t * 9.1) * 4], w2: [438, 652 + S(t * 10.7) * 4], h1: 4, h2: 4, over: true }, pose: { nod: 1.5, tilt: S(t * 0.5) * 2 } }),
    face: () => ({ open: 0.92, top: { angry: 0.18, smile: 0.82 }, lips: { content: 0.7, confused: 0.3 } }),
    moment: [{ face: "happy", say: ["And... send.", "It works!"], puff: "spark" }],
  },
  {
    id: "cube", label: "Puzzle cube", art: ["cube"], often: 1.4, where: ["bag", "floor", "edge", "stand"], eyes: true,
    fingers: (t) => [moved("pinch", [1, 12 * S(t * 4.3), 0], [2, 10 * S(t * 4.3 + 1), 0]), moved("pinch", [1, -12 * S(t * 4.3), 0], [2, 10 * S(t * 4.3 + 2), 0])],
    side: (t) => [moved("hold", [1, 14 * S(t * 4.3), 0], [2, 10 * S(t * 4.3 + 1), 0]), "hold"],
    bag: (t) => ({ bag: 1, s1: 48, e1: 66 + S(t * 3.1) * 4, h1: 6 + S(t * 4.3) * 14, s2: 42, e2: 70, tilt: 7 + S(t * 0.6) * 2, nod: 1 }),
    front: (t, lap) => ({ grip: two([362, mix(668, 630, lap)], 92, 26, { ...SIDES, h1: -16 + S(t * 4.3) * 12, h2: -16 - S(t * 4.3) * 12, tilt: S(t * 4.3) * 13 }), pose: { nod: 1.6, tilt: -4 + S(t * 0.6) * 2 } }),
    face: (t) => (S(t * 0.4) > 0 ? { open: 0.85, top: { angry: 0.4, skeptical: 0.3, smile: 0.3 }, lips: { skeptical: 0.6, confused: 0.4 } } : { lips: "content" }),
    moment: [{ face: "grin", say: ["Solved it!"], puff: "spark" }, { face: "thinking", say: ["Hmm, one side left."] }],
  },
  {
    id: "uke", label: "Ukulele", art: ["uke"], often: 1.6, where: ["floor", "edge", "stand"], puff: "note",
    fingers: (t) => { const chord = Math.floor(t / 1.96) % 4, down = S(t * 2 * Math.PI * 1.02); return [moved("loose", [0, 0, 0], [1, 14 - 22 * down, -6], [2, 10 - 18 * down, 0], [3, 6 - 12 * down, 0]), moved("grip", [1, chord === 1 ? -22 : 0, chord === 3 ? -24 : 0], [2, chord === 2 ? -26 : 2, 0], [3, chord === 0 ? -24 : 4, 0], [4, chord === 3 ? 0 : -34, -20])]; },
    bag: () => ({ bag: 1 }),
    front: (t, lap) => {
      const y = mix(712, 668, lap), beat = S(t * 2 * Math.PI * 1.5);
      return { grip: { at: [390, y - 26], w1: [300, y - 34 + beat * 13], w2: [520, y - 40], h1: 6 + beat * 9, h2: -46 + S(t * 1.5) * 6, flip: true, tilt: S(t * 1.6) * 1.4 }, pose: { nod: 0.5 + Math.max(0, beat) * 0.35, tilt: 5 + S(t * Math.PI * 0.75) * 4, lean: S(t * Math.PI * 0.75) * 1.8 } };
    },
    face: (t) => (S(t * 0.45) > 0.1 ? { lids: { content: 0.6, laugh: 0.4 }, lips: "content" } : { lips: { content: 0.7, smile: 0.3 } }),
  },
  {
    id: "music", label: "Headphones", art: ["phones"], often: 2.2, where: ["bag", "floor", "edge", "stand"], puff: "note",
    fingers: (t) => { const beat = S(t * 2 * Math.PI * 1.02); return [moved("loose", [1, 14 * Math.max(0, beat), 0], [2, 10 * Math.max(0, S(t * 6.4 - 0.5)), 0]), "loose"]; },
    side: (t) => { const beat = S(t * 2 * Math.PI * 1.02); return [moved("loose", [1, 14 * Math.max(0, beat), 0], [2, 10 * Math.max(0, S(t * 6.4 - 0.5)), 0]), "loose"]; },
    bag: (t) => { const beat = S(t * 2 * Math.PI * 1.02); return { bag: 1, s1: 4, e1: 40 + beat * 6, h1: 8 + beat * 7, s2: -14, e2: 40, tilt: 1 + beat * 3.4, nod: 0.4 + beat * 0.7, tap: Math.max(0, beat) }; },
    face: (t) => (S(t * 0.3) > -0.2 ? { lids: "content", lips: "content" } : { lips: { content: 0.7, smile: 0.3 } }),
  },
  {
    id: "popcorn", label: "Popcorn", art: ["popcorn"], often: 1.4, where: ["bag", "floor", "edge"],
    fingers: (t) => { const k = sips(t, 5); return ["hold", k > 0.15 && k < 0.9 ? "pinch" : { loose: 0.6, pinch: 0.4 }]; },
    side: (t) => { const k = sips(t, 5); return [k > 0.15 && k < 0.9 ? "pinch" : { loose: 0.6, pinch: 0.4 }, "hold"]; },
    bag: (t) => { const k = sips(t, 5); return { bag: 1, s1: 6 + k * 48, e1: 58 + k * 56, h1: 4 - k * 8, s2: -4, e2: 52, tilt: k * 3, nod: 0.4 * k }; },
    front: (t, lap) => { const k = sips(t, 5), y = mix(700, 650, lap); return { grip: { at: [338, y], w1: [276, y + 44], w2: [mix(420, 398, k), mix(y - 24, 440, k)], h1: 16, h2: mix(26, 10, k) }, pose: { nod: k * 0.6 } }; },
    face: (t) => { const k = (t % 5) / 5; return k > 0.8 || k < 0.25 ? { lids: "grin", mouth: { o: 0.06 + 0.06 * S(t * 14), r: 0.5 } } : k > 0.55 ? { mouth: { o: 0.45 } } : { lips: "content" }; },
  },
  { id: "mug", fingers: () => ["loose", "hold"], label: "Coffee", art: ["mug"], often: 1.6, where: ["bag", "floor", "edge", "stand"], bag: drinkBag, front: drinkFront(420), face: drinking },
  { id: "drink", fingers: () => ["loose", "hold"], label: "Iced tea", art: ["drink"], often: 1.4, where: ["bag", "floor", "edge", "stand"], bag: drinkBag, front: drinkFront(456), face: drinking, moment: [{ face: "happy", say: ["Mmm, so good."] }] },
  { id: "bowl", fingers: (t) => ["easy", moved("pinch", [1, 8 * sips(t, 6), 0], [2, 10 * sips(t, 6), 0])], label: "Noodles", art: ["bowl"], often: 0.7, where: ["bag", "floor"], bag: (t) => { const k = sips(t, 6); return { bag: 1, s1: 36 + k * 14, e1: 64 + k * 26, h1: 2, s2: 30, e2: 58 + k * 16, tilt: 4 + k * 4, nod: 0.7 }; }, front: (t) => { const k = sips(t, 6); return { grip: two([362, 618 - k * 62], 92, 88, { r1: 96, r2: 60, b1: 18, b2: 30, h1: -34, h2: -30 }), pose: { nod: 0.8 + k * 0.6 } }; }, face: (t) => { const k = (t % 6) / 6; return k > 0.84 || k < 0.3 ? { lids: "grin", mouth: { o: 0.06 + 0.05 * S(t * 13), r: 0.6 } } : { lips: "content" }; } },
  { id: "easy", label: "Nothing", art: [], often: 2.2, where: ["bag"], bag: (t) => ({ bag: 1, s1: -8, e1: 42 + S(t * 0.8) * 2, h1: 6, s2: -20, e2: 46, tilt: -5 + S(t * 0.8) * 1.4, tap: Math.max(0, S(t * 1.7)) * 0.7 }), face: (t) => (S(t * 0.23) > 0.2 ? { as: "content" } : { lips: "content" }) },
  { id: "lap", label: "The cat", art: [], often: 2, where: ["bag"], bag: (t) => ({ bag: 1, s1: 20, e1: 26, h1: 10, s2: 2, e2: 40, tilt: 9 + S(t * 0.8), nod: 1.2 }), eyes: true, face: () => ({ lids: "grin", lips: { content: 0.7, smile: 0.3 } }) },
];
/** A glass at her lips, for this many seconds. */
export const drink = (t: number): { grip: Grip; tilt: number } => {
  const k = step(0, 0.7, t) * (1 - step(5, 5.8, t));
  return { grip: { at: [mix(470, 380, k), mix(640, 398, k)], w1: [232, 826], w2: [mix(520, 432, k), mix(668, 438, k)], h2: -14, tilt: -14 * k }, tilt: -4 * k };
};
/** What she shows you when it is time for something good for you. Seconds since she began, and how it looks. */
export const NUDGES: Record<string, { use: string; pose?: (t: number) => Partial<Pose>; face?: string; puff?: "drop" | "heart" | "z" }> = {
  water: { use: "glass", puff: "drop" },
  // arms up, over to one side, over to the other
  rest: { use: "", pose: (t) => { const u = (t % 7) / 7, up = step(0, 0.14, u) * (1 - step(0.8, 0.95, u)), over = S((u - 0.2) * Math.PI * 2) * step(0.18, 0.28, u) * (1 - step(0.7, 0.8, u)); return { s1: 168 * up, e1: 8 * up, s2: 168 * up, e2: 8 * up, lean: over * 15, tilt: over * 8, hip: -over * 16, up: 8 * up, sq: 0.02 * up }; }, face: "smile" },
  eyes: { use: "", pose: (t) => ({ s1: 88, e1: 120, r1: -90, h1: 12, f1: 1, s2: 12, e2: -96, f2: 1, tilt: -4 + S(t * 0.6) * 3, look: 0.7, lean: 3 }), face: "curious" },
  posture: { use: "", pose: (t) => { const k = 0.5 + 0.5 * S(t * 1.6); return { shrug: k, up: 5 * (1 - k), s1: 14, e1: -98, f1: 1, s2: 14, e2: -98, f2: 1, sq: 0.02 * (1 - k), nod: -0.4 }; }, face: "proud" },
  meal: { use: "bowl", face: "happy" },
  sleep: { use: "", pose: (t) => { const u = (t % 6) / 6, y = step(0.1, 0.28, u) * (1 - step(0.62, 0.8, u)); return { reach: y, tilt: 6 + 4 * y, nod: 0.6 - y }; }, face: "sleepy", puff: "z" },
};
/** The glass of water she holds out to you when it is time for one. */
export const WATER: Pastime = { id: "glass", label: "Water", art: ["glass"], often: 0, fingers: () => ["loose", "hold"], where: ["stand", "floor", "edge", "bag"], bag: drinkBag, front: drinkFront(424), face: drinking };
export const pastime = (id: string) => (id === "glass" ? WATER : PASTIMES.find((p) => p.id === id));

/** how it lies in her near hand, seen from the side: along, down, turned, size */
export const SIDE_GRIP: Record<string, [number, number, number, number]> = { console: [30, -6, -12, 1], phone: [34, 4, -20, 0.98], book: [44, -6, -8, 1], tablet: [38, -8, -14, 1], cube: [26, -6, 8, 1], mug: [30, -6, 0, 1], drink: [26, -26, 4, 0.92], glass: [28, -8, 0, 1], bowl: [30, -12, -4, 0.9] };
/** and what rests on her lap there: how far along her thigh, how high above it, turned, size */
export const LAP_GRIP: Record<string, [number, number, number, number]> = { laptop: [0.78, 146, 0, 1], popcorn: [0.3, 138, -4, 0.92] };
