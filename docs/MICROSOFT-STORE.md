# Publishing ADA in the Microsoft Store

The Store is the way to ship ADA on Windows with no "Windows protected your PC" or "Unknown publisher" warning. Microsoft checks the package and signs it with its own certificate, so it installs like any Store app. Registering as a developer is free, worldwide, for individuals and companies.

Every build on GitHub Actions makes the Store package (`ADA-x.y.z-store-x64.appx`, under the run's **ADA-Microsoft-Store** artifact). Before it's saved, the same build installs that package on a Windows machine, starts ADA inside it, and checks that her window shows and that she can speak and hear herself.

## One time: the developer account and the app's name

1. Sign up at **https://storedeveloper.microsoft.com** with a Microsoft account. Choose **Company** to publish as *Old Port Solutions LLC* (have the trade licence ready; a D-U-N-S number makes it faster), or **Individual** to publish under your own name. Both are free. Verification can take from a few hours to a few days.
2. In **Partner Center › Apps and games › New product › MSIX or PWA app**, reserve the name **ADA**. If it's taken, reserve something like *ADA Assistant* and set `displayName` in `desktop/package.json` to match.
3. Open the new product's **Product management › Product identity** page and copy three values into the repository's **Settings › Secrets and variables › Actions › Variables**:

| Partner Center shows | Repository variable |
|---|---|
| Package/Identity/Name | `ADA_STORE_IDENTITY` |
| Package/Identity/Publisher (starts with `CN=`) | `ADA_STORE_PUBLISHER` |
| Package/Properties/PublisherDisplayName | `ADA_STORE_PUBLISHER_NAME` |

From then on, every build makes a package with ADA's real Store identity. Partner Center rejects a package whose identity doesn't match, so this step comes before the first upload.

## Each release: submit the package

1. Run **Desktop apps** from the Actions tab (or push a version tag) and download the **ADA-Microsoft-Store** artifact.
2. In Partner Center, start a submission and fill in:
   - **Pricing and availability:** Free, all markets.
   - **Properties:** category *Productivity*; privacy policy URL `https://github.com/aijacob/ada/blob/main/PRIVACY.md`; support contact `aijacob@oldport.ae`; tick that the app accesses the microphone and the internet.
   - **Age ratings:** complete the questionnaire (no violence, no user-to-user chat, no purchases).
   - **Packages:** upload the `.appx`.
   - **Store listing:** the text below, and the four 1920×1080 screenshots in `docs/store`.
   - **Submission options › Restricted capabilities:** paste the notes below.
3. Submit. Certification usually takes one to three business days.

Later versions only need a new package (with a higher version number) and anything that changed in the listing.

## Store listing text

**Short description**
Your own assistant made of light. She listens for her name, opens your apps, files and sites, types and clicks for you, reads your email, and remembers what matters, all on your PC.

**Description**
ADA is a desktop assistant you talk to. Say "Ada" and ask: open my PC, open Chrome, go to YouTube, find my CV, type a message, press Ctrl+S, what's on my screen, read my latest emails, remind me at five. She answers in a natural voice and shows up as a figure of light on your screen, or lives above your taskbar with her cat while you work.

Private by default. Her hearing and her voice run on your computer, with no account and no cloud. She can set up a free local brain (Ollama) that works offline, or use a cloud brain if you add your own key.

- Hands-free: she listens for her name, in many languages
- Works your PC: apps, files on every drive, folders, websites, the keyboard and the mouse
- Sees your screen when you ask, so "this" and "click Save" just work
- Email and calendar, with every send confirmed first
- Memory: she learns your people, places and preferences
- Characters: pick a voice and persona, or make your own
- Troubleshoot built in: checks, one-click fixes and a self-healing watchdog
- Open source (MIT): github.com/aijacob/ada

**Features (one per line)**
Talk hands-free: say "Ada" and ask
Opens apps, files, folders and websites
Types, presses keys and clicks by voice
Sees your screen when you ask about it
Reads and drafts email; asks before sending
Private: speech and the local brain run on your PC
Remembers your people and preferences
Built-in troubleshooting and self-repair

**Search terms**
assistant, voice assistant, AI assistant, desktop assistant, hands-free, productivity, offline AI

## Restricted capabilities: notes for certification

> **runFullTrust:** ADA is a desktop assistant built with Electron. When the user asks by voice, it opens apps, files and folders, switches windows and sends keystrokes and clicks through the standard Windows shell and UI Automation. These need a full-trust desktop process.
>
> **unvirtualizedResources:** ADA keeps its settings, memory and logs in `%APPDATA%\ADA`, shared with the same app installed from its own installer, and kept across reinstalls. With the user's consent during setup, it also installs Ollama (a separate, signed, per-user local AI runtime from ollama.com). Ollama has to land in the user's real AppData so that it works as a normal app and outlives ADA. Write virtualization would hide both.
>
> **Testing:** no account or key is needed. On first launch, a two-minute setup asks for the microphone. Then try "Ada, open Notepad" and "Ada, type hello". To try the AI brain, accept the local brain download in setup (a few GB) or add a cloud key under Settings › Brains.

## Why not a signed installer instead?

Microsoft's own signing service (Artifact Signing, formerly Trusted Signing) doesn't accept organisations registered in the UAE yet. A commercial code-signing certificate works anywhere, but since 2024 it no longer removes the SmartScreen warning straight away: the warning fades as downloads build reputation. The Store package skips all of that. The GitHub installer stays available for people who prefer it.
