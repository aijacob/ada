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
};

/** Tools that change what ADA does on her own later: they ask first unless allowed in Settings. */
export const ASK_BY_DEFAULT = new Set(["schedule_task", "start_loop", "run_command"]);
