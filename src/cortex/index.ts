import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { CharacterStore } from "../characters.js";
import type { ConfigStore } from "../config.js";
import { runHand, type HandContext } from "../hands/index.js";
import type { MemoryStore } from "../memory/store.js";
import { BrainChain, embeddingProvider, type BrowserBridge, type ChatMessage } from "../providers/index.js";
import type { OfflineHint } from "../providers/offline.js";
import type { Character, CortexEvent, MemoryItem, Scene, Turn } from "../types.js";
import { JsonFile } from "../util/json-store.js";
import { isSlug, log, newId, truncate } from "../util/misc.js";
import { parseBodyCommand } from "./commands.js";
import { route } from "./conductor.js";
import { ExpressionParser, stripExpressions } from "./expression.js";
import { systemPrompt, transcript } from "./prompt.js";
import { extractFacts, insights, naiveSummary, summarize } from "./reflect.js";
import { reflexes } from "./reflexes.js";
import { fill, matchCommand } from "./user-commands.js";
import { speakResult } from "../providers/offline.js";
import { runTool, toolsFor, type ToolContext } from "./tools.js";

export type Emit = (e: CortexEvent) => void;

interface Session {
  turns: Turn[];
  summary: string;
  active: string | null;
  greeted: string[];
  lastInsightAt: Record<string, number>;
}

const SHARED = "shared";
const scopeOf = (id: string) => `character:${id}`;
const MAX_TOOL_ROUNDS = 5;
const MAX_HANDOFFS = 2;
const APPROVAL_TIMEOUT = 90_000;

/**
 * The cortex turns an utterance into one or more spoken replies.
 * For every speaker it runs: perceive → recall → reflexes → deliberate (with
 * tools) → act, then reflects in the background: extract facts, fold the
 * summary, form insights.
 */
export class Cortex {
  private sessions = new Map<string, JsonFile<Session>>();
  private chains = new Map<string, BrainChain>();
  private running = new Map<string, AbortController>();
  private approvals = new Map<string, { resolve: (ok: boolean) => void; emit: Emit }>();
  private sessionsDir: string;

  constructor(
    private config: ConfigStore,
    private characters: CharacterStore,
    private memory: MemoryStore,
    private bridge: BrowserBridge,
    dataDir: string,
  ) {
    this.sessionsDir = join(dataDir, "sessions");
    mkdirSync(this.sessionsDir, { recursive: true });
    this.refresh();
  }

  /** Rebuild brain chains and the embedder after settings change. */
  refresh() {
    this.chains.clear();
    const c = this.config.get();
    const emb = c.memory.embedder === "local" ? undefined : embeddingProvider(c.brains, c.brain.embeddingBrain, c.brain.embeddingModel);
    this.memory.setEmbedder(emb);
    void this.memory.reindex().catch((e) => log.warn("reindex failed", e.message));
  }

  brain(c?: Character): BrainChain {
    const key = `${c?.model?.provider ?? ""}|${c?.model?.model ?? ""}`;
    let b = this.chains.get(key);
    if (!b) {
      b = new BrainChain(() => this.config.get().brains, this.bridge, { brain: c?.model?.provider, model: c?.model?.model });
      this.chains.set(key, b);
    }
    return b;
  }

  private reflectBrain(): BrainChain {
    const id = this.config.get().brain.reflectBrain;
    return this.brain(id ? ({ model: { provider: id } } as Character) : undefined);
  }

  session(sceneId: string): Session {
    const id = isSlug(sceneId) ? sceneId : "default";
    let f = this.sessions.get(id);
    if (!f) {
      f = new JsonFile<Session>(join(this.sessionsDir, `${id}.json`), { turns: [], summary: "", active: null, greeted: [], lastInsightAt: {} });
      this.sessions.set(id, f);
    }
    return f.value;
  }

  private save(sceneId: string) {
    this.sessions.get(isSlug(sceneId) ? sceneId : "default")?.touch();
  }

  clearSession(sceneId: string) {
    const s = this.session(sceneId);
    s.turns = [];
    s.summary = "";
    s.greeted = [];
    this.save(sceneId);
  }

  interrupt(sceneId: string) {
    this.running.get(sceneId)?.abort();
    this.running.delete(sceneId);
  }

  /** The user answered an approval card (by click or by voice). */
  resolveApproval(id: string, ok: boolean) {
    const a = this.approvals.get(id);
    if (!a) return false;
    this.approvals.delete(id);
    a.emit({ type: "approval-closed", id, ok });
    a.resolve(ok);
    return true;
  }

  private requestApproval(emit: Emit, characterId: string, signal: AbortSignal, title: string, detail: string): Promise<boolean> {
    const id = newId("a_");
    return new Promise((resolve) => {
      const done = (ok: boolean) => this.resolveApproval(id, ok) || resolve(ok);
      this.approvals.set(id, { resolve, emit });
      emit({ type: "approval", id, characterId, title, detail: truncate(detail, 2000) });
      setTimeout(() => done(false), APPROVAL_TIMEOUT);
      signal.addEventListener("abort", () => done(false));
    });
  }

  private cast(scene: Scene): Character[] {
    return scene.characters.map((id) => this.characters.get(id)).filter((c): c is Character => !!c);
  }

  private scopesFor(c: Character): string[] {
    return c.memory.shareWithScene ? [SHARED, scopeOf(c.id)] : [scopeOf(c.id)];
  }

  /** A character steps forward and greets the user (once per conversation). */
  async greet(sceneId: string, characterId: string, emit: Emit) {
    const scene = this.characters.scene(sceneId);
    const c = this.characters.get(characterId);
    if (!scene || !c || !scene.characters.includes(c.id)) return;
    const s = this.session(sceneId);
    if (s.greeted.includes(c.id)) return;
    s.greeted.push(c.id);
    const turnId = newId("t_");
    let text = c.persona.greeting;
    if (c.memory.enabled && this.config.get().memory.enabled) {
      const [who] = await this.memory.recall("the user's name is", { scopes: this.scopesFor(c), k: 1, minRelevance: 0.35, touch: false });
      const name = who?.text.match(/(?:name is|called) ([A-Z][\w'-]+)/)?.[1];
      if (name) text = `Welcome back, ${name}. ${text.replace(/^(hello|hi|hey)[^.!]*[.!]\s*/i, "")}`.trim();
    }
    emit({ type: "speaking", turnId, characterId: c.id });
    emit({ type: "expression", turnId, characterId: c.id, kind: "mood", value: "joy" });
    emit({ type: "token", turnId, characterId: c.id, text });
    emit({ type: "reply", turnId, characterId: c.id, text });
    s.turns.push({ id: turnId, speaker: c.id, text, ts: Date.now() });
    s.active ??= c.id;
    this.save(sceneId);
    emit({ type: "done", turnId });
  }

  async handle(sceneId: string, rawText: string, emit: Emit, target?: string): Promise<void> {
    const scene = this.characters.scene(sceneId);
    if (!scene) return emit({ type: "error", message: `Unknown scene ${sceneId}` });
    const text = rawText.trim().slice(0, 4000);
    if (!text) return;

    // A spoken "yes" / "no" answers a waiting approval instead of starting a new turn.
    const pending = [...this.approvals.keys()].pop();
    if (pending) {
      if (/^(yes|yeah|yep|sure|ok(ay)?|go ahead|do it|send it|approve[d]?|confirm(ed)?|please do)\b/i.test(text)) return void this.resolveApproval(pending, true);
      if (/^(no|nope|don't|do not|cancel|stop|wait|deny|reject)\b/i.test(text)) return void this.resolveApproval(pending, false);
    }

    this.interrupt(sceneId);
    const ctrl = new AbortController();
    this.running.set(sceneId, ctrl);
    const turnId = newId("t_");
    const s = this.session(sceneId);
    const cast = this.cast(scene);
    const castMap = new Map(cast.map((c) => [c.id, c]));
    const cfg = this.config.get();

    s.turns.push({ id: turnId, speaker: "user", text, ts: Date.now() });
    this.save(sceneId);

    try {
      const routing = target && castMap.has(target) ? { speakers: [target], reason: "selected on stage", text } : route(text, scene, cast, s.active);

      // Custom commands from Settings come first: exact, predictable, no model.
      const cmd = matchCommand(routing.text, cfg.commands);
      if (cmd) {
        const who = routing.speakers[0] ?? s.active ?? cast[0]?.id;
        const me = castMap.get(who);
        if (me) {
          emit({ type: "route", turnId, speakers: [me.id], reason: `command: ${cmd.phrase}` });
          await this.runCommand(turnId, me, cmd.command, cmd.slots, s, emit, ctrl.signal);
          s.active = me.id;
          this.save(sceneId);
          return;
        }
      }

      // Body commands are handled instantly, no model needed.
      const body = parseBodyCommand(routing.text);
      if (body) {
        const who = (routing.speakers.length ? routing.speakers : [s.active ?? cast[0]?.id]).filter(Boolean) as string[];
        emit({ type: "route", turnId, speakers: who, reason: "body command" });
        for (const id of who) {
          emit({ type: "speaking", turnId, characterId: id });
          emit({ type: "expression", turnId, characterId: id, kind: body.kind, value: body.value });
          emit({ type: "token", turnId, characterId: id, text: body.ack });
          emit({ type: "reply", turnId, characterId: id, text: body.ack });
          s.turns.push({ id: turnId, speaker: id, text: body.ack, ts: Date.now() });
        }
        s.active = who[who.length - 1] ?? s.active;
        this.save(sceneId);
        return;
      }

      emit({ type: "route", turnId, speakers: routing.speakers, reason: routing.reason });
      const queue = [...routing.speakers];
      const spoken = new Set<string>();
      let handoffs = 0;
      let handoffFrom: { name: string; reason: string } | undefined;

      while (queue.length && !ctrl.signal.aborted) {
        const id = queue.shift()!;
        if (spoken.has(id)) continue;
        spoken.add(id);
        const me = castMap.get(id);
        if (!me) continue;
        let pendingHandoff: { to: string; reason: string } | null = null;
        await this.speak({
          turnId,
          utterance: routing.text,
          session: s,
          me,
          cast,
          emit,
          signal: ctrl.signal,
          handoffFrom,
          onHandoff: (to, reason) => {
            if (handoffs >= MAX_HANDOFFS || spoken.has(to) || !castMap.has(to)) return false;
            pendingHandoff = { to, reason };
            return true;
          },
        });
        s.active = id;
        this.save(sceneId);
        const h = pendingHandoff as { to: string; reason: string } | null;
        if (h) {
          handoffs++;
          handoffFrom = { name: me.name, reason: h.reason };
          queue.unshift(h.to);
          emit({ type: "trace", turnId, characterId: id, stage: "handoff", detail: `${me.name} → ${castMap.get(h.to)!.name}: ${h.reason}` });
        } else handoffFrom = undefined;
      }

      if (!ctrl.signal.aborted && cfg.memory.enabled) void this.reflect(sceneId, turnId, castMap, emit).catch((e) => log.warn("reflect:", e.message));
    } catch (err) {
      if (!ctrl.signal.aborted) {
        log.error(err);
        emit({ type: "error", turnId, message: (err as Error).message });
      }
    } finally {
      if (this.running.get(sceneId) === ctrl) this.running.delete(sceneId);
      emit({ type: "done", turnId });
    }
  }

  private async speak(a: {
    turnId: string;
    utterance: string;
    session: Session;
    me: Character;
    cast: Character[];
    emit: Emit;
    signal: AbortSignal;
    handoffFrom?: { name: string; reason: string };
    onHandoff: (to: string, reason: string) => boolean;
  }) {
    const { turnId, session: s, me, cast, emit, signal } = a;
    const cfg = this.config.get();
    const chain = this.brain(me);
    const others = cast.filter((c) => c.id !== me.id);
    const memOn = cfg.memory.enabled && me.memory.enabled;
    const scopes = this.scopesFor(me);
    const castMap = new Map(cast.map((c) => [c.id, c]));

    emit({ type: "speaking", turnId, characterId: me.id });
    await chain.preflight();
    emit({ type: "trace", turnId, characterId: me.id, stage: "perceive", detail: `${me.name} is listening · next brain: ${chain.next()?.label ?? "offline"}` });

    // Recall
    const recentContext = s.turns.slice(-3).map((t) => t.text).join(" ");
    let memories: string[] = [];
    if (memOn) {
      const found = await this.memory.recall(`${a.utterance} ${recentContext}`, { scopes, k: cfg.memory.recallK, minRelevance: 0.08 });
      memories = found.map((m) => m.text);
      emit({
        type: "trace",
        turnId,
        characterId: me.id,
        stage: "recall",
        detail: found.length ? `${found.length} memories · top: "${truncate(found[0].text, 70)}"` : "nothing relevant in memory",
      });
    }

    const hands: HandContext = {
      config: cfg,
      approve: (title, detail) => this.requestApproval(emit, me.id, signal, title, detail),
    };
    const ctx: ToolContext = {
      me,
      scopes,
      myScope: scopeOf(me.id),
      sharedScope: SHARED,
      onStage: cast,
      memory: this.memory,
      memoryEnabled: memOn,
      remembered: (items) => emit({ type: "memory", added: items.map(pickMem) }),
      handoff: (to, reason) => a.onHandoff(to, reason),
      consult: (to, q) => this.consult(castMap.get(to)!, me, q, s, castMap, signal),
      hands,
    };
    const tools = toolsFor(me, cast, memOn, cfg.hands.enabled);

    // Reflexes: when the next brain can't call tools, act on clear requests first.
    const reflexResults: { name: string; result: string }[] = [];
    if (!chain.supportsTools || chain.offline) {
      const allowed = new Set(tools.map((t) => t.name));
      for (const r of reflexes(a.utterance, cfg.hands.apps).filter((r) => allowed.has(r.name))) {
        emit({ type: "trace", turnId, characterId: me.id, stage: "reflex", detail: `${r.name} ${JSON.stringify(r.args)}` });
        const result = await runHand(r.name, r.args, hands);
        emit({ type: "tool", turnId, characterId: me.id, name: r.name, args: r.args, result: truncate(result, 300) });
        reflexResults.push({ name: r.name, result });
      }
    }

    let system = systemPrompt({ me, others, memories, summary: s.summary, turns: s.turns, now: new Date(), handoffFrom: a.handoffFrom });
    if (reflexResults.length)
      system += `\n\nYou already did this for the user's latest message. Tell them the result naturally and briefly (summarise lists, don't read paths aloud unless asked):\n${reflexResults.map((r) => `[${r.name}] ${truncate(r.result, 2500)}`).join("\n")}`;
    const messages: ChatMessage[] = [{ role: "system", content: system }, ...transcript(s.turns.slice(-cfg.memory.workingTurns), me, castMap)];
    const hint: OfflineHint = {
      name: me.name,
      greeting: me.persona.greeting,
      traits: me.persona.traits,
      others: others.map((o) => ({ id: o.id, name: o.name, expertise: o.persona.expertise })),
      memories,
      firstTurn: !s.turns.some((t) => t.speaker === me.id),
      reflex: reflexResults,
    };

    emit({ type: "trace", turnId, characterId: me.id, stage: "deliberate", detail: `thinking with ${reflexResults.length ? "reflex results" : `${tools.length} tools`}` });
    let spoken = "";
    let announced = "";
    for (let round = 0; round < MAX_TOOL_ROUNDS && !signal.aborted; round++) {
      const parser = new ExpressionParser(
        (t) => {
          spoken += t;
          emit({ type: "token", turnId, characterId: me.id, text: t });
        },
        (kind, value) => emit({ type: "expression", turnId, characterId: me.id, kind, value }),
      );
      const res = await chain.stream(
        messages,
        {
          temperature: me.model?.temperature ?? cfg.brain.temperature,
          tools: round < MAX_TOOL_ROUNDS - 1 && !reflexResults.length ? tools : undefined,
          maxTokens: 700,
          signal,
          onBrain: (spec, label) => {
            if (label !== announced) emit({ type: "brain", turnId, characterId: me.id, label });
            announced = label;
          },
          onFallback: (from, reason) => emit({ type: "trace", turnId, characterId: me.id, stage: "fallback", detail: `${from} unavailable (${truncate(reason, 80)}), trying the next brain` }),
          ...({ hint } as object),
        },
        (d) => parser.push(d),
      );
      parser.end();
      if (!res.toolCalls.length) break;
      if (spoken && !/\s$/.test(spoken)) {
        spoken += " ";
        emit({ type: "token", turnId, characterId: me.id, text: " " });
      }
      messages.push({ role: "assistant", content: res.text, toolCalls: res.toolCalls });
      for (const call of res.toolCalls) {
        emit({ type: "trace", turnId, characterId: me.id, stage: "act", detail: `${call.name} ${truncate(JSON.stringify(call.args), 90)}` });
        const result = await runTool(call.name, call.args, ctx);
        emit({ type: "tool", turnId, characterId: me.id, name: call.name, args: call.args, result: truncate(result, 300) });
        messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: truncate(result, 6000) });
      }
    }

    const final = stripExpressions(spoken).trim() || "…";
    emit({ type: "reply", turnId, characterId: me.id, text: final });
    s.turns.push({ id: turnId, speaker: me.id, text: final, ts: Date.now() });
  }

  /** Run a custom command's steps in order, then speak. */
  private async runCommand(turnId: string, me: Character, command: import("../config.js").UserCommand, slots: Record<string, string>, s: Session, emit: Emit, signal: AbortSignal) {
    const cfg = this.config.get();
    emit({ type: "speaking", turnId, characterId: me.id });
    emit({ type: "trace", turnId, characterId: me.id, stage: "command", detail: `${command.id} · ${JSON.stringify(slots)}` });
    const hands: HandContext = { config: cfg, approve: (title, detail) => this.requestApproval(emit, me.id, signal, title, detail) };
    const spoken: string[] = [];
    for (const step of command.steps) {
      if (signal.aborted) return;
      const args = Object.fromEntries(Object.entries(step.args).map(([k, v]) => [k, fill(v, slots)]));
      const typed: Record<string, unknown> = { ...args };
      if ("unread" in typed) typed.unread = typed.unread === "true";
      if ("uid" in typed) typed.uid = Number(typed.uid);
      switch (step.action) {
        case "say":
          spoken.push(String(args.text ?? ""));
          break;
        case "wait":
          await new Promise((r) => setTimeout(r, Math.min(30000, Number(args.ms) || 1000)));
          break;
        case "mood":
        case "look":
          emit({ type: "expression", turnId, characterId: me.id, kind: step.action, value: String(args.value ?? "calm") });
          break;
        case "get_time":
          spoken.push(`It's ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`);
          break;
        default: {
          emit({ type: "trace", turnId, characterId: me.id, stage: "act", detail: `${step.action} ${truncate(JSON.stringify(typed), 90)}` });
          const result = await runHand(step.action, typed, hands);
          emit({ type: "tool", turnId, characterId: me.id, name: step.action, args: typed, result: truncate(result, 300) });
          if (!command.reply) spoken.push(speakResult(step.action, result));
        }
      }
    }
    const parser = new ExpressionParser(
      () => {},
      (kind, value) => emit({ type: "expression", turnId, characterId: me.id, kind, value }),
    );
    const text = command.reply ? fill(command.reply, slots) : spoken.join(" ") || "Done.";
    parser.push(text);
    parser.end();
    const final = stripExpressions(text);
    emit({ type: "token", turnId, characterId: me.id, text: final });
    emit({ type: "reply", turnId, characterId: me.id, text: final });
    s.turns.push({ id: turnId, speaker: me.id, text: final, ts: Date.now() });
  }

  /** One character privately asks another a question (agent-to-agent). */
  private async consult(target: Character, asker: Character, question: string, s: Session, castMap: Map<string, Character>, signal: AbortSignal): Promise<string> {
    const chain = this.brain(target);
    if (chain.offline) return `I'd need a model connected to weigh in properly on "${truncate(question, 60)}".`;
    const cfg = this.config.get();
    const memories =
      cfg.memory.enabled && target.memory.enabled
        ? (await this.memory.recall(question, { scopes: this.scopesFor(target), k: 4, minRelevance: 0.1 })).map((m) => m.text)
        : [];
    const system =
      systemPrompt({ me: target, others: [], memories, summary: s.summary, turns: s.turns, now: new Date() }) +
      `\n\n${asker.name} is asking you privately, off stage. Answer them directly and concisely in a few sentences. No tags.`;
    const text = await chain.complete(
      [{ role: "system", content: system }, ...transcript(s.turns.slice(-6), target, castMap), { role: "user", content: `(${asker.name}, privately): ${question}` }],
      { temperature: 0.6, maxTokens: 350, signal },
    );
    return stripExpressions(text) || "(no answer)";
  }

  private async reflect(sceneId: string, turnId: string, castMap: Map<string, Character>, emit: Emit) {
    const s = this.session(sceneId);
    const cfg = this.config.get();
    const names = new Map([...castMap].map(([id, c]) => [id, c.name]));
    const brain = this.reflectBrain();
    const live = !brain.offline;

    const exchange = s.turns.filter((t) => t.id === turnId);
    const firstSpeaker = castMap.get(exchange.find((t) => t.speaker !== "user")?.speaker ?? "");
    if (live && exchange.length >= 2 && firstSpeaker?.memory.enabled) {
      const scope = firstSpeaker.memory.shareWithScene ? SHARED : scopeOf(firstSpeaker.id);
      const known = (await this.memory.recall(exchange.map((t) => t.text).join(" "), { scopes: [scope], k: 8, touch: false })).map((m) => m.text);
      const facts = await extractFacts(brain, undefined, exchange, names, known);
      const added: MemoryItem[] = [];
      for (const f of facts) {
        const { item, merged } = await this.memory.add({ text: f.text, importance: f.importance, scope, kind: "fact", source: "reflection" });
        if (!merged) added.push(item);
      }
      if (added.length) emit({ type: "memory", added: added.map(pickMem) });
    }

    const budget = cfg.memory.workingTurns;
    if (s.turns.length > budget * 1.5) {
      const old = s.turns.slice(0, s.turns.length - budget);
      s.summary = live
        ? (await summarize(brain, undefined, s.summary, old, names).catch(() => "")) || naiveSummary(s.summary, old, names)
        : naiveSummary(s.summary, old, names);
      s.turns = s.turns.slice(-budget);
      if (live && s.summary) await this.memory.add({ text: `Conversation episode: ${truncate(s.summary, 400)}`, kind: "episode", scope: SHARED, importance: 4, source: "summary" });
      this.save(sceneId);
    }

    if (live) {
      for (const scope of [SHARED, ...[...castMap.keys()].map(scopeOf)]) {
        const since = s.lastInsightAt[scope] ?? 0;
        if (this.memory.countSince(since, scope) < cfg.memory.reflectEvery) continue;
        s.lastInsightAt[scope] = Date.now();
        const recent = this.memory.list({ scope }).slice(0, 25).map((m) => m.text);
        const who = scope === SHARED ? "the team" : castMap.get(scope.slice(10))?.name ?? "the character";
        const found = await insights(brain, undefined, who, recent);
        const added: MemoryItem[] = [];
        for (const f of found) {
          const { item, merged } = await this.memory.add({ text: f.text, importance: f.importance, scope, kind: "insight", source: "insight" });
          if (!merged) added.push(item);
        }
        if (added.length) emit({ type: "memory", added: added.map(pickMem) });
        this.save(sceneId);
      }
    }
  }
}

const pickMem = (m: MemoryItem) => ({ id: m.id, text: m.text, kind: m.kind, scope: m.scope, importance: m.importance });
