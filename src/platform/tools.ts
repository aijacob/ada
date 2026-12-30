import type { ToolDef } from "../providers/types.js";

/** Tools the agent platform adds to every character. */
export const PLATFORM_TOOLS: Record<string, ToolDef> = {
  search_knowledge: {
    name: "search_knowledge",
    description: "Search the user's knowledge base (documents they gave you). Returns passages with their source. Cite sources as [Title] when you use them.",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  add_to_inbox: {
    name: "add_to_inbox",
    description: "Put something in the user's inbox for later: a follow-up, a finding, a reminder of something that needs their attention.",
    parameters: { type: "object", properties: { title: { type: "string" }, body: { type: "string" } }, required: ["title"] },
  },
  delegate: {
    name: "delegate",
    description: "Hand a job to another character (or yourself) to work on in the background. They use their own tools and report back when done, in the conversation and in the inbox. Use for research or multi-step jobs that take a while.",
    parameters: { type: "object", properties: { to: { type: "string", description: "Character id, e.g. sage, orion, juno, ada." }, task: { type: "string", description: "The job, self-contained: what to do and what to report." } }, required: ["to", "task"] },
  },
  ask_specialist: {
    name: "ask_specialist",
    description: "Ask one of your specialists (researcher, analyst, writer, editor, critic, planner, tutor, developer, translator, traveller, cook and more) to do one piece of work and hand it back to you now. Good when a request needs their way of working.",
    parameters: { type: "object", properties: { who: { type: "string", description: "The specialist, e.g. researcher. Leave out to let ADA choose." }, task: { type: "string", description: "The work, self-contained: everything they need to know." } }, required: ["task"] },
  },
  team: {
    name: "team",
    description: "Put several specialists on a bigger job at once: it is split up, done side by side in the background, checked, and reported back as one answer. Use for work with several parts (plan and research a trip, compare and recommend, prepare a launch).",
    parameters: { type: "object", properties: { goal: { type: "string", description: "What should exist at the end, with everything the user said about it." } }, required: ["goal"] },
  },
  search_chats: {
    name: "search_chats",
    description: "Search everything the user ever said and was told: conversations with you, and chats they brought in from ChatGPT, Claude, WhatsApp, Telegram and other places. Use for 'what did I say about', 'when did we talk about', 'find the chat where'.",
    parameters: { type: "object", properties: { query: { type: "string" }, from: { type: "string", description: "Only from one place: ADA, ChatGPT, Claude, Gemini, WhatsApp, Telegram, Discord, Notes." }, after: { type: "string", description: "YYYY-MM-DD" }, before: { type: "string", description: "YYYY-MM-DD" } }, required: ["query"] },
  },
  make_skill: {
    name: "make_skill",
    description: "Save a way of doing something as a skill you can use again: after working something out together, or when the user says how they want a kind of task done. Tell them what you saved.",
    parameters: { type: "object", properties: { title: { type: "string" }, description: { type: "string", description: "What it does and when to use it, one sentence." }, triggers: { type: "string", description: "Things they might say to ask for it, separated by semicolons." }, steps: { type: "string", description: "The steps, in plain Markdown: what to do, in which order, what to watch for." } }, required: ["title", "description", "steps"] },
  },
  schedule_task: {
    name: "schedule_task",
    description: "Set up something to happen later or repeatedly, on its own: a reminder, a daily briefing, a check. The result goes to the inbox (and can be spoken).",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string" },
        prompt: { type: "string", description: "What to do each time, as an instruction to yourself." },
        when: { type: "string", enum: ["once", "daily", "every"], description: "once at a time, daily at a time, or every N minutes." },
        time: { type: "string", description: "For once/daily: HH:MM (24h). For once, optionally a date YYYY-MM-DD in 'date'." },
        date: { type: "string" },
        minutes: { type: "integer", description: "For every: how many minutes apart (5 or more)." },
        speak: { type: "boolean", description: "Also say it out loud when it runs." },
      },
      required: ["prompt", "when"],
    },
  },
  set_reminder: {
    name: "set_reminder",
    description: "Remind the user of something later: at the time, ADA says it out loud and puts it in the inbox. Use this for reminders and timers (not schedule_task, which runs a job).",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "What to remind them of, e.g. 'call mum' or 'your 10 minute timer is done'." },
        in_minutes: { type: "number", description: "Minutes from now. Use this or time." },
        time: { type: "string", description: "HH:MM (24h): today, or tomorrow if that time has passed." },
        date: { type: "string", description: "YYYY-MM-DD, with time, for another day." },
        alarm: { type: "boolean", description: "True for an alarm: it rings." },
      },
      required: ["text"],
    },
  },
  reminders: {
    name: "reminders",
    description: "The reminders, timers and alarms already set: list them, say how long is left on a timer, or cancel one.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "timer", "cancel"] },
        kind: { type: "string", enum: ["timer", "alarm", "reminder"] },
        query: { type: "string", description: "For cancel: words from the reminder." },
        all: { type: "boolean" },
      },
      required: ["action"],
    },
  },
  lists: {
    name: "lists",
    description: "The user's to-do, shopping and other lists. Add things, read a list, tick something off, remove it, or clear a list. Use it whenever they mention something they need to do or buy and want kept.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["add", "show", "done", "remove", "clear"] },
        list: { type: "string", description: "'to-do' (default), 'shopping', or any other name." },
        items: { type: "array", items: { type: "string" }, description: "For add: each thing separately." },
        query: { type: "string", description: "For done and remove: the item, roughly." },
      },
      required: ["action"],
    },
  },
  briefing: {
    name: "briefing",
    description: "A round-up of the user's day: weather, calendar, reminders, to-dos, unread mail and headlines, whichever are set up.",
    parameters: { type: "object", properties: {} },
  },
  breaks: {
    name: "breaks",
    description: "Reminders to look after yourself at the computer: drink water, take a break, rest your eyes, sit up, eat, go to bed. Change how often, switch them on or off, pause them, or note that the user had some water or took a break. For anything else to be reminded of, use set_reminder.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["status", "set", "on", "off", "pause", "resume", "done", "later", "count"] },
        kinds: { type: "array", items: { type: "string", enum: ["water", "rest", "eyes", "posture", "meal", "sleep"] }, description: "Which; leave out for all of them." },
        minutes: { type: "number", description: "For set: how often. For pause and later: how long." },
        at: { type: "string", description: "For set with meal or sleep: the time, HH:MM." },
      },
      required: ["action"],
    },
  },
  birthdays: {
    name: "birthdays",
    description: "Birthdays of people the user knows: keep one, say when one is, list who is next, or forget one.",
    parameters: {
      type: "object",
      properties: { action: { type: "string", enum: ["set", "when", "next", "forget"] }, who: { type: "string" }, date: { type: "string", description: "For set: '14 March' or '1996-03-14'." } },
      required: ["action"],
    },
  },
  home_cameras: {
    name: "home_cameras",
    description: "The user's own cameras at home: show one, look (what is there now: people, cars, animals; never who somebody is), speak up when someone comes (watch), stop that (unwatch), or say who came earlier (history).",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["show", "look", "watch", "unwatch", "history", "close"] },
        where: { type: "string", description: "the camera, e.g. front door; empty for all" },
        what: { type: "string", enum: ["person", "car", "dog", "cat", "motorcycle", "bicycle", "truck", "bus", "bird"] },
        hours: { type: "number", description: "for history" },
      },
      required: ["action"],
    },
  },
  look_at_picture: {
    name: "look_at_picture",
    description: "See with ADA's own eyes, on this computer: what the user holds up to her camera, a picture file, or the screen as a picture. Names things, counts and finds them, reads the text on them, answers a question about the picture. It never tells who somebody is.",
    parameters: {
      type: "object",
      properties: {
        at: { type: "string", enum: ["camera", "file", "screen"] },
        file: { type: "string", description: "for file: its name or path, or 'latest' for the newest picture" },
        kind: { type: "string", enum: ["what", "see", "count", "find", "read", "tell"], description: "what: name the thing shown; see: what is there; count or find: of something; read: the text; tell: anything else" },
        of: { type: "string", description: "for count and find: of what" },
        question: { type: "string", description: "the question about the picture" },
      },
      required: ["at"],
    },
  },
  world: {
    name: "world",
    description: "What is happening on Earth, live from USGS, NOAA, GDACS and NASA, on a globe: earthquakes, tsunami warnings, storms, fires, volcanoes, floods. Also: watch a place and speak up when something happens there, the space station (where it is, when it can be seen), planes overhead, public traffic cameras.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["events", "globe", "station", "passes", "planes", "cameras", "watch", "unwatch", "watching", "close"], description: "events: what happened; globe: show a place; passes: when the space station can be seen" },
        kinds: { type: "array", items: { type: "string", enum: ["earthquake", "tsunami", "storm", "wildfire", "volcano", "flood", "drought"] }, description: "leave out for anything serious" },
        place: { type: "string", description: "a city or country; empty for where the user lives" },
        hours: { type: "number", description: "how far back, in hours" },
        biggest: { type: "boolean" },
      },
      required: ["action"],
    },
  },
  medicine_info: {
    name: "medicine_info",
    description: "The official label of a medicine: what it is for, who should check with a doctor first, what not to mix it with. Shown with its source. Never work out a dose for anyone.",
    parameters: { type: "object", properties: { name: { type: "string", description: "The medicine, brand or generic." } }, required: ["name"] },
  },
  health_info: {
    name: "health_info",
    description: "A plain-language page about a condition, symptom or test from MedlinePlus (US National Library of Medicine), with its link.",
    parameters: { type: "object", properties: { topic: { type: "string" } }, required: ["topic"] },
  },
  doctor_page: {
    name: "doctor_page",
    description: "One page for the user to take to a doctor's appointment, from their own health log, medicines and moods, saved as a Word document.",
    parameters: { type: "object", properties: { reason: { type: "string", description: "What the appointment is about, in the user's words." } } },
  },
  add_contact: {
    name: "add_contact",
    description:
      "Save someone to the user's contacts, or add a phone number, an email or a nickname to someone already there, so that messages and mail can go to them by name. Only when the user asks to save, add or remember a contact. Phone numbers with the country code where the user gave one.",
    parameters: { type: "object", properties: { name: { type: "string" }, phone: { type: "string" }, email: { type: "string" }, nickname: { type: "string", description: "Another name the user calls them by." } }, required: ["name"] },
  },
  tell_joke: {
    name: "tell_joke",
    description: "A joke, or a line of motivation.",
    parameters: { type: "object", properties: { kind: { type: "string", enum: ["joke", "motivation"] } } },
  },
  my_server: {
    name: "my_server",
    description: "How the user's own Discord server is doing: members, messages, who joined and left, strikes and timeouts, the most active people.",
    parameters: { type: "object", properties: {} },
  },
  post_to_server: {
    name: "post_to_server",
    description: "Post a message in a channel of the user's own Discord server. The user always sees the exact text first and has to agree.",
    parameters: { type: "object", properties: { channel: { type: "string", description: "The channel's name; leave out for the main one." }, title: { type: "string", description: "Only for an announcement with a heading." }, text: { type: "string" } }, required: ["text"] },
  },
  get_news: {
    name: "get_news",
    description: "World news, live: the headlines, about a topic, from a country's own front page, in a section or a language; or the day's main world events, on this day in history, the next rocket launches; or more about a story just read out.",
    parameters: {
      type: "object",
      properties: {
        topic: { type: "string", description: "Leave everything out for the general headlines." },
        country: { type: "string", description: "e.g. india" },
        section: { type: "string", enum: ["WORLD", "BUSINESS", "TECHNOLOGY", "SPORTS", "SCIENCE", "HEALTH", "ENTERTAINMENT"] },
        language: { type: "string", description: "e.g. malayalam" },
        what: { type: "string", enum: ["events", "this_day", "launches", "more"] },
        n: { type: "number", description: "with more: which story, 1 for the first" },
      },
    },
  },
  my_day: {
    name: "my_day",
    description: "What the user had on screen and when, from their own day timeline (window titles only). Ask in plain words: 'what was I doing at 3 pm', 'how long was I in Excel today', 'what was that page about visas'.",
    parameters: { type: "object", properties: { ask: { type: "string" } }, required: ["ask"] },
  },
  watch_page: {
    name: "watch_page",
    description: "Watch a web page and tell the user when it changes, says something, or a price passes a number. Also lists what's watched, and stops.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["add", "list", "stop"] },
        url: { type: "string" },
        says: { type: "string", description: "Tell them when the page says this." },
        below: { type: "number", description: "Tell them when the price is below this." },
        above: { type: "number" },
        everyMinutes: { type: "integer", description: "How often to look: 10 or more, default 60." },
        query: { type: "string", description: "For stop: which one, roughly." },
      },
      required: ["action"],
    },
  },
  smart_home: {
    name: "smart_home",
    description: "Control or ask about the user's home through Home Assistant: lights, plugs, blinds, climate, locks, scenes. Give the request in plain words, one device or room at a time.",
    parameters: { type: "object", properties: { command: { type: "string", description: "e.g. 'turn off the bedroom lights', 'set the living room to 22 degrees'" } }, required: ["command"] },
  },
  undo_last: {
    name: "undo_last",
    description: "Undo the last thing ADA did with a file or folder: created, moved, copied, replaced or put in the bin.",
    parameters: { type: "object", properties: {} },
  },
  send_to_phone: {
    name: "send_to_phone",
    description: "Send a file from this computer, or a short text, to the user's own paired phone.",
    parameters: { type: "object", properties: { file: { type: "string", description: "A path, or a file name to look for." }, text: { type: "string" } } },
  },
  start_loop: {
    name: "start_loop",
    description: "Start working on a goal across many turns in the background (for example, research a topic thoroughly, or keep checking something until it changes). You will pick it up again every few minutes and report to the inbox when done.",
    parameters: { type: "object", properties: { goal: { type: "string" }, every_minutes: { type: "integer" }, max_runs: { type: "integer" } }, required: ["goal"] },
  },
  use_skill: {
    name: "use_skill",
    description: "Load a skill: step-by-step instructions for a kind of task. Call it before doing that task, then follow what it says.",
    parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  run_command: {
    name: "run_command",
    description: "Run a command in the terminal on the user's computer, inside the folder they allowed. Dangerous commands are refused; the user approves every command. Prefer the other tools when they can do the job.",
    parameters: { type: "object", properties: { command: { type: "string" }, why: { type: "string", description: "One line on why, shown to the user." } }, required: ["command"] },
  },
  coding_agents: {
    name: "coding_agents",
    description: "List the coding agents installed on this computer (Claude Code, Codex, Gemini CLI, Antigravity, custom) and the latest jobs they ran.",
    parameters: { type: "object", properties: {} },
  },
  ask_coding_agent: {
    name: "ask_coding_agent",
    description:
      "Hand a job to a coding agent inside a project folder: fix a bug, explain code, write a test, review a change. It runs in the background with that agent's own permissions and you report back when it finishes. Name the project by folder name or give a path.",
    parameters: {
      type: "object",
      properties: {
        project: { type: "string", description: "Project folder name (e.g. 'website') or a full path." },
        task: { type: "string", description: "The job, self-contained, as you'd type it to the agent." },
        agent: { type: "string", description: "Optional: claude, codex, gemini, agy, or a custom agent's id. Leave out for the default." },
      },
      required: ["project", "task"],
    },
  },
  show_agent_output: {
    name: "show_agent_output",
    description: "Open the full output of a coding agent's job on screen (the latest one if no job id). Use when the user says 'show me that'.",
    parameters: { type: "object", properties: { job: { type: "string" } } },
  },
  open_ada: {
    name: "open_ada",
    description: "Open one of ADA's OWN windows for the user: her settings (brains, voice, hands, apps, contacts, day, home, discord, platform, troubleshoot, about), look (characters, widget, mountains), camera, studio (personality), memory, mind, console (automations, usage, inbox), commands. For the computer's own settings use open_place.",
    parameters: { type: "object", properties: { page: { type: "string", description: "Which one, e.g. 'settings', 'voice', 'brains', 'camera', 'memory'" } }, required: ["page"] },
  },
  ada_help: {
    name: "ada_help",
    description: "Look something up in ADA's own manual: what she is, what she can and can't do, where each setting is, how any feature works (brains and keys, voice, permissions, privacy, the desktop widget, browser profiles, automations, camera, phone...). Always use it before answering a question about yourself that your notes don't cover.",
    parameters: { type: "object", properties: { question: { type: "string" } }, required: ["question"] },
  },
};

/** Tools that change what ADA does on her own later: they ask first unless allowed in Settings. */
export const ASK_BY_DEFAULT = new Set(["schedule_task", "start_loop", "run_command", "ask_coding_agent"]);
