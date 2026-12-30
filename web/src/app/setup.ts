/**
 * First-run setup: a short guided walk through everything ADA needs, the first time she
 * opens (and again from Settings › About). Each step saves as you go; every step can be
 * skipped. About two minutes.
 *
 *   you · microphone · voice · brain · your computer · email · hands-free · done
 */
import { api } from "./api";
import { h, store, toast } from "./dom";
import { KOKORO_VOICES } from "./kokoro";
import { micProblem } from "./voice";
import { teachNameControl } from "./wakename";

type Ctx = {
  app: any;
  /** speak a line with ADA's voice */
  say: (text: string) => void;
};

const desktop = () => (window as any).adaDesktop;
const isMac = /Mac OS X|Macintosh/.test(navigator.userAgent);

let open = false;

export function setupNeeded(app: any): boolean {
  return !!app.config && app.config.setupDone !== true;
}

/** Show the setup; resolves when it's closed (finished or skipped). */
export async function runSetup(ctx: Ctx): Promise<void> {
  if (open) return;
  open = true;
  let finished: () => void = () => {};
  const closed = new Promise<void>((ok) => (finished = ok));
  const { app } = ctx;
  const cfg = () => app.config;
  const save = async (patch: any) => {
    const r = await api.put("config", patch);
    app.config = r.config;
  };

  const card = h("div", { class: "setup-body" });
  const dots = h("div", { class: "setup-dots" });
  const back = h("button", { class: "b", type: "button" }, "Back");
  const skip = h("button", { class: "b ghost", type: "button" }, "Skip");
  const next = h("button", { class: "b primary", type: "button" }, "Next");
  const shell = h("div", { class: "setup-wrap", role: "dialog", "aria-modal": "true", "aria-label": "Set up ADA" }, h("div", { class: "setup" }, dots, card, h("div", { class: "setup-nav" }, back, h("span", { class: "grow" }), skip, next)));
  document.body.append(shell);

  /* ---------- the steps ---------- */

  const steps: { title: string; render: () => HTMLElement | Promise<HTMLElement>; leave?: () => Promise<void> | void; nextLabel?: string }[] = [];

  // 0. welcome
  steps.push({
    title: "Welcome",
    nextLabel: "Let's go",
    render: () =>
      h(
        "div",
        null,
        h("h2", null, "Hi, I'm ADA."),
        h("p", null, "Let's get me set up for you. It takes about two minutes, and you can change everything later in Settings."),
        h("p", { class: "muted" }, "Everything runs on this computer: listening, my voice and my brain. Nothing is sent anywhere unless you add a cloud service."),
      ),
  });

  // 1. you
  let name = "";
  let language = cfg()?.voice?.language ?? "en";
  steps.push({
    title: "You",
    render: () => {
      const nameIn = h("input", { type: "text", value: name, placeholder: "Your first name", autocomplete: "given-name", oninput: (e: Event) => (name = (e.target as HTMLInputElement).value) });
      setTimeout(() => nameIn.focus(), 50);
      return h(
        "div",
        null,
        h("h2", null, "What should I call you?"),
        h("label", { class: "f" }, h("span", null, "Name"), nameIn),
        h(
          "label",
          { class: "f" },
          h("span", null, "Language I listen and speak in"),
          h(
            "select",
            { onchange: (e: Event) => (language = (e.target as HTMLSelectElement).value) },
            ...[["en", "English"], ["de", "Deutsch"], ["ar", "العربية"]].map(([v, l]) => h("option", { value: v, selected: v === language }, l)),
          ),
        ),
      );
    },
    leave: async () => {
      if (name.trim()) await api.post("memory", { text: `The user's name is ${name.trim()}.`, kind: "pinned", importance: 9, scope: "shared" }).catch(() => {});
      await save({ voice: { ...cfg().voice, language } });
    },
  });

  // 2. microphone
  let earsOk = cfg().voice?.ears !== false;
  steps.push({
    title: "Microphone",
    render: () => {
      const meter = h("i", { class: "setup-meter-fill" });
      const heard = h("p", { class: "setup-heard muted" }, "Press Test and say something, like “Ada, open my PC”.");
      let stream: MediaStream | null = null;
      const test = h(
        "button",
        {
          class: "b primary",
          type: "button",
          onclick: async () => {
            test.setAttribute("disabled", "");
            heard.textContent = "Listening for 4 seconds…";
            try {
              stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
              const ac = new AudioContext({ sampleRate: 16000 });
              const src = ac.createMediaStreamSource(stream);
              const proc = ac.createScriptProcessor(4096, 1, 1);
              const chunks: Float32Array[] = [];
              proc.onaudioprocess = (ev) => {
                const d = new Float32Array(ev.inputBuffer.getChannelData(0));
                chunks.push(d);
                let s = 0;
                for (const v of d) s += v * v;
                meter.style.width = `${Math.min(100, Math.sqrt(s / d.length) * 900)}%`;
              };
              src.connect(proc);
              proc.connect(ac.destination);
              await new Promise((r) => setTimeout(r, 4000));
              proc.disconnect();
              stream.getTracks().forEach((t) => t.stop());
              void ac.close();
              meter.style.width = "0%";
              const len = chunks.reduce((n, c) => n + c.length, 0);
              const pcm = new Float32Array(len);
              let o = 0;
              for (const c of chunks) (pcm.set(c, o), (o += c.length));
              heard.textContent = "Working out what you said…";
              const text = await app.listener.transcribePcm(pcm);
              heard.textContent = text ? `I heard: “${text}”` : "I didn't catch any words. Check the right microphone is selected in your sound settings, then try again.";
              heard.className = `setup-heard ${text ? "ok" : "warn"}`;
            } catch (e) {
              heard.textContent = micProblem(e);
              heard.className = "setup-heard warn";
            } finally {
              test.removeAttribute("disabled");
            }
          },
        },
        "Test",
      );
      return h(
        "div",
        null,
        h("h2", null, "Can I hear you?"),
        h("p", null, "I listen all the time and answer when you say my name: “Ada, …”. Let's check the microphone."),
        h("div", { class: "setup-meter" }, meter),
        h("div", { class: "rowx" }, test, desktop()?.micSettings ? h("button", { class: "b", type: "button", onclick: () => desktop().privacy?.("microphone") }, "Microphone privacy settings") : null),
        heard,
        cfg().voice?.language === "ar"
          ? null
          : edition.store
            ? tog("Download better hearing (NVIDIA Parakeet, 672 MB, free, once). It runs on this computer and is much better with accents.", earsOk, (v) => (earsOk = v))
            : !desktop() ? h("p", { class: "muted" }, "Settings › Voice can fetch a better recogniser that runs on this computer (NVIDIA Parakeet, 672 MB, once). It's much better with accents.") : h("p", { class: "muted" }, "I'm also fetching a better recogniser in the background (NVIDIA Parakeet, 672 MB, once). It runs on this computer and is much better with accents. Settings › Voice shows how far it is."),
      );
    },
    leave: async () => {
      if (edition.store) await save({ voice: { ...cfg().voice, ears: earsOk } });
    },
  });

  // 3. voice
  const ada = () => app.characters.find((c: any) => c.id === "ada") ?? app.characters[0];
  let voice = ada()?.voice?.voice ?? "af_heart";
  steps.push({
    title: "Voice",
    render: () => {
      const sel = h("select", { onchange: (e: Event) => (voice = (e.target as HTMLSelectElement).value) }, ...KOKORO_VOICES.map(([v, l]) => h("option", { value: v, selected: v === voice }, l)));
      return h(
        "div",
        null,
        h("h2", null, "Pick my voice"),
        h("p", { class: "muted" }, "These run on this computer, free. The first sample can take a moment while the voice warms up."),
        h("label", { class: "f" }, h("span", null, "Voice"), sel),
        h(
          "button",
          {
            class: "b",
            type: "button",
            onclick: () => {
              const c = ada();
              if (c) app.speaker.say(c.id, `Hi${name ? ` ${name}` : ""}. This is how I sound.`, { ...c.voice, engine: "kokoro", voice });
            },
          },
          "Play a sample",
        ),
      );
    },
    leave: async () => {
      const c = ada();
      if (!c || c.voice?.voice === voice) return;
      const updated = { ...c, voice: { ...c.voice, engine: "kokoro", voice } };
      await api.put(`characters/${c.id}`, updated).catch(() => {});
      await app.refresh();
    },
  });

  // 4. brain
  const keys: Record<string, string> = {};
  // the Microsoft Store edition downloads the local brain only after this step has said what it is
  const edition: { store?: boolean } = (await desktop()?.edition?.().catch(() => null)) ?? {};
  let brainOk = cfg().brain?.autoSetup !== false;
  steps.push({
    title: "Brain",
    render: async () => {
      const status = h("p", { class: "setup-heard" }, "Checking…");
      const bar = h("i", { class: "setup-meter-fill" });
      const show = (s: any) => {
        if (!s || s.state === "idle") return void (status.textContent = "My local brain will set itself up in the background.");
        status.textContent = s.text;
        status.className = `setup-heard ${s.state === "ready" ? "ok" : s.state === "failed" ? "warn" : ""}`;
        bar.style.width = typeof s.pct === "number" ? `${s.pct}%` : s.state === "ready" ? "100%" : "0%";
      };
      show(await api.get("setup").catch(() => null));
      app.link.on("setup", (e: any) => shell.isConnected && show(e));
      const keyField = (id: string, label: string, hint: string) =>
        h("label", { class: "f" }, h("span", null, label), h("input", { type: "password", placeholder: "optional", oninput: (e: Event) => (keys[id] = (e.target as HTMLInputElement).value.trim()) }), h("small", { class: "muted" }, hint));
      return h(
        "div",
        null,
        h("h2", null, "My brain"),
        edition.store
          ? h("p", null, "I can run a private model on this computer. It works offline and nothing leaves your PC. To set it up I download Ollama (free, from ollama.com) and a model sized to your PC: a few GB, once.")
          : h("p", null, "I run a private model on this computer, set up for you on first launch. It works offline and nothing leaves your PC."),
        edition.store ? tog("Download my private local brain", brainOk, (v) => (brainOk = v)) : null,
        h("div", { class: "setup-meter" }, bar),
        status,
        h("details", null, h("summary", null, "Add a cloud brain for sharper answers (optional)"), keyField("gemini", "Google Gemini key", "Free, no card: aistudio.google.com/apikey. The best free one for ADA. Google may use free-plan text to improve its products."), keyField("openrouter", "OpenRouter key", "Free models, about 50 requests a day. openrouter.ai"), keyField("openai", "OpenAI key", "platform.openai.com"), keyField("anthropic", "Anthropic key", "console.anthropic.com")),
      );
    },
    leave: async () => {
      if (edition.store) {
        await save({ brain: { ...cfg().brain, autoSetup: brainOk } });
        if (brainOk) void api.post("setup/retry").catch(() => {});
      }
      const have = Object.entries(keys).filter(([, v]) => v);
      if (!have.length) return;
      const brains = (cfg().brains as any[]).map((b) => (keys[b.id] ? { ...b, apiKey: keys[b.id], enabled: true } : b));
      await save({ brains });
    },
  });

  // 5. your computer
  const hands = () => cfg().hands;
  let handsOn = hands()?.enabled !== false;
  let access = hands()?.access ?? "everything";
  let live = hands()?.pilot?.live !== false;
  steps.push({
    title: "Your computer",
    render: async () => {
      const trusted = (await desktop()?.isTrusted?.().catch(() => null)) ?? { accessibility: true, screen: true };
      return h(
        "div",
        null,
        h("h2", null, "Your computer"),
        h("p", null, "I can open apps, files and websites, find anything on your drives, and use the mouse and keyboard when you ask. Anything that sends, spends or deletes always asks you first."),
        tog("Let ADA use this computer", handsOn, (v) => (handsOn = v)),
        h(
          "label",
          { class: "f" },
          h("span", null, "What I can reach"),
          h(
            "select",
            { onchange: (e: Event) => (access = (e.target as HTMLSelectElement).value) },
            ...[["everything", "The whole computer: every drive and app (recommended)"], ["home", "My user folder"], ["folders", "Only the folders I choose"]].map(([v, l]) => h("option", { value: v, selected: v === access }, l)),
          ),
          h("small", { class: "muted" }, "Passwords, keys and wallets are always off-limits, and system folders are read-only."),
        ),
        tog("Always keep an eye on the screen (so I know what you mean by “this”)", live, (v) => (live = v)),
        isMac
          ? h(
              "div",
              { class: "setup-perms" },
              h("p", { class: "muted" }, "macOS needs two permissions for this:"),
              h("div", { class: "rowx" }, h("button", { class: "b", type: "button", onclick: () => desktop()?.privacy?.("accessibility") }, trusted.accessibility ? "Accessibility ✓" : "Allow Accessibility"), h("button", { class: "b", type: "button", onclick: () => desktop()?.privacy?.("screen") }, trusted.screen ? "Screen Recording ✓" : "Allow Screen Recording")),
            )
          : null,
      );
    },
    leave: async () => {
      const h0 = hands();
      await save({ hands: { ...h0, enabled: handsOn, access, pilot: { ...h0.pilot, live } } });
    },
  });

  // 6. email
  let address = "";
  let password = "";
  let found: any = null;
  let composeWith = hands()?.composeWith ?? "gmail";
  steps.push({
    title: "Email",
    render: () => {
      const info = h("p", { class: "setup-heard muted" });
      const pass = h("input", { type: "password", placeholder: "App password (not your normal password)", oninput: (e: Event) => (password = (e.target as HTMLInputElement).value.trim()) });
      const addr = h("input", {
        type: "email",
        value: address,
        placeholder: "you@example.com",
        oninput: (e: Event) => (address = (e.target as HTMLInputElement).value.trim()),
        onchange: async () => {
          found = null;
          if (!/@/.test(address)) return;
          info.textContent = "Looking up your mail servers…";
          const r = await api.post("mail/detect", { address }).catch(() => ({ found: null }));
          found = r.found;
          info.replaceChildren(found ? `${found.provider}. ${found.note ?? ""} ` : "I couldn't tell your provider; you can set the servers later in Settings › Hands › Email.", found?.appPasswordUrl ? h("a", { href: found.appPasswordUrl, target: "_blank", rel: "noopener" }, "Make an app password") : "");
          info.className = `setup-heard ${found ? "" : "warn"}`;
        },
      });
      return h(
        "div",
        null,
        h("h2", null, "Email"),
        h("p", null, "Connect your email so I can check, read, draft and send for you. Type your address: I'll find the servers. Every email is shown to you before it goes."),
        h("label", { class: "f" }, h("span", null, "Email address"), addr),
        info,
        h("label", { class: "f" }, h("span", null, "App password"), pass),
        h(
          "label",
          { class: "f" },
          h("span", null, "With no account connected, send through"),
          h(
            "select",
            { onchange: (e: Event) => (composeWith = (e.target as HTMLSelectElement).value) },
            ...[["gmail", "Gmail in the browser"], ["outlook", "Outlook on the web"], ["app", "My mail app"]].map(([v, l]) => h("option", { value: v, selected: v === composeWith }, l)),
          ),
        ),
      );
    },
    leave: async () => {
      const h0 = hands();
      const mail = [...(h0.mail ?? [])];
      if (address && password && found && !mail.some((m: any) => m.address === address)) {
        mail.push({ id: `mail-${mail.length + 1}`, label: found.provider, address, user: address, password, imapHost: found.imapHost, imapPort: found.imapPort, smtpHost: found.smtpHost, smtpPort: found.smtpPort });
      }
      await save({ hands: { ...h0, mail, composeWith } });
      const added = (app.config.hands.mail ?? []).find((m: any) => m.address === address);
      if (added && password) {
        const r = await api.post("hands/test", { kind: "mail", id: added.id }).catch((e: Error) => ({ ok: false, detail: e.message }));
        toast(r.ok ? `Email connected: ${address}` : `Email saved, but the test failed: ${r.detail}. Check it in Settings › Hands.`);
      }
    },
  });

  // 7. hands-free
  let handsFree = store.get("handsFree", !!desktop());
  let wakeWord = store.get("wakeWord", !!desktop());
  let remote = !!cfg()?.voice?.remote?.enabled;
  let buddy = !!cfg()?.voice?.buddy?.enabled;
  let login = (await desktop()?.loginItem?.().catch(() => null)) ?? null;
  steps.push({
    title: "Hands-free",
    render: () =>
      h(
        "div",
        null,
        h("h2", null, "Hands-free"),
        tog("Keep listening all the time", handsFree, (v) => (handsFree = v)),
        tog("Only answer when you say my name (“Ada, …”)", wakeWord, (v) => (wakeWord = v)),
        teachNameControl(app.listener),
        tog("Headset buttons (Play/Pause talks to me, Next allows, Previous denies)", remote, (v) => (remote = v)),
        tog("Let me live on your desktop, with my cat, while this window is away", buddy, (v) => (buddy = v)),
        login === null ? null : tog("Start with my computer", login, (v) => (login = v)),
      ),
    leave: async () => {
      store.set("wakeWord", wakeWord);
      if (handsFree !== app.listener.handsFree) document.querySelector<HTMLButtonElement>(".hf")?.click();
      store.set("handsFree", handsFree);
      const v = cfg().voice;
      await save({ voice: { ...v, remote: { ...v.remote, enabled: remote }, buddy: { ...v.buddy, enabled: buddy } } });
      if (login !== null) await desktop()?.loginItem?.(login);
    },
  });

  // 8. done
  steps.push({
    title: "Done",
    nextLabel: "Start",
    render: () =>
      h(
        "div",
        null,
        h("h2", null, name ? `All set, ${name}.` : "All set."),
        h("p", null, "Try saying:"),
        h(
          "ul",
          { class: "setup-try" },
          ...["Ada, open my PC", "Ada, open Chrome", "Ada, go to YouTube", "Ada, what's on my screen?", "Ada, find my CV", "Ada, email Gautham saying I'll be late", "Ada, what did I miss?", "Ada, help"].map((t) => h("li", null, `“${t}”`)),
        ),
        h("p", { class: "muted" }, "Run this again any time from Settings › About."),
      ),
    leave: async () => {
      await save({ setupDone: true });
      ctx.say(name ? `Nice to meet you, ${name}. I'm listening.` : "I'm listening.");
    },
  });

  /* ---------- running it ---------- */

  let i = 0;
  const show = async () => {
    dots.replaceChildren(...steps.map((s, j) => h("i", { class: j === i ? "on" : j < i ? "done" : "", title: s.title })));
    card.replaceChildren(await steps[i].render());
    back.style.visibility = i === 0 ? "hidden" : "visible";
    skip.textContent = i === 0 ? "Skip setup" : i === steps.length - 1 ? "" : "Skip";
    skip.style.visibility = i === steps.length - 1 ? "hidden" : "visible";
    next.textContent = steps[i].nextLabel ?? "Next";
  };
  const go = async (to: number, keep: boolean) => {
    next.setAttribute("disabled", "");
    try {
      if (keep) await steps[i].leave?.();
    } catch (e) {
      toast(`Couldn't save that: ${(e as Error).message}`);
    } finally {
      next.removeAttribute("disabled");
    }
    if (to >= steps.length) return close();
    i = Math.max(0, to);
    await show();
  };
  const close = () => {
    shell.remove();
    open = false;
    finished();
  };
  next.addEventListener("click", () => void go(i + 1, true));
  back.addEventListener("click", () => void go(i - 1, false));
  skip.addEventListener("click", async () => {
    if (i === 0) {
      // the Store edition fetches nothing that setup didn't get to explain
      await save(edition.store ? { setupDone: true, voice: { ...cfg().voice, ears: false } } : { setupDone: true }).catch(() => {});
      return close();
    }
    void go(i + 1, false);
  });
  shell.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.target as HTMLElement).tagName !== "BUTTON") void go(i + 1, true);
  });
  await show();
  return closed;
}

function tog(label: string, checked: boolean, onchange: (v: boolean) => void) {
  return h("label", { class: "tog" }, h("input", { type: "checkbox", checked, onchange: (e: Event) => onchange((e.target as HTMLInputElement).checked) }), label);
}

