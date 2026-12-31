import type { Eyes } from "../eyes/index.js";
import type { Home } from "../home/index.js";
import type { World } from "../world/index.js";
import type { Archive } from "./archive.js";
import type { AuditLog } from "./audit.js";
import type { Automation } from "./automation.js";
import type { Inbox } from "./inbox.js";
import type { Knowledge } from "./knowledge.js";
import type { McpHub } from "./mcp.js";
import type { Skill, SkillLibrary } from "./skills.js";
import type { Agents } from "../agents/index.js";
import type { Checks } from "../check/index.js";
import type { Mind } from "../mind/index.js";
import type { Habits } from "../cortex/habits.js";
import type { DiscordServer } from "../discord/server.js";
import type { Companion } from "../ollie/index.js";
import type { Birthdays } from "./birthdays.js";
import type { Breaks } from "./breaks.js";
import type { Lists } from "./lists.js";
import type { Phone } from "./phone.js";
import type { Timeline } from "./timeline.js";
import type { Watcher } from "./watch.js";

/** The agent platform around the cortex: what it remembers beyond memory, and how it works on its own. */
export interface Platform {
  audit: AuditLog;
  archive: Archive;
  knowledge: Knowledge;
  inbox: Inbox;
  mcp: McpHub;
  skills: () => Skill[];
  library: SkillLibrary;
  agents: Agents;
  /** her language model, her learning network, and every chat */
  mind: Mind;
  /** traces, marks and practice */
  check: Checks;
  automation?: Automation;
  lists: Lists;
  timeline: Timeline;
  watcher: Watcher;
  phone: Phone;
  habits: Habits;
  birthdays: Birthdays;
  breaks: Breaks;
  discord: DiscordServer;
  companion: Companion;
  world: World;
  home: Home;
  /** recognising what she is shown */
  eyes?: Eyes;
  /** Send an event to every open window (approvals from background work, notices). */
  broadcastAll: (e: unknown) => void;
}
