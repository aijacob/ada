# ADA privacy policy

_Last updated: 17 December 2026_

ADA (Adaptive Digital Ally) is an open-source desktop assistant made by Old Port Solutions LLC. This policy covers the ADA desktop app for Windows and macOS, including the Microsoft Store edition, and the ADA server you can run yourself.

**The short version:** ADA runs on your computer. There is no ADA account and no ADA cloud. Old Port collects nothing: no analytics, no telemetry, no crash reports. What ADA sends anywhere, she sends only to the services you turn on, to do what you asked.

## What stays on your computer

- **Your voice.** Speech recognition (Whisper) and ADA's voice (Kokoro) run inside the app. Audio from your microphone is turned into text on your computer and is not recorded or sent anywhere.
- **Your screen.** When ADA looks at your screen (for example "what's on my screen?" or "click Save"), the screenshot and the list of windows stay on your computer, unless the brain you use is a cloud brain (see below).
- **Memory, settings and history.** Your conversations, what ADA remembers about you, your settings and her log file are saved in your user folder (on Windows, `%APPDATA%\ADA`; on a Mac, `~/Library/Application Support/ADA`). Passwords and keys you add are stored there too, and are never shown back in full.
- **Your files and apps.** ADA opens, finds and reads files and apps on your computer when you ask. Nothing is uploaded unless you ask her to send or share it.

## What leaves your computer, and only when you use it

- **The local brain.** On first use ADA can download Ollama from ollama.com and a language model from Ollama's library. After that the local brain runs entirely on your computer. You can switch this off during setup or in Settings.
- **Cloud brains you add.** If you add a key for a cloud brain (for example OpenAI, Anthropic, Google, Groq or OpenRouter), the messages you send ADA, the context she needs to answer (such as relevant memories, and a screenshot when you ask about your screen) go to that provider under its own privacy policy. ADA uses only the brains you enable.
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
