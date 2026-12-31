<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/ada-wordmark-dark.svg">
    <img src="assets/brand/ada-wordmark-light.svg" width="300" alt="ADA">
  </picture>
</p>

<p align="center"><b>Adaptive Digital Ally</b><br>
Companions made of light that think, remember and get things done on your computer.<br>
Someone to talk to, a mind that learns from you, a team of specialists, your whole computer by voice, your home, the news of the world, and a desktop app where she lives above your taskbar with her cat, next to Mint and a corgi.</p>

<p align="center">
<a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-9B5CFF?style=flat-square&labelColor=140A24"></a>
<img alt="Node 20+" src="https://img.shields.io/badge/node-20%2B-9B5CFF?style=flat-square&labelColor=140A24">
<img alt="Tests" src="https://img.shields.io/badge/tests-249%20passing-9B5CFF?style=flat-square&labelColor=140A24">
<img alt="Runs offline" src="https://img.shields.io/badge/runs-offline%20too-FFB347?style=flat-square&labelColor=140A24">
<img alt="No telemetry" src="https://img.shields.io/badge/telemetry-none-FFB347?style=flat-square&labelColor=140A24">
</p>

<p align="center"><img src="docs/screenshots/hero.webp" width="900" alt="ADA as a figure of violet light in front of a glowing ring, with snow mountains behind her at dusk"></p>

---

You press Enter and a small galaxy spins at the centre of the screen. Then ADA weaves her silhouette out of her own heart, line by line and grain by grain, until a figure of light stands in front of you: a real human bust with true proportions, rim-lit at every edge and traced with flowing lines from the neck to the heart, with hair combed from thousands of fine strands into locks that frame her face, rest on her shoulders and fall down her back. A breeze moves through her hair in gusts, light pulses from her heart as she speaks, and when you ask her to turn, lean, bow or toss her hair, her whole body moves and her hair swings after it.

Behind her, a ring of light opens up when she speaks, and a Himalayan ridge of snow facets catches the last light: [mountains, ring and Look](#mountains-ring-and-look).

Behind the light is a real assistant. ADA hears you, decides which character should answer, recalls what she knows about you and what your documents say, thinks with whichever model is available, acts on your computer when you ask (with your permission), and remembers what mattered afterwards. When you step away she keeps going: scheduled tasks, long-running goals and jobs handed between characters, all reporting to one inbox.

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
- paste a free [Google Gemini](https://aistudio.google.com/apikey) key in **Settings → Brains** (no card; Google may use free-plan text to improve its products), or one from [OpenRouter](https://openrouter.ai)
- load an open model into the window itself in **Settings → Brains → Model in this window** (no install, no key)

### Desktop app for Windows and Mac

Download the latest installer from [Releases](https://github.com/aijacob/ada/releases): **ADA-x.y.z-win-x64.exe** for Windows 10 and 11, **ADA-x.y.z-mac-arm64.dmg** for Apple silicon and **mac-x64.dmg** for Intel Macs. These installers are not code-signed: on Windows choose *More info → Run anyway* (or get ADA from the Microsoft Store once it's listed: Microsoft signs that one, so there's no warning); on a Mac right-click ADA → *Open* the first time, then allow **Microphone**, **Screen Recording** and **Accessibility** in System Settings › Privacy & Security.

Or run and build it yourself:

```bash
npm run desktop          # runs ADA as a full-screen desktop app
npm run desktop:win      # builds the Windows installer into desktop/release
npm run desktop:mac      # builds the Mac disk images (run this on a Mac)
```

Every `v*` tag builds both on GitHub Actions and attaches them to the release, and also builds the Microsoft Store package ([how it's published](docs/MICROSOFT-STORE.md); [privacy policy](PRIVACY.md)). Each build is started once before it ships: its window has to show, and ADA has to say a sentence in her own voice and hear it back with her own recogniser.

**First-run setup.** The first time ADA opens, she walks you through about two minutes of setup:
- your name and language;
- a microphone test, where she shows you what she heard;
- her voice;
- her brain;
- what she can reach on your computer;
- your email (type the address and she finds the servers);
- hands-free options.

Each step saves as you go and can be skipped. You can run it again from Settings › About.

**Works out of the box.** The installer carries ADA's speech recognisers (Moonshine base for English, which reads only as much audio as you spoke and understands a short command in a fraction of a second; Whisper base for other languages) and her natural voice (Kokoro), so she listens and talks offline from the first launch, with nothing to download and no key. On first launch she also sets up her local brain by herself: she installs [Ollama](https://ollama.com) for your user only (the installer's signature is checked first; no admin prompt) and gets a model that suits your computer (Qwen3 30B-A3B with a 16 GB graphics card, Qwen3 4B on a CPU, a 1.5B model on a PC with under 7 GB of memory). With 24 GB of memory or more she also gets a second, stronger model (Qwen3.5 9B) that takes over for jobs with several steps, while the quick one goes on answering talk. A small card shows the progress. Switch it off with `brain.autoSetup` in Settings. On Linux she starts Ollama if it's installed and otherwise shows the one command to install it. Until a brain is ready, clear requests like "open Chrome", "take a screenshot" or "next song" still work, because they run without a model.

The desktop app opens full screen, lives in the system tray and starts with your computer (switch that off in the tray menu). After sign-in it waits quietly in the tray, listening; say her name and she appears as a small figure in the corner of the screen.

| Shortcut | What it does |
|---|---|
| **Ctrl + Shift + Space** (Cmd on a Mac) | bring ADA up full size and listen |
| **Ctrl + Alt + Space** (Ctrl + Option on a Mac) | talk: one request, without bringing her to the front |
| **Ctrl + Alt + D** | dictate into the app in front; again to finish |
| **Esc twice** | stop everything she is doing on the screen |

## A look inside

| The Council | Roundtable |
|---|---|
| <img src="docs/screenshots/council.webp" alt="Three figures in front of the mountains: Orion in cyan, ADA in violet, and Juno in pink with the ring behind her"> | <img src="docs/screenshots/roundtable.webp" alt="Four figures side by side in front of the mountains"> |
| **Studio: design a character** | **Your own voice commands** |
| <img src="docs/screenshots/studio.webp" alt="Studio panel with sliders for hair, shoulders, glow and particles, and colour swatches, next to a pink figure with a bun"> | <img src="docs/screenshots/commands.webp" alt="Commands panel with a good morning routine that reads the calendar and checks email"> |
| **Brains with automatic backups** | **Asks before it acts** |
| <img src="docs/screenshots/brains.webp" alt="Settings listing the brain chain: Ollama, LM Studio, Groq, OpenRouter and more, each with a key, model and test button"> | <img src="docs/screenshots/approval.webp" alt="An approval card: WhatsApp Gautham Krishna, I am running 10 minutes late, with Yes and No buttons"> |
| **Work that runs on its own** | **The console** |
| <img src="docs/screenshots/automations.webp" alt="Automations panel with scheduled tasks and long-running loops"> | <img src="docs/screenshots/console.webp" alt="Console panel with brain health, tools, MCP servers and the audit trail"> |

## They live on your desktop

<p align="center"><img src="docs/screenshots/desktop.webp" width="900" alt="ADA, a young woman with long dark curls and a black leather jacket, stands on the taskbar beside her violet beanbag and her orange cat, waves, and says in a speech bubble: Your lease summary looks done. Shall I send it?"></p>

While her full window is away, ADA and her cat live just above your taskbar, or Mint and Waffle the corgi do: one of them at a time, whichever you like. She walks about, plays and rests; clicks go through everywhere except on her.

- **Mint** is the second one: a black hoodie, gold-rimmed glasses, a short cut, a dry sense of humour and a whole dance of her own, fourteen seconds long, measured from a film of a dancer in space and seen from the front, the side and the back as she turns. "Mint, dance." She has a voice and a character too, so you can talk to her.
- **A place of their own.** A beanbag each, for when nobody needs them. They play on a games console, read, draw, work on a laptop, play the ukulele, listen to music, have a coffee, or stroke the cat. Change its colour, or give them something to do.
- **Pick anything up.** ADA, Mint, the cat, the corgi and the beanbag can all be dragged anywhere, also to another screen. Let go while moving and they fly a little. Drop her over the beanbag and she sits down in it, drop the pet there and it curls up, carry the beanbag and whoever is in it comes along. Run the mouse back and forth over her and it tickles; shake her and she gets dizzy; Ctrl and the wheel change her size.
- **A real face.** Fifteen painted expressions each, on one net of 468 points, so one melts into the next instead of replacing it: brows, lids and mouth each go their own way. How a face arrives is taken from real people: footage of people smiling, laughing, being startled, frowning, thinking and talking was measured frame by frame, and her smile builds, wavers and holds as theirs did, the eyes narrow after the mouth, the head goes along, and blinks fall where theirs fell. Lids come down over real eyes with their lashes on, and the eyes jump and rest the way eyes do. Her voice model tells her how long it holds each sound, so lips close on *m*, *b* and *p* when you hear them, and sad words don't come out of a grin.
- **Two characters, one at a time.** ADA is straight business: few words, the answer first, her laptop, phone and books when nothing is asked of her. Mint is the fun one: jokes, games, music, a dance out of the blue. Only one of them is on the desktop at a time, and whoever is there is who answers, in her own manner and voice. "Bring Mint", "switch to Mint", "bring ADA back" or "back to work" swap them, as do the right-click menu and Look.
- **They are bodies in space.** ADA and Mint are 3D models with skeletons, built from their own character sheets. They turn through every angle, an arm that comes toward you comes toward you, a knee goes forward when it bends, and every finger has its own joints. The face is the model's own and moves as a face does: lids slide down over real eyes, lips part over teeth and a tongue, brows, cheeks and jaw each pull by themselves, from any side, with fifteen expressions, blinks and speech. Nothing is painted on top. They are lit as in an animated film, with a warm lamp, a cool sky, light that glows through skin, and a thin rim along hair and jacket. On a computer without a working graphics chip, or where a model can't be loaded, they are drawn from their paintings instead.
- **They move as real people did.** Standing about, shifting their weight, talking with their hands, waving, shrugging, laughing, clapping, stretching, dancing: each of these is somebody who was recorded doing it, by motion capture or on film, measured joint by joint and put on each figure's own build. Every bone keeps its length, a foot that stands stays where it is and the body moves over it, and one recording fades into the next so that nobody ever starts over. Every recording is kept at a full 30 frames a second, an arm picks one way round and keeps to it, a turn from one view of her to the next goes through edge-on, and nothing, body or face, starts or stops in a single frame. Where only the upper body was filmed, the face that went with it comes along. The walk keeps to the hip, knee and ankle angles measured in people. Shoulders are one piece of cloth from the chest into the sleeve.
- **Hands with fingers.** Sixteen joints in each, bent and lit fresh for every picture. A resting hand gives at the wrist and curls with its own weight. She points, counts, makes a peace sign, gives you a thumbs up, taps her phone, types, presses the buttons of her games console and strums the ukulele, and her fingers trail a little when her arm swings. Give the camera a thumbs up or a peace sign and she makes it back.
- **She looks after you.** A glass of water, a proper break, eyes off the screen, bed. She counts the time you're really at the computer, waits while you're in a call or have something full screen, and shows it herself: "Stretch with me" and she does.
- **They notice.** With the camera on they keep their eyes on you and come over to your side of the screen. Hold up a mug and ask what it is, and one of them takes out a mug as well; the same for a phone, a book, a laptop, headphones and more.
- **Play with them.** Point at them and they look at you; pick them up and put them down anywhere, also on another screen; stroke the cat or the corgi; move the mouse quickly along the floor and they chase it. Double-click for ADA's window, right-click for the rest.
- **Say it**: "wave", "dance", "Mint, dance", "tell Mint to wave", "play with the corgi", "go to your beanbag", "play your game", "read your book", "play the ukulele", "take a nap", "come here", "play with your cat", "make a scared face", "wink at me", "give me a thumbs up", "wiggle your fingers".
- **Or use your own drawings**: a folder of PNG frames, Shimeji-style packs included.

### Face to face

<p align="center"><img src="docs/screenshots/face-to-face.webp" width="900" alt="Face to face: ADA in a wine red jacket at dusk, a large clock on the left, and on the right the Customise panel with clothes, places and voices. Below: Mint in a teal hoodie before a city at night, ADA close up at sunrise, and Mint whole, in a rust-coloured hoodie, before mountains"></p>

"Ada, let's talk face to face", or the smile button at the top: ADA or Mint fills the window and you talk as if she sat across from you.

- **Body, Portrait or Close**, by button, by the mouse wheel or by "come closer" and "step back". The camera sways a little, as if somebody held it.
- **Her clothes** in eight colours ("wear the green one", "back to your usual clothes"); she keeps them on on the desktop, and knows what she has on.
- **A place behind her** that follows the time of day, or a studio, a sunrise, dusk, mountains, a city at night. A clock with the day. Controls that fade when the mouse rests.
- **"Take a selfie"** saves the picture in Downloads.
- **Touch her** hair, cheek, shoulder or hand and she notices, and for a few minutes she knows about it when you talk. That is kept nowhere.

<p align="center"><img src="docs/screenshots/figures.webp" width="900" alt="The two 3D figures, each from the front, turned a little, from the side and from the back: ADA above, Mint below"></p>
<p align="center"><img src="docs/screenshots/desktop-mint.webp" width="900" alt="Mint, in a black hoodie and gold-rimmed glasses, stands beside her teal beanbag with Waffle the corgi, waves, and says: Hey hey! Weekend list looks good. Up for a dance?"></p>
<p align="center"><img src="docs/screenshots/expressions.webp" width="900" alt="ADA's fifteen expressions: smiling, grinning, content with her eyes closed, winking, surprised, laughing, sad, angry, skeptical, sleepy, confused, excited, disgusted, scared and smug"></p>
<p align="center"><img src="docs/screenshots/expressions-mint.webp" width="900" alt="Mint's fifteen expressions, with her glasses on: smiling, grinning, content with her eyes closed, winking, surprised, laughing, sad, angry, skeptical, sleepy, confused, excited, disgusted, scared and smug"></p>

## A mind that learns

<p align="center"><img src="docs/screenshots/mind.webp" width="900" alt="The Mind panel: searching every chat by meaning, the skill library with 57 skills, and a team job split between a researcher, an analyst and a critic"></p>

- **She remembers everything, and finds it by meaning.** Every conversation with her, and every chat you bring in. Ask for your data in ChatGPT, Claude, Gemini, WhatsApp, Telegram or Discord, drop the file into **Mind**, and ask "what did I say about the boiler?". A small language model on your computer ([BGE](https://huggingface.co/BAAI/bge-small-en-v1.5), 34 MB) understands what words mean, so the exact ones don't matter.
- **She learns from you.** A transformer network of 1.5 million numbers, written for ADA with no machine-learning library behind it, studies what you ask for, what helped and what you liked, while the computer is idle. A new version is kept only if it does better on things it was never shown; you see the score before and after. It decides which ability and which memories to put in front of the brain. The brain still writes the answers.
- **A skill library.** Fifty-seven tested ways of doing things: a hard message, a contract, a trip, a slow computer, a weekly review. She picks the right one herself. "Make a skill out of what we just did" adds yours, and a GitHub link brings in others in the common `SKILL.md` form.
- **A team of specialists.** "Put the team on finding us a flat": the job is split between a few of twenty-seven specialists, done side by side, questioned, and comes back as one answer. Add more from an open collection of roles on Hugging Face or from GitHub; those can look things up and touch nothing.
- **She checks her own work.** Every answer is looked over on your computer: did she do what she said, do the numbers come from what she read, how quick was she. A mistake that keeps coming back becomes a reminder to herself, dropped again if it doesn't help. Pages and mails that try to give her orders lose their teeth before a brain reads them. **Practice** puts any brain through eighteen made-up conversations and shows what it gets right.

Everything here stays on your computer. Moments that were hard for you are never learned from.

## Someone to talk to

<p align="center"><img src="docs/screenshots/companion.webp" width="900" alt="Left: ADA answers somebody whose boss presented their idea as his own: That's not okay. You earned better than that. Right: slow breathing with a circle of light that says Out"></p>

Say it however it comes: "work was awful", "I just need to vent", "tell me honestly, is this a bad idea?". She listens first, asks one thing at a time, and says it when she thinks you're wrong. Ask her to agree that Sydney is the capital of Australia and she won't.

- **Things she can do with you**: slow breathing, grounding, a worry that won't let go, a hard conversation, a bad night, a mood log, a journal, and the questionnaires doctors use for low mood and anxiety (screening, not a diagnosis). Also stories, riddles and games.
- **Medicines and health questions** are read from the official US label (openFDA) and from MedlinePlus. She never works out a dose. First aid works offline.
- **When something sounds dangerous** she stops everything else and gives you the emergency number and a crisis line for your country.
- **Good company on ordinary days too.** Ask how she is, what she likes, or say "ask me something" and she asks one light question about you. ADA is steady and plain with a dry aside now and then; Mint is playful and brings back the little things you mentioned. Both work with no model connected, and every brain is told the same rules: answer the person before the problem, one question at a time, be honest, be glad with them, never flatter.
- **She is a program**, not a therapist or a doctor, and says so. Asked whether she is a person, she says she is an AI; she doesn't play at romance, and she would rather you had good people around you than needed her. The journal, moods and scores stay in one file on your computer.

This part grew out of Ollie, the companion in GAMEHARBOR, by the same author, whose design and safety work is described in two public papers ([Zenodo](https://zenodo.org/records/23414048), [SSRN](https://doi.org/10.2139/ssrn.7740421)). It has [its own licence](src/ollie/LICENSE).

## The world, and your home

<p align="center"><img src="docs/screenshots/world.webp" width="900" alt="ADA says where the space station is; beside her a globe of light points shows its path and recent earthquakes, with a list below"></p>

- **News from many publishers at once**: "what's happening in the world?", "any news on the election?", "tell me more about the second one".
- **Events as they are measured**: earthquakes (USGS), tsunami bulletins (NOAA), storms, floods and volcanoes (GDACS, NASA). "Watch over Kochi for floods" and she speaks up when something happens there.
- **Look around**: the space station and when you can see it, the planes above you, public traffic and city cameras, all on a globe you can turn. This part comes from Marsad, by the same author.
- **Your cameras at home**: ONVIF and RTSP cameras are found on your own network. "Who's at the door?", "tell me if someone comes to the gate". Pictures are looked at on your computer; she can tell people, cars and animals, never who somebody is.
- **Your devices**: Philips Hue, Shelly, Tasmota and WLED are spoken to directly, with no cloud; everything else through Home Assistant.

## Your desktop assistant

| She sees your screen and asks before she acts | Always there, in the corner |
|---|---|
| <img src="docs/screenshots/assistant.webp" alt="ADA has looked at a Word document on screen (thumbnail top right) and asks to click Save, with Yes, Always allow and No buttons"> | <img src="docs/screenshots/corner.webp" alt="A small ADA floating in the bottom-right corner of the desktop while a Word document is open"> |

Say "ADA, …" from anywhere. She can:

- **talk** in a natural voice that runs on your computer, free and private
- **open, create and organise files** anywhere you allow: notes, CSVs, Word documents, folders, moves, the Recycle Bin
- **use the mouse and keyboard**: look at the screen, click buttons by name, type, press shortcuts, scroll and switch windows
- **take screenshots** when you ask, saved to Pictures › ADA Screenshots
- **draft emails** into your Drafts folder, or send them after your yes
- **type what you say** into any app with dictation, and transcribe voice notes
- **play, pause and skip music** and change the volume

Everything that touches your screen asks first, with an **Always allow** button for the things you trust her with. Details in [Hands](#hands-your-computer-calendar-email-and-whatsapp) and [Security](#security).

## Working in your apps

| A companion shows where she is about to act | Every step in a log, with a countdown before sending |
|---|---|
| <img src="docs/screenshots/pilot.webp" alt="A glowing orb with the note Click Save hovers over the Save button of a Word document, while the small ADA sits in the corner"> | <img src="docs/screenshots/steps.webp" alt="ADA's step log listing open Word, look at the screen, click the file, type, save, and a confirmation pill for Click Send with Cancel and Now"> |

Ask for something in an app ("open my meeting notes and add the action items") and ADA works through it the way you would: look, click, type, look again.

- **A companion on the screen.** A small orb of ADA's light flies to wherever she is about to click and shows what she is doing: listening, thinking, working, pointing, paused, error or done.
- **Background or drive.** In *background* (the default) she presses the app's own buttons where she can, and puts your pointer back after a click, so you can keep working. In *drive* she moves the real mouse; touch the mouse yourself and she pauses. *Assistive* tolerance ignores small movements from head pointers or a tremor.
- **Dry run.** She plans the steps and points at each place, but never clicks or types.
- **Guide mode.** She points at things and explains them aloud, one step at a time, so you learn the app and do it yourself.
- **Private mode.** She only ever sees the one app you name, never the rest of the screen.
- **Live mode.** Always listening without her name, and she looks at the screen when you say "this" or "here".
- **Only what changed.** A new picture of the screen goes to the brain only when something on it changed, which saves time and money.
- **Instant commands.** "Next tab", "new tab", "close tab", "scroll down", "page down", "go back", "refresh", "copy", "paste", "undo", "save it", "zoom in", "switch app", "pause the music": done at once, no model involved.
- **A countdown before sending or deleting.** Even for things you always allow, a pill with **Cancel** and **Now** gives you a few seconds. Anything that pays or buys always asks, and she never types into a password box.
- **Stop.** Press **Esc twice**, press **Stop** in the step log, or say "stop". Say "carry on" to continue.
- **Say the mode.** "Turn on guide mode", "dry run off", "switch to drive mode".

- **She draws to show you.** Circles round the button to press, boxes, arrows and notes, right on top of the app, plus her answer as a caption at the top of the screen while her window is out of the way. Pick the caption colours in Settings.
- **Pointer speed.** In drive style, slow enough to follow with your eyes, normal, or straight there.
- **Quicker.** Her first look at the screen starts the moment you start talking, she waits for a page to finish changing instead of a fixed pause, and every step tells her which window is now in front, so she looks again only when she needs to.
- **Nothing kept.** The pictures she takes to look at your screen live in memory and are gone when she closes, unless you choose to keep them. Screenshots you ask for are still saved to Pictures.
- **Deleting for good always asks.** "Delete forever", "Empty Trash" and Shift+Delete need your yes every time, with no countdown, like payments.

<img src="docs/screenshots/guide.webp" alt="In guide mode ADA boxes the Product layer, draws an arrow with the note Select the Product layer first, circles the mask button with the note Add a layer mask, and shows a caption at the top of the screen">

All of these are in **Settings → Hands → Working on your screen**.

### Let other agents use ADA's hands

`ada mcp` makes ADA an [MCP](https://modelcontextprotocol.io) server, so Claude Code, Cursor or your own agent can see the screen and act through her, with ADA's permissions, approvals, countdowns, step log and audit trail. For example, in Claude Code:

```bash
claude mcp add ada -- node /path/to/ada/dist/server/cli.js mcp
```

or in any MCP client's config:

```json
{ "mcpServers": { "ada": { "command": "node", "args": ["/path/to/ada/dist/server/cli.js", "mcp"] } } }
```

It finds the ADA that is running (the desktop app or `ada start`) by itself. Tools: `ada_observe`, `ada_act`, `ada_point`, `ada_stop`, `ada_status`, `ada_set_mode`. `ada mcp --print-config` prints ready-made settings for Claude Code, Codex, Cursor and OpenCode, and [`integrations/skills/ada-desktop`](integrations/skills/ada-desktop/SKILL.md) is a skill that teaches an agent how to work through ADA safely.

### Hands-free: headset and voice

ADA works without the screen, from your headphones and your voice.

- **Headset buttons.** Turn them on in the tray or **Settings → Voice → Hands-free**. Play/Pause once talks to ADA, twice repeats her last reply, three times plays or pauses your music. Next allows what she's asking, Previous denies it, and Previous three times stops everything. Every gesture can be remapped, or passed to your music player.
- **Approvals by voice, with codes for what matters.** Ordinary requests take one yes. Sending something in your name (email, WhatsApp, a job for a coding agent) takes two spoken yeses or a click. Spending money, deleting for good or running a command takes "confirm" plus the four digits ADA reads out. A headset button can never approve those.
- **What did I miss?** After a break, ask and ADA gives you a short round-up: new inbox items, requests that waited for your OK, jobs that finished, and anything that failed. From a terminal: `ada missed`.
- **Coding agents.** "Ask Claude Code to fix the failing test in the website project." ADA finds Claude Code, Codex, Gemini CLI and Antigravity (or your own), runs the job in the background in that project, and tells you when it's done. "Show me that" opens the full output. `ada agents` lists them.
- **Music ducking.** While ADA listens or speaks, other apps drop to 30% and come back to exactly where they were, even if ADA is closed mid-way. Windows uses each app's mixer volume, macOS lowers Spotify and Music, Linux lowers PulseAudio or PipeWire streams.
- **Short spoken replies.** ADA reads the first few sentences and leaves the rest on screen. Code and tables are mentioned rather than read, and links become their site name.
- **File names said right.** Nearby file and project names are given to the transcriber, and "auth middleware dot pie" becomes `auth_middleware.py`.
- **Sound cues.** You hear a soft click on a press, a rising tone when ADA starts listening and a falling one when she stops.
- **Language.** ADA works in English, Deutsch or العربية: she listens, replies and says her own lines (codes, round-ups) in the chosen language.
- **Fresh starts.** The conversation starts fresh after 12 hours of quiet, or when you say "start over". What ADA has learned stays in memory.
- **Your whole computer.** "Open my PC", "open Downloads", "open Settings", "open the Recycle Bin" and "open D drive" all work. With access set to the whole computer (the default), any installed app opens without a question, and file searches cover your folders first, then your other drives. Passwords, keys and wallets stay off-limits.
- **Always aware of the screen.** Every time you talk, ADA reads the window in front, the other open windows and the buttons and fields in view, so "this" and "that" make sense to any brain, even a small local one. Looking never asks; clicking and typing do.
- **Keyboard and clicks by voice.** "Type hello world", "press control s", "press alt tab" and "click Save" run straight away with any brain. Anything that sends, pays or deletes still asks first.
- **Token meter.** The top bar shows the API tokens used today; click it for Console › Usage: today, the last 7 and 30 days, a two-week chart, each brain's tokens read, written and served from the prompt cache, and an optional daily budget (the meter turns amber at 80% and red at 100%). Brains on your own computer are listed apart, since they cost nothing.
- **Fastest brain first.** With an API key set, brains reached online answer before a model on your own computer, which stays as the backup when the internet or the key fails (Settings › Brains › Which goes first).
- **Hundreds of everyday requests need no brain.** Volume, brightness, Wi-Fi, windows left and right, battery, sleep, timers and alarms that ring, sums, dates, time zones, the words you have selected ("make this shorter"): understood in your own words and done at once.
- **Control the computer from across the room.** No mouse, no keyboard:
  - **Numbers on the screen.** "Show numbers" puts a big yellow number on every button, link and box. Then "click 7", "double click 12" or "right click 3".
  - **Read the screen to click.** When "click Downloads" can't find a button by its name, ADA reads the words on the screen (Windows OCR, or Vision on a Mac) and clicks them.
  - **Shortcuts by name.** New tab, close tab, next tab, reopen tab, go back, go forward, refresh, select all, copy, paste, undo, redo, bold, save, find on page, zoom in, full screen, switch windows, minimise, show desktop, page down, go to the top, scroll down a little or a lot.
  - **Several steps in one breath.** "Open Chrome, then new tab, then type weather in Dubai and press enter." Every step runs straight away, or the whole request goes to her brain. Pause after "then" and she waits for the rest.
  - **Far-away hearing.** "Ada, I'm across the room" makes quieter speech count, turns her voice up and keeps the screen awake while she listens. "I'm back at my desk" sets it back. "Speak louder" and "speak quieter" work any time.
  - **Stop.** "Ada, stop", "cancel" or "never mind" drops whatever she's doing, straight away.
- **Small things, done at once.** "Flip a coin", "roll two dice", "pick a number between 1 and 50", "choose between pizza or pasta", "start the stopwatch". "Make me a password" shows twenty random characters and never reads them out. "Save that" puts her last answer in a file in Documents. "Save Jane's number, plus 971 50 123 4567" adds a contact.
- **Troubleshoot.** Settings › Troubleshoot (or "Ada, run diagnostics") checks:
  - the brain and how fast it answers;
  - the local model;
  - speech;
  - the screen and keyboard helper;
  - email;
  - memory.

  "Fix everything I can" restarts whatever has fallen over, "Ask ADA to diagnose" has her brain read the report and explain it, and a report (with secrets removed) is one click from a GitHub issue. Every few minutes she also checks herself quietly and restarts what's stuck.
- **Light on your computer.** Light performance is the default: the figure draws at a gentle frame rate and resolution, and slows almost to a stop behind other apps. Speech uses two threads, and PowerShell stays warm instead of starting for every action. The local brain is sized to the machine: a quick 4B model on a CPU, and a stronger 30B-A3B mixture-of-experts model when there's a graphics card to carry it.
- **Browsing by voice.** Say "open YouTube", "go to Gmail", "google flights to Kochi", "play lofi on YouTube" or "directions to Dubai Mall", and the page opens in your browser straight away.
- **Email by voice.** Say "Email Gautham saying the deck is ready." With your account connected (just type the address in Settings; ADA works out the servers, including Zoho and Microsoft 365 on your own domain), she sends it directly. With no account, she opens Gmail, Outlook on the web or your mail app with the email filled in, and presses Send only once she can see that compose window. Either way you see it first and approve it.
- **Built-in help.** Say "help with headset buttons" or any topic, or run `ada help <question>`. All the pages are in [docs/HELP.md](docs/HELP.md).

### From the terminal

```bash
ada doctor               # what's ready and what to fix (screen control, permissions, brains, the running ADA)
ada doctor --json        # the same for scripts and CI
ada ask "what's on my screen?"   # talk to the running ADA and print her answer
ada bench                # how fast this computer's screen looks and stops are
ada missed               # what happened since you last asked
ada agents               # the coding agents ADA can hand jobs to, and their latest jobs
ada help headset buttons # how any feature works
```

## What it does

### Characters and scenes

Every character has a persona (role, traits, speaking style, expertise, boundaries, greeting), a voice, a look, its own memory settings, its own abilities and, if you like, its own brain. Five come with ADA:

| | Role | Look |
|---|---|---|
| **ADA** | your calm, steady everyday ally | violet and gold, long hair |
| **Orion** | strategist: plans, numbers, pricing, marketing | cyan, short hair |
| **Juno** | creative partner: ideas, names, design, stories | pink and amber, a bun |
| **Sage** | patient teacher: science, history, habits | green, flowing hair, halo |
| **Mint** | easygoing maker: gadgets, code, music | mint and gold, a short cut; painted on the desktop |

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
| Google Gemini 3.5 Flash-Lite | free key, no card: the best free one for ADA |
| OpenRouter, free models | free key, about 50 requests a day |
| Groq · GPT-OSS 120B | free key, about 100 short requests a day |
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
| "Draft an email to Gautham about the invoice" | saves it to your Drafts folder, nothing sent |
| "Make a Word document on my desktop with the meeting notes" | writes a real .docx (or .txt, .md, .csv, .json...) |
| "Move last week's invoices into a folder called Paid" | creates the folder and moves them |
| "Take a screenshot" | saves a PNG to Pictures › ADA Screenshots and shows it |
| "Open Chrome and start a new tab" | opens the app, looks at the screen, clicks and types |
| "Open Chrome with my work profile", "which Chrome profiles do I have?" | opens that browser profile (Chrome, Edge, Brave, Vivaldi), or reads them out so you can pick one |
| "Open Chrome", with several profiles | goes straight into your usual one instead of stopping at "Who's using Chrome?"; then just say another profile's name to switch, or "always open Chrome with my work profile" |
| "Can you see what's on my screen?" | looks, reads it, and tells you what is there |
| "Open your settings", "open your voice settings" | opens her own settings at that page; "open Windows settings" opens the computer's |
| "What can't you do?", "where is my data?", "how do I add a key?" | she answers from her own manual, never from a guess |
| "Pause the music" / "turn it up" / "next song" | media keys |
| "Start dictation" | types everything you say into the app in front until "stop dictation" |
| "Transcribe the voice note in Downloads" | turns a recording into text |
| "Put it back" / "undo that" | reverses the last thing she did with a file |

- **Apps**: ADA lists everything installed on your computer (on Windows, the whole Start menu, Microsoft Store apps like WhatsApp included). You pick the exact app for each spoken name and test-launch it, so "open WhatsApp" can never open Chrome.
- **Contacts**: names, nicknames, WhatsApp numbers and emails. If a name is ambiguous, ADA asks instead of guessing.
- **Calendars**: Google Calendar, Outlook, iCloud, Zoho and Proton through their private iCal links. Time zones and repeating events are handled.
- **Email**: Zoho, Gmail, Outlook and iCloud presets; use an app password.
- **WhatsApp**: opens the chat with the message ready. Turn on auto-send and ADA presses send for you (Windows and Mac).
- **Your whole computer**: in **Settings → Hands** choose how far ADA reaches: the whole computer (the default), your user folder, or only the folders you list. Secrets stay off limits at every level, system folders are read-only, and deleting means the Recycle Bin, never a permanent delete.
- **Mouse, keyboard and screen**: ADA can look at your screen, click buttons by their label (or by position), type, press shortcuts, scroll, switch windows and use the clipboard. Before acting in another app she shrinks to the corner so the app gets your keyboard back. With a brain that can see pictures (GPT-4o and later, Claude, Gemini, Llama 4, Qwen-VL, LLaVA, Gemma 3) she reads the screenshot; on Windows she also gets the list of buttons and links in the window in front, so smaller brains can find their way too. These tools ask first, with an **Always allow** button. Windows uses PowerShell and UI Automation; on a Mac give ADA Accessibility and Screen Recording permission; on Linux install `xdotool`.

### Every day

<p align="center"><img src="docs/screenshots/day.webp" width="900" alt="ADA with the My day panel open: her briefing, upcoming birthdays, and how long each app was in front today"></p>

These need no brain and no key, so they answer at once and work offline (apart from what has to be fetched).

| Say | ADA |
|---|---|
| "Brief me" / "good morning" | weather, calendar, birthdays, reminders, to-dos, unread mail and headlines, in one go |
| "Add milk, eggs and bread to my shopping list" | keeps any list you name; "tick off milk", "I've called the bank" |
| "What's the news?" / "any news about Dubai?" | headlines from the feeds you choose |
| "Mum's birthday is 3 May" | tells you the day before, and on the day |
| "What was I doing at three?" / "how long was I in Excel today?" | your day timeline: window titles only, on this computer, off until you turn it on |
| "Watch this page and tell me when the price drops below 500" | reads it on a schedule and speaks up once |
| "Turn off the bedroom lights" | your home, through [Home Assistant](https://www.home-assistant.io) |
| "Remind me to drink water every 45 minutes" / "stretch with me" / "I'm fasting today" | water, breaks, eyes, meals and bed, by the time you're really at the computer |
| "Take meeting notes" … "the meeting is over" | a Word document with a summary, decisions, follow-ups and the full text |

- **Meeting notes** hear you through the microphone and the others through the computer's sound, so calls work in any app (Windows, and macOS 14.2 or later). It all becomes words on this computer, no sound is kept, and a sign stays on screen. Tell the others you're taking notes.
- **On your phone.** Connect a Telegram bot of your own and pair it with a six-digit code. Ask her anything, send voice notes and files, get screenshots and reminders, answer her questions with a tap. She answers one phone, opens no port, and never pays or deletes for good from there.
- **She notices habits.** Ask for the same thing around the same time on four days and she offers, once, to do it by herself.

### Your Discord server

<p align="center"><img src="docs/screenshots/discord.webp" width="900" alt="Settings, Discord: ADA looking after the Old Port Lounge server, with today's numbers and the channels she reports to"></p>

Connect a bot of your own in **Settings → Discord** and ADA looks after your server from this computer. Everything is off until you switch it on.

- **Order.** A word list that sees through disguises ("w0rd", "w o r d"), strikes that expire, timeouts, and a report to your moderators with a "Not a strike" button. Spam is scored on repeats, bursts, shouting and mass mentions.
- **A log** of deleted and edited messages, joins, leaves, names, roles, timeouts, kicks and bans, with who did it.
- **People.** Welcome and goodbye messages, roles on joining, levels with rewards, birthdays, role buttons, voice rooms that appear and vanish, and a list of who may not join.
- **Commands.** `/level`, `/leaderboard`, `/birthday`, `/strikes`, `/joke`, `/motivate`, and for moderators `/purge` and `/setlevel`.
- **From the computer.** "How's my server doing?" and "post on Discord in announcements: we're closed on Friday". You always see it before it goes out.

### Voice commands you define

**Commands** turns any phrase into exact steps, matched before any AI:

```text
"good morning"                                   → your briefing
"message {name} on whatsapp saying {text}"       → send_whatsapp to {name}: {text}
"focus mode"                                     → open VS Code → open YouTube Music → "Focus mode. I'll keep quiet."
```

Use `{slots}` to capture parts of what you say. Steps can open apps, sites and files, send WhatsApps and emails, read the calendar and inbox, search the web, wait, speak, change mood or look somewhere. Test any phrase in the panel to see exactly what it will do.

### Works on its own

ADA is also an agent platform. Everything below lives in the **Console** (the terminal icon in the top bar), and characters can use all of it themselves.

- **Tasks.** Things that run on a schedule: every weekday at 8:25, every two hours, once tomorrow at 9, or when ADA starts. A task is either an instruction a character carries out with their tools, or a fixed workflow of steps (the same steps voice commands use). Say "every weekday at 8:30, brief me on my day" and she sets it up, after asking you.
- **Loops.** A goal a character keeps working on across many runs while you are away: "track UAE marketing manager openings this week and shortlist the five best". Each run they leave themselves notes for the next; they stop when they say they are done or hit the run limit.
- **Subagents.** Any character can delegate a job to another ("have Sage research this"). The job runs in the background with that character's own tools, and they report back on stage and in the inbox.
- **Inbox.** One place for everything that needs you: finished tasks, loop results, delegated jobs, approvals you missed, and on request your unread mail and today's events.
- **Knowledge base.** Upload or paste documents (text, markdown, HTML, CSV, JSON). They are chunked and embedded; the most relevant passages are handed to the character on every turn and answers cite them as [Title]. Characters can also search them on purpose.
- **Skills.** The library under [Mind](#a-mind-that-learns); every character can use it. Your own live in `<data folder>/skills/<name>/SKILL.md`.
- **Tool servers (MCP).** Connect any Model Context Protocol server over stdio in **Settings → Platform**. Its tools join every character's toolbox and ask before each use unless you allow that server.
- **Searchable transcripts.** Every conversation is kept in full, even after the live session folds old turns into a summary, and can be searched from the Console.
- **Audit trail.** Every tool call, approval, automation run, MCP call and terminal command is recorded in `audit.jsonl`, with secrets masked, and shown in the Console.
- **Terminal.** Optional and off by default: characters (and you, from the Console) can run commands in one folder you choose. Every command a character wants to run asks you first, and dangerous ones are refused outright.
- **Snapshots.** `npx ada snapshot`, or the button in the Console, copies your whole data folder before you upgrade.

| Automations | Knowledge base |
|---|---|
| <img src="docs/screenshots/automations.webp" alt="Console showing a weekday morning briefing task, a two-hourly inbox sweep and a form to add a new task"> | <img src="docs/screenshots/knowledge.webp" alt="Console knowledge tab listing two documents with search across them"> |

### A body that moves

Say "turn your head to the left", "look at me", "lean to the right", "nod", "bow", "toss your hair", "show me your profile", "show me your back" or "turn around" and the figure does it at once, with no model involved. Everything is real 3D: the body is a human mesh, the hair is grown from the scalp and falls over the shoulders and down the back, and every line of light sits on the surface, so the figure holds up from any side. The torso follows the head, the hair lags and swings with real momentum, and a gusty breeze keeps it moving even at rest. Characters choose these moves themselves while they talk, and moods change the posture: playful sways, curious tilts, focused stills the wind.

<p align="center"><img src="docs/screenshots/turntable.webp" width="900" alt="ADA from the front, three-quarter, in profile and from behind, with her hair falling down her back"></p>

<p align="center"><img src="docs/screenshots/motion.webp" width="900" alt="Four frames of ADA: at rest, hair streaming out after a toss, head and shoulders turned with the hair swinging behind, and leaning to one side"></p>

### Mountains, ring and Look

- **The mountains** are a digital Himalaya: thousands of snow and rock facets with glowing edges, gold on the summits, mist in the valleys. Light climbs the slopes when ADA talks.
- **The ring of light** stands behind her. It opens with her voice, leans in with yours while she listens, and light runs around it while she thinks. In a scene with several characters it moves behind whoever is speaking.
- **Look** (the mountain button) has five ready looks and a slider for everything, from the size of the ring to the snow line. Changes show at once and are kept. Prefer something quieter? Switch to the night sky, or turn ADA into an orb of light.
- **By voice**: "hide the mountains", "hide the ring", "turn into an orb", "be yourself", "show the live map".
- **The live map** shows every character and ability around ADA. They light up when she really uses them, and clicking one tells you what it does, what it last did and what to ask.
- **The corner** has the time, the weather and your next reminder. The weather needs your city once and sends nothing but its name to [Open-Meteo](https://open-meteo.com).

| The live map | Look | As an orb |
|---|---|---|
| <img src="docs/screenshots/map.webp" alt="ADA with her characters and abilities around her: Screen, Files, Messages, Memory, Apps, Web, Calendar, Knowledge"> | <img src="docs/screenshots/look.webp" alt="The Look panel with five ready looks, switches for the mountains, ring and voice line, and sliders"> | <img src="docs/screenshots/orb.webp" alt="ADA as an orb of light points inside the ring, in front of the mountains"> |

### Eyes: following you, your hand as the mouse, knowing what things are

Turn on the camera with the eye button (it's off until you do) and ADA knows you're there. Any webcam works, or the front or back camera of a tablet.

- **She follows you.** She turns her head, then her shoulders, and steps to the side as you walk around, in her window and on the desktop. Raise a hand and she follows that instead. The picture can keep you in the middle, and cameras with a motor turn with you. In a group scene everyone turns to you.
- **Your hand is a mouse.** Point to move, thumb and finger together to click, keep them together to drag, two fingers to scroll, sweep an open hand to go back or forward, make a fist to rest. It works the whole computer, and the real mouse always wins. A hand in the air is never still, so the pointer is drawn along as if on a short string: it holds while your hand only trembles and follows as soon as it really moves. In a simulated test with the shake of an ordinary webcam, a pointer held "still" for ten seconds travels about an eighth as far as it did before, and about a third as far in a dim room.
- **She knows what things are.** "What am I holding?", "read this to me", "how many cups are there?", or drop a picture in the window. Two small models that ship with her know about 1,700 everyday things in a few seconds, offline. A larger one, fetched once if you want it, describes whole pictures and reads labels.
- **Bring your own model.** Paste a Hugging Face link or point at a folder: models that name, find or cut things out (ONNX) run in her window, vision models (GGUF) in Ollama. If a model comes in neither form she says so, and suggests one that does.
- **Hand signs**, held for about a second: open palm to stop her, point up to talk, thumbs up or down to answer what she's asking, a peace sign to hear it again, a wave to say hello. Each one can do something else, or nothing.
- **Expressions.** Smile and she brightens; frown and she softens. It sees what a face is doing, not what you feel.
- **It stays with you.** Every picture is looked at once by small models on your own computer and dropped: never recorded, saved or sent, unless you ask an online brain about one. She can tell that somebody is there, never who. A small mirror with a red dot stays on screen while the camera is on; it turns off with the window, unless you ask it to stay, and then a sign on the desktop says so. A thumbs up or a pinch can only answer ordinary requests, never a payment or a deletion.

<p align="center"><img src="docs/screenshots/recognise.webp" width="820" alt="Two pages of the Camera panel: the moves for using your hand as the mouse, and a picture in which a coffee mug has been recognised"></p>
<p align="center"><img src="docs/screenshots/camera.webp" width="900" alt="ADA turned to one side after someone walking past, with the Camera panel open: follow, step to the side, hand signs and what each one does"></p>

### Voice

- **Listening**: the desktop app downloads a strong recogniser once ([NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), 672 MB, 25 languages) and runs it on your computer, in a process of its own; it knows the names in your contacts and apps, and copes much better with accents: in a test with accents and background noise it got 17% of the words wrong, where the small model got 29%. Until then, and on computers with little memory, Moonshine (English) or Whisper (other languages) are built in. Also possible: Whisper through Groq or OpenAI, or the browser's speech recognition. Troubleshoot › What I heard shows how long each request took: to understand, to her first words, and to her voice. Hands-free mode keeps listening; start talking and ADA stops to listen.
- **Speaking**: every character has a natural voice that runs in the window itself, free and private ([Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), Apache-2.0, about 90 MB downloaded once; WebGPU when available). Pick from 27 voices in Studio. While it loads, the browser voice covers. OpenAI and ElevenLabs voices are there too. The loudness of the voice drives the glow that pulses from the heart.
- **A voice that laughs**: say "use the living voice" and she gets four voices that laugh, sigh, gasp and breathe in where the words call for it: Grace, Emma, Archer and Miles, from [Foton TTS 1](https://huggingface.co/fotonlabs/foton-tts-1) by Foton Labs, made from Kyutai's Pocket TTS (both CC BY 4.0). One download of 425 MB from the publishers' own page, checked against its checksums, and then it runs on your computer, in a process of its own, without Python: ADA carries only the two small graphs of the model (`assets/voice/lively`), which read the weights straight from the published file. On two slow cores it speaks about four times as fast as it takes to listen. Her mouth and her face laugh at the same moment. English; other languages keep the voice they had. She laughs only where something is funny, never about somebody's trouble.
- **Always listening, answers to her name**: the desktop app keeps the microphone on from the start and answers when you say her name, at the start or the end ("Ada, open Chrome", "open Chrome, Ada"), plus follow-ups right after she speaks. Turn hands-free off with the button by the mic, or the name rule off in **Settings → Voice**. If Windows or macOS is blocking the microphone, ADA says so and opens the right privacy page.
- **Only your voice**: read three sentences in **Settings → Voice** and hands-free listening answers to you, not the TV or other people ([WeSpeaker](https://github.com/wenet-e2e/wespeaker), CC BY 4.0, 7 MB, on this computer). It's a filter, not a lock.
- **Your own words**: teach her the names she keeps getting wrong.
- **Voice training**: say "train my voice" and read ten short sentences, plus two for each name or term you type in. She keeps what she got wrong about your own names and terms (it goes into Your words, where you can read and change it) and leaves everyday words alone. She also reads the microphone and says when it is too quiet, turned up too far, or the room is loud. Nothing is recorded to disk and nothing leaves the computer. A correction in passing teaches her too: "No, I said message Gautham."
- **Said the way a person would say it**: "AED 250" is "250 dirhams", a phone number goes digit by digit, "v1.12" is "version 1 point 12", "32°C" is "32 degrees Celsius", and her own name is a word and not three letters. Each character has a pace of her own: ADA steady, Mint lively, and both slower with more room in a hard moment.
- **Joining the talk in the room** (off until you switch it on): "Ada, join the conversation" keeps the last two minutes of what is said near her in memory only, so "Ada, what do you think?" makes sense. It is never saved. "Forget what you heard" clears it.
- **Dictation**: <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>D</kbd> or "start dictation" types what you say into the app in front; "new line", "new paragraph", "comma" and "full stop" work; "stop dictation" ends it.
- **Shortcuts**: <kbd>Space</kbd> talk · <kbd>Esc</kbd> stop · <kbd>Ctrl</kbd> <kbd>K</kbd> type · <kbd>Z</kbd> zen mode · <kbd>F11</kbd> full screen.

## Security

ADA can touch your files, apps and messages, so it is built to be safe by default.

- **Ask first.** Sending email or WhatsApp messages always shows an approval card, which you can answer by voice. Opening files, apps and websites asks by default too, and so can reading files, mail and the web.
- **Reach you choose.** ADA reaches the whole computer, your user folder, or only the folders you list (Settings → Hands). System folders are never written to, replacing a file asks, and deleting only ever moves to the Recycle Bin. Apps outside your mapped list are found among installed apps and always ask before launching. App commands containing shell characters are rejected, and nothing runs through a shell.
- **Other agents get no more than ADA has.** `ada mcp` goes through the running ADA: the same permissions, approvals, countdowns and audit trail, and only screen tools.
- **Never a password, never a payment on its own.** ADA refuses to type into password boxes, and clicks that pay, buy or order always ask, even when that tool is always allowed.
- **The camera is yours.** Off until you turn it on in ADA's Camera panel, where it says what it does; the desktop app refuses the camera to the page before that. Pictures are processed in ADA's window and dropped, a sign stays on screen while it is on, and it stops when the window is hidden. The vision library is pinned to a version without usage reporting.
- **The screen is visible.** Every time ADA looks at your screen, a thumbnail shows it. Clicking, typing and screenshots ask first unless you chose **Always allow**. Values reach the system scripts as environment variables, never pasted into script text, and ADA is told never to type passwords, card numbers or codes or to press buy, pay or send on a web page.
- **Secrets are off limits.** `.env` files, SSH and cloud keys, key stores, wallets and anything named like a password or token are blocked even inside allowed folders.
- **Local only by default.** The server binds to `127.0.0.1`. Listening beyond this machine requires an access token (one is generated if you don't set it), sent as a bearer token or an HttpOnly, SameSite cookie.
- **No cross-site tricks.** State-changing requests need JSON and a same-origin `Origin`; WebSocket upgrades check origin too. A strict Content-Security-Policy keeps the page to its own code plus the model CDNs.
- **Permissions per tool and per app.** In **Settings → Platform** every tool, app and MCP server can be set to ask, allow or block. Blocked tools are never offered to the model at all. Scheduling tasks and starting loops ask by default.
- **Command screening.** The optional terminal refuses commands that wipe or format disks, shut the machine down, pipe scripts from the internet into a shell, evaluate arbitrary code, ask for admin rights or touch stored credentials, whatever is approved. Everything else still needs your yes, runs in your chosen folder with a time limit, and lands in the audit trail.
- **An audit trail.** Every action ADA takes on your behalf is written to `audit.jsonl` in your data folder.
- **Background work stays supervised.** Tasks and loops run with the same tools and the same approvals; an approval nobody answers is declined and left in your inbox.
- **Secrets stay home too.** Card numbers, one-time codes, passwords and keys in what ADA reads for you are swapped for a stand-in before an online brain sees anything, and filled in again on this computer.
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
| `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `TOGETHER_API_KEY`, `MISTRAL_API_KEY` | brain keys |
| `OLLAMA_HOST` | where Ollama runs (default `http://127.0.0.1:11434`) |
| `ADA_BRAIN` | brain to try first, e.g. `groq` |
| `ELEVENLABS_API_KEY` | premium voices |
| `ADA_PORT`, `ADA_HOST`, `ADA_TOKEN`, `ADA_DATA` | server port, bind address, access token, data folder |

`npx ada doctor` checks Node, the build, every brain in the chain and your hands setup.

## Development

```bash
npm run dev:web     # Vite with hot reload on :5173 (start the server with npm run dev)
npm test            # 309 tests: memory, cortex, commands, file sandbox, brain fallback, listening, her
                    # companion side, the learning network, skills, helpers, the world, the home,
                    # full server e2e, and everything that talks to the outside (tool servers,
                    # Home Assistant, Telegram, Discord) against a stand-in of its own
npm run typecheck
```

```text
src/                 server (TypeScript, 4 runtime dependencies: ws, imapflow, nodemailer, satellite.js)
  cortex/            pipeline, conductor, prompts, tools, reflexes, commands, reflection
  mind/              the network that learns, every chat, finding things by meaning
  agents/ check/     the team of specialists; looking over her own work, practice
  ollie/             someone to talk to (its own licence, see src/ollie/LICENSE)
  world/ home/       news, events, cameras and the sky; cameras and devices at home
  eyes/              what is in a picture: asking, saying it, models of your own
  voice/             her ears: the strong recogniser in a process of its own
  platform/          tasks and loops, inbox, knowledge base, skills, MCP client, audit, transcripts, screening
  memory/            store, local embedder
  providers/         brain chain, OpenAI-compatible, Anthropic, in-window bridge, offline brain
  hands/             files, apps, web, calendar, mail, WhatsApp, contacts, news, smart home, undo
  discord/           looking after a Discord server: the rules, the connection, what she does
web/src/
  figure/            the light figures: body mesh, genome, shaders, stage (three.js)
  ada/               the painted ADA and Mint, the cat and the corgi: rig, face, acting, walking, dancing, mouth shapes, their things
  eyes/              knowing what is in a picture
  world/ home/ ollie/  the globe; cameras at home; the companion's side of the window
  app/               voice, in-window model, panels
desktop/             Electron app
characters/ scenes/  presets
skills/              bundled skills (SKILL.md folders)
tools/bust/          builds the body mesh from MakeHuman (CC0)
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

MIT © Athul Iyju Jacob. Built at [Old Port Solutions](https://oldport.ae). The two 3D figures were built from their character sheets with Meshy's image-to-3D model. The body mesh is derived from the [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh, released under CC0; `tools/bust` rebuilds it. The shape of the desktop ADA's hands comes from the same place. Hands, faces and what a camera sees are read by [MediaPipe](https://github.com/google-ai-edge/mediapipe) and its models (Apache-2.0); things in pictures by [RF-DETR](https://huggingface.co/onnx-community/rfdetr_small-ONNX) and [SigLIP 2](https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX) (Apache-2.0) through [transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0), with names drawn in part from [LVIS](https://www.lvisdataset.org) (CC BY 4.0); described and read by [Qwen3-VL](https://ollama.com/library/qwen3-vl) (Apache-2.0) when you fetch it. How ADA and Mint move was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu), a database created with funding from NSF EIA-0196217, in Bruce Hahne's BVH conversion; both are free to use for anything. Some of it, and how their faces move, was measured in stock footage from [Mixkit](https://mixkit.co) under its Stock Video Free License; only the measurements are here, none of the footage.

**Not under the MIT license:** the folders `src/ollie` and `web/src/ollie` (someone to talk to) are © Athul Iyju Jacob, all rights reserved: you may read them and run them inside ADA, not use them elsewhere ([terms](src/ollie/LICENSE)). The painted ADA and her cat (`web/public/ada`), Mint and the corgi (`web/public/mint`), the ADA name and the logo belong to the author too.

What others made, with thanks: listening by [NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) (CC BY 4.0) through [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache-2.0) with [Silero VAD](https://github.com/snakers4/silero-vad) (MIT), Moonshine and Whisper (MIT); her voice by [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0), and the voices that laugh by [Foton TTS 1](https://huggingface.co/fotonlabs/foton-tts-1) (Foton Labs, CC BY 4.0), which is made from [Pocket TTS](https://github.com/kyutai-labs/pocket-tts) and the Mimi codec (Kyutai, weights CC BY 4.0, code MIT); ADA converts the model to ONNX graphs and leaves the weights unchanged, sounds by [phonemizer.js](https://github.com/xenova/phonemizer.js) (Apache-2.0, built on eSpeak NG, GPL-3.0); telling voices apart by WeSpeaker (CC BY 4.0); meaning by [BGE small](https://huggingface.co/BAAI/bge-small-en-v1.5) (MIT) on [ONNX Runtime](https://onnxruntime.ai) (MIT); orbits by [satellite.js](https://github.com/shashwatak/satellite-js) (MIT); land outlines from [Natural Earth](https://www.naturalearthdata.com) (public domain); roles from [awesome-chatgpt-prompts](https://huggingface.co/datasets/fka/awesome-chatgpt-prompts) (CC0). News and events come from their publishers, GDELT, Wikipedia (CC BY-SA), USGS, NOAA, GDACS, NASA EONET, The Space Devs, adsb.lol (ODbL) and the road and city agencies whose cameras are shown. Medicines and health pages: openFDA and MedlinePlus. The PHQ-9 and GAD-7 are by Drs. Spitzer, Williams, Kroenke and colleagues, free to use.
