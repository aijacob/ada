import { ConfigStore, type BrainSpec } from "../config.js";
import { log } from "../util/misc.js";
import { AnthropicProvider } from "./anthropic.js";
import { BrowserProvider, type BrowserBridge } from "./browser.js";
import { OfflineProvider } from "./offline.js";
import { OpenAIProvider } from "./openai.js";
import type { ChatMessage, GenOptions, GenResult, Provider } from "./types.js";
import { usage } from "./usage.js";
import { privacy, showSecrets, unveiler, unveilResult, veilMessages } from "./veil.js";

const ON_THIS_PC = /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\])/;
/** A brain that runs on this computer or your own network: what it reads doesn't leave your place. */
export const atHome = (b: BrainSpec) => b.kind === "browser" || b.kind === "offline" || (b.kind === "openai" && /^https?:\/\/(127\.|localhost|0\.0\.0\.0|\[::1\]|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|[\w-]+\.local\b)/i.test(b.baseUrl));

/** Count a call's tokens against the brain that made it. */
function count(spec: BrainSpec, label: string, u: GenResult["usage"]) {
  if (!u || spec.kind === "offline" || spec.kind === "browser") return;
  try {
    usage.log.record({ id: spec.id, label, local: spec.kind === "openai" && ON_THIS_PC.test(spec.baseUrl) }, u);
  } catch {
    /* counting never gets in the way of an answer */
  }
}

export interface ChainOptions extends GenOptions {
  /** Called with the brain that ends up answering. */
  onBrain?: (spec: BrainSpec, label: string) => void;
  /** Called when a brain fails and the next one takes over. */
  onFallback?: (from: string, reason: string) => void;
}

function make(spec: BrainSpec, bridge: BrowserBridge, modelOverride?: string): Provider {
  const model = modelOverride || spec.model;
  switch (spec.kind) {
    case "anthropic":
      return new AnthropicProvider({ apiKey: spec.apiKey, model });
    case "browser":
      return new BrowserProvider(bridge, model);
    case "offline":
      return new OfflineProvider();
    default: {
      const p = new OpenAIProvider({ baseUrl: spec.baseUrl, apiKey: spec.apiKey, model });
      p.label = `${spec.label} · ${model}`;
      return p;
    }
  }
}

/**
 * The order brains are tried in. "fast": brains reached with an API key go before the ones on
 * this computer, which stay as the backup when the internet or the key fails (on a laptop's
 * processor a local model takes seconds to start each reply). "local": as listed.
 */
export function orderBrains(list: BrainSpec[], prefer: "fast" | "local" = "fast"): BrainSpec[] {
  if (prefer === "local") return list;
  const onPc = (b: BrainSpec) => b.kind === "browser" || (b.kind === "openai" && ON_THIS_PC.test(b.baseUrl));
  const cloud = list.filter((b) => b.kind !== "offline" && !onPc(b) && ConfigStore.usable(b));
  if (!cloud.length) return list;
  return [...list.filter((b) => b.kind !== "offline" && !onPc(b)), ...list.filter(onPc), ...list.filter((b) => b.kind === "offline")];
}

/** Errors that mean "skip this brain for a while" rather than "try again next turn". */
function cooldownFor(msg: string): number {
  if (/\b(401|403)\b|invalid.*key|unauthori/i.test(msg)) return 10 * 60_000;
  if (/\b429\b|rate|quota|insufficient/i.test(msg)) return 2 * 60_000;
  if (/ECONNREFUSED|fetch failed|ENOTFOUND|no in-window model/i.test(msg)) return 20_000;
  return 30_000;
}

/**
 * The brain chain: try each usable brain in order. A brain that errors or
 * stays silent past its timeout before the first token is skipped, put on a
 * short cooldown, and the next one answers. Once a brain starts speaking it
 * owns the reply.
 */
export class BrainChain implements Provider {
  id = "chain";
  private cool = new Map<string, number>();
  private lastLabel = "";

  constructor(private specs: () => BrainSpec[], private bridge: BrowserBridge, private only?: { brain?: string; model?: string }) {}

  get label() {
    return this.lastLabel || this.next()?.label || "Offline brain";
  }

  /** Brains in the order they would be tried right now. */
  candidates(): BrainSpec[] {
    let list = this.specs().filter(ConfigStore.usable);
    if (this.only?.brain) {
      const pinned = list.find((b) => b.id === this.only!.brain);
      if (pinned) list = [pinned, ...list.filter((b) => b !== pinned)];
    }
    const now = Date.now();
    return list.filter((b) => {
      if (b.kind === "browser" && !this.bridge.available()) return false;
      return (this.cool.get(b.id) ?? 0) < now || b.kind === "offline";
    });
  }

  next(): BrainSpec | undefined {
    return this.candidates()[0];
  }

  /**
   * Quick health check for brains on this machine (Ollama, LM Studio): a closed
   * port answers in milliseconds, so a down local server is skipped before the
   * first reply instead of after it.
   */
  async preflight(): Promise<void> {
    for (const spec of this.candidates()) {
      if (spec.kind !== "openai" || !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/.test(spec.baseUrl)) return;
      const last = this.checked.get(spec.id) ?? 0;
      if (Date.now() - last < 15_000) return;
      this.checked.set(spec.id, Date.now());
      try {
        const r = await fetch(spec.baseUrl.replace(/\/+$/, "") + "/models", { signal: AbortSignal.timeout(900) });
        if (r.ok) return;
        this.cool.set(spec.id, Date.now() + 20_000);
      } catch {
        this.cool.set(spec.id, Date.now() + 20_000);
      }
    }
  }
  private checked = new Map<string, number>();

  /** Whether the brain that will answer next can call tools. */
  get supportsTools(): boolean {
    return this.next()?.tools ?? true;
  }

  async stream(messages: ChatMessage[], opts: ChainOptions, onText: (d: string) => void): Promise<GenResult> {
    const list = this.candidates();
    let lastErr: Error | null = null;
    for (const spec of list) {
      const p = make(spec, this.bridge, spec.id === this.only?.brain ? this.only?.model : undefined);
      const local = new AbortController();
      const relay = () => local.abort();
      opts.signal?.addEventListener("abort", relay);
      let started = false;
      const timer = setTimeout(() => !started && local.abort(), spec.timeout * 1000);
      // an online brain gets stand-ins for card numbers, codes, passwords and keys
      const veil = privacy.hide && !atHome(spec);
      const back = unveiler(onText);
      try {
        const raw = await p.stream(veil ? veilMessages(messages).messages : messages, { ...opts, tools: spec.tools ? opts.tools : undefined, signal: local.signal }, (d) => {
          started = true;
          if (veil) back.push(d);
          else onText(d);
        });
        back.end();
        const res = veil ? unveilResult(raw) : raw;
        clearTimeout(timer);
        this.cool.delete(spec.id);
        this.lastLabel = p.label;
        count(spec, p.label, res.usage);
        opts.onBrain?.(spec, p.label);
        return res;
      } catch (err) {
        clearTimeout(timer);
        if (opts.signal?.aborted) throw err;
        const msg = local.signal.aborted && !started ? `no reply within ${spec.timeout}s` : (err as Error).message;
        if (started) throw err; // already speaking: don't splice two brains into one sentence
        lastErr = new Error(msg);
        this.cool.set(spec.id, Date.now() + cooldownFor(msg));
        log.warn(`brain ${spec.id} failed: ${msg}`);
        opts.onFallback?.(spec.label, msg);
      } finally {
        opts.signal?.removeEventListener("abort", relay);
      }
    }
    throw lastErr ?? new Error("no brain available");
  }

  async complete(messages: ChatMessage[], opts: GenOptions): Promise<string> {
    for (const spec of this.candidates()) {
      if (spec.kind === "offline") return "";
      try {
        const p = make(spec, this.bridge);
        const veil = privacy.hide && !atHome(spec);
        const text = await p.complete(veil ? veilMessages(messages).messages : messages, opts);
        count(spec, p.label, (p as any).lastUsage);
        return veil ? showSecrets(text) : text;
      } catch (err) {
        this.cool.set(spec.id, Date.now() + cooldownFor((err as Error).message));
      }
    }
    return "";
  }

  /** True when only the offline brain is left. */
  get offline(): boolean {
    return this.next()?.kind === "offline";
  }
}

/** Embeddings from the first OpenAI-compatible brain that serves them; local hashing otherwise. */
export function embeddingProvider(specs: BrainSpec[], prefer: string, model: string): { id: string; embed: (t: string[]) => Promise<number[][]> } | undefined {
  const usable = specs.filter((b) => b.kind === "openai" && ConfigStore.usable(b));
  const spec = usable.find((b) => b.id === prefer) ?? usable.find((b) => b.id === "openai") ?? usable.find((b) => b.id === "ollama");
  if (!spec) return undefined;
  const m = model || (spec.id === "ollama" ? "nomic-embed-text" : "text-embedding-3-small");
  const p = new OpenAIProvider({ baseUrl: spec.baseUrl, apiKey: spec.apiKey, model: spec.model, embeddingModel: m });
  return { id: `${spec.id}:${m}`, embed: (t) => p.embed(t) };
}
