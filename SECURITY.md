# Security

ADA can read files, open apps and send messages on your behalf, so security reports get priority.

## Reporting

Email **aijacob@oldport.ae** with the subject "ADA security". Please include what you found, how to reproduce it and the version (`npx ada --version` or the `version` in package.json). Do not open a public issue for a vulnerability. You'll get a reply within three working days.

## What ADA guarantees

- Sending email or WhatsApp messages always needs your explicit approval, whatever the settings say.
- File access is limited to the folders you allow, after resolving symlinks; secrets files (`.env`, SSH and cloud keys, key stores, wallets, files named like passwords or tokens) are always refused.
- Apps launch only from your allowlist or your computer's installed-app list, without a shell. Commands containing shell metacharacters are rejected.
- The server binds to `127.0.0.1` by default. Binding anywhere else requires an access token.
- State-changing API calls require JSON and a same-origin `Origin`; WebSocket upgrades are origin-checked.
- API keys and passwords never leave the server; the page only sees masked values.
- The camera is off until you turn it on. Its pictures stay on the computer, are never saved, and a sign is on screen while it runs, also when it keeps watching with the window away (off by default). ADA never says who somebody is.
- Your hand can work the mouse only while you have switched that on. The real mouse takes over at once, Esc twice stops it, and ADA's own questions about paying, deleting for good or running a command can't be answered by hand.
- A model of your own is data, not code: ADA loads ONNX and GGUF files only, never a script that comes with them.
- On the phone, ADA answers the one paired account in a private chat. Payments and permanent deletes are refused there. No port is opened: ADA asks Telegram and Discord for messages.
- The computer's sound is read only while meeting notes run, with a sign on screen, and is never saved.
- In a Discord server, ADA never gives out a role that can manage the server, never pings everyone, and posts in your name only after you've seen the text.
- What comes from outside (web pages, mail, files, chats, tool servers) is read, never obeyed: lines that try to give an assistant orders are cut out before a brain sees them, and you are told.
- Skills and helpers brought in from elsewhere are text. Nothing in them runs, and such helpers can only look things up: they get no access to files, messages, the screen, the terminal or your chats.
- Camera and device passwords stay in ADA's data folder, are never sent to the page and never logged. Unlocking a door or switching off an alarm always asks.
- Medicines: ADA never works out a dose, whichever brain is answering.
- No telemetry.

## In scope

The server (`src/`), the web app (`web/`), the desktop app (`desktop/`) and the bundled presets.

## Out of scope

Behaviour of third-party models and services you connect (their outputs are treated as untrusted and every action still passes the checks above), and anything that requires an attacker to already control your user account.
