import type { Archive } from "./archive.js";
import type { AuditLog } from "./audit.js";
import type { Automation } from "./automation.js";
import type { Inbox } from "./inbox.js";
import type { Knowledge } from "./knowledge.js";
import type { McpHub } from "./mcp.js";
import type { Skill } from "./skills.js";

/** The agent platform around the cortex: what it remembers beyond memory, and how it works on its own. */
export interface Platform {
  audit: AuditLog;
  archive: Archive;
  knowledge: Knowledge;
  inbox: Inbox;
  mcp: McpHub;
  skills: () => Skill[];
  automation?: Automation;
  /** Send an event to every open window (approvals from background work, notices). */
  broadcastAll: (e: unknown) => void;
}
