import type { Automation, Task } from "./automation.js";

/** Asking about reminders, timers and alarms, and cancelling them. The clock that runs them is automation.ts. */
export interface ReminderAsk {
  action?: string;
  kind?: string;
  query?: string;
  all?: boolean;
}

const kindOf = (t: Task) => (t.ring === "timer" || /\btimer is done$/i.test(t.action.kind === "say" ? t.action.text : "") ? "timer" : t.ring === "alarm" ? "alarm" : "reminder");
const about = (t: Task) => (t.action.kind === "say" ? t.action.text.replace(/^Reminder: /, "").replace(/[.]$/, "") : t.name);
const pending = (a: Automation, now: number) => a.tasks.filter((t) => t.enabled && t.action.kind === "say" && t.schedule.kind === "once" && t.nextRun > now).sort((x, y) => x.nextRun - y.nextRun);

/** "in 4 minutes", "at 6 pm", "tomorrow at 9:30 am". */
export function whenSaid(at: number, now = Date.now()): string {
  const left = at - now;
  if (left < 90_000) return `in ${Math.max(1, Math.round(left / 1000))} seconds`;
  if (left < 3600_000) return `in ${Math.round(left / 60_000)} minutes`;
  const d = new Date(at);
  const h = `${d.getHours() % 12 || 12}${d.getMinutes() ? `:${String(d.getMinutes()).padStart(2, "0")}` : ""} ${d.getHours() < 12 ? "am" : "pm"}`;
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? `at ${h}` : days === 1 ? `tomorrow at ${h}` : `on ${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} at ${h}`;
}
const spokenLeft = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s} seconds`;
  const m = Math.floor(s / 60);
  if (m >= 60) return `${Math.floor(m / 60)} ${Math.floor(m / 60) === 1 ? "hour" : "hours"}${m % 60 ? ` and ${m % 60} minutes` : ""}`;
  return `${m} ${m === 1 ? "minute" : "minutes"}${m < 10 && s % 60 ? ` and ${s % 60} seconds` : ""}`;
};

export function runReminders(a: Automation, ask: ReminderAsk, now = Date.now()): string {
  const all = pending(a, now);
  if (ask.action === "timer") {
    const timers = all.filter((t) => kindOf(t) === "timer");
    if (!timers.length) return "No timer is running.";
    return timers.map((t) => `${spokenLeft(t.nextRun - now)} left${timers.length > 1 ? ` on the ${about(t).replace(/^your | timer is done$/gi, "")} one` : ""}.`).join(" ");
  }
  if (ask.action === "cancel") {
    let hit = ask.kind ? all.filter((t) => kindOf(t) === ask.kind) : all;
    if (ask.query) {
      const words = ask.query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      hit = hit.filter((t) => words.length && words.some((w) => about(t).toLowerCase().includes(w)));
    }
    if (!hit.length) return ask.query ? `I don't have a ${ask.kind ?? "reminder"} like that.` : `You have no ${ask.kind ?? "reminder"} set.`;
    if (!ask.all && !ask.query && hit.length > 1 && ask.kind !== "timer") return `You have ${hit.length}: ${hit.slice(0, 5).map((t) => `${about(t)} ${whenSaid(t.nextRun, now)}`).join("; ")}. Which one?`;
    const gone = ask.all ? hit : [hit[0]];
    for (const t of gone) a.removeTask(t.id);
    return gone.length > 1 ? `Cancelled all ${gone.length}.` : kindOf(gone[0]) === "reminder" ? `Okay, I won't remind you: ${about(gone[0])}.` : `The ${kindOf(gone[0])} is off.`;
  }
  if (!all.length) return "You have no reminders, timers or alarms set.";
  const line = (t: Task) => (kindOf(t) === "reminder" ? `${about(t)}, ${whenSaid(t.nextRun, now)}` : `${kindOf(t) === "timer" ? "a timer" : "an alarm"}, ${whenSaid(t.nextRun, now)}`);
  return `${all.length === 1 ? "One thing" : `${all.length} things`}: ${all.slice(0, 6).map(line).join("; ")}.`;
}
