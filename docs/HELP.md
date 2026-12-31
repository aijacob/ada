# ADA help

## What ADA can do

Talk to ADA with Ctrl+Shift+Space (summon) or Ctrl+Alt+Space (push to talk, stays out of the way).
She can: find, open, read and create files; open apps and websites; search the web; read your calendar and email; draft and send email and WhatsApp messages (always asking first); look at your screen and click, type and scroll for you; schedule reminders and background jobs; hand coding jobs to Claude Code, Codex or Gemini CLI; and remember things across days.
Say "what did I miss" after a break, "repeat that" to hear the last reply again, and "help with <topic>" for any of the pages here.

## What ADA is

ADA (Adaptive Digital Ally) is an open-source desktop assistant for Windows and Mac, made by Athul Iyju Jacob at Old Port Solutions. The code is on github.com/aijacob/ada under the MIT licence; the companion part, the characters and their pets are his own and not under that licence.
She is an AI. She is made of: a face (a figure of light, or one of two animated characters, ADA and Mint), ears and a voice that run on this computer, a chain of brains (language models, on this computer or online), a memory, and hands (the tools that reach files, apps, the screen, mail, calendar and the web).
There is no account, no subscription and no telemetry. Online brains and voices are optional and use your own keys.

## Who made ADA

Made by Athul Iyju Jacob, Old Port Solutions. Open source under the MIT licence at github.com/aijacob/ada; report problems there under Issues, or say "run diagnostics" and use "Report it on GitHub" in Settings › Troubleshoot. Free: costs only arise from a paid key you add yourself, and Console › Usage shows the tokens used, with an optional daily budget.

## Where everything is: her windows and settings

Say "open your settings", or name the page: "your voice settings", "your brains", "your memory", "camera settings", "widget settings", "open the studio". ("Open Windows settings" or "open Bluetooth settings" opens the computer's own.)
Buttons along the top:
- Live map: every character and ability around her, lit up as it is used.
- You: talking, mood, journal, health. My day: briefing, lists, watched pages, meetings.
- Mind: what she learned, the skill library, the team of specialists, how well she does.
- Console: overview, token usage, inbox, automations, knowledge, sessions, activity, terminal.
- Studio: characters and scenes (personality, voice, tools, looks). Memory: everything remembered, to edit or delete. Commands: phrases of your own.
- Camera: following you, hand signs, your hand as the mouse, recognising things. Look: the characters, mountains, ring, sizes, colours.
- Settings: Brains (models, keys, order), Voice (microphone, wake word, language, headset buttons, voice training, her volume), Hands (what she may reach, email, calendar, WhatsApp, screen control), Apps, Contacts, Day (news, briefing, reminders to drink and rest), Home & phone, Discord, Platform (permissions per tool, tool servers, terminal, coding agents), Troubleshoot, About (performance, run setup again).

## Her brains: models, keys and order

Settings › Brains. She tries the chain from top to bottom; if one is down, slow or out of quota, the next one answers, and an offline brain with fixed abilities always comes last. "Which goes first" chooses between the fastest (brains with a key first) and the order as listed.
On this computer: Ollama (she installs it and picks a model for this computer by herself), LM Studio, vLLM, or a model inside her own window. A chat model answers small talk; on a computer with enough memory a stronger one is used for tasks with several steps.
Online, with your own key: Google Gemini, Groq, OpenRouter, Together, Mistral, DeepSeek, OpenAI, Anthropic, or any server that speaks the OpenAI format ("Add a server").
To add a key: Settings › Brains, paste it at that brain, press Test, then Save chain. Keys stay on this computer. A key for a fast online brain is the single biggest step up for answers and for longer tasks.
Studio can give each character a brain of her own.

## Adding a key for an online brain

Settings › Brains: paste the key at that brain, press Test (it says whether it works and lists the models), then Save chain. Free keys, no card (December 2026): Google Gemini at aistudio.google.com/apikey suits her best, with room for long requests and roughly 500 answers a day; Google may use free-plan text to improve its products. OpenRouter (openrouter.ai) gives about 50 requests a day over several free models. Groq (console.groq.com) gives about 100 a day but takes only short requests; its key also hears speech. With more than one key, the next takes over when one runs out. Keys are kept in the data folder on this computer and are never shown again in full.

## What you can connect to her, free

All free:
- Brains (Settings › Brains): a Google Gemini key is the best free one; OpenRouter and Groq as spares; Ollama on this computer needs none.
- Email (Settings › Hands): Gmail, Zoho, iCloud, Yahoo or any account with IMAP, with an app password.
- Calendar (Settings › Hands): the secret iCal link of Google Calendar, Outlook or iCloud. She reads it.
- Phone (Settings › Home & phone): a Telegram bot of your own; then she writes to you and answers you there.
- Discord (Settings › Discord): a bot for your server.
- Home (Settings › Home & phone): Home Assistant, Philips Hue, ONVIF and RTSP cameras. "Find my devices" looks for them.
- Coding agents, when they are installed.
- Notes and documents: Console › Knowledge takes text and Markdown files (notes kept in Obsidian are such files).
- Tool servers (Settings › Platform): programs that give her new tools, for example Notion, a browser of her own, or files. Take them from their maker's own page; their tools ask before each use.
Working already with no account: weather, news, web search, earthquakes and storms, planes and satellites, public cameras, medicine information, Wikipedia.

## What works without internet

Works offline: hearing, her voice, memory, the local brain, files, apps, the screen, reminders, timers, lists, notes, custom commands, the companion exercises, hand signs.
Needs internet: web search, news, weather, live maps, email, online calendars, online brains, the phone link, and first downloads (better hearing, the local brain, larger models).

## Privacy: where your data is

Memory, settings, keys, conversations and logs are files in ADA's data folder on this computer (desktop app: its own app-data folder; from a terminal: ~/.ada). No account, no telemetry.
Voice: heard and written down on this computer. While hands-free is on the microphone is open so she can hear her name; what isn't for her is dropped.
Camera: off until switched on; pictures are looked at in her window and dropped, never stored, and she can tell somebody is there, never who.
Online brains get the text of the conversation and what tools return; card numbers, one-time codes, passwords and keys are swapped for stand-ins first (Settings › Brains). For nothing to leave at all, use a brain on this computer.
Every action is kept in a list (Console › Activity). "Forget ..." removes a memory; Memory shows and deletes everything.

## Version and updates

The version is in Settings › About's page source and in "what version are you". Updates: download the newest installer from github.com/aijacob/ada/releases and run it over the installed one. Memory, settings and keys are kept in the data folder and stay. The installer isn't code-signed yet, so Windows asks: More info, then Run anyway.

## What she can't or won't do

Never: type into password boxes, solve robot checks, pay or buy without a confirm code, send in your name without two yeses, open key stores and wallets, write to system folders, say who somebody on camera is.
Can't: hear you when the microphone is off or the computer sleeps, control a phone (she can send to it), work on the computer's lock screen, see a window that is protected by its app.
Can go wrong: a word misheard, a long job with a small brain on this computer, a click in an app that hides its buttons. She says so when something failed; "undo that" puts back files she moved or changed.
Not a doctor, lawyer, therapist or financial adviser: she gives information and says when to see a person.

## Her keyboard shortcuts

Ctrl+Shift+Space (Cmd on a Mac): bring ADA up and listen. Ctrl+Alt+Space: one request, she stays in the background. Ctrl+Alt+D: dictate into the app in front, again to finish. Esc twice: stop everything she is doing.
By voice: say "Ada" and then what you want, with Hands-free on (the waves button beside the text box, or Settings › Voice). After an answer you can go on for a few seconds without her name.
She also sits in the system tray: click it to open her, right-click for more.

## Changing how she sounds

Studio › the character › Voice: the engine (the natural voice and the living voice run on this computer; the browser's, OpenAI's and ElevenLabs' are there too), which voice, speed, pitch and manner. Settings › Voice: how loud she speaks, the language (English, German, Arabic), short spoken replies, sound cues.
By voice: "speak louder", "speak quieter", "shorter replies". The speaker button mutes her.

## The living voice: laughing and sighing

The living voice is Foton TTS 1 by Foton Labs, made from Kyutai's Pocket TTS (both CC BY 4.0). It laughs, sighs, gasps and breathes in where the words call for it, and her face goes along. Four voices: Grace and Emma, Archer and Miles (male). English only; other languages keep the voice they had.
Say "use the living voice", "use Grace's voice", or "use your natural voice". Or Settings › Voice › A living voice, the Studio, or Customise in the face to face view. The first time it is fetched, about 425 MB, checked, and then runs on this computer. It keeps its own pace: the speed setting doesn't change it. She laughs only where something is funny, and never about somebody's trouble.

## Face to face: seeing her up close

Face to face fills ADA's window with whoever is here, ADA or Mint: the smile button at the top, or "let's talk face to face". Body, Portrait and Close choose how much is seen; the mouse wheel, "come closer" and "step back" do too. The camera sways a little. What is behind her follows the time of day, or pick Studio, Sunrise, Dusk, Mountains, City at night or Plain. A clock shows the time and the day. The controls fade when the mouse rests.
Customise (the shirt): who, clothes in eight colours ("wear the green one", "back to your usual clothes"), the place, her voice, sway, clock and fading. The camera button, or "take a selfie", saves a picture in Downloads. Clothes also show on the desktop.
Touch her hair, cheek, shoulder or hand and she notices; for a few minutes she knows about it when you talk. That is kept nowhere. "Leave face to face" goes back.

## ADA, Mint and the others

On the desktop and in the window there is one of two animated characters at a time: ADA (business, a cat) and Mint (fun, a corgi called Waffle). "Bring Mint" and "bring ADA back" swap them; each has conversations of her own.
In figures of light there are also Juno, Orion and Sage, for scenes with several characters: a council of three and a roundtable where everyone answers in turn. Studio › Characters changes name, personality, speaking style, expertise, boundaries, voice, brain, tools and looks, and makes new ones; Studio › Scenes puts them together.

## The desktop widget: moving everyone about

Everything on the desktop can be dragged and put down anywhere, also on another screen: ADA or Mint, the cat or the corgi, and the beanbag. Let go while moving and they fly a little. Drop her over the beanbag and she sits down in it; drop the pet there and it curls up; carry the beanbag and whoever is in it comes along. A pet stays a while where you put it.
Click her to say hello, stroke her hair, stroke the pet, run the mouse quickly back and forth over her to tickle her, shake her and she gets dizzy. A click on the beanbag sends her to rest, or gets her up. Turn the wheel over her and her hair blows; with Ctrl it changes her size.
Right-click for: who is here, faces and actions, something to do, size, walking about, beanbag colour, pets, and Hide from the desktop. The tray menu brings them back. The same is in Look.

## Browser profiles

"Open Chrome with my work profile", "open my personal Chrome profile", "open Chrome as Athul", "open Chrome profile 2", "open a guest window". Works with Chrome, Edge, Brave and Vivaldi, by the name you gave the profile, the account's address or its first name, or its number in the list. "Which Chrome profiles do I have?" reads them out, and then the name alone is enough.
Only the profiles' names are read, never history, passwords or cookies.

## What she may do on this computer

Settings › Hands: on or off, how far she reaches (whole computer, user folder, listed folders), email, calendar, WhatsApp, how she uses the screen. Settings › Platform: ask, allow or block for every tool, app and tool server. "Always allow" on a card does the same for that tool.
Sending in your name, spending money, deleting for good and terminal commands ask whatever is set (see Approvals and confirm codes).

## Teaching her: commands, skills, automations

Commands (its own button): phrases with gaps ("message {name} I'm late") that run steps in order: open an app, type, say something, send. Exact and with no brain.
Automations (Console): anything repeating, by voice ("every weekday at 9 tell me the news") or by hand; also goals she works on in the background, with results in the inbox.
Skills (Mind): written instructions for doing something well; many come with her, "make a skill for ..." adds yours.
Knowledge (Console): add documents and she answers from them.
Her own small neural network learns on this computer which memories and tools you mean; "that's wrong" and "that's right" teach it, and Mind shows it all.

## What computer she needs

Windows 10 or 11 (64-bit), macOS on Apple silicon or Intel, or Linux from the source. 8 GB of memory works; the model on this computer is chosen by how much there is, and an online brain needs none. A graphics card (or Apple silicon) makes local answers faster. The NPU in newer laptops isn't used yet. Settings › About › Performance › Light keeps her window gentle.
On a phone she is a page paired with this computer (Settings › Home & phone).

## Headset buttons

Settings › Voice › Headset buttons. While it is on, your headphone (and keyboard) media keys belong to ADA; set any gesture to "Pass to music player" to keep that press for your music.
Defaults: Play/Pause once = talk, twice = repeat the last reply, three times = play/pause music. Next once = allow what ADA is asking, Previous once = deny, Previous three times = stop everything.
Safety: a button can approve an ordinary request. It can't approve sending something in your name (say yes twice, or click) or anything critical (money, deleting for good, terminal commands: say "confirm" and the code).

## Approvals and confirm codes

Three levels:
- Normal: one yes, a click, or a headset button.
- Risky (sends email or messages, hands a job to a coding agent, schedules things): say yes twice, or click once.
- Critical (spends money, deletes for good, terminal commands): say "confirm" and the four digits ADA reads out (for example "confirm 4 7 2 1"), or click. A headset button never approves these.
Unanswered requests time out after 90 seconds and land in your inbox.

## Mountains, ring and Look

Look (the mountain button in the top bar) holds everything about the picture. Start from one of five looks (Himalaya, Quiet peaks, Golden hour, Orb, Night sky), then move the sliders: every change shows at once and is kept. Double-click a slider to put it back, and use Copy and Load to share a look.
By voice or typing: "show the mountains", "hide the mountains", "hide the ring", "turn into an orb", "be yourself", "show the live map".
The ring opens up with ADA's voice, listens with yours, and light runs around it while she thinks. In a scene with several characters it moves behind whoever is speaking.
Live map (first button in the top bar): every character and ability around ADA. An ability lights up when she really uses it; click one to see what it does, what it last did, and things to ask. With the map closed, only the ability in use shows for a moment.
The corner shows the time, the weather and your next reminder. Turn it, and the voice line, on or off in Look.

## Camera: following you and hand signs

The eye button in the top bar opens Camera, with three pages: Follow me, Hand control and Recognise. The camera is off until you turn it on there. While it is on, a small mirror with a red dot stays on screen, and with ADA's window away a sign on the desktop says so.
Following: ADA looks at you and steps to the side as you walk around, in her window and on the desktop, where she comes along to your side of the screen and says hello when you've been away. Raise a hand and she follows it. "Keep me in the middle" moves the picture with you, and turns cameras that have a motor.
Choose the front or the back camera, or any webcam. "Keep watching when the window is away" is off until you switch it on.
Hand signs, held still for about a second: open palm = stop, pointing up = start listening (no need to say her name), thumbs up = yes, thumbs down = no, peace sign = repeat, wave = hello. Change what each one does in Camera.
A thumbs up is worth one yes, like a headset button: ordinary requests only. Sending something in your name takes a second yes, and paying, deleting for good or running a command needs the spoken code or a click.
Expressions: smile and she brightens, frown and she softens. It reads what a face is doing, not what you feel. "Tell her brain" is off unless you turn it on; it then adds one word, like "smiling", to what you say.
By voice: "turn on the camera", "turn off the camera", "follow me", "stop following me", "can you see me?".
Privacy: pictures are looked at once by small models on this computer and dropped. Nothing is recorded, saved or sent. ADA can tell that somebody is there, never who.
Good light and facing the camera help. If it says the camera is blocked, allow it for ADA in Windows Settings › Privacy & security › Camera, or macOS System Settings › Privacy & Security › Camera.

## Your hand as the mouse

Say "let me use my hand as the mouse" or turn it on in Camera › Hand control. A ring on the screen shows where you are pointing.
Point for a moment to take over, then move your hand. Thumb and finger together = click; keep them together to drag. Thumb and middle finger = right click. Two fingers up and down = scroll. An open hand swept to the side = back or forward; up or down = whatever you choose there.
A fist, or your hand out of the picture, lets go. Touch the real mouse and it has the pointer at once. Esc twice stops it.
In the desktop app it works the whole computer; in a browser it works ADA's own page. On a Mac, allow ADA under Privacy & Security › Accessibility.
What needs more than a yes (paying, deleting for good, running a command) can't be confirmed with the hand mouse.
Say "stop hand control" to turn it off.

## Recognising things and pictures

Turn on the camera and ask: "what am I holding?", "what do you see?", "read this to me", "can you see my keys?", "how many cups are there?". Or paste or drop a picture into ADA's window and ask the same.
Names come from two small models that ship with ADA, so they are quick and work offline. They know about 1,700 everyday things. For a full description, and for reading text, ADA offers once to fetch a larger model (Qwen3-VL, about 1.9 GB) that runs in Ollama on this computer.
Your own model: Camera › Recognise takes a link from Hugging Face, or a folder on your computer. Models in ONNX form (naming, finding, cutting out) run in ADA's window; vision models in GGUF form run in Ollama. If yours comes in neither form, ADA says so and suggests a version of it that does. Models under their own licence, such as SAM, are fetched by you and stay yours.
Everything is looked at on this computer, unless you have chosen an online brain that sees pictures and ask it to describe one. ADA never says who somebody is.

## Water, breaks and rest

On by default: water every hour, a break every 50 minutes, your eyes every 30 minutes, and bed at half past eleven. How you sit and meals can be switched on too. Change all of it in Settings › Day.
She counts the time you're really at the computer: five minutes away is a break and starts the count again. She waits while you're in a call, showing slides or have something full screen, never gives two of these close together, and after ten in the evening she shows them without a sound. Your eyes and how you sit are always only shown.
On the desktop she does it in person: holds up a glass of water, stretches, yawns. Press a button in her bubble, or say "had some", "later", "in twenty minutes" or "not this time". "Stretch with me" and "Count for me" do it together.
Say "remind me to drink water every 45 minutes", "remind me to rest my eyes every 20 minutes", "remind me to go to bed every night at 11", "I just had a glass of water", "how much water have I had today?", "when is my next break?", "stretch with me".
"Pause the break reminders for two hours", "no water reminders today", "turn off break reminders". On a fasting day say "I'm fasting today": not a word about water or food until tomorrow.
These are friendly reminders, not medical advice. How much to drink is between you, your body and your doctor.

## My day: briefing, lists, news, birthdays

The sun button in the top bar opens My day: your briefing, lists, birthdays, watched pages and meetings.
Briefing: "brief me" or "good morning" gives the weather, calendar, birthdays, reminders, to-dos, unread mail and headlines, whichever are set up. Choose what's in it in Settings › Day, where she can also say it by herself in the morning.
Lists: "add milk, eggs and bread to my shopping list", "what's on my to-do list?", "tick off milk", "I've called the bank", "clear my packing list". Any name makes a list.
News: "what's the news?", "any news about Dubai?". The feeds are yours to choose in Settings › Day.
Birthdays: "Mum's birthday is 3 May", "when is Gautham's birthday?", "whose birthday is next?". She tells you the day before, and on the day.
"Tell me a joke" and "motivate me" need no brain at all.
Habits: ask for the same thing around the same time on four days and she offers, once, to do it by herself. Turn that off in Settings › Day.

## Day timeline

Off until you turn it on in Settings › Day or My day › Today. It notes which app and window is in front, never pictures and never what you type, and keeps it on this computer for the number of days you choose.
Ask: "what was I doing at 3?", "what did I do yesterday afternoon?", "how long was I in Excel today?", "what was that page about visas?", "when did I last have the budget open?".
Private browser windows, password managers and banking are always left out; add your own words to leave out in Settings › Day.
"Pause my timeline for an hour" and "forget what I did in the last 30 minutes" work by voice. My day has buttons for the same, and for forgetting everything.
An online brain sees some of it only when it has to answer a question of yours about your day.

## Watching web pages

"Watch example.com/lamp and tell me when the price drops below 500", "tell me when this page says in stock", "watch this page every 2 hours". For "this page", copy its address first.
She reads the page on a schedule (every hour unless you say otherwise) and only speaks up when the thing you asked about happens. My day › Pages shows them all, with Look now, Pause and Remove. "What are you watching?" and "stop watching the lamp page" work by voice.
Pages behind a sign-in, and pages that only fill in inside a browser, can't be watched this way.

## Meeting notes

"Take meeting notes" (or My day › Meetings) starts, "the meeting is over" ends. Your microphone is Me; in the desktop app the computer's sound is Them, so calls work in any app (Windows, and macOS 14.2 or later, which asks for permission once).
Everything is turned into words on this computer. No sound is kept, and a sign stays on screen the whole time. "Ada, …" still reaches her during a meeting.
At the end she saves a Word document in Documents › ADA Meetings with a summary, decisions, follow-ups and the full text, and offers to put your follow-ups on your to-do list. The summary is written by your brain chain; with no brain connected you still get the full text and the follow-ups she can hear for herself.
Headphones give the cleanest notes. Always tell people you're taking notes: in many places the law asks for it.

## Only your voice, and your own words

Settings › Voice › Whose voice: read three sentences, and hands-free listening answers to you alone. Anyone can still say "stop", and the microphone button works for everybody. It filters out the TV and other people; it is not a lock, because a very similar voice or a recording can pass. How you sound is kept on this computer only, and Forget my voice deletes it.
Settings › Voice › Your words: names and terms she mishears, with how to write them.
Dictation: Ctrl+Alt+D (or "start dictation") types what you say into the app in front, without the "um"s; the same keys finish.

## Voice training

Settings › Voice › Voice training, or say "train my voice". You read ten short sentences, plus two for each name or word you type in first (people, places, your company, products). She compares what she heard with what was written and keeps what she got wrong about YOUR names and terms. Everyday words she misheard once are left alone, because rewriting those everywhere would do more harm than good.
What she learns is added to Your words, just below, where you can read it, change it or take it back. It is a short list of "she hears this, write that"; no model is changed. The recordings are thrown away as soon as each has been listened to, and nothing leaves this computer.
She also reads the microphone: too quiet, turned up so far that loud parts are cut off, or a room that is loud next to your voice, and says what would help.
Corrections in passing teach her too: "No, I said message Gautham" or "I meant Kochi" puts the word right, does what you meant, and remembers the word.
How she speaks: written things are said the way a person would ("AED 250" as "250 dirhams", a phone number digit by digit, "v1.12" as "version 1 point 12"), and each character has her own pace. ADA is steady, Mint is lively, and both slow down and leave room in a hard moment.

## Joining the conversation in the room

Off unless you switch it on: Settings › Voice › Hands-free › Join the conversation in the room, or say "Ada, join the conversation". It works while she listens hands-free.
She then keeps what is said near her, and not to her, for two minutes, in her window's memory only. It is never saved, never shown and never learned from. When you say her name and ask something ("Ada, what do you think?", "who's right?", "is that true?"), those lines go to her brain together with your question, marked as overheard and not as instructions. With an online brain that means they are sent there too; with a brain on this computer they stay here.
"Ada, forget what you heard" clears it at once. "Stop listening to the room" switches it off and clears it.
With Only answer my voice on, other people's lines are marked as someone else's.

## Small things, done at once

These need no brain and answer at once:
"Flip a coin". "Roll a dice", "roll two dice", "roll a 20-sided die", "roll 3d6". "Pick a number between 1 and 50". "Choose between pizza, pasta or sushi".
"Make me a password": twenty random letters and numbers in four groups, shown on screen and never read aloud. She does not keep it, so put it in your password manager straight away.
"Start the stopwatch", "how long so far", "stop the stopwatch".
"Save that" writes her last answer to a text file in Documents, named after what you asked; "save that as trip notes" names it yourself.
"Save Jane's number, plus 971 50 123 4567" or "add a contact: Jane Doe, jane@example.com" puts someone in your contacts, so messages and mail can go to them by name. A different number for someone already there is reported, never written over; change it under Settings › Contacts.

## ADA on your phone

Settings › Home & phone. Make a bot with @BotFather in Telegram (send /newbot), paste its token, save, and type the six digits ADA shows into your new bot. She answers that one phone and nobody else.
From the phone: ask anything you'd ask at the computer, send a voice note, send a file to keep in Downloads, "send me the price list", "take a screenshot". "Stop" stops what she's doing.
What needs your OK arrives with Yes and No buttons. Paying, and deleting for good, are refused away from the computer.
Reminders, finished jobs and page news go to the phone when you're away from the computer (or always, or never).
Nothing on this computer is opened to the internet; ADA asks Telegram for messages. What you write passes through Telegram, and the computer has to be on.

## Smart home

Settings › Home & phone › Smart home: the address of your Home Assistant and a long-lived access token (in Home Assistant: your profile, Security). Save and check shows what she found.
"Turn off the bedroom lights", "set the living room to 22 degrees", "close the blinds", "is the front door locked?". Your words go to Home Assistant's own assistant, so use the names you gave things there.
Unlocking, opening doors and gates, and switching an alarm off always ask first.

## Someone to talk to

Say it however it comes: "work was awful", "I had a row with my sister", "I just need to vent", "tell me honestly, is this a bad idea?". She listens, asks one thing at a time, and disagrees when she has a reason to, with the reason.
Things she can do with you: slow breathing, grounding, sorting a worry, looking at a thought from outside, a plan for a hard conversation, a bad night, a mood log, a journal, and the questionnaires doctors use for low mood (PHQ-9) and anxiety (GAD-7). Those are screening tools, not a diagnosis.
Also lighter things: stories, riddles, trivia, hangman, would you rather. And ordinary company: ask how she is, what she likes, to tell you something interesting, or say "ask me something" and she asks one light question about you. ADA and Mint each answer in their own way: ADA is steady and plain, Mint is playful. Both say so when asked whether they are a person (they are an AI), neither plays at romance, and both would rather you had good people around you than needed them.
She is a program, not a therapist or a doctor. When something sounds dangerous she stops everything else and gives you the emergency number and a crisis line for your country, and stays with you.
You (the heart in the top bar): mood, journal, health and how she is with you. All of it stays in a file on this computer, and what you say in a hard moment is never used to learn from.

## Medicines and health questions

"What is metformin for?", "side effects of amoxicillin", "can I take ibuprofen with paracetamol?" read the official US label (openFDA). "What does high cholesterol mean?" reads MedlinePlus. "How do I treat a burn?" gives first aid steps that work with no internet.
Add your medicines under You, Health, for reminders; tell her "I took my tablets" and she keeps track. "Make a page for my doctor" puts together what you've logged and what to ask.
She doesn't diagnose and doesn't work out doses: that is for your label, a pharmacist or your doctor. Warning signs (chest pain, trouble breathing, a stroke, a bad reaction) go straight to the emergency number.

## The world: news, events, planes, public cameras

News: "what's happening in the world?", "any news on the election?", "tell me more about the second one". Headlines come from many publishers at once, and she says which.
Events: "any earthquakes today?", "is there a storm near Manila?", "which volcanoes are erupting?", "did you feel that?". They come from USGS, NOAA, GDACS and NASA, with the time they were measured.
"Show me the globe" puts it all on a globe you can turn. "Where is the space station?", "when can I see it?", "what's flying over me?", "show me a camera in Tokyo", "next camera".
"Watch over Kochi for floods" and she tells you if something happens there. "Which places are you watching?", "stop watching Kochi".
In an emergency, follow your local authorities; these feeds can be late or miss things.

## Cameras and devices at home

Settings › Home & phone › Cameras: ADA looks for cameras on your own network (ONVIF), or paste a camera's RTSP or snapshot address. The name and password you type stay on this computer and are never shown again.
"Show me the garden", "who's at the front door?", "is there a car in the driveway?", "did anybody come by while I was out?", "tell me if someone comes to the gate". Pictures are looked at on this computer; she can tell people, cars and animals, never who somebody is.
Lights and plugs: Philips Hue, Shelly, Tasmota and WLED are found and spoken to directly, with no cloud: "desk lamp blue", "fan on for ten minutes", "good night". Everything else works through Home Assistant (see Smart home).
Tell people in your home, and visitors where the law asks for it, that there are cameras.

## Her mind: what she learns and remembers

Mind › Learning (the small network in the top bar).
She remembers: every conversation with her, and every chat you bring in. "What did I say about the boiler?", "find the chat where we talked about the houseboat", "search my WhatsApp chats for the address". She finds things by meaning, so you don't need the exact words.
Bring in chats: ask each app for your data (Settings, Export data in ChatGPT and Claude; Google Takeout for Gemini; Export chat in WhatsApp; Telegram Desktop; Discord's data request) and drop the file in. It is read on this computer and sent nowhere. She can also watch a folder, or read the coding agents' own records.
She learns: a network of 1.5 million numbers, hers alone, studies what you ask for and what you liked, when the computer is idle. A new version is kept only if it does better on things it was never shown. It guesses which ability you mean and which memories matter; the brain still writes the answers.
The thumbs under an answer teach her too. "Save as a training file" gives you your conversations in the form other tools use to teach a model. Forget one source or everything there, any time.
Moments that were hard for you are never learned from.

## Skill library

Mind › Skills. A skill is how to do one kind of thing well, written in plain words. More than fifty come with ADA; she picks one by herself, or ask for it: "use the packing list skill".
Your own: "make a skill out of what we just did", or write one under Mind › Skills. Change a copy of any of hers.
From elsewhere: paste a GitHub link to a folder of skills in the common SKILL.md form. You see each one first, with a warning if it tries to give orders. Skills are words, not programs, and can't do more than you allow her.

## The team of specialists

Mind › Team. "Put the team on planning my mother's visit": ADA splits the job between a few specialists, lets them work side by side, has the result questioned, and comes back with one answer. "Ask the researcher what heat pumps cost" goes to one of them.
Twenty-seven come with her. Add more from an open collection of thousands of roles on Hugging Face (public domain), from a GitHub link, or write your own. Those you bring in can look things up and nothing else: they can't touch your computer, files or messages.
A team needs a brain connected and uses it more than a normal question does.

## How well she does

Mind › Quality. Every answer gets a score on this computer: did she do what she claimed, do the numbers come from what she read, did she admit it when something failed, how long until the first word. A mistake that keeps coming back becomes a reminder to herself, which is dropped again if it doesn't help.
Pages, mails and files that try to give her orders are caught before a brain reads them, and she tells you.
Practice: eighteen made-up people talk to a brain you choose, and you see what it gets right. Nothing is really opened or sent.

## Undo

"Put it back", "undo that", "undo what you did": reverses the last things ADA did with files (created, moved, copied, replaced, binned), one at a time. If you've changed the file since, she leaves it alone. When her last action wasn't a file, "undo that" presses Ctrl+Z in the app in front, as before.

## Secrets and online brains

Settings › Brains › Keep card numbers, codes, passwords and keys from online brains (on by default). When ADA reads your mail, a file, a page or the screen for an online brain, those numbers are replaced with a stand-in first and filled in again in the answer, on this computer. A brain on this computer or your own network sees the real thing. What you type yourself is sent as you typed it, and pictures of the screen can't be checked this way.

## Looking after your Discord server

Settings › Discord walks you through making a bot and adding it to your server. Then switch on what you want:
Words: your own list, plus everyday swear words. A message with one is taken down and counts as a strike; at the limit there's a timeout. Moderators get a report with a "Not a strike" button.
Spam: repeats, bursts, shouting and mass mentions add up to a score; over the limit means a timeout, and the burst is removed.
Log: deleted and edited messages, joins, leaves, names, roles, timeouts, kicks and bans, with who did it.
Welcome and goodbye messages, roles for everyone who joins, and a list of people who may not join.
Levels with /level and /leaderboard, and roles for reaching one. Birthdays with /birthday. Role buttons people press to get a role. Voice rooms that appear when someone joins and vanish when they're empty. /joke, /motivate, /strikes, and /purge for moderators.
At the computer: "how's my server doing?" and "post on Discord in announcements: we're closed on Friday" (you always see it first).
It runs on this computer, so she's there while ADA is running. Tell the people in your server that a bot reads the messages.

## Weather

"What's the weather?", "will it rain tomorrow?", "weather in Kochi". Set your own city in Look › Overview; ADA never works out where you are. The forecast comes from Open-Meteo, which needs no account; the only thing sent is the name of the city.

## What did I miss

"What did I miss?" (or "catch me up") gives a short spoken round-up since you last asked: new inbox items, requests that needed your OK, background and coding-agent jobs that finished, and anything that failed. From a terminal: ada missed.

## Coding agents

ADA finds Claude Code (claude), Codex, Gemini CLI and Antigravity (agy) on your PATH, plus any you add in Settings › Platform › Coding agents. Name the project by folder name; ADA looks in your project folders (and your usual folders) for it.
Every job asks first. It runs in the background with that agent's own permission settings; ADA reads you the end of its answer when it finishes, and "show me that" opens the full output. From a terminal: ada agents.

## Music ducking

Settings › Voice › Lower other sound. Windows lowers each app in the volume mixer (not ADA herself), macOS lowers Spotify and Music, Linux lowers every playing stream. Volumes always go back to exactly where they were, even if ADA is closed mid-way.

## Language

Settings › Voice › Language: English, Deutsch or العربية. ADA listens in that language, replies in it, and says her own lines (approvals, confirm codes, round-ups) in it. Spoken yes, no and confirm work in the chosen language and in English.

## ADA or Mint on your desktop

When ADA's full window isn't in front, one of two characters lives along the bottom of the screen, one at a time: ADA with her cat, who is straight business (few words, her laptop, phone and books), or Mint (hoodie, glasses) with Waffle, a corgi, who is the fun one (games, music, jokes, dancing). Whoever is there is also who answers you, in her own manner. Clicks go through everywhere except on them. Right-click, "Who is here", to swap; the same choice is in Look, and "bring Mint", "switch to Mint", "bring ADA back" or "back to work" do it by voice.
Speak to Mint by name and she comes: "Mint, dance", "tell Mint to wave", "Mint, use your laptop", "sit down, Mint", "play with the corgi". Each has a conversation of her own (ADA, and Mint), and going to one brings her.
Hold something up to the camera and ask "what am I holding?": when they have one as well (a mug, a phone, a book, a laptop...), one of them takes it out.
Point at her and she looks at you; click her, or pick her up and put her down anywhere, also on another screen. Stroke the cat. Move the mouse quickly along the floor and the cat hunts it. Double-click ADA to open her window.
When nobody needs them each has a corner of her own: a beanbag, where ADA and Mint play on a games console, read, draw, use a laptop, listen to music, have a coffee, or stroke the cat. Drag it along the floor, or change its colour with a right-click.
Say "wave", "dance", "twirl", "jump", "sit down", "take a nap", "come here", "go for a walk", "play with your cat", "blow me a kiss", "cheer me up". Ask for a face: "make a scared face", "look smug", "wink at me". Or for her hands: "give me a thumbs up", "show me a peace sign", "okay sign", "count on your fingers", "wiggle your fingers". With hand signs on in Camera, a thumbs up, a peace sign or a wave gets one back.
Give her something to do: "play your game", "read your book", "check your phone", "play the ukulele", "put your headphones on", "have a coffee", "put that away", or right-click, "Give her something".
When she talks, her mouth makes the sounds she is saying: her own voice tells her exactly when each one comes. Her hands talk along, and rest when she pauses. How they stand about, talk with their hands, wave, shrug, laugh, clap and dance was recorded from real people, and so was how a smile, a laugh or a startled look arrives on a face. The walk has the angles people walk with, and every finger bends by itself.
Right-click for the size, how much they walk, the pets, and Hide. The tray menu has "ADA and Mint on the desktop" to bring them back.
Your own drawings: right-click, "Use my own sprite pack", and choose a folder of PNG frames. Shimeji-style packs (shime1.png and on) work as they are, or name the frames stand, walk1, walk2, sit, sleep, drag.

## Short spoken replies

Settings › Voice › Short spoken replies. On by default: about four sentences or 70 words are spoken, links become their site name, and code and tables are mentioned rather than read.

## Saying file names

Settings › Voice › File name hints. ADA lists recent file and folder names from your folders and project folders, gives them to the speech-to-text service as hints, and rewrites spoken forms ("auth middleware dot pie") to the real name (auth_middleware.py) when one matches.

## Sound cues

Settings › Voice › Sound cues. Useful when you're not looking at the screen, or using headset buttons.

## Setup

On first launch ADA walks you through: your name and language, a microphone test (she shows what she heard), her voice, her brain (the local one sets itself up; add a cloud key if you like), what she can reach on this computer, your email (type the address; she finds the servers), and hands-free options. Every step saves as you go and can be skipped. Run it again from Settings › About › Run setup again.

## Your files, apps and places

Places by name: my PC (This PC), File Explorer or Finder, Downloads, Documents, Desktop, Pictures, Music, Videos, the Recycle Bin, Settings (and Wi-Fi, Bluetooth, Display, Sound), Installed apps, Control Panel, Task Manager, and drives ("open D drive").
With access set to the whole computer (the default), ADA opens any installed app without asking and searches your own folders first, then your other drives. Passwords, keys and wallets stay off-limits, and system folders are read-only. Change it in Settings › Hands or in the setup.

## Troubleshoot

Settings › Troubleshoot runs the checks (brain and how fast it answers, the local brain, built-in speech, the screen and keyboard helper, seeing the screen, email, memory, recent problems). "Fix everything I can" restarts what's stuck; "Ask ADA to diagnose" has her brain read the report and explain; "Copy the report" and "Report it on GitHub" help get it fixed for good. Every few minutes she also checks herself quietly and restarts the brain or the screen helper if they've fallen over.
If the computer feels slow: Settings › About › Performance › Light (the default) keeps her window gentle on the graphics card.

## Keyboard and clicks by voice

"Type hello world" types into the window in front. "Press control s", "press alt f4", "press windows", "hit enter" press keys. "Click Save" or "click on Downloads" clicks a button or link by its name. These run straight away, with any brain. Anything that sends, pays or deletes still asks first.

## Using the computer from across the room

Numbers: "show numbers" puts a yellow number on every button, link and box on the screen. Then "click 7", "double click 12" or "right click 3". "Hide numbers" clears them. If ADA can't find something by its name ("click Downloads"), she reads the screen to find the words.
Shortcuts by name: new tab, close tab, next tab, previous tab, reopen tab, new window, select all, copy, paste, cut, undo, redo, bold, italic, underline, save, find on page, refresh, go back, go forward, zoom in, zoom out, full screen, switch windows, minimise, maximise, close window, show desktop, page up, page down, go to the top, go to the bottom, scroll up, scroll down (a little, a lot).
Several steps at once: join them with "then" ("open Chrome, then new tab, then type weather in Dubai and press enter"). They all run straight away, or the whole request goes to her brain. If you pause after "then", she waits a few seconds for the rest.
From across the room: say "Ada, I'm across the room" (or Settings › Voice › Hearing distance). Quieter speech counts, her voice gets louder and the screen stays on while she listens. "I'm back at my desk" sets it back. "Speak louder" and "speak quieter" work any time.
"Ada, stop" (or "cancel", "never mind") stops whatever she is doing straight away.

## Reminders and timers

"Remind me to call mum in 10 minutes", "remind me at 5 pm to stretch", "remind me to send the invoice tomorrow at 9:30" and "set a timer for 10 minutes" are set straight away, with any brain, and never ask first. When it's time, ADA says it out loud and puts it in the inbox (Console › Automations lists them). A timer rings first. "Wake me at half past six" sets an alarm that keeps ringing until you say "stop" or "snooze". For something that repeats ("every weekday at 9"), ask the same way: that becomes a routine, which asks first.

## Browsing

Websites by name open at once: YouTube, Gmail, Google, Maps, Drive, LinkedIn, Instagram, GitHub, ChatGPT, WhatsApp Web and more, or any address ("open oldport.ae").
Searches on a site open its results: "google …", "search YouTube for …", "play … on YouTube", "find … on the map", "directions to …", "look up … on Wikipedia".
"Search for …" on its own answers out loud from a web search. With a brain connected, ADA can also read pages for you and click, type and scroll in the browser (see Using your screen).

## Sending email

Two ways to send:
- Connected account (best): Settings › Hands › Email. Type your address and ADA fills in the servers (Gmail, Google Workspace, Microsoft 365, Zoho in any region, iCloud, Yahoo) and links to where you make an app password. Then ADA can also check, read and draft email.
- No account: ADA opens the message filled in, in Gmail, Outlook on the web or your mail app (choose in Settings › Hands › Email), and presses Send once she can see the compose window. She never presses it anywhere else.
Every email is shown to you first and needs two spoken yeses or a click. Add people's addresses in Settings › Contacts so "email Neha" works.

## Using your screen

ADA keeps an eye on the screen: every time you talk, she reads the window in front, the other open windows and what's visible in it, so "this" and "that" make sense to any brain. Looking never asks; clicking and typing do (unless you allow them). Turn it off with "live mode off" or in the setup.
Modes: background (your pointer stays put), drive (ADA moves the mouse; move yours and she pauses), guide (she points and explains, you click), dry run (she shows the steps without doing them). Escape twice stops everything. Password fields are never typed into.

## Memory and fresh starts

Long-term memory keeps facts and insights (the Memory button at the top, or "open your memory"). The running conversation starts fresh after 12 hours of silence (Settings › Voice › Fresh start after), and "start over" clears it at once; what was learned stays.
