/* Shared shapes for characters, scenes, memory and cortex events. */

export type Mood = "calm" | "joy" | "curious" | "focused" | "concerned" | "playful";
export const MOODS: Mood[] = ["calm", "joy", "curious", "focused", "concerned", "playful"];

export type HairStyle = "long" | "flow" | "bob" | "short" | "bun" | "none";
export type Build = "feminine" | "masculine" | "neutral";

/** Everything the renderer needs to draw a character's light figure. */
export interface Appearance {
  build: Build;
  hair: HairStyle;
  hairLength: number; // 0..1
  hairVolume: number; // 0..1
  shoulderWidth: number; // 0..1
  headSize: number; // 0..1
  halo: boolean;
  palette: {
    core: string; // the hottest line colour, usually near white
    primary: string;
    accent: string;
    background: string;
  };
  glow: number; // 0..1
  /** 0..1 how strongly the wind moves the hair. */
  wind: number;
  dust: number; // 0..1
  /** Optional custom silhouette: SVG path data, drawn instead of the generated figure. */
  svgPaths?: string[];
}

export interface Voice {
  engine: "kokoro" | "lively" | "browser" | "openai" | "elevenlabs";
  /** Kokoro voice id (af_heart...), browser voice name fragment, OpenAI voice id, or ElevenLabs voice id. */
  voice: string;
  /** Browser voice to use while the natural voice is still loading, or if it can't run. */
  fallback?: string;
  rate: number;
  pitch: number;
  /** how she paces what she says: steady, lively or warm */
  manner?: "steady" | "lively" | "warm";
}

export interface Persona {
  role: string;
  description: string;
  traits: string[];
  speakingStyle: string;
  expertise: string[];
  boundaries: string;
  greeting: string;
  /** small things about her that she can share in conversation: what she likes, how she is */
  about?: string[];
}

export interface Character {
  id: string;
  name: string;
  tagline: string;
  persona: Persona;
  voice: Voice;
  model?: { provider?: string; model?: string; temperature?: number };
  appearance: Appearance;
  memory: { enabled: boolean; shareWithScene: boolean };
  tools: string[];
}

export type ConductorMode = "direct" | "auto" | "roundtable";

export interface Scene {
  id: string;
  name: string;
  characters: string[]; // character ids, left to right
  mode: ConductorMode;
  maxSpeakers: number; // for roundtable
}

export type MemoryKind = "fact" | "episode" | "insight" | "pinned";

export interface MemoryItem {
  id: string;
  text: string;
  kind: MemoryKind;
  /** "shared" or "character:<id>" */
  scope: string;
  importance: number; // 1..10
  createdAt: number;
  lastAccessed: number;
  accessCount: number;
  embedding: number[];
  embedder: string;
  source?: string;
}

export interface Turn {
  id: string;
  speaker: string; // "user" or a character id
  text: string;
  ts: number;
  /** a hard moment: kept for this conversation only, never filed, summarised or remembered */
  hush?: boolean;
}

/** Events the cortex streams to the client. */
export type CortexEvent =
  | { type: "route"; turnId: string; speakers: string[]; reason: string }
  | { type: "trace"; turnId: string; characterId?: string; stage: string; detail: string }
  | { type: "speaking"; turnId: string; characterId: string; /** say all of it, at this pace (1 is normal) */ full?: boolean; pace?: number }
  | { type: "token"; turnId: string; characterId: string; text: string }
  | { type: "expression"; turnId: string; characterId: string; kind: string; value: string }
  | { type: "tool"; turnId: string; characterId: string; name: string; args: unknown; result: string; images?: string[] }
  | { type: "reply"; turnId: string; characterId: string; text: string }
  | { type: "memory"; added: Pick<MemoryItem, "id" | "text" | "kind" | "scope" | "importance">[] }
  | { type: "brain"; turnId: string; characterId: string; label: string; fallbackFrom?: string; reason?: string }
  | { type: "approval"; id: string; characterId: string; title: string; detail: string; always?: boolean; countdown?: number; level?: "normal" | "risky" | "critical"; code?: string; prompt?: string }
  /** A short line from ADA herself: spoken and captioned, not part of the conversation. */
  | { type: "say"; characterId: string; text: string; /** shown with it and never spoken (a password she made) */ show?: string }
  /**
   * What comes with a reply from the companion: things to tap, the card with the numbers, lines to say in time
   * (an exercise, first aid), a breath to follow, a beat to push to. `open` means she is waiting for an answer, so
   * the next words are for her without her name.
   */
  | { type: "home"; show?: { id: string; name: string }[]; close?: boolean }
  | ({ type: "world" } & import("./world/index.js").WorldView)
  | { type: "care"; characterId: string; open: boolean; safety?: boolean; choices?: { label: string; say: string }[]; card?: { place: string; emergency: string; lines: [string, string][]; directory: string }; beats?: { text: string; wait: number }[]; then?: { text: string; choices?: { label: string; say: string }[] }; breathe?: { name: string; in: number; hold: number; out: number; rest: number; seconds: number }; beat?: number }
  /** "Take meeting notes" / "stop the notes": the window with the microphone does it. */
  | { type: "meeting"; action: "start" | "stop" }
  /** "Open your settings": one of her own panels, opened (or closed) in her window. */
  | { type: "panel"; characterId: string; panel: string; tab?: string; close?: boolean; say: string }
  | { type: "approval-closed"; id: string; ok: boolean }
  | { type: "done"; turnId: string }
  | { type: "error"; turnId?: string; message: string };
