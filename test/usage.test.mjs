// The token meter, the brain order, and reading mis-heard commands. Pure logic, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const d = "../dist/server";
const { UsageLog, total, dayKey } = await import(`${d}/providers/usage.js`);
const { openaiUsage } = await import(`${d}/providers/openai.js`);
const { anthropicUsage } = await import(`${d}/providers/anthropic.js`);
const { orderBrains } = await import(`${d}/providers/chain.js`);
const { reflexes, presentTense } = await import(`${d}/cortex/reflexes.js`);

const claude = { id: "anthropic", label: "Anthropic · Claude", local: false };
const ollama = { id: "ollama", label: "Ollama", local: true };

test("usage adds up per day and per brain, API apart from this computer", () => {
  const log = new UsageLog();
  const now = new Date(2026, 11, 18, 12);
  log.record(claude, { input: 1200, output: 300, cacheRead: 5000, cacheWrite: 0 }, now);
  log.record(claude, { input: 100, output: 50 }, now);
  log.record(ollama, { input: 900, output: 80 }, now);
  log.record(claude, { input: 10, output: 10 }, new Date(2026, 11, 15, 12));
  const s = log.summary(now);
  assert.equal(s.today.api, 1200 + 300 + 5000 + 100 + 50);
  assert.equal(s.today.calls, 3);
  assert.equal(s.week.api, s.today.api + 20);
  const c = s.brains.find((b) => b.id === "anthropic");
  assert.equal(c.today.cacheRead, 5000);
  assert.equal(c.month.calls, 3);
  assert.equal(s.brains.find((b) => b.id === "ollama").local, true);
  assert.equal(s.daily.length, 14);
  assert.equal(s.daily.at(-1).day, dayKey(now));
  assert.equal(s.daily.at(-1).local, 980);
  assert.equal(total({ input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }), 10);
});

test("empty usage is not counted, old days are dropped, the file is written", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ada-usage-"));
  const log = new UsageLog(dir);
  log.record(claude, { input: 0, output: 0 });
  assert.equal(log.summary().today.calls, 0);
  log.record(claude, { input: 5, output: 5 }, new Date(Date.now() - 120 * 86_400_000));
  log.record(claude, { input: 5, output: 5 });
  log.flush();
  const saved = JSON.parse(readFileSync(join(dir, "usage.json"), "utf8"));
  assert.equal(Object.keys(saved.days).length, 1);
  assert.equal(new UsageLog(dir).summary().today.calls, 1);
});

test("providers' usage blocks", () => {
  assert.deepEqual(openaiUsage({ prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 800 } }), { input: 200, output: 50, cacheRead: 800 });
  assert.deepEqual(openaiUsage({ prompt_tokens: 10, completion_tokens: 2 }), { input: 10, output: 2, cacheRead: 0 });
  assert.deepEqual(anthropicUsage({ input_tokens: 12, output_tokens: 3, cache_read_input_tokens: 4000, cache_creation_input_tokens: 600 }), { input: 12, output: 3, cacheRead: 4000, cacheWrite: 600 });
});

test("the fastest brains go first: API keys before this computer, offline last", () => {
  const b = (id, kind, baseUrl, apiKey = "") => ({ id, kind, label: id, enabled: true, baseUrl, apiKey, model: "m", tools: true, timeout: 20 });
  const list = [b("ollama", "openai", "http://127.0.0.1:11434/v1"), b("groq", "openai", "https://api.groq.com/openai/v1"), b("anthropic", "anthropic", "https://api.anthropic.com/v1", "sk-x"), b("browser", "browser", ""), b("offline", "offline", "")];
  assert.deepEqual(orderBrains(list, "fast").map((x) => x.id), ["groq", "anthropic", "ollama", "browser", "offline"]);
  assert.deepEqual(orderBrains(list, "local").map((x) => x.id), list.map((x) => x.id));
  // no API key anywhere: nothing moves
  const noKey = list.map((x) => (x.id === "anthropic" ? { ...x, apiKey: "" } : x));
  assert.deepEqual(orderBrains(noKey, "fast").map((x) => x.id), noKey.map((x) => x.id));
});

test("commands heard in the past tense still work", () => {
  assert.equal(presentTense("Ada pressed Tab, then pressed Enter."), "Ada press Tab, then press Enter.");
  assert.equal(presentTense("scrolled down a lot"), "scroll down a lot");
  assert.equal(presentTense("type I pressed it"), "type I pressed it");
  assert.deepEqual(reflexes("pressed Tab, then pressed Enter.", {}).map((r) => r.args.keys), ["tab", "enter"]);
  assert.equal(reflexes("scrolled down a lot", {})[0].name, "scroll");
});
