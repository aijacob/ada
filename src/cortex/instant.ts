/**
 * Instant commands: short, common things you say while working ("next tab", "scroll down",
 * "go back", "undo") run straight away, with no model in the loop. Whole-phrase matches only,
 * so ordinary sentences never trigger them.
 */

export interface Instant {
  tool: "press_keys" | "scroll" | "media_control" | "switch_to_window";
  args: Record<string, unknown>;
  /** What ADA says (kept very short: these are meant to be fast). */
  ack: string;
}

const mac = process.platform === "darwin";
const MOD = mac ? "cmd" : "ctrl";

const keys = (k: string, ack: string): Instant => ({ tool: "press_keys", args: { keys: k }, ack });

/** Phrase patterns (whole utterance, after the polite bits are trimmed) and what they do. */
const TABLE: [RegExp, () => Instant][] = [
  [/^(next|forward one) tab$/, () => keys("ctrl+tab", "Next tab.")],
  [/^(previous|last|prior) tab$|^tab back$/, () => keys("ctrl+shift+tab", "Previous tab.")],
  [/^(new|open a new) tab$/, () => keys(`${MOD}+t`, "New tab.")],
  [/^close (this |the )?tab$/, () => keys(`${MOD}+w`, "Closed it.")],
  [/^(reopen|restore|bring back) (the |that )?(last |closed )*tab$/, () => keys(`${MOD}+shift+t`, "Reopened it.")],
  [/^(new|open a new) window$/, () => keys(`${MOD}+n`, "New window.")],
  [/^scroll down( a bit)?$/, () => ({ tool: "scroll", args: { direction: "down", amount: 5 }, ack: "Scrolling." })],
  [/^scroll up( a bit)?$/, () => ({ tool: "scroll", args: { direction: "up", amount: 5 }, ack: "Scrolling." })],
  [/^scroll (way |all the way )?down a lot$/, () => ({ tool: "scroll", args: { direction: "down", amount: 15 }, ack: "Scrolling." })],
  [/^page down$/, () => keys("pagedown", "Page down.")],
  [/^page up$/, () => keys("pageup", "Page up.")],
  [/^(go to the )?(top|start) of (the )?page$|^go to the top$/, () => keys(mac ? "cmd+up" : "ctrl+home", "Top.")],
  [/^(go to the )?(bottom|end) of (the )?page$|^go to the bottom$/, () => keys(mac ? "cmd+down" : "ctrl+end", "Bottom.")],
  [/^go back$|^back$/, () => keys(mac ? "cmd+[" : "alt+left", "Back.")],
  [/^go forward$|^forward$/, () => keys(mac ? "cmd+]" : "alt+right", "Forward.")],
  [/^(refresh|reload)( (the |this )?page)?$/, () => keys(mac ? "cmd+r" : "f5", "Refreshing.")],
  [/^copy( that| this| it)?$/, () => keys(`${MOD}+c`, "Copied.")],
  [/^paste( it| that)?$/, () => keys(`${MOD}+v`, "Pasted.")],
  [/^cut( that| this| it)?$/, () => keys(`${MOD}+x`, "Cut.")],
  [/^undo( that)?$/, () => keys(`${MOD}+z`, "Undone.")],
  [/^redo( that)?$/, () => keys(mac ? "cmd+shift+z" : "ctrl+y", "Redone.")],
  [/^select all$/, () => keys(`${MOD}+a`, "Selected.")],
  [/^save (it|this|that|the file|my work)$/, () => keys(`${MOD}+s`, "Saved.")],
  [/^find on (the |this )?page$|^search (the |this )?page$/, () => keys(`${MOD}+f`, "Find.")],
  [/^zoom in$/, () => keys(`${MOD}+=`, "Zoomed in.")],
  [/^zoom out$/, () => keys(`${MOD}+-`, "Zoomed out.")],
  [/^(reset|actual) (zoom|size)$/, () => keys(`${MOD}+0`, "Reset.")],
  [/^(go |make it )?full ?screen$/, () => keys(mac ? "ctrl+cmd+f" : "f11", "Full screen.")],
  [/^minimi[sz]e( (it|this|the window))?$/, () => keys(mac ? "cmd+m" : "win+down", "Minimised.")],
  [/^show (me )?(the )?desktop$/, () => keys(mac ? "f11" : "win+d", "Desktop.")],
  [/^(switch|change) (app|apps|window|windows)$|^next (app|window)$/, () => keys(mac ? "cmd+tab" : "alt+tab", "Switched.")],
  [/^press enter$|^hit enter$/, () => keys("enter", "Enter.")],
  [/^press escape$|^escape$/, () => keys("escape", "Escape.")],
  [/^press tab$/, () => keys("tab", "Tab.")],
  [/^press space$/, () => keys("space", "Space.")],
  [/^(pause|stop|resume|play)( the)?( music| song| video| track)$/, () => ({ tool: "media_control", args: { action: "play_pause" }, ack: "Done." })],
  [/^(next|skip)( the)? (song|track)$/, () => ({ tool: "media_control", args: { action: "next" }, ack: "Next." })],
  [/^(previous|last)( the)? (song|track)$/, () => ({ tool: "media_control", args: { action: "previous" }, ack: "Back one." })],
  [/^(volume up|louder|turn it up)$/, () => ({ tool: "media_control", args: { action: "volume_up" }, ack: "Louder." })],
  [/^(volume down|quieter|softer|turn it down)$/, () => ({ tool: "media_control", args: { action: "volume_down" }, ack: "Quieter." })],
  [/^(mute|unmute)( (it|the sound|the volume))?$/, () => ({ tool: "media_control", args: { action: "mute" }, ack: "Done." })],
];

/** The command, if the whole utterance is one of the instant phrases. */
export function instantCommand(text: string): Instant | null {
  const t = text
    .toLowerCase()
    .replace(/[.!?,]+/g, " ")
    .replace(/^\s*(hey |ok |okay )?(ada|aida)\s+/, "")
    .replace(/^\s*(please|can you|could you|now)\s+/, "")
    .replace(/\s+(please|now|thanks|thank you)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!t || t.split(" ").length > 7) return null;
  for (const [re, make] of TABLE) if (re.test(t)) return make();
  return null;
}

/** Spoken mode switches: "turn on guide mode", "dry run off", "switch to drive mode". */
export function pilotToggle(text: string): { patch: Record<string, unknown>; ack: string } | null {
  const t = text.toLowerCase().replace(/[.!?,]+/g, " ").replace(/^\s*(hey |ok )?(ada|aida)\s+/, "").replace(/\s+/g, " ").trim();
  const on = /^(turn on|start|enable|switch to|use|go into|enter) (the )?(guide|dry run|drive|background|live|private)( mode)?$|^(guide|dry run|live) (mode )?on$/.exec(t);
  const off = /^(turn off|stop|disable|exit|leave|end) (the )?(guide|dry run|live|private)( mode)?$|^(guide|dry run|live) (mode )?off$/.exec(t);
  const which = (on?.[3] ?? on?.[5] ?? off?.[3] ?? off?.[5]) as string | undefined;
  if (!which) return null;
  const v = !!on;
  switch (which) {
    case "guide":
      return { patch: { guide: v }, ack: v ? "Guide mode on. I'll point and explain, and you click." : "Guide mode off. I can act again." };
    case "dry run":
      return { patch: { dryRun: v }, ack: v ? "Dry run on. I'll show you the steps without clicking." : "Dry run off. I'll really click from now on." };
    case "live":
      return { patch: { live: v }, ack: v ? "Live mode on. I'm listening and watching." : "Live mode off." };
    case "drive":
      return { patch: { mode: "drive" }, ack: "Drive mode. I'll move the mouse myself; move it and I'll pause." };
    case "background":
      return { patch: { mode: "background" }, ack: "Background mode. Your pointer stays where it is." };
    case "private":
      return v ? null : { patch: { privateApp: "" }, ack: "Private mode off. I can see the whole screen again." };
  }
  return null;
}
