# ADA privacy policy

_Last updated: 29 December 2026_

ADA (Adaptive Digital Ally) is an open-source desktop assistant made by Old Port Solutions LLC. This policy covers the ADA desktop app for Windows and macOS, including the Microsoft Store edition, and the ADA server you can run yourself.

**The short version:** ADA runs on your computer. There is no ADA account and no ADA cloud. Old Port collects nothing: no analytics, no telemetry, no crash reports. What ADA sends anywhere, she sends only to the services you turn on, to do what you asked.

## What stays on your computer

- **Your voice.** Speech recognition (Parakeet, Moonshine or Whisper) and ADA's voice (Kokoro) run inside the app. Audio from your microphone is turned into text on your computer and is not recorded or sent anywhere.
- **Your screen.** When ADA looks at your screen (for example "what's on my screen?" or "click Save"), the screenshot and the list of windows stay on your computer, unless the brain you use is a cloud brain (see below).
- **Memory, settings and history.** Your conversations, what ADA remembers about you, your settings and her log file are saved in your user folder (on Windows, `%APPDATA%\ADA`; on a Mac, `~/Library/Application Support/ADA`). Passwords and keys you add are stored there too, and are never shown back in full.
- **Everything said, and what she learned from it.** Every conversation, the chats you bring in from other apps, and the small network that learns from them are kept in ADA's folder on this computer and are never sent anywhere. Card numbers, passwords and keys in them are covered before they are saved. **Mind** forgets one source or everything, and can switch learning off. When she answers through a cloud brain, a line or two from an earlier chat can be part of what that brain is given; switch off "Bring up earlier chats" if you don't want that.
- **Looking after you.** Moods, the journal, questionnaires, medicines and health notes are in one file on this computer. The file is never sent anywhere. Messages that show a crisis are answered on this computer first, and are never remembered, scored or learned from.
- **Your own camera.** Off until you turn it on in ADA's Camera panel. Each picture is looked at once on this computer, for where you are, what your hand does or what you hold up, and dropped. Nothing is recorded or saved, and ADA can tell that somebody is there, never who. With "keep watching when the window is away" (off until you turn it on) a sign on the screen says the camera is on.
- **Pictures you show her.** Looked at by models on this computer. Only when you ask an online brain to describe one does that picture go to it.
- **Water, breaks and rest.** How long you were at the computer and what you told her ("I had some water") is counted on this computer, and the count starts again every day.
- **Your cameras at home.** Their addresses and passwords are kept on this computer and never shown again. Pictures are looked at here by a small model that knows people, cars and animals, never who somebody is, and are not sent anywhere. Pictures of what was noticed are deleted after 14 days. Tell people in your home, and visitors where the law asks for it, that there are cameras.
- **How well she does.** Scores of her answers are worked out and kept on this computer.
- **How you sound.** If you teach ADA your voice so she answers only you, she keeps a list of numbers that describes it, in this computer's settings. It is never sent anywhere, and "Forget my voice" deletes it.
- **Your day.** The day timeline (off until you turn it on) notes which app and window is in front, never pictures or typing. It is deleted after the number of days you choose, or at once when you ask. Private browser windows, password managers and banking are never noted.
- **Meeting notes.** What is said is turned into words on this computer and no sound is kept. The notes are saved in your Documents folder. Tell the other people in the meeting that you are taking notes.
- **Lists, birthdays, habits and undo copies.** Kept in ADA's folder on this computer.
- **Your files and apps.** ADA opens, finds and reads files and apps on your computer when you ask. Nothing is uploaded unless you ask her to send or share it.

## What leaves your computer, and only when you use it

- **The local brain.** On first use ADA can download Ollama from ollama.com and a language model from Ollama's library. After that the local brain runs entirely on your computer. You can switch this off during setup or in Settings.
- **Cloud brains you add.** If you add a key for a cloud brain (for example OpenAI, Anthropic, Google, Groq or OpenRouter), the messages you send ADA, the context she needs to answer (such as relevant memories, and a screenshot when you ask about your screen) go to that provider under its own privacy policy. ADA uses only the brains you enable. Card numbers, one-time codes, passwords and keys in what ADA reads for you are replaced with a stand-in first (Settings › Brains); pictures of your screen can't be checked this way. The summary of a meeting is written by the brain you use.
- **Your phone.** If you connect a Telegram bot, what you write to ADA from your phone and what she answers, including files and screenshots you ask for, pass through Telegram under its own policy.
- **Your home.** Requests to lights, plugs and cameras go straight to those devices on your own network, or to the Home Assistant address you give.
- **The world.** When you ask about events, news, the sky or public cameras, ADA fetches them from the agencies and publishers named in her help pages. For "near me" she works out distances on this computer; only the planes above you are asked for by rough position.
- **Medicines and health pages.** When you ask about a medicine or a condition, its name goes to openFDA or MedlinePlus, with nothing about you.
- **Skills, helpers and roles.** When you bring some in, ADA reads the GitHub link you give or the open collection on Hugging Face. Nothing about you is sent.
- **Her language, hearing and seeing models.** Downloaded once from Hugging Face or Ollama's library, unless they came with the app. A model of your own is fetched from the link you give, and only when you say so.
- **Your Discord server.** If you connect a Discord bot, ADA reads the messages in the server you choose to apply the rules you switched on. With the log on, she keeps up to the last 1,000 messages for up to 7 days on this computer, so she can show what a deleted message said. Points, strikes and birthdays people give her are kept there too. Tell the members of your server.
- **News and watched pages.** Headlines come from the feeds you choose, or from Google News when you ask about a topic. Pages you ask ADA to watch are fetched from their website on the schedule you set.
- **Email.** If you add an email account, ADA connects to your own mail provider's servers to read and send mail for you. Messages are sent only after you confirm them.
- **The web.** When you ask ADA to search or open a website, she contacts that website or search engine (web searches use DuckDuckGo). Opening a site in your browser is the same as opening it yourself.
- **Fonts and the in-browser brain.** The app's interface loads its fonts from Google Fonts. If you choose the optional in-browser brain, its model is downloaded from public model hosts (Hugging Face, jsDelivr).
- **Other agents.** If you connect other coding agents or tools to ADA, they can use the actions you allow them to.

## Permissions

- **Microphone:** to hear you. Windows and macOS ask you first, and you can turn it off at any time.
- **Screen and accessibility (Mac), screen reading (Windows):** to see what is on the screen and to click and type for you when you ask.
- **Start with your computer:** so ADA can wait in the tray and answer to her name. Turn it off from her tray menu or your system settings.

Anything that sends, spends or deletes asks you first.

## Children

ADA is not directed at children under 13 and does not knowingly collect information from anyone.

## Deleting your data

Uninstalling ADA removes the app. To remove everything she saved, also delete the `ADA` folder listed above. Data you sent to a cloud brain or email provider is held by that provider under its own policy.

## Changes and contact

If this policy changes, the new version is published here with a new date.

Questions: Old Port Solutions LLC, aijacob@oldport.ae.
