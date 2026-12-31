/**
 * The part of ADA that thinks quietly beside the rest: a low-priority process that turns words into
 * meanings and trains her network, so nothing on the screen ever waits for it.
 */
import { setPriority } from "node:os";
import { Meaning } from "./meaning.js";
import { dice, Net, Tape, Teacher, type Lesson, type Moment } from "./net.js";

type Wire = { said: Float32Array[]; by: number[]; at: number };
let meaning: Meaning | null = null;
let net: Net | null = null;
let stop = false;
const say = (m: unknown) => process.send?.(m);

/** How well a network does on lessons it was never shown. */
export function exam(n: Net, held: Lesson[]) {
  const t = new Tape(false);
  let loss = 0, tools = 0, toolsRight = 0, mem = 0, memRank = 0, next = 0, nextRank = 0, like = 0, likeRight = 0;
  const rank = (s: Float32Array, right: number) => {
    let above = 1;
    for (let i = 0; i < s.length; i++) if (i !== right && s[i] >= s[right]) above++;
    return 1 / above;
  };
  for (const l of held) {
    loss += n.learn(t, l);
    if (l.tool !== undefined) {
      const p = n.tools(l.moment);
      tools++;
      if (p.indexOf(Math.max(...p)) === l.tool) toolsRight++;
    }
    if (l.memories?.used.length && l.memories.vecs.length > 1) (mem++, (memRank += rank(n.memories(l.moment, l.memories.vecs), l.memories.used[0])));
    if (l.next && l.next.vecs.length > 1) (next++, (nextRank += rank(n.next(l.moment, l.next.vecs), l.next.right)));
    if (l.answer) (like++, (likeRight += n.likes(l.moment, l.answer.vec, l.answer.long) > 0.5 === l.answer.liked > 0.5 ? 1 : 0));
  }
  const per = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 1000 : null);
  return { loss: held.length ? loss / held.length : 0, tools: per(toolsRight, tools), memories: per(memRank, mem), next: per(nextRank, next), liked: per(likeRight, like), of: held.length };
}

/** Learn from a pile of lessons, checking on others as it goes, and keep only what helped. */
export async function study(from: Net, lessons: Lesson[], held: Lesson[], seconds: number, tell: (p: number, loss: number) => void, halt: () => boolean) {
  // the newest examples of every ability, forty each, for the first guess
  const by = new Map<number, Float32Array[]>();
  for (const l of [...lessons].reverse()) {
    if (l.tool === undefined) continue;
    const b = by.get(l.tool) ?? by.set(l.tool, []).get(l.tool)!;
    if (b.length < 40) b.push(l.moment.said.at(-1)!);
  }
  const rows = [...by].flatMap(([tool, v]) => v.map((x) => ({ tool, x }))), d = from.s.input, vecs = new Float32Array(rows.length * d);
  rows.forEach((r, i) => vecs.set(r.x, i * d));
  const start = Date.now(), before = exam(from, held), n = from.copy(), rnd = dice(start), batch = 12;
  n.bank = { vecs, tools: Uint8Array.from(rows, (r) => r.tool) };
  // with only the new examples and nothing learned yet, it may already be better
  const each = Math.max(1, Math.ceil(lessons.length / batch)), rounds = Math.max(3, Math.min(24, Math.ceil(3000 / Math.max(1, lessons.length)))), total = each * rounds;
  const teacher = new Teacher(n, 7e-4, 0.03, total, Math.min(60, Math.ceil(total * 0.08)));
  let best = before, kept: Net = from, since = 0, done = 0, seen = 0;
  const plain = exam(n, held);
  if (plain.loss < best.loss - 1e-4) (best = plain), (kept = n.copy());
  outer: for (let r = 0; r < rounds; r++) {
    const order = lessons.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let b = 0; b < each; b++) {
      const part = order.slice(b * batch, (b + 1) * batch);
      let loss = 0;
      for (const i of part) {
        const t = new Tape(true, rnd, 0.1);
        loss += n.learn(t, lessons[i]);
        t.backward();
      }
      if (part.length) teacher.step(part.length);
      seen += part.length;
      done++;
      if (done % 4 === 0) {
        tell(done / total, loss / (part.length || 1));
        await new Promise((ok) => setTimeout(ok, 1));
        if (halt() || Date.now() - start > seconds * 1000) break outer;
      }
    }
    const now = exam(n, held);
    if (now.loss < best.loss - 1e-4) (best = now), (kept = n.copy()), (since = 0);
    else if (++since >= 4) break; // it has stopped getting better at new things: more would only be learning by heart
  }
  const last = exam(n, held);
  if (last.loss < best.loss - 1e-4) (best = last), (kept = n.copy());
  if (kept !== from) kept.lessons = from.lessons + seen;
  return { net: kept, better: kept !== from, before, after: best, seen, seconds: (Date.now() - start) / 1000 };
}

if (process.send) {
  try {
    setPriority(process.pid, 12);
  } catch {
    /* not allowed here: it stays at normal priority */
  }
  process.on("message", async (m: any) => {
    try {
      if (m.do === "open") {
        const t0 = Date.now();
        meaning = await Meaning.open(m.model, m.runtime, m.threads);
        await meaning.of(["ready"]);
        say({ is: "open", ms: Date.now() - t0 });
      } else if (m.do === "of") {
        if (!meaning) throw new Error("not open yet");
        say({ id: m.id, ok: await meaning.of(m.texts) });
      } else if (m.do === "net") {
        net = Net.load(Buffer.from(m.bytes));
      } else if (m.do === "think") {
        const n = net;
        const moment = m.moment as Wire as Moment;
        say({ id: m.id, ok: n ? { tools: m.tools ? n.tools(moment) : null, memories: m.memories?.length ? n.memories(moment, m.memories) : null, next: m.next?.length ? n.next(moment, m.next) : null } : null });
      } else if (m.do === "study") {
        stop = false;
        const r = await study(net ?? new Net(), m.lessons, m.held, m.seconds, (p, loss) => say({ is: "studying", p, loss }), () => stop);
        if (r.better) net = r.net;
        say({ id: m.id, ok: { ...r, net: r.better ? r.net.save() : null, size: r.net.size } });
      } else if (m.do === "stop") stop = true;
      else if (m.do === "bye") process.exit(0);
    } catch (e) {
      if (m.id !== undefined) say({ id: m.id, no: (e as Error).message });
      else say({ is: "failed", error: (e as Error).message });
    }
  });
  process.on("disconnect", () => process.exit(0));
}
