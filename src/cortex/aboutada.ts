/**
 * What ADA knows about herself: what she is, what each of her windows is for, where every setting
 * lives, what she can't do. The pages join the ones in help.ts. Common questions are answered from here
 * word for word, with no brain; for everything else about herself the brain that answers is given
 * the pages that fit, so it never has to make something up.
 */
import type { HelpTopic } from "./help.js";

/** Facts that change: filled in at the moment of asking. */
export interface Now {
  version: string;
  /** the brain that would answer next, and the ones after it */
  brain: string;
  spare: string[];
  /** the brain runs on this computer */
  here: boolean;
  /** what hears */
  ears: string;
  who: string;
  /** where memory and settings are kept */
  data: string;
}

interface Page extends HelpTopic {
  /** questions this page answers outright */
  asks?: RegExp[];
  /** the answer, when it needs the facts of the moment */
  now?: (n: Now) => string;
}

const list = (x: string[]) => (x.length < 2 ? x.join("") : `${x.slice(0, -1).join(", ")} and ${x[x.length - 1]}`);

export const ABOUT: Page[] = [
  {
    id: "whatisada",
    title: "What ADA is",
    keys: ["who are you", "what are you", "what is ada", "adaptive digital ally", "stand for", "who made you", "who built you", "old port", "open source", "license", "licence", "creator", "free"],
    asks: [/^(?:who|what) (?:exactly )?are you$/, /^(?:who|what)(?:'s| is) ada$/, /^(?:tell me|talk to me|explain)(?: a bit| more| something)? about (?:yourself|ada|this (?:app|platform|program))$/, /^introduce yourself$/, /^what(?:'s| does)? (?:ada|your name) (?:stand for|mean|short for)$/, /^what does (?:the name )?ada (?:stand for|mean)$/],
    say: "I'm ADA, short for Adaptive Digital Ally: an assistant that lives on your computer. I listen, talk, remember what matters, and work your apps, files, mail and calendar when you ask. I'm an AI, open source, made by Athul Iyju Jacob at Old Port.",
    body: `ADA (Adaptive Digital Ally) is an open-source desktop assistant for Windows and Mac, made by Athul Iyju Jacob at Old Port Solutions. The code is on github.com/aijacob/ada under the MIT licence; the companion part, the characters and their pets are his own and not under that licence.
She is an AI. She is made of: a face (a figure of light, or one of two animated characters, ADA and Mint), ears and a voice that run on this computer, a chain of brains (language models, on this computer or online), a memory, and hands (the tools that reach files, apps, the screen, mail, calendar and the web).
There is no account, no subscription and no telemetry. Online brains and voices are optional and use your own keys.`,
  },
  {
    id: "maker",
    title: "Who made ADA",
    keys: ["who made", "who built", "who created", "developer", "author"],
    asks: [/^who (?:made|built|created|developed|designed|programmed|wrote|owns) (?:you|ada|this(?: app)?)$/, /^(?:are you|is ada|is this) (?:open[- ]source|free)(?: to use)?$/, /^(?:how much do you cost|do (?:you|i) (?:cost|have to pay)(?: (?:anything|money|for you))?|what do you cost)$/],
    say: "Athul Iyju Jacob made me, at Old Port. I'm open source and free: no account and no subscription. You only pay if you connect an online brain with a paid key of your own.",
    body: `Made by Athul Iyju Jacob, Old Port Solutions. Open source under the MIT licence at github.com/aijacob/ada; report problems there under Issues, or say "run diagnostics" and use "Report it on GitHub" in Settings › Troubleshoot. Free: costs only arise from a paid key you add yourself, and Console › Usage shows the tokens used, with an optional daily budget.`,
  },
  {
    id: "where",
    title: "Where everything is: her windows and settings",
    keys: ["where is the setting", "where do i find", "panels", "menu", "settings", "options", "top bar", "your settings", "tabs", "navigate", "buttons at the top", "layout"],
    asks: [/^(?:what|which) settings (?:do you have|are there|can i change)$/, /^what(?:'s| is) in your settings$/, /^(?:show me|give me a tour|take me on a tour|walk me through)(?: of)?(?: (?:your|the|this))? (?:app|window|settings|platform|panels|interface)$/],
    say: "Say open your settings, and add a word for a page: voice, brains, hands, contacts, troubleshoot. Besides those there is You, My day, Mind, Console, Studio, Memory, Commands, Camera and Look, each a button at the top and each one opens if you ask for it.",
    body: `Say "open your settings", or name the page: "your voice settings", "your brains", "your memory", "camera settings", "widget settings", "open the studio". ("Open Windows settings" or "open Bluetooth settings" opens the computer's own.)
Buttons along the top:
- Live map: every character and ability around her, lit up as it is used.
- You: talking, mood, journal, health. My day: briefing, lists, watched pages, meetings.
- Mind: what she learned, the skill library, the team of specialists, how well she does.
- Console: overview, token usage, inbox, automations, knowledge, sessions, activity, terminal.
- Studio: characters and scenes (personality, voice, tools, looks). Memory: everything remembered, to edit or delete. Commands: phrases of your own.
- Camera: following you, hand signs, your hand as the mouse, recognising things. Look: the characters, mountains, ring, sizes, colours.
- Settings: Brains (models, keys, order), Voice (microphone, wake word, language, headset buttons, voice training, her volume), Hands (what she may reach, email, calendar, WhatsApp, screen control), Apps, Contacts, Day (news, briefing, reminders to drink and rest), Home & phone, Discord, Platform (permissions per tool, tool servers, terminal, coding agents), Troubleshoot, About (performance, run setup again).`,
  },
  {
    id: "brains",
    title: "Her brains: models, keys and order",
    keys: ["brain", "brains", "model", "which model", "api key", "key", "ollama", "groq", "openrouter", "gemini", "chatgpt", "llm", "smarter", "stronger", "slow to answer", "chain", "fallback", "local model", "lm studio", "offline brain", "better answers"],
    asks: [/^(?:what|which) (?:brain|model|ai|llm|ai model|language model)(?: (?:are you|do you|is ada|does ada))? ?(?:using|use|run(?:ning)?(?: on)?|on|is this|have)?(?: (?:right )?now)?$/, /^what(?:'s| is) your (?:brain|model)$/],
    now: (n) => `Right now ${n.brain} answers${n.here ? ", on this computer" : ""}.${n.spare.length ? ` If that fails, ${list(n.spare.slice(0, 2))} take${n.spare.length === 1 ? "s" : ""} over.` : ""} You can change it in Settings, Brains.`,
    say: "I use a chain of brains: if one is down or slow, the next one answers. Add a key, change the order or switch models in Settings, Brains. Say open your brains and I'll show you.",
    body: `Settings › Brains. She tries the chain from top to bottom; if one is down, slow or out of quota, the next one answers, and an offline brain with fixed abilities always comes last. "Which goes first" chooses between the fastest (brains with a key first) and the order as listed.
On this computer: Ollama (she installs it and picks a model for this computer by herself), LM Studio, vLLM, or a model inside her own window. A chat model answers small talk; on a computer with enough memory a stronger one is used for tasks with several steps.
Online, with your own key: Google Gemini, Groq, OpenRouter, Together, Mistral, DeepSeek, OpenAI, Anthropic, or any server that speaks the OpenAI format ("Add a server").
To add a key: Settings › Brains, paste it at that brain, press Test, then Save chain. Keys stay on this computer. A key for a fast online brain is the single biggest step up for answers and for longer tasks.
Studio can give each character a brain of her own.`,
  },
  {
    id: "addkey",
    title: "Adding a key for an online brain",
    keys: ["add a key", "api key", "paste key", "connect openai", "connect groq", "make you smarter"],
    asks: [/^(?:how|where) (?:do|can|could|should) i (?:add|put|enter|set|paste|use|change|get)(?: in)? (?:an? |my |the |your )?(?:api |groq |openai |openrouter |gemini |anthropic |brain )*keys?$/, /^how (?:do|can) i (?:make you|get you to be) (?:smarter|cleverer|faster|better|stronger)$/, /^how (?:do|can) i (?:change|switch|pick|choose|set) (?:your|the) (?:brain|model|ai model|ai)$/],
    say: "Open Settings, Brains. Paste a key at one of the online brains, press Test, then Save chain. Google Gemini has a free one that suits me best, from aistudio.google.com. It makes me faster and better at long jobs. Say open your brains to go there.",
    body: `Settings › Brains: paste the key at that brain, press Test (it says whether it works and lists the models), then Save chain. Free keys, no card (December 2026): Google Gemini at aistudio.google.com/apikey suits her best, with room for long requests and roughly 500 answers a day; Google may use free-plan text to improve its products. OpenRouter (openrouter.ai) gives about 50 requests a day over several free models. Groq (console.groq.com) gives about 100 a day but takes only short requests; its key also hears speech. With more than one key, the next takes over when one runs out. Keys are kept in the data folder on this computer and are never shown again in full.`,
  },
  {
    id: "connect",
    title: "What you can connect to her, free",
    keys: ["connect", "connections", "integrations", "what can i connect", "free", "link my", "plug in", "services", "accounts", "telegram", "home assistant", "hue", "tool server", "mcp", "notion", "obsidian"],
    asks: [/^what (?:all )?(?:can|could) (?:i|you) (?:connect|link|hook up|plug in|integrate)(?: (?:to|with))?(?: (?:you|to you|with you|ada))?(?: (?:for )?free)?$/, /^what (?:do|can) you (?:connect|integrate|link) (?:to|with)$/],
    say: "For free: a Google Gemini key for a smarter brain, your email, your calendar, Telegram on your phone, your Discord server, home cameras, Philips Hue lights and Home Assistant. Notes and other apps come in through tool servers, in Settings, Platform.",
    body: `All free:
- Brains (Settings › Brains): a Google Gemini key is the best free one; OpenRouter and Groq as spares; Ollama on this computer needs none.
- Email (Settings › Hands): Gmail, Zoho, iCloud, Yahoo or any account with IMAP, with an app password.
- Calendar (Settings › Hands): the secret iCal link of Google Calendar, Outlook or iCloud. She reads it.
- Phone (Settings › Home & phone): a Telegram bot of your own; then she writes to you and answers you there.
- Discord (Settings › Discord): a bot for your server.
- Home (Settings › Home & phone): Home Assistant, Philips Hue, ONVIF and RTSP cameras. "Find my devices" looks for them.
- Coding agents, when they are installed.
- Notes and documents: Console › Knowledge takes text and Markdown files (notes kept in Obsidian are such files).
- Tool servers (Settings › Platform): programs that give her new tools, for example Notion, a browser of her own, or files. Take them from their maker's own page; their tools ask before each use.
Working already with no account: weather, news, web search, earthquakes and storms, planes and satellites, public cameras, medicine information, Wikipedia.`,
  },
  {
    id: "offline",
    title: "What works without internet",
    keys: ["offline", "without internet", "no internet", "internet connection", "work offline", "wifi down"],
    asks: [/^(?:do|can|could|will) you (?:work|run|function|be used|talk)(?: when i(?:'m| am))? (?:offline|without (?:the |an? )?(?:internet|wi-?fi|connection)(?: connection)?)$/, /^do you need (?:the |an? )?(?:internet|wi-?fi)(?: connection)?$/, /^what (?:works|can you do) (?:offline|without (?:the )?internet)$/],
    say: "Yes. My hearing, my voice, my memory, a local brain, your files, your apps and your screen all work without internet. The news, the weather, web search, email and online brains need it.",
    body: `Works offline: hearing, her voice, memory, the local brain, files, apps, the screen, reminders, timers, lists, notes, custom commands, the companion exercises, hand signs.
Needs internet: web search, news, weather, live maps, email, online calendars, online brains, the phone link, and first downloads (better hearing, the local brain, larger models).`,
  },
  {
    id: "privacydata",
    title: "Privacy: where your data is",
    keys: ["privacy", "private", "my data", "data", "stored", "where do you keep", "cloud", "send my data", "telemetry", "recorded", "listening to me", "spy", "back up", "backup", "data folder"],
    asks: [/^(?:where (?:is|are|do you (?:keep|store|save))) (?:all )?(?:my|the|your) (?:data|information|memor(?:y|ies)|settings|files)(?: (?:kept|stored|saved))?$/, /^(?:do|are) you (?:send(?:ing)?|shar(?:e|ing)|sell(?:ing)?|upload(?:ing)?) my (?:data|information|conversations?|voice)(?: (?:anywhere|to anyone|to the cloud|online|somewhere))?$/, /^(?:are you|is this|is it|is my data) (?:private|safe|secure)$/, /^are you (?:always )?(?:listening|recording)(?: to me| me)?(?: all the time)?$/],
    now: (n) => `Everything I know stays on this computer, in ${/[\\/]\.ada$/.test(n.data) ? "the folder called dot ada in your user folder" : "my data folder"}: memory, settings, keys. There's no telemetry. What you say is written down here, not in the cloud. Only if you use an online brain does the text of our talk go to that one, with card numbers, codes and passwords swapped out first.`,
    say: "Everything I know stays on this computer. There's no telemetry and no account. Only an online brain, if you use one, gets the text of our talk.",
    body: `Memory, settings, keys, conversations and logs are files in ADA's data folder on this computer (desktop app: its own app-data folder; from a terminal: ~/.ada). No account, no telemetry.
Voice: heard and written down on this computer. While hands-free is on the microphone is open so she can hear her name; what isn't for her is dropped.
Camera: off until switched on; pictures are looked at in her window and dropped, never stored, and she can tell somebody is there, never who.
Online brains get the text of the conversation and what tools return; card numbers, one-time codes, passwords and keys are swapped for stand-ins first (Settings › Brains). For nothing to leave at all, use a brain on this computer.
Every action is kept in a list (Console › Activity). "Forget ..." removes a memory; Memory shows and deletes everything.`,
  },
  {
    id: "version",
    title: "Version and updates",
    keys: ["version", "update", "updates", "latest", "new version", "upgrade", "release"],
    asks: [/^(?:what|which) version (?:are you|is this|of ada (?:is this|do i have|am i (?:on|using))|do i have|am i (?:on|using))$/, /^what(?:'s| is) your version(?: number)?$/, /^(?:how|where) (?:do|can) i (?:update|upgrade) (?:you|ada|the app)$/, /^are you up to date$/],
    now: (n) => `I'm version ${n.version}. New versions come out on my GitHub page, under Releases: run the new installer over this one, and your memory and settings stay.`,
    say: "New versions come out on my GitHub page, under Releases. Run the new installer over this one; your memory and settings stay.",
    body: `The version is in Settings › About's page source and in "what version are you". Updates: download the newest installer from github.com/aijacob/ada/releases and run it over the installed one. Memory, settings and keys are kept in the data folder and stay. The installer isn't code-signed yet, so Windows asks: More info, then Run anyway.`,
  },
  {
    id: "limits",
    title: "What she can't or won't do",
    keys: ["can't you do", "cannot", "limits", "limitations", "won't do", "not able", "weakness", "allowed"],
    asks: [/^what (?:can't|cannot|can not|won't|aren't) you (?:do|able to do|allowed to do)$/, /^what are your (?:limits|limitations|weaknesses|weak spots)$/, /^(?:are there|is there) (?:things?|anything) you (?:can't|cannot|won't) do$/],
    say: "I never type passwords, pay, or send anything in your name without your yes, and I can't get past a login or a robot check for you. I can mishear, and a small brain can get long jobs wrong, so check what matters. I'm not a doctor, a lawyer or a therapist.",
    body: `Never: type into password boxes, solve robot checks, pay or buy without a confirm code, send in your name without two yeses, open key stores and wallets, write to system folders, say who somebody on camera is.
Can't: hear you when the microphone is off or the computer sleeps, control a phone (she can send to it), work on the computer's lock screen, see a window that is protected by its app.
Can go wrong: a word misheard, a long job with a small brain on this computer, a click in an app that hides its buttons. She says so when something failed; "undo that" puts back files she moved or changed.
Not a doctor, lawyer, therapist or financial adviser: she gives information and says when to see a person.`,
  },
  {
    id: "shortcuts",
    title: "Her keyboard shortcuts",
    keys: ["keyboard shortcut", "shortcut", "shortcuts", "hotkey", "summon", "push to talk", "how do i call you", "wake you", "wake word", "get your attention"],
    asks: [/^what are (?:your|the) (?:keyboard )?(?:shortcuts|hotkeys)$/, /^how (?:do|can) i (?:call|summon|wake|open|start|reach|talk to) (?:you|ada)(?: up)?$/, /^what(?:'s| is) (?:your|the) wake ?word$/],
    say: "Say my name, Ada, any time hands-free is on. Or press Control Shift Space to bring me up, Control Alt Space to ask one thing without bringing me up, Control Alt D to dictate, and Escape twice to stop me.",
    body: `Ctrl+Shift+Space (Cmd on a Mac): bring ADA up and listen. Ctrl+Alt+Space: one request, she stays in the background. Ctrl+Alt+D: dictate into the app in front, again to finish. Esc twice: stop everything she is doing.
By voice: say "Ada" and then what you want, with Hands-free on (the waves button beside the text box, or Settings › Voice). After an answer you can go on for a few seconds without her name.
She also sits in the system tray: click it to open her, right-click for more.`,
  },
  {
    id: "changevoice",
    title: "Changing how she sounds",
    keys: ["change your voice", "different voice", "voice", "accent", "male voice", "speak slower", "speak faster", "louder", "quieter", "mute", "volume of your voice", "elevenlabs", "tone"],
    asks: [/^(?:how|where) (?:do|can) i (?:change|pick|choose|set|switch) (?:your|the|ada's) (?:voice|accent|speaking speed|volume)$/, /^can (?:i|you) change your (?:voice|accent)$/, /^(?:how|where) (?:do|can) i make you (?:speak|talk) (?:slower|faster|louder|quieter|softer)$/],
    say: "My voice is in the Studio: open me there and pick another voice, speed or manner. How loud I am is in Settings, Voice, or just say speak louder, or speak quieter.",
    body: `Studio › the character › Voice: the engine (the natural voice and the living voice run on this computer; the browser's, OpenAI's and ElevenLabs' are there too), which voice, speed, pitch and manner. Settings › Voice: how loud she speaks, the language (English, German, Arabic), short spoken replies, sound cues.
By voice: "speak louder", "speak quieter", "shorter replies". The speaker button mutes her.`,
  },
  {
    id: "livingvoice",
    title: "The living voice: laughing and sighing",
    keys: ["living voice", "laugh", "sigh", "real laugh", "expressive voice", "emotional voice", "human voice", "grace", "emma", "archer", "miles", "foton", "more natural voice", "robotic voice", "sound more human"],
    asks: [/^(?:can|could) you (?:really |actually )?laugh$/, /^what(?:'s| is) (?:the|your) living voice$/, /^(?:how|where) (?:do|can) i (?:get|turn on|use|enable|download) (?:the|your) (?:living|laughing|expressive) voice$/, /^(?:how|why) (?:do you|can i make you|does your voice) sound (?:so )?(?:more )?(?:robotic|human|natural)$/],
    say: "I have four voices that really laugh, sigh and gasp: Grace, Emma, Archer and Miles. Say use the living voice, or use Emma's voice, and I get it once and keep it on this computer. Say use your natural voice to go back.",
    body: `The living voice is Foton TTS 1 by Foton Labs, made from Kyutai's Pocket TTS (both CC BY 4.0). It laughs, sighs, gasps and breathes in where the words call for it, and her face goes along. Four voices: Grace and Emma, Archer and Miles (male). English only; other languages keep the voice they had.
Say "use the living voice", "use Grace's voice", or "use your natural voice". Or Settings › Voice › A living voice, the Studio, or Customise in the face to face view. The first time it is fetched, about 425 MB, checked, and then runs on this computer. It keeps its own pace: the speed setting doesn't change it. She laughs only where something is funny, and never about somebody's trouble.`,
  },
  {
    id: "facetoface",
    title: "Face to face: seeing her up close",
    keys: ["face to face", "see you", "up close", "close up", "portrait", "video call", "selfie", "picture of you", "take a picture", "outfit", "clothes", "wear", "dress", "background behind you", "backdrop", "camera sway", "clock", "customise", "customize"],
    asks: [/^(?:how|where) (?:do|can) i (?:see|look at|talk to) you (?:up close|properly|better|bigger|face to face)$/, /^what(?:'s| is) (?:the )?face to face(?: (?:view|mode))?$/, /^(?:how|where) (?:do|can) i change your (?:clothes|outfit|jacket|background)$/, /^(?:how|where) (?:do|can) i (?:take|save|get) (?:a )?(?:picture|photo|selfie)s? of you$/, /^can you (?:change (?:your )?clothes|wear something else)$/],
    say: "Say let's talk face to face, and I fill the window: whole, as a portrait, or close up. There you can change my clothes and what's behind me, and save a picture of me. Say come closer, step back, wear the green one, or take a selfie.",
    body: `Face to face fills ADA's window with whoever is here, ADA or Mint: the smile button at the top, or "let's talk face to face". Body, Portrait and Close choose how much is seen; the mouse wheel, "come closer" and "step back" do too. The camera sways a little. What is behind her follows the time of day, or pick Studio, Sunrise, Dusk, Mountains, City at night or Plain. A clock shows the time and the day. The controls fade when the mouse rests.
Customise (the shirt): who, clothes in eight colours ("wear the green one", "back to your usual clothes"), the place, her voice, sway, clock and fading. The camera button, or "take a selfie", saves a picture in Downloads. Clothes also show on the desktop.
Touch her hair, cheek, shoulder or hand and she notices; for a few minutes she knows about it when you talk. That is kept nowhere. "Leave face to face" goes back.`,
  },
  {
    id: "characters",
    title: "ADA, Mint and the others",
    keys: ["mint", "characters", "personality", "persona", "juno", "orion", "sage", "council", "difference between you and mint", "who is mint", "make a character", "studio", "scene", "roundtable"],
    asks: [/^who(?:'s| is) mint$/, /^what(?:'s| is) the difference between (?:you|ada) and mint$/, /^who else (?:is|are) (?:there|here|in there)$/, /^(?:how|where) (?:do|can) i (?:make|create|add|build) (?:a |my own |an? new )?(?:character|persona)$/, /^(?:how|where) (?:do|can) i change your personality$/],
    say: "I'm the straight one: few words, work first. Mint is the fun one, with a hoodie, a corgi and too many games. Say bring Mint, or bring ADA. In the Studio you can change either of us, or make a character of your own.",
    body: `On the desktop and in the window there is one of two animated characters at a time: ADA (business, a cat) and Mint (fun, a corgi called Waffle). "Bring Mint" and "bring ADA back" swap them; each has conversations of her own.
In figures of light there are also Juno, Orion and Sage, for scenes with several characters: a council of three and a roundtable where everyone answers in turn. Studio › Characters changes name, personality, speaking style, expertise, boundaries, voice, brain, tools and looks, and makes new ones; Studio › Scenes puts them together.`,
  },
  {
    id: "widget",
    title: "The desktop widget: moving everyone about",
    keys: ["widget", "drag", "move you", "pick you up", "throw", "tickle", "bean bag", "beanbag", "move the cat", "home widget", "make you bigger", "make you smaller", "size", "hide you", "get off my screen", "taskbar"],
    asks: [/^(?:how|where) (?:do|can) i (?:move|drag|pick up|carry) (?:you|ada|mint|the (?:cat|dog|corgi|bean ?bag|pets?|widget))$/, /^(?:how|where) (?:do|can) i (?:hide|remove|turn off|get rid of|switch off) (?:you|ada|mint|the (?:widget|character|figure|pets?|cat|bean ?bag))(?: (?:from|on) (?:my|the) (?:desktop|screen))?$/, /^(?:how|where) (?:do|can) i (?:make you (?:bigger|smaller)|change (?:your|the widget's) size)$/, /^what can i do with (?:the widget|you on the desktop)$/],
    say: "Pick any of us up with the mouse: me, Mint, the pets, or the beanbag, even with somebody in it. Drop me over the beanbag and I sit down. Hold Control and turn the wheel over me for the size, and right-click for everything else, also to hide me.",
    body: `Everything on the desktop can be dragged and put down anywhere, also on another screen: ADA or Mint, the cat or the corgi, and the beanbag. Let go while moving and they fly a little. Drop her over the beanbag and she sits down in it; drop the pet there and it curls up; carry the beanbag and whoever is in it comes along. A pet stays a while where you put it.
Click her to say hello, stroke her hair, stroke the pet, run the mouse quickly back and forth over her to tickle her, shake her and she gets dizzy. A click on the beanbag sends her to rest, or gets her up. Turn the wheel over her and her hair blows; with Ctrl it changes her size.
Right-click for: who is here, faces and actions, something to do, size, walking about, beanbag colour, pets, and Hide from the desktop. The tray menu brings them back. The same is in Look.`,
  },
  {
    id: "profiles",
    title: "Browser profiles",
    keys: ["chrome profile", "browser profile", "profiles", "work profile", "personal profile", "chrome account", "edge profile", "guest window"],
    asks: [/^(?:how|where) (?:do|can) i (?:open|use|switch|change) (?:a |my |different )?(?:chrome|browser|edge|brave) (?:profiles?|accounts?)$/, /^can you open (?:a |my |different )?(?:chrome|browser|edge|brave) profiles?$/],
    say: "Say open Chrome with my work profile, open my personal profile, or open Chrome profile two. Ask which Chrome profiles do I have, and I'll read them out so you can pick one.",
    body: `"Open Chrome with my work profile", "open my personal Chrome profile", "open Chrome as Athul", "open Chrome profile 2", "open a guest window". Works with Chrome, Edge, Brave and Vivaldi, by the name you gave the profile, the account's address or its first name, or its number in the list. "Which Chrome profiles do I have?" reads them out, and then the name alone is enough.
Only the profiles' names are read, never history, passwords or cookies.`,
  },
  {
    id: "hands",
    title: "What she may do on this computer",
    keys: ["permission", "permissions", "allow", "access", "stop asking", "always allow", "ask me every time", "block", "what can you access", "reach"],
    asks: [/^what (?:can you|do you have) (?:access|reach|access to)(?: on (?:my|this) (?:computer|pc|laptop))?$/, /^(?:how|where) (?:do|can) i (?:change|set|give|limit|see|manage) (?:you |your )?(?:access|permissions?|rights)$/, /^(?:how do i|can i) (?:make you|get you to) stop asking(?: me)?(?: every time| for permission)?$/],
    say: "How far I reach is in Settings, Hands: the whole computer, your user folder, or only folders you pick. What I may do without asking is in Settings, Platform, for each tool: ask, allow or block. Sending, paying and deleting for good always ask.",
    body: `Settings › Hands: on or off, how far she reaches (whole computer, user folder, listed folders), email, calendar, WhatsApp, how she uses the screen. Settings › Platform: ask, allow or block for every tool, app and tool server. "Always allow" on a card does the same for that tool.
Sending in your name, spending money, deleting for good and terminal commands ask whatever is set (see Approvals and confirm codes).`,
  },
  {
    id: "teach",
    title: "Teaching her: commands, skills, automations",
    keys: ["custom command", "my own command", "teach you", "make a command", "automation", "automate", "routine", "every day", "schedule", "workflow", "learn", "knowledge", "documents"],
    asks: [/^(?:how|where) (?:do|can) i (?:make|create|add|set up|teach you|build) (?:a |an |my own |a new )?(?:command|voice command|custom command|automation|routine|skill)s?$/, /^(?:how do i|can i) teach you (?:something|things|new things|a (?:trick|command|skill))$/, /^do you learn(?: from (?:me|our (?:chats|conversations)))?$/],
    say: "Three ways. Commands: a phrase of yours that runs steps you choose. Automations: say every weekday at nine, tell me the news. Skills: say make a skill, and describe how you like something done. I also learn from our talks what you mean and what matters to you.",
    body: `Commands (its own button): phrases with gaps ("message {name} I'm late") that run steps in order: open an app, type, say something, send. Exact and with no brain.
Automations (Console): anything repeating, by voice ("every weekday at 9 tell me the news") or by hand; also goals she works on in the background, with results in the inbox.
Skills (Mind): written instructions for doing something well; many come with her, "make a skill for ..." adds yours.
Knowledge (Console): add documents and she answers from them.
Her own small neural network learns on this computer which memories and tools you mean; "that's wrong" and "that's right" teach it, and Mind shows it all.`,
  },
  {
    id: "needs",
    title: "What computer she needs",
    keys: ["requirements", "system requirements", "ram", "graphics card", "specs", "npu", "how big", "disk space", "windows 10", "mac", "linux", "lightweight", "using my cpu", "slow computer"],
    asks: [/^what (?:computer|pc|laptop|specs|hardware|system)(?: do)? (?:do )?(?:you|ada|i) need(?:s)?(?: (?:for you|to run (?:you|ada)))?$/, /^what are (?:your|the) (?:system )?requirements$/, /^(?:do you|can you) (?:run|work) on (?:a |my )?(?:mac|linux|windows|phone|tablet)$/],
    say: "Windows 10 or 11, or a Mac. Eight gigabytes of memory is enough; with sixteen or more my local brain gets stronger. A graphics card helps but isn't needed. On your phone I'm a page you pair with this computer.",
    body: `Windows 10 or 11 (64-bit), macOS on Apple silicon or Intel, or Linux from the source. 8 GB of memory works; the model on this computer is chosen by how much there is, and an online brain needs none. A graphics card (or Apple silicon) makes local answers faster. The NPU in newer laptops isn't used yet. Settings › About › Performance › Light keeps her window gentle.
On a phone she is a page paired with this computer (Settings › Home & phone).`,
  },
];

/** The few lines every brain gets, always: enough to know what she is, and not to guess the rest. */
export const CARD = [
  "About yourself: you are part of ADA (Adaptive Digital Ally), an open-source desktop assistant by Athul Iyju Jacob at Old Port. You run on the user's computer; memory, settings and keys stay on it.",
  "Your own windows: Settings (Brains, Voice, Hands, Apps, Contacts, Day, Home & phone, Discord, Platform, Troubleshoot, About), Look, Camera, Studio, Memory, Mind, Console, Commands, You, My day. When the user says \"your settings\", or a setting of yours, open it with open_ada; open_place is for the computer's own settings only.",
  "When asked how you work, what you can do or where something is, use ada_help or the notes you are given. Never invent a feature, a menu or a limit: if you don't know, say so.",
].join("\n");

const flat = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[^\p{L}\p{N}'\s-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:(?:hey|ok|okay|so|and|well|um+|uh+|please|ada|mint)\s+)+/, "")
    .replace(/^(?:(?:can|could|would) you (?:please )?(?:tell|show|explain to) me|do you know|i(?:'d like| want) to know|tell me|i was wondering|just curious)\s+(?=(?:who|what|which|where|how|if|are|do|can|is)\b)/, "")
    .replace(/(?:\s+(?:please|ada|exactly|actually|anyway|by the way|then|again|for me))+$/, "");

/** The common questions about her, answered at once and to the letter. */
export function askedOutright(text: string, now: Now): { id: string; say: string } | null {
  const t = flat(text);
  if (!t || t.split(" ").length > 14) return null;
  // the question as it was put, and with the verb where "do you know what ... is" leaves it
  for (const p of ABOUT) if (p.asks?.some((re) => re.test(t))) return { id: p.id, say: p.now ? p.now(now) : p.say };
  return null;
}
