import type { Link } from "./api";
import { store } from "./dom";

/**
 * An open model running inside this window with WebGPU (WebLLM). Once loaded,
 * the server's brain chain can use it like any other brain: prompts arrive
 * over the socket and tokens stream back. No key, no install, fully local.
 */
export const IN_WINDOW_MODELS = [
  { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", label: "Qwen 2.5 · 1.5B", size: "1.1 GB", note: "fast, good default" },
  { id: "Qwen2.5-3B-Instruct-q4f16_1-MLC", label: "Qwen 2.5 · 3B", size: "2.0 GB", note: "smarter, still quick" },
  { id: "Llama-3.2-3B-Instruct-q4f16_1-MLC", label: "Llama 3.2 · 3B", size: "2.3 GB", note: "natural conversation" },
  { id: "Phi-3.5-mini-instruct-q4f16_1-MLC", label: "Phi 3.5 mini · 3.8B", size: "2.4 GB", note: "strong reasoning" },
  { id: "gemma-2-2b-it-q4f16_1-MLC", label: "Gemma 2 · 2B", size: "1.6 GB", note: "friendly tone" },
  { id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", label: "Qwen 2.5 · 0.5B", size: "0.4 GB", note: "tiny, for older GPUs" },
];

const WEBLLM_URL = "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.79/+esm";

export class InWindowModel {
  engine: any = null;
  model: string | null = null;
  loading = false;
  progress = 0;
  status = "not loaded";
  onChange: () => void = () => {};
  private active = new Set<string>();

  constructor(private link: Link) {
    link.on("gen", (m) => void this.generate(m));
    link.on("gen-abort", () => this.engine?.interruptGenerate?.());
    link.on("link", (e) => e.up && this.model && this.link.send({ type: "webllm", model: this.model }));
  }

  get supported() {
    return !!(navigator as any).gpu;
  }

  async load(id: string) {
    if (this.loading) return;
    if (!this.supported) {
      this.status = "this browser has no WebGPU";
      return this.onChange();
    }
    this.loading = true;
    this.progress = 0;
    this.status = "downloading…";
    this.onChange();
    try {
      const webllm: any = await import(/* @vite-ignore */ WEBLLM_URL);
      if (this.engine) await this.engine.unload?.();
      this.engine = await webllm.CreateMLCEngine(id, {
        initProgressCallback: (p: any) => {
          this.progress = p.progress ?? 0;
          this.status = String(p.text ?? "").replace(/\[.*?\]\s*/, "").slice(0, 90);
          this.onChange();
        },
      });
      this.model = id;
      this.status = "ready";
      store.set("webllm", id);
      this.link.send({ type: "webllm", model: id });
    } catch (e) {
      this.status = `failed: ${(e as Error).message}`;
      this.model = null;
    } finally {
      this.loading = false;
      this.onChange();
    }
  }

  async unload() {
    await this.engine?.unload?.();
    this.engine = null;
    this.model = null;
    this.status = "not loaded";
    store.set("webllm", null);
    this.link.send({ type: "webllm", model: null });
    this.onChange();
  }

  private async generate(m: { id: string; messages: any[]; temperature: number; maxTokens: number }) {
    if (!this.engine) return this.link.send({ type: "gen-error", id: m.id, error: "model not loaded" });
    this.active.add(m.id);
    try {
      const stream = await this.engine.chat.completions.create({ messages: m.messages, temperature: m.temperature, max_tokens: m.maxTokens, stream: true });
      for await (const chunk of stream) {
        const t = chunk.choices?.[0]?.delta?.content;
        if (t) this.link.send({ type: "gen-delta", id: m.id, text: t });
      }
      this.link.send({ type: "gen-done", id: m.id });
    } catch (e) {
      this.link.send({ type: "gen-error", id: m.id, error: (e as Error).message });
    } finally {
      this.active.delete(m.id);
    }
  }
}
