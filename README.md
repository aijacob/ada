<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/ada-wordmark-dark.svg">
    <img src="assets/brand/ada-wordmark-light.svg" width="300" alt="ADA">
  </picture>
</p>

<p align="center"><b>Adaptive Digital Ally</b><br>
Companions made of light that think, remember and get things done on your computer.<br>
Many characters, one cortex, long-term memory, open models with automatic backups, and a desktop app that opens full screen.</p>

<p align="center">
<a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-9B5CFF?style=flat-square&labelColor=140A24"></a>
<img alt="Node 20+" src="https://img.shields.io/badge/node-20%2B-9B5CFF?style=flat-square&labelColor=140A24">
<img alt="Tests" src="https://img.shields.io/badge/tests-24%20passing-9B5CFF?style=flat-square&labelColor=140A24">
<img alt="Runs offline" src="https://img.shields.io/badge/runs-offline%20too-FFB347?style=flat-square&labelColor=140A24">
<img alt="No telemetry" src="https://img.shields.io/badge/telemetry-none-FFB347?style=flat-square&labelColor=140A24">
</p>

<p align="center"><img src="docs/screenshots/hero.webp" width="900" alt="ADA as a figure of violet and gold light on a dark nebula, answering a spoken introduction"></p>

---

You press Enter and a small galaxy spins at the centre of the screen. Then ADA weaves her silhouette out of her own heart, line by line and grain by grain, until a figure of light stands in front of you: a symmetrical 3D bust sculpted in light, rim-lit at every edge and traced with flowing lines from the neck to the heart, with hair made of hundreds of fine strands gathered into locks that frame her face. A breeze moves through her hair in gusts, light pulses from her heart as she speaks, and when you ask her to turn, lean, bow or toss her hair, her whole body moves and her hair swings after it.

Behind the light is a real assistant. ADA hears you, decides which character should answer, recalls what she knows about you, thinks with whichever model is available, acts on your computer when you ask (with your permission), and remembers what mattered afterwards.

<p align="center"><img src="docs/screenshots/weave.webp" width="900" alt="Four frames: the intro orb, the orb opening, the body weaving outward from the heart, and the finished silhouette"></p>

## Quick start

```bash
git clone https://github.com/aijacob/ada && cd ada
npm install
npm run build
npm start            # opens http://localhost:4317
```

ADA works straight away with her built-in offline brain. For real conversation, do any one of these:

- install [Ollama](https://ollama.com) and run `ollama pull qwen2.5:7b` (free, private, on your PC)
- paste a free [Groq](https://console.groq.com) or [OpenRouter](https://openrouter.ai) key in **Settings → Brains**
- load an open model into the window itself in **Settings → Brains → Model in this window** (no install, no key)

### Desktop app (full screen)

```bash
npm run desktop          # runs ADA as a full-screen desktop app
npm run desktop:win      # builds a Windows installer into desktop/release
```

The desktop app opens full screen, lives in the system tray, starts with your computer if you want it to, and comes up from anywhere with **Ctrl + Shift + Space**.

## A look inside

| The Council | Roundtable |
|---|---|
| <img src="docs/screenshots/council.webp" alt="Three figures on stage: Orion in cyan, ADA in violet, Juno in pink"> | <img src="docs/screenshots/roundtable.webp" alt="Four figures side by side; Orion welcomes the user back by name"> |
| **Studio: design a character** | **Your own voice commands** |
| <img src="docs/screenshots/studio.webp" alt="Studio panel with sliders for hair, shoulders, glow and particles, and colour swatches, next to a pink figure with a bun"> | <img src="docs/screenshots/commands.webp" alt="Commands panel with a good morning routine that reads the calendar and checks email"> |
| **Brains with automatic backups** | **Asks before it acts** |
| <img src="docs/screenshots/brains.webp" alt="Settings listing the brain chain: Ollama, LM Studio, Groq, OpenRouter and more, each with a key, model and test button"> | <img src="docs/screenshots/approval.webp" alt="An approval card: WhatsApp Gautham Krishna, I am running 10 minutes late, with Yes and No buttons"> |

## What it does

### Characters and scenes

Every character has a persona (role, traits, speaking style, expertise, boundaries, greeting), a voice, a look, its own memory settings, its own abilities and, if you like, its own brain. Four come with ADA:

| | Role | Look |
|---|---|---|
| **ADA** | your calm, steady everyday ally | violet and gold, long hair |
| **Orion** | strategist: plans, numbers, pricing, marketing | cyan, short hair |
| **Juno** | creative partner: ideas, names, design, stories | pink and amber, a bun |
| **Sage** | patient teacher: science, history, habits | green, flowing hair, halo |

Put up to four on stage together. A scene decides who answers: whoever you're talking to, whoever fits the question best, or everyone in turn. Say a name ("Juno, what do you think?") to pick someone, or "everyone" to hear them all. Characters on stage hear each other, turn to look at whoever is speaking, hand the floor over when someone else knows better, and can quietly consult each other before they answer.

Everything is editable in **Studio** with a live preview: body build, hair style, length and volume, shoulders, head size, glow, particle density, how much the wind moves the hair, halo and four colours. Paste SVG path data to give a character any silhouette you can draw.

### The cortex

Each reply runs through the same stages, and you can watch them in the cortex feed (the pulse icon):

```mermaid
flowchart LR
  A[You speak] --> B{Your commands}
  B -- match --> X[Run steps exactly]
  B -- no match --> C[Body commands<br/>look left, nod]
  C --> D[Route<br/>who answers]
  D --> E[Recall<br/>relevant memories]
  E --> F[Reflexes<br/>clear requests for small models]
  F --> G[Deliberate<br/>brain chain + tools]
  G --> H[Act<br/>speak, move, use hands]
  H --> I[Reflect<br/>facts, summary, insights]
```

- **Route**: by name, by expertise, or to everyone; with hand-offs between characters.
- **Recall**: memories ranked by relevance, recency and importance.
- **Reflexes**: clear requests ("what's on my calendar tomorrow", "open my CV") are recognised without a model, so even tiny local models and the offline brain can act on them.
- **Deliberate**: the model can call tools: memory, hand-offs, consulting other characters, and your computer.
- **Act**: speech streams sentence by sentence while inline tags like `[[look:left]]`, `[[mood:joy]]`, `[[gesture:nod]]`, `[[gesture:lean-left]]` and `[[gesture:hair]]` move the figure.
- **Reflect**: after the reply, ADA pulls lasting facts out of the exchange, folds old turns into a running summary and, every so often, writes higher-level insights about you.

### Memory

Long-term memory is shared between the characters on stage, with a private corner for each one. ADA remembers who you are, your people, your plans and your preferences, then uses them naturally ("Welcome back, Athul"). Open **Memory** to search, edit, pin, forget, export or import everything she knows. Memory matching uses model embeddings when they're available and a built-in local embedder when they aren't, so nothing has to leave your computer.

### Brains, with backups

ADA tries a chain of brains top to bottom and falls through to the next one when a brain is down, slow or out of quota:

| Brain | Needs |
|---|---|
| Ollama, on this PC | Ollama running (`qwen2.5:7b` by default) |
| LM Studio, on this PC | LM Studio's server |
| Groq · Llama 3.3 70B | free key |
| OpenRouter · DeepSeek | key (many free models) |
| Together · Qwen, Mistral | key |
| OpenAI | key |
| Anthropic · Claude | key |
| **Model in this window** | a WebGPU browser: Qwen 2.5, Llama 3.2, Phi 3.5, Gemma 2 run right in ADA's window |
| Offline brain | nothing; always last |

Reorder the chain, add any OpenAI-compatible server (vLLM, llama.cpp, a gateway), and pin a character to a specific brain or model. A brain that fails before it says anything is skipped and put on a short cooldown; local servers are health-checked in milliseconds, so a closed Ollama costs nothing.

### Hands: your computer, calendar, email and WhatsApp

| Say | ADA |
|---|---|
| "Open WhatsApp" / "open notepad" | launches exactly the app you mapped |
| "Find my CV" / "open the March invoice" | searches the folders you allowed, then opens it |
| "Read notes.md" | reads text files aloud |
| "Search the web for the best shawarma in Dubai" | web search with no key |
| "What's on my calendar tomorrow?" | reads your calendar from its private iCal link |
| "Any unread email from Zoho?" | checks your inbox over IMAP |
| "Message Gautham on WhatsApp saying I'm running late" | opens the chat with your message typed in |
| "Email Neha about Friday saying see you at 7" | drafts it, reads it back, sends after your yes |

- **Apps**: ADA lists everything installed on your computer (on Windows, the whole Start menu, Microsoft Store apps like WhatsApp included). You pick the exact app for each spoken name and test-launch it, so "open WhatsApp" can never open Chrome.
- **Contacts**: names, nicknames, WhatsApp numbers and emails. If a name is ambiguous, ADA asks instead of guessing.
- **Calendars**: Google Calendar, Outlook, iCloud, Zoho and Proton through their private iCal links. Time zones and repeating events are handled.
- **Email**: Zoho, Gmail, Outlook and iCloud presets; use an app password.
- **WhatsApp**: opens the chat with the message ready. Turn on auto-send and ADA presses send for you (Windows and Mac).

### Voice commands you define

**Commands** turns any phrase into exact steps, matched before any AI:

```text
"good morning"                                   → read today's calendar → check unread email
"message {name} on whatsapp saying {text}"       → send_whatsapp to {name}: {text}
"focus mode"                                     → open VS Code → open YouTube Music → "Focus mode. I'll keep quiet."
```

Use `{slots}` to capture parts of what you say. Steps can open apps, sites and files, send WhatsApps and emails, read the calendar and inbox, search the web, wait, speak, change mood or look somewhere. Test any phrase in the panel to see exactly what it will do.

### A body that moves

Say "turn your head to the left", "look at me", "lean to the right", "nod", "bow" or "toss your hair" and the figure does it at once, with no model involved. The torso follows the head, the hair lags and swings with real momentum, and a gusty breeze keeps it moving even at rest. Characters choose these moves themselves while they talk, and moods change the posture: playful sways, curious tilts, focused stills the wind.

<p align="center"><img src="docs/screenshots/motion.webp" width="900" alt="Four frames of ADA: at rest, hair streaming out after a toss, head and shoulders turned with the hair swinging behind, and leaning to one side"></p>

### Voice

- **Listening**: the browser's speech recognition, Whisper through Groq or OpenAI, or Whisper running privately in the window. Hands-free mode keeps listening; start talking and ADA stops to listen.
- **Speaking**: free browser voices per character, or OpenAI and ElevenLabs voices. The loudness of the voice drives the glow that pulses from the heart.
- **Shortcuts**: <kbd>Space</kbd> talk · <kbd>Esc</kbd> stop · <kbd>Ctrl</kbd> <kbd>K</kbd> type · <kbd>Z</kbd> zen mode · <kbd>F11</kbd> full screen.

## Security

ADA can touch your files, apps and messages, so it is built to be safe by default.

- **Ask first.** Sending email or WhatsApp messages always shows an approval card, which you can answer by voice. Opening files, apps and websites asks by default too, and so can reading files, mail and the web.
- **Allowlists, not guesses.** ADA reads and opens only inside folders you list, and launches only apps you mapped. App commands containing shell characters are rejected, and nothing runs through a shell.
- **Secrets are off limits.** `.env` files, SSH and cloud keys, key stores, wallets and anything named like a password or token are blocked even inside allowed folders.
- **Local only by default.** The server binds to `127.0.0.1`. Listening beyond this machine requires an access token (one is generated if you don't set it), sent as a bearer token or an HttpOnly, SameSite cookie.
- **No cross-site tricks.** State-changing requests need JSON and a same-origin `Origin`; WebSocket upgrades check origin too. A strict Content-Security-Policy keeps the page to its own code plus the model CDNs.
- **Keys stay home.** Keys and passwords live in your data folder and are never sent to the page (it sees `••••1234`). No telemetry, no accounts.
- **The desktop app** runs ADA's page sandboxed with context isolation, grants the microphone only to ADA's own origin, and sends every other link to your real browser.

See [SECURITY.md](SECURITY.md) to report a problem.

## Make your own character

Characters are plain JSON. Drop a file into `characters/`, or design one in Studio (saved to your data folder).

```json
{
  "id": "nova",
  "name": "Nova",
  "tagline": "Night-shift research buddy.",
  "persona": {
    "role": "a curious research partner",
    "description": "You dig into sources and explain what they actually say.",
    "traits": ["curious", "precise", "warm"],
    "speakingStyle": "Short sentences. One clear takeaway at a time.",
    "expertise": ["research", "papers", "science", "statistics"],
    "boundaries": "Never invent citations.",
    "greeting": "Nova here. What are we looking into?"
  },
  "voice": { "engine": "browser", "voice": "Aria|Samantha", "rate": 1, "pitch": 1 },
  "model": { "provider": "groq" },
  "appearance": {
    "build": "neutral", "hair": "bob", "hairLength": 0.4, "hairVolume": 0.5,
    "shoulderWidth": 0.55, "headSize": 0.5, "halo": false,
    "palette": { "core": "#f5fbff", "primary": "#3d7bff", "accent": "#7dffd2", "background": "#030814" },
    "glow": 0.7, "dust": 0.6, "wind": 0.5
  },
  "memory": { "enabled": true, "shareWithScene": true },
  "tools": ["remember", "recall", "forget", "web_search", "read_webpage", "find_files", "read_file"]
}
```

Scenes live in `scenes/` the same way: `{ "id": "lab", "name": "Lab", "characters": ["nova", "sage"], "mode": "auto", "maxSpeakers": 2 }`.

## Configuration

Everything is in **Settings** and saved to the data folder (`~/.ada`, or `./data` in a clone). Environment variables fill in blanks:

| Variable | |
|---|---|
| `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `TOGETHER_API_KEY`, `MISTRAL_API_KEY` | brain keys |
| `OLLAMA_HOST` | where Ollama runs (default `http://127.0.0.1:11434`) |
| `ADA_BRAIN` | brain to try first, e.g. `groq` |
| `ELEVENLABS_API_KEY` | premium voices |
| `ADA_PORT`, `ADA_HOST`, `ADA_TOKEN`, `ADA_DATA` | server port, bind address, access token, data folder |

`npx ada doctor` checks Node, the build, every brain in the chain and your hands setup.

## Development

```bash
npm run dev:web     # Vite with hot reload on :5173 (start the server with npm run dev)
npm test            # 24 tests: memory, cortex, conductor, reflexes, commands, contacts,
                    # calendar, file sandbox, config secrets, brain fallback, full server e2e
npm run typecheck
```

```text
src/                 server (TypeScript, 3 runtime dependencies: ws, imapflow, nodemailer)
  cortex/            pipeline, conductor, prompts, tools, reflexes, commands, reflection
  memory/            store, local embedder
  providers/         brain chain, OpenAI-compatible, Anthropic, in-window bridge, offline brain
  hands/             files, apps, web, calendar, mail, WhatsApp, contacts
web/src/
  figure/            the light figures: genome, shaders, stage (three.js)
  app/               voice, in-window model, panels
desktop/             Electron app
characters/ scenes/  presets
```

The renderer is self-contained: `web/src/figure` turns an appearance object into a body of light with no dependency on the rest of the app.

## Brand

The mark is the orb ADA is born from: a spiral of violet and gold around a white heart. The wordmark is set in Unbounded SemiBold and outlined, so it needs no font. Dark, light, mono and app-icon versions are in [`assets/brand`](assets/brand).

| | Dark | Light |
|---|---|---|
| Letters | `#F4EEFF` | `#140A24` |
| Violet | `#9B5CFF` | `#7C3CFF` |
| Gold | `#FFB347` | `#FF9F2E` |

## License

MIT © Athul Iyju Jacob. Built at [Old Port Solutions](https://oldport.ae). The ADA name and logo belong to the author; the MIT license covers the code. Open models and voices are subject to their own licenses.
