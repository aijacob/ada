/**
 * Built-in help: ADA answers "how do I…" questions about herself from these pages, with no
 * model and no internet. `ada help` prints them; `ada help <question>` finds the best one.
 */

export interface HelpTopic {
  id: string;
  title: string;
  /** Words people use when they ask about this. */
  keys: string[];
  /** One or two sentences ADA can say out loud. */
  say: string;
  /** The full page, shown on screen. */
  body: string;
}

export const HELP: HelpTopic[] = [
  {
    id: "start",
    title: "What ADA can do",
    keys: ["what can you do", "help", "features", "abilities", "commands", "capabilities", "start", "getting started"],
    say: "I can talk with you, remember what matters, open and find files, browse, read your calendar and email, send messages when you say so, and use the mouse and keyboard on your screen. Ask how any of that works.",
    body: `Talk to ADA with Ctrl+Shift+Space (summon) or Ctrl+Alt+Space (push to talk, stays out of the way).
She can: find, open, read and create files; open apps and websites; search the web; read your calendar and email; draft and send email and WhatsApp messages (always asking first); look at your screen and click, type and scroll for you; schedule reminders and background jobs; hand coding jobs to Claude Code, Codex or Gemini CLI; and remember things across days.
Say "what did I miss" after a break, "repeat that" to hear the last reply again, and "help with <topic>" for any of the pages here.`,
  },
  {
    id: "remote",
    title: "Headset buttons",
    keys: ["headset", "headphones", "earbuds", "airpods", "media keys", "buttons", "remote", "play pause", "next button", "press"],
    say: "Turn on Headset buttons in Settings, Voice. Then one press of play-pause talks to me, two presses repeat my last reply, next allows and previous denies. A button can never approve anything that spends money or deletes for good.",
    body: `Settings › Voice › Headset buttons. While it is on, your headphone (and keyboard) media keys belong to ADA; set any gesture to "Pass to music player" to keep that press for your music.
Defaults: Play/Pause once = talk, twice = repeat the last reply, three times = play/pause music. Next once = allow what ADA is asking, Previous once = deny, Previous three times = stop everything.
Safety: a button can approve an ordinary request. It can't approve sending something in your name (say yes twice, or click) or anything critical (money, deleting for good, terminal commands: say "confirm" and the code).`,
  },
  {
    id: "confirm",
    title: "Approvals and confirm codes",
    keys: ["approve", "approval", "confirm", "code", "yes", "permission", "allow", "deny", "safety", "ask first"],
    say: "Ordinary things take one yes. Sending something in your name takes two spoken yeses or a click. Spending money, deleting for good or running a command takes confirm plus the four-digit code I read out.",
    body: `Three levels:
- Normal: one yes, a click, or a headset button.
- Risky (sends email or messages, hands a job to a coding agent, schedules things): say yes twice, or click once.
- Critical (spends money, deletes for good, terminal commands): say "confirm" and the four digits ADA reads out (for example "confirm 4 7 2 1"), or click. A headset button never approves these.
Unanswered requests time out after 90 seconds and land in your inbox.`,
  },
  {
    id: "look",
    title: "Mountains, ring and Look",
    keys: ["mountain", "mountains", "himalaya", "ring", "orb", "background", "look", "design dial", "sliders", "appearance", "live map", "map", "voice line", "overview", "clock", "scenery"],
    say: "Open Look, the mountain button at the top, to change what stands behind me: the mountains, the ring, how bright everything is, and whether I'm a figure or an orb. You can also just say hide the mountains, or turn into an orb.",
    body: `Look (the mountain button in the top bar) holds everything about the picture. Start from one of five looks (Himalaya, Quiet peaks, Golden hour, Orb, Night sky), then move the sliders: every change shows at once and is kept. Double-click a slider to put it back, and use Copy and Load to share a look.
By voice or typing: "show the mountains", "hide the mountains", "hide the ring", "turn into an orb", "be yourself", "show the live map".
The ring opens up with ADA's voice, listens with yours, and light runs around it while she thinks. In a scene with several characters it moves behind whoever is speaking.
Live map (first button in the top bar): every character and ability around ADA. An ability lights up when she really uses it; click one to see what it does, what it last did, and things to ask. With the map closed, only the ability in use shows for a moment.
The corner shows the time, the weather and your next reminder. Turn it, and the voice line, on or off in Look.`,
  },
  {
    id: "camera",
    title: "Camera, hand signs and following you",
    keys: ["camera", "webcam", "gesture", "gestures", "hand", "hand signs", "thumbs up", "wave", "expression", "expressions", "smile", "face", "follow me", "watch me", "see me"],
    say: "Turn on the camera with the eye button at the top, or say turn on the camera. I'll turn to you, follow your hand, and understand a thumbs up, a thumbs down, an open palm to stop, and pointing up to talk. The pictures never leave your computer.",
    body: `The eye button in the top bar opens Camera. It is off until you turn it on there, and a small mirror with a red dot stays on screen the whole time it is on.
Following: ADA turns to you and steps to the side as you walk around. Raise a hand and she follows it; lower it or hold it still and she looks back at you. From across the room she follows your whole figure.
Hand signs, held still for about a second: open palm = stop, pointing up = start listening (no need to say her name), thumbs up = yes, thumbs down = no, peace sign = repeat, wave = hello. Change what each one does in Camera.
A thumbs up is worth one yes, like a headset button: ordinary requests only. Sending something in your name takes a second yes, and paying, deleting for good or running a command needs the spoken code or a click.
Expressions: smile and she brightens, frown and she softens. It reads what a face is doing, not what you feel. "Tell her brain" is off unless you turn it on; it then adds one word, like "smiling", to what you say.
By voice: "turn on the camera", "turn off the camera", "follow me", "stop following me", "can you see me?".
Privacy: pictures are looked at once by small models on this computer and dropped. Nothing is recorded, saved or sent. The camera also turns off when ADA's window is hidden or minimised.
Good light and facing the camera help. If it says the camera is blocked, allow it for ADA in Windows Settings › Privacy & security › Camera, or macOS System Settings › Privacy & Security › Camera.`,
  },
  {
    id: "day",
    title: "My day: briefing, lists, news, birthdays",
    keys: ["briefing", "brief me", "good morning", "my day", "to-do", "todo", "to do list", "shopping list", "lists", "list", "news", "headlines", "birthday", "birthdays", "joke", "motivate"],
    say: "Say brief me for your day in one go. Add milk to my shopping list, or what's on my to-do list, works any time. Ask what's the news, or tell me a birthday and I'll remember it.",
    body: `The sun button in the top bar opens My day: your briefing, lists, birthdays, watched pages and meetings.
Briefing: "brief me" or "good morning" gives the weather, calendar, birthdays, reminders, to-dos, unread mail and headlines, whichever are set up. Choose what's in it in Settings › Day, where she can also say it by herself in the morning.
Lists: "add milk, eggs and bread to my shopping list", "what's on my to-do list?", "tick off milk", "I've called the bank", "clear my packing list". Any name makes a list.
News: "what's the news?", "any news about Dubai?". The feeds are yours to choose in Settings › Day.
Birthdays: "Mum's birthday is 3 May", "when is Gautham's birthday?", "whose birthday is next?". She tells you the day before, and on the day.
"Tell me a joke" and "motivate me" need no brain at all.
Habits: ask for the same thing around the same time on four days and she offers, once, to do it by herself. Turn that off in Settings › Day.`,
  },
  {
    id: "timeline",
    title: "Day timeline",
    keys: ["timeline", "what was i doing", "how long was i", "time spent", "screen time", "activity"],
    say: "Turn on the day timeline in Settings, Day. Then ask what was I doing at three, how long was I in Excel today, or what was that page about visas.",
    body: `Off until you turn it on in Settings › Day or My day › Today. It notes which app and window is in front, never pictures and never what you type, and keeps it on this computer for the number of days you choose.
Ask: "what was I doing at 3?", "what did I do yesterday afternoon?", "how long was I in Excel today?", "what was that page about visas?", "when did I last have the budget open?".
Private browser windows, password managers and banking are always left out; add your own words to leave out in Settings › Day.
"Pause my timeline for an hour" and "forget what I did in the last 30 minutes" work by voice. My day has buttons for the same, and for forgetting everything.
An online brain sees some of it only when it has to answer a question of yours about your day.`,
  },
  {
    id: "watch",
    title: "Watching web pages",
    keys: ["watch a page", "watch this page", "price drop", "in stock", "website changes", "track a price", "watching"],
    say: "Say watch this page and tell me when it changes, or tell me when the price drops below five hundred. Copy the page's address first, or say it.",
    body: `"Watch example.com/lamp and tell me when the price drops below 500", "tell me when this page says in stock", "watch this page every 2 hours". For "this page", copy its address first.
She reads the page on a schedule (every hour unless you say otherwise) and only speaks up when the thing you asked about happens. My day › Pages shows them all, with Look now, Pause and Remove. "What are you watching?" and "stop watching the lamp page" work by voice.
Pages behind a sign-in, and pages that only fill in inside a browser, can't be watched this way.`,
  },
  {
    id: "meetings",
    title: "Meeting notes",
    keys: ["meeting", "meeting notes", "minutes", "take notes", "transcript", "call notes"],
    say: "Say take meeting notes when it starts and the meeting is over when it ends. I write down what's said, then save a Word document with a summary, decisions and follow-ups. Always tell the others.",
    body: `"Take meeting notes" (or My day › Meetings) starts, "the meeting is over" ends. Your microphone is Me; in the desktop app the computer's sound is Them, so calls work in any app (Windows, and macOS 14.2 or later, which asks for permission once).
Everything is turned into words on this computer. No sound is kept, and a sign stays on screen the whole time. "Ada, …" still reaches her during a meeting.
At the end she saves a Word document in Documents › ADA Meetings with a summary, decisions, follow-ups and the full text, and offers to put your follow-ups on your to-do list. The summary is written by your brain chain; with no brain connected you still get the full text and the follow-ups she can hear for herself.
Headphones give the cleanest notes. Always tell people you're taking notes: in many places the law asks for it.`,
  },
  {
    id: "myvoice",
    title: "Only your voice, and your own words",
    keys: ["my voice", "only my voice", "other people", "tv", "voice id", "recognise me", "teach you my voice", "mishears", "wrong name", "dictation words"],
    say: "In Settings, Voice, read three short sentences and I'll answer to you alone, not the TV or other people. You can also teach me names I keep getting wrong.",
    body: `Settings › Voice › Whose voice: read three sentences, and hands-free listening answers to you alone. Anyone can still say "stop", and the microphone button works for everybody. It filters out the TV and other people; it is not a lock, because a very similar voice or a recording can pass. How you sound is kept on this computer only, and Forget my voice deletes it.
Settings › Voice › Your words: names and terms she mishears, with how to write them.
Dictation: Ctrl+Alt+D (or "start dictation") types what you say into the app in front, without the "um"s; the same keys finish.`,
  },
  {
    id: "phone",
    title: "ADA on your phone",
    keys: ["phone", "telegram", "mobile", "away from the computer", "voice note", "send to my phone"],
    say: "In Settings, Home and phone, connect a Telegram bot of your own and type the six digits I show you. Then talk to me from your phone, and I'll send files, screenshots and reminders there.",
    body: `Settings › Home & phone. Make a bot with @BotFather in Telegram (send /newbot), paste its token, save, and type the six digits ADA shows into your new bot. She answers that one phone and nobody else.
From the phone: ask anything you'd ask at the computer, send a voice note, send a file to keep in Downloads, "send me the price list", "take a screenshot". "Stop" stops what she's doing.
What needs your OK arrives with Yes and No buttons. Paying, and deleting for good, are refused away from the computer.
Reminders, finished jobs and page news go to the phone when you're away from the computer (or always, or never).
Nothing on this computer is opened to the internet; ADA asks Telegram for messages. What you write passes through Telegram, and the computer has to be on.`,
  },
  {
    id: "home",
    title: "Smart home",
    keys: ["smart home", "home assistant", "lights", "thermostat", "blinds", "plug", "heating"],
    say: "Connect Home Assistant in Settings, Home and phone. Then say turn off the bedroom lights, or set the living room to twenty-two degrees. Unlocking and opening doors always asks first.",
    body: `Settings › Home & phone › Smart home: the address of your Home Assistant and a long-lived access token (in Home Assistant: your profile, Security). Save and check shows what she found.
"Turn off the bedroom lights", "set the living room to 22 degrees", "close the blinds", "is the front door locked?". Your words go to Home Assistant's own assistant, so use the names you gave things there.
Unlocking, opening doors and gates, and switching an alarm off always ask first.`,
  },
  {
    id: "undo",
    title: "Undo",
    keys: ["undo", "put it back", "take that back", "restore", "wrong file"],
    say: "Say undo that or put it back right after I've done something with a file, and I'll reverse it: a move, a new file, a replaced file or one I put in the bin.",
    body: `"Put it back", "undo that", "undo what you did": reverses the last things ADA did with files (created, moved, copied, replaced, binned), one at a time. If you've changed the file since, she leaves it alone. When her last action wasn't a file, "undo that" presses Ctrl+Z in the app in front, as before.`,
  },
  {
    id: "secrets",
    title: "Secrets and online brains",
    keys: ["secret", "secrets", "card number", "one-time code", "private", "privacy", "password", "online brain"],
    say: "Card numbers, one-time codes, passwords and keys that I read for you are swapped for a stand-in before anything goes to an online brain, and put back in the answer here.",
    body: `Settings › Brains › Keep card numbers, codes, passwords and keys from online brains (on by default). When ADA reads your mail, a file, a page or the screen for an online brain, those numbers are replaced with a stand-in first and filled in again in the answer, on this computer. A brain on this computer or your own network sees the real thing. What you type yourself is sent as you typed it, and pictures of the screen can't be checked this way.`,
  },
  {
    id: "discord",
    title: "Looking after your Discord server",
    keys: ["discord", "server", "moderation", "spam", "strikes", "welcome message", "levels", "leaderboard", "reaction roles", "role buttons", "community"],
    say: "In Settings, Discord, connect a bot of your own and I'll look after your server: take down bad language, stop spam, welcome people, keep levels and birthdays, and hand out roles. Everything is off until you switch it on.",
    body: `Settings › Discord walks you through making a bot and adding it to your server. Then switch on what you want:
Words: your own list, plus everyday swear words. A message with one is taken down and counts as a strike; at the limit there's a timeout. Moderators get a report with a "Not a strike" button.
Spam: repeats, bursts, shouting and mass mentions add up to a score; over the limit means a timeout, and the burst is removed.
Log: deleted and edited messages, joins, leaves, names, roles, timeouts, kicks and bans, with who did it.
Welcome and goodbye messages, roles for everyone who joins, and a list of people who may not join.
Levels with /level and /leaderboard, and roles for reaching one. Birthdays with /birthday. Role buttons people press to get a role. Voice rooms that appear when someone joins and vanish when they're empty. /joke, /motivate, /strikes, and /purge for moderators.
At the computer: "how's my server doing?" and "post on Discord in announcements: we're closed on Friday" (you always see it first).
It runs on this computer, so she's there while ADA is running. Tell the people in your server that a bot reads the messages.`,
  },
  {
    id: "weather",
    title: "Weather",
    keys: ["weather", "forecast", "temperature", "my city", "rain"],
    say: "Set your city once in Look, then ask what's the weather, or will it rain tomorrow. You can name any other city too.",
    body: `"What's the weather?", "will it rain tomorrow?", "weather in Kochi". Set your own city in Look › Overview; ADA never works out where you are. The forecast comes from Open-Meteo, which needs no account; the only thing sent is the name of the city.`,
  },
  {
    id: "missed",
    title: "What did I miss",
    keys: ["missed", "catch me up", "while i was away", "summary", "inbox", "what happened", "update me"],
    say: "Say what did I miss, and I'll sum up what came in and what finished since you last asked.",
    body: `"What did I miss?" (or "catch me up") gives a short spoken round-up since you last asked: new inbox items, requests that needed your OK, background and coding-agent jobs that finished, and anything that failed. From a terminal: ada missed.`,
  },
  {
    id: "agents",
    title: "Coding agents",
    keys: ["claude code", "codex", "gemini", "antigravity", "coding agent", "agent", "project", "repo", "code", "fix the bug", "session"],
    say: "Tell me what to do in which project, for example: ask Claude Code to fix the failing test in the website project. I'll run it in the background and tell you when it's done. Say show me that to open its full answer.",
    body: `ADA finds Claude Code (claude), Codex, Gemini CLI and Antigravity (agy) on your PATH, plus any you add in Settings › Platform › Coding agents. Name the project by folder name; ADA looks in your project folders (and your usual folders) for it.
Every job asks first. It runs in the background with that agent's own permission settings; ADA reads you the end of its answer when it finishes, and "show me that" opens the full output. From a terminal: ada agents.`,
  },
  {
    id: "duck",
    title: "Music ducking",
    keys: ["music", "volume", "duck", "ducking", "quiet", "spotify", "lower", "loud"],
    say: "While I listen or speak, other apps drop to thirty percent of their volume and come back afterwards. Change the level or turn it off in Settings, Voice.",
    body: `Settings › Voice › Lower other sound. Windows lowers each app in the volume mixer (not ADA herself), macOS lowers Spotify and Music, Linux lowers every playing stream. Volumes always go back to exactly where they were, even if ADA is closed mid-way.`,
  },
  {
    id: "language",
    title: "Language",
    keys: ["language", "german", "deutsch", "arabic", "english", "sprache", "عربي"],
    say: "Switch my language in Settings, Voice. I listen and reply in English, German or Arabic.",
    body: `Settings › Voice › Language: English, Deutsch or العربية. ADA listens in that language, replies in it, and says her own lines (approvals, confirm codes, round-ups) in it. Spoken yes, no and confirm work in the chosen language and in English.`,
  },
  {
    id: "buddy",
    title: "Desktop buddy",
    keys: ["buddy", "figure", "walk", "desktop figure", "mascot", "sprite", "shimeji", "pet"],
    say: "Turn on the desktop buddy from the tray menu. A small ADA walks along the bottom of your screen, climbs the edges, sits and naps, and lights up when I listen or speak.",
    body: `Tray menu › Desktop buddy. Drag her anywhere; double-click opens ADA; right-click for Settings, Hide, or Import a sprite pack.
Sprite packs: a folder of PNG frames. Shimeji-style packs (shime1.png … shime46.png) work as they are, or name frames stand, walk1, walk2, sit, climb1, climb2, sleep.`,
  },
  {
    id: "short",
    title: "Short spoken replies",
    keys: ["too long", "talks too much", "shorter", "short replies", "read everything", "spoken summary"],
    say: "I read out the first few sentences and leave the rest on screen. Code, tables and long lists are shown, not read. Turn it off in Settings, Voice, if you want everything read.",
    body: `Settings › Voice › Short spoken replies. On by default: about four sentences or 70 words are spoken, links become their site name, and code and tables are mentioned rather than read.`,
  },
  {
    id: "filenames",
    title: "Saying file names",
    keys: ["file name", "filename", "transcription", "spell", "misheard", "dot py", "whisper"],
    say: "I tell the transcriber the names of files around you, and fix ones that still come out spelled as words, like auth middleware dot pie becoming auth underscore middleware dot py.",
    body: `Settings › Voice › File name hints. ADA lists recent file and folder names from your folders and project folders, gives them to the speech-to-text service as hints, and rewrites spoken forms ("auth middleware dot pie") to the real name (auth_middleware.py) when one matches.`,
  },
  {
    id: "cues",
    title: "Sound cues",
    keys: ["beep", "tone", "sound", "cue", "click", "chime"],
    say: "A soft click when you press, a rising tone when I start listening and a falling tone when I stop. Turn them off in Settings, Voice.",
    body: `Settings › Voice › Sound cues. Useful when you're not looking at the screen, or using headset buttons.`,
  },
  {
    id: "setup",
    title: "Setup",
    keys: ["setup", "set up", "first run", "onboarding", "settings again", "start again"],
    say: "The first time I open, I walk you through setup: your name, the microphone, my voice, my brain, what I can reach, email and hands-free. Run it again from Settings, About.",
    body: `On first launch ADA walks you through: your name and language, a microphone test (she shows what she heard), her voice, her brain (the local one sets itself up; add a cloud key if you like), what she can reach on this computer, your email (type the address; she finds the servers), and hands-free options. Every step saves as you go and can be skipped. Run it again from Settings › About › Run setup again.`,
  },
  {
    id: "computer",
    title: "Your files, apps and places",
    keys: ["my pc", "this pc", "my computer", "file explorer", "downloads", "documents", "recycle bin", "settings", "drive", "files", "apps", "access"],
    say: "Say open my PC, open Downloads, open Settings, open the Recycle Bin or open D drive. I can reach every drive and app on this computer, and find files anywhere on them.",
    body: `Places by name: my PC (This PC), File Explorer or Finder, Downloads, Documents, Desktop, Pictures, Music, Videos, the Recycle Bin, Settings (and Wi-Fi, Bluetooth, Display, Sound), Installed apps, Control Panel, Task Manager, and drives ("open D drive").
With access set to the whole computer (the default), ADA opens any installed app without asking and searches your own folders first, then your other drives. Passwords, keys and wallets stay off-limits, and system folders are read-only. Change it in Settings › Hands or in the setup.`,
  },
  {
    id: "troubleshoot",
    title: "Troubleshoot",
    keys: ["troubleshoot", "debug", "diagnostics", "not working", "broken", "slow", "fix yourself", "problem", "bug", "error", "lag"],
    say: "Say run diagnostics, or open Settings, Troubleshoot. I check my brain, speech, screen helper, email and your computer's memory, fix what I can, and tell you the rest. I also heal myself every few minutes.",
    body: `Settings › Troubleshoot runs the checks (brain and how fast it answers, the local brain, built-in speech, the screen and keyboard helper, seeing the screen, email, memory, recent problems). "Fix everything I can" restarts what's stuck; "Ask ADA to diagnose" has her brain read the report and explain; "Copy the report" and "Report it on GitHub" help get it fixed for good. Every few minutes she also checks herself quietly and restarts the brain or the screen helper if they've fallen over.
If the computer feels slow: Settings › About › Performance › Light (the default) keeps her window gentle on the graphics card.`,
  },
  {
    id: "keyboard",
    title: "Keyboard and clicks by voice",
    keys: ["type", "press", "keyboard", "keys", "shortcut", "click", "button"],
    say: "Say type, then the words; press, then the keys, like press control s or press alt tab; or click, then the button's name, like click Save.",
    body: `"Type hello world" types into the window in front. "Press control s", "press alt f4", "press windows", "hit enter" press keys. "Click Save" or "click on Downloads" clicks a button or link by its name. These run straight away, with any brain. Anything that sends, pays or deletes still asks first.`,
  },
  {
    id: "faraway",
    title: "Using the computer from across the room",
    keys: ["across the room", "far away", "from the couch", "from bed", "without touching", "hands off", "numbers", "show numbers", "click number", "voice control", "control my laptop", "shortcuts", "chain", "several steps", "louder"],
    say: "Say show numbers and every button gets a number, then say click seven. Shortcuts work by name: new tab, go back, undo, select all, scroll down. Join steps with then: open chrome, then new tab, then type weather and press enter. Say I'm across the room and I'll listen harder and speak up. Say stop any time.",
    body: `Numbers: "show numbers" puts a yellow number on every button, link and box on the screen. Then "click 7", "double click 12" or "right click 3". "Hide numbers" clears them. If ADA can't find something by its name ("click Downloads"), she reads the screen to find the words.
Shortcuts by name: new tab, close tab, next tab, previous tab, reopen tab, new window, select all, copy, paste, cut, undo, redo, bold, italic, underline, save, find on page, refresh, go back, go forward, zoom in, zoom out, full screen, switch windows, minimise, maximise, close window, show desktop, page up, page down, go to the top, go to the bottom, scroll up, scroll down (a little, a lot).
Several steps at once: join them with "then" ("open Chrome, then new tab, then type weather in Dubai and press enter"). They all run straight away, or the whole request goes to her brain. If you pause after "then", she waits a few seconds for the rest.
From across the room: say "Ada, I'm across the room" (or Settings › Voice › Hearing distance). Quieter speech counts, her voice gets louder and the screen stays on while she listens. "I'm back at my desk" sets it back. "Speak louder" and "speak quieter" work any time.
"Ada, stop" (or "cancel", "never mind") stops whatever she is doing straight away.`,
  },
  {
    id: "reminders",
    title: "Reminders and timers",
    keys: ["remind", "reminder", "reminders", "timer", "timers", "alarm", "later"],
    say: "Say remind me to call mum in ten minutes, remind me at five pm to stretch, or set a timer for ten minutes. I say it out loud when it's time and keep it in the inbox.",
    body: `"Remind me to call mum in 10 minutes", "remind me at 5 pm to stretch", "remind me to send the invoice tomorrow at 9:30" and "set a timer for 10 minutes" are set straight away, with any brain, and never ask first. When it's time, ADA says it out loud and puts it in the inbox (Console › Automations lists them). For something that repeats ("every weekday at 9"), ask the same way: that becomes a routine, which asks first.`,
  },
  {
    id: "browse",
    title: "Browsing",
    keys: ["browse", "browser", "website", "open youtube", "google", "search", "maps", "directions", "chrome", "internet"],
    say: "Say open YouTube, go to Gmail, google flights to Kochi, play lofi on YouTube, or directions to Dubai Mall. I open it in your browser straight away. To read a page or click around in it, ask me and I'll use the screen.",
    body: `Websites by name open at once: YouTube, Gmail, Google, Maps, Drive, LinkedIn, Instagram, GitHub, ChatGPT, WhatsApp Web and more, or any address ("open oldport.ae").
Searches on a site open its results: "google …", "search YouTube for …", "play … on YouTube", "find … on the map", "directions to …", "look up … on Wikipedia".
"Search for …" on its own answers out loud from a web search. With a brain connected, ADA can also read pages for you and click, type and scroll in the browser (see Using your screen).`,
  },
  {
    id: "email",
    title: "Sending email",
    keys: ["email", "e-mail", "mail", "send an email", "gmail", "zoho", "outlook", "app password", "smtp", "imap", "inbox"],
    say: "Say: email Gautham saying the deck is ready. I show you the email, and after two yeses I send it. With your account connected I send it directly; without one I open Gmail with it filled in and press Send.",
    body: `Two ways to send:
- Connected account (best): Settings › Hands › Email. Type your address and ADA fills in the servers (Gmail, Google Workspace, Microsoft 365, Zoho in any region, iCloud, Yahoo) and links to where you make an app password. Then ADA can also check, read and draft email.
- No account: ADA opens the message filled in, in Gmail, Outlook on the web or your mail app (choose in Settings › Hands › Email), and presses Send once she can see the compose window. She never presses it anywhere else.
Every email is shown to you first and needs two spoken yeses or a click. Add people's addresses in Settings › Contacts so "email Neha" works.`,
  },
  {
    id: "screen",
    title: "Using your screen",
    keys: ["screen", "mouse", "click", "type", "guide", "dry run", "stop", "escape", "see", "what's on my screen"],
    say: "I always know what's on your screen: the window in front, what's open and what's on it. I can look at it, and click, type and scroll. Press Escape twice or move your mouse to stop me. Say guide mode to have me point instead of click.",
    body: `ADA keeps an eye on the screen: every time you talk, she reads the window in front, the other open windows and what's visible in it, so "this" and "that" make sense to any brain. Looking never asks; clicking and typing do (unless you allow them). Turn it off with "live mode off" or in the setup.
Modes: background (your pointer stays put), drive (ADA moves the mouse; move yours and she pauses), guide (she points and explains, you click), dry run (she shows the steps without doing them). Escape twice stops everything. Password fields are never typed into.`,
  },
  {
    id: "memory",
    title: "Memory and fresh starts",
    keys: ["memory", "remember", "forget", "fresh", "new conversation", "reset", "start over"],
    say: "I remember facts about you across days. The conversation itself starts fresh after twelve hours of quiet; say start over to do it now.",
    body: `Long-term memory keeps facts and insights (Settings › Memory). The running conversation starts fresh after 12 hours of silence (Settings › Voice › Fresh start after), and "start over" clears it at once; what was learned stays.`,
  },
];

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
const STOP = new Set(["how", "do", "does", "can", "the", "a", "an", "to", "is", "it", "i", "my", "me", "you", "your", "what", "with", "for", "of", "on", "in", "and", "or", "about", "help", "please", "ada"]);

/** The page that best answers a question, or null. */
export function findHelp(question: string): HelpTopic | null {
  const q = question.toLowerCase();
  const qw = new Set(words(question));
  let best: { t: HelpTopic; s: number } | null = null;
  for (const t of HELP) {
    let s = 0;
    for (const k of t.keys) if (q.includes(k)) s += 3 + k.split(" ").length;
    for (const w of words(`${t.title} ${t.keys.join(" ")}`)) if (qw.has(w)) s += 1;
    if (s > 0 && (!best || s > best.s)) best = { t, s };
  }
  if (!best && /^(help|what can you do|what do you do)\b/i.test(question.trim())) return HELP[0];
  return best?.t ?? null;
}

/** Is this utterance a request for ADA's own help (rather than help with something else)? */
export function isHelpRequest(text: string): string | null {
  const t = text.trim().replace(/[.!?]+$/, "");
  // "help with …" or "how does … work" asks about ADA; "help me write …" is a task, not a question about her
  const m = /^(?:(?:hey |ok )?ada[, ]+)?(?:help (?:with|on)|how do i use|how does|how do(?: the| your)?|explain(?: the| your)?)\s+(.*)$/i.exec(t);
  if (/^(?:(?:hey |ok )?ada[, ]+)?(help|what can you do|what do you do)$/i.test(t)) return "what can you do";
  // "what can you do with my computer", "what can you do on my email"
  const can = /^(?:(?:hey |ok )?ada[, ]+)?what (?:can|else can) you do (?:with|on|in|for|about) (?:my |the |your )?(.+)$/i.exec(t);
  if (can && findHelp(can[1])) return can[1];
  if (!m) return null;
  const topic = m[1].replace(/^(the |your |my )/i, "").replace(/ work$/i, "");
  return findHelp(topic) ? topic : null;
}

/** All pages as markdown, for `ada help` and docs/HELP.md. */
export function helpMarkdown(): string {
  return `# ADA help\n\n${HELP.map((t) => `## ${t.title}\n\n${t.body}\n`).join("\n")}`;
}
