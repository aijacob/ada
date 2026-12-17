import type { AdaConfig } from "../config.js";
import type { Character } from "../types.js";

/** Server-side speech for characters that use OpenAI or ElevenLabs voices. Returns MP3. */
const brain = (cfg: AdaConfig, id: string) => cfg.brains.find((b) => b.id === id);

export async function synthesize(cfg: AdaConfig, c: Character, text: string): Promise<{ audio: ArrayBuffer; type: string }> {
  const clean = text.slice(0, 2000);
  if (c.voice.engine === "elevenlabs") {
    if (!cfg.elevenlabs.apiKey) throw new Error("ElevenLabs key is not set");
    const voice = encodeURIComponent(c.voice.voice || "21m00Tcm4TlvDq8ikWAM");
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": cfg.elevenlabs.apiKey, "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({ text: clean, model_id: "eleven_turbo_v2_5" }),
    });
    if (!res.ok) throw new Error(`ElevenLabs error ${res.status}`);
    return { audio: await res.arrayBuffer(), type: "audio/mpeg" };
  }
  if (c.voice.engine === "openai") {
    const key = brain(cfg, "openai")?.apiKey;
    if (!key) throw new Error("OpenAI key is not set");
    const res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: "gpt-4o-mini-tts", voice: c.voice.voice || "alloy", input: clean, speed: c.voice.rate, response_format: "mp3" }),
    });
    if (!res.ok) throw new Error(`OpenAI speech error ${res.status}`);
    return { audio: await res.arrayBuffer(), type: "audio/mpeg" };
  }
  throw new Error("This character speaks with the browser voice");
}

/**
 * Transcribe recorded audio with any OpenAI-compatible Whisper endpoint.
 * `hints` (nearby file names) and `language` make names and non-English speech come out right.
 */
export async function transcribe(cfg: AdaConfig, audio: Buffer, mime: string, o: { hints?: string; language?: string } = {}): Promise<string> {
  // Groq and OpenAI both serve Whisper; Groq's is free-tier friendly and fast.
  const groq = brain(cfg, "groq");
  const oa = brain(cfg, "openai");
  const pick = groq?.apiKey ? { baseUrl: groq.baseUrl, apiKey: groq.apiKey, model: "whisper-large-v3-turbo" } : oa?.apiKey ? { baseUrl: oa.baseUrl, apiKey: oa.apiKey, model: "whisper-1" } : null;
  if (!pick) throw new Error("No speech-to-text service is configured (add a Groq or OpenAI key)");
  const form = new FormData();
  const ext = mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "mp4" : mime.includes("wav") ? "wav" : "webm";
  form.append("file", new Blob([new Uint8Array(audio)], { type: mime }), `speech.${ext}`);
  form.append("model", process.env.ADA_STT_MODEL || pick.model);
  if (o.language) form.append("language", o.language);
  if (o.hints) form.append("prompt", o.hints.slice(0, 800));
  const res = await fetch(pick.baseUrl.replace(/\/+$/, "") + "/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${pick.apiKey}` },
    body: form,
  });
  if (!res.ok) throw new Error(`transcription error ${res.status}`);
  const j: any = await res.json();
  return String(j.text ?? "").trim();
}
