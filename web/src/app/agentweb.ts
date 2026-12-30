import { h, icon, store } from "./dom";

/**
 * The live map: ADA's characters and everything she can do, around her. Nothing in it is for
 * show: a node lights up when that character answers or that ability is really used, light runs
 * along its thread from ADA, and its card says when it was last used and what to ask for.
 *
 * Normally only what she is using appears, for a moment. The map button shows all of it.
 */

export interface Ability {
  id: string;
  name: string;
  tools: string[];
  does: string[];
  ask: string[];
}

export const ABILITIES: Ability[] = [
  { id: "screen", name: "Screen", tools: ["look_at_screen", "inspect_screen", "describe_screen", "take_screenshot", "click", "click_on", "click_number", "show_numbers", "hide_numbers", "type_text", "press_keys", "scroll", "drag", "point_at", "annotate", "wait", "wait_for_change", "screen"], does: ["Sees what's on your screen", "Clicks, types, scrolls and uses shortcuts", "Puts numbers on buttons so you can say one"], ask: ["What's on my screen?", "Show numbers", "Scroll down"] },
  { id: "apps", name: "Apps", tools: ["open_app", "open_url", "open_place", "open_browser_profile", "switch_to_window", "list_windows", "media_control", "pc_control", "system_info", "clipboard"], does: ["Opens apps, folders and websites", "Volume, brightness, Wi-Fi, battery, windows, sleep and restart", "Switches windows and controls your music"], ask: ["Open my PC", "A bit louder", "Put this window on the left"] },
  { id: "files", name: "Files", tools: ["find_files", "list_folder", "read_file", "open_file", "create_file", "create_folder", "move_file", "delete_file", "undo_last", "transcribe_audio"], does: ["Finds, opens and reads your files", "Creates and moves files and folders, and puts them back", "Turns recordings into text"], ask: ["Find my CV", "What's in my Downloads folder?"] },
  { id: "web", name: "Web", tools: ["web_search", "read_webpage", "get_weather"], does: ["Searches the web and reads pages", "Tells you the weather"], ask: ["What's the weather?", "Search the web for "] },
  { id: "messages", name: "Messages", tools: ["check_email", "read_email", "draft_email", "send_email", "send_whatsapp", "find_contact", "add_contact"], does: ["Saves someone to your contacts when you ask", "Reads and drafts your email", "Sends email and WhatsApp messages, always asking first"], ask: ["Any new email?", "Send a WhatsApp to "] },
  { id: "plans", name: "Calendar", tools: ["calendar", "set_reminder", "reminders", "schedule_task", "start_loop", "add_to_inbox"], does: ["Reads your calendar", "Sets reminders and timers", "Does things on a schedule"], ask: ["What's on my calendar today?", "Remind me in 10 minutes to stretch"] },
  { id: "day", name: "My day", tools: ["lists", "briefing", "get_news", "my_day", "birthdays", "breaks", "tell_joke", "watch_page"], does: ["Gives you your day in one go", "Keeps your lists and birthdays", "Reminds you of water, breaks and bed", "Watches web pages and prices", "Takes meeting notes"], ask: ["Brief me", "What's on my to-do list?", "Stretch with me", "Take meeting notes"] },
  { id: "home", name: "Home & phone", tools: ["smart_home", "home_cameras", "send_to_phone", "my_server", "post_to_server"], does: ["Runs your lights, plugs, blinds and heating", "Looks through your cameras at home", "Answers you on your phone", "Looks after your Discord server"], ask: ["Turn off the lights", "Who's at the door?"] },
  { id: "world", name: "World", tools: ["world"], does: ["Earthquakes, storms, fires and volcanoes as they are reported", "The space station and the planes above you", "Public cameras in cities, on a globe you can turn"], ask: ["Show me the globe", "Any earthquakes today?", "Show me a camera in Tokyo"] },
  { id: "you", name: "You", tools: ["medicine_info", "health_info", "doctor_page"], does: ["Someone to talk to, who says it when she disagrees", "Breathing, a worry, a bad night, your mood and a journal", "What a medicine or a condition is, from official pages"], ask: ["I need to talk", "Help me calm down", "What is metformin for?"] },
  { id: "sight", name: "Camera", tools: ["look_at_picture"], does: ["Turns to you and follows you about", "Lets your hand work the mouse", "Knows what is in a picture, reads it, and tells you", "Understands hand signs, like thumbs up for yes"], ask: ["Follow me", "Let me use my hand as the mouse", "What am I holding?"] },
  { id: "memory", name: "Memory", tools: ["remember", "recall", "forget", "search_chats"], does: ["Remembers what matters to you", "Finds anything ever said, also in chats you brought in", "Forgets it when you say so"], ask: ["What do you remember about me?", "Remember that "] },
  { id: "knowledge", name: "Knowledge", tools: ["search_knowledge", "use_skill", "make_skill", "ada_help", "open_ada"], does: ["Answers from your own documents", "Knows more than fifty skills, and learns yours", "Explains how ADA works"], ask: ["What can you do?", "What did I miss?"] },
  { id: "agents", name: "Helpers", tools: ["team", "ask_specialist", "ask_coding_agent", "coding_agents", "show_agent_output", "delegate", "run_command"], does: ["Puts a team of specialists on bigger jobs", "Hands projects to the coding agents you have installed", "Gives jobs to her other characters", "Runs terminal commands, always asking first"], ask: ["Put the team on ", "Ask the researcher to "] },
];

/** Which ability a tool belongs to (tools from connected servers count as helpers). */
export function abilityOf(tool: string): string | null {
  if (tool.startsWith("mcp__")) return "agents";
  return ABILITIES.find((a) => a.tools.includes(tool))?.id ?? null;
}

export interface WebCharacter {
  id: string;
  name: string;
  tagline: string;
  colour: string;
  expertise: string[];
  onStage: boolean;
}

export interface WebHooks {
  characters: () => WebCharacter[];
  /** Where ADA's ring is on the screen, in pixels, and how much of the right side a panel covers. */
  centre: () => { x: number; y: number; r: number; inset: number };
  say: (text: string) => void;
  fill: (text: string) => void;
  bring: (characterId: string) => void;
}

/** Places for n nodes down both sides of a picture, in reading order: left, right, left, right. */
export function webLayout(n: number, w: number, height: number, cx: number, r: number): { x: number; y: number; side: -1 | 1 }[] {
  const perSide = [Math.ceil(n / 2), Math.floor(n / 2)];
  const top = Math.max(96, height * 0.2),
    bottom = height - Math.max(150, height * 0.2);
  const small = w < 760;
  const out: { x: number; y: number; side: -1 | 1 }[] = [];
  for (let i = 0; i < n; i++) {
    const s = i % 2;
    const count = perSide[s];
    const t = count > 1 ? Math.floor(i / 2) / (count - 1) : 0.5;
    const y = top + (bottom - top) * t;
    // a gentle bow, widest in the middle; always clear of the ring, always on the screen
    const bow = Math.sin(Math.PI * (0.12 + 0.76 * t));
    const want = small ? w * 0.36 : Math.max(r * 1.55, w * 0.22) + bow * w * 0.055;
    const room = (s ? w - cx : cx) - (small ? 34 : 128);
    out.push({ x: cx + (s ? 1 : -1) * Math.max(40, Math.min(want, room)), y, side: s ? 1 : -1 });
  }
  return out;
}

const NS = "http://www.w3.org/2000/svg";
const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

export class AgentWeb {
  readonly el = h("section", { class: "web", "aria-label": "What ADA can do" });
  private svg = document.createElementNS(NS, "svg");
  private nodes = new Map<string, { el: HTMLButtonElement; line: SVGPathElement; flow: SVGPathElement; timer: number }>();
  private used = new Map<string, { at: number; what: string; count: number }>();
  private card = h("div", { class: "web-card", role: "dialog", hidden: true });
  private open = store.get("web", false);
  private openCard: string | null = null;

  constructor(private hooks: WebHooks) {
    this.svg.setAttribute("aria-hidden", "true");
    this.el.append(this.svg as unknown as Node, this.card);
    this.el.classList.toggle("full", this.open);
    for (const ev of ["resize", "ada-layout"]) window.addEventListener(ev, () => this.layout());
    document.addEventListener("pointerdown", (e) => {
      const t = e.target as HTMLElement;
      if (this.openCard && !t.closest(".web-card") && !t.closest(".web-node")) this.closeCard();
    });
  }

  get shown() {
    return this.open;
  }

  toggle(on = !this.open): boolean {
    this.open = on;
    store.set("web", on);
    this.el.classList.toggle("full", on);
    if (!on) this.closeCard();
    this.layout();
    return on;
  }

  closeCard(): boolean {
    if (!this.openCard) return false;
    this.card.hidden = true;
    this.nodes.get(this.openCard)?.el.focus({ preventScroll: true });
    this.openCard = null;
    return true;
  }

  /** The characters changed (or the scene did): draw the nodes again. */
  render() {
    const chars = this.hooks.characters();
    const all = [
      ...chars.map((c) => ({ id: `who:${c.id}`, name: c.name, who: true, off: !c.onStage, colour: c.colour })),
      ...ABILITIES.map((a) => ({ id: a.id, name: a.name, who: false, off: false, colour: "" })),
    ];
    for (const n of this.nodes.values()) (n.el.remove(), n.line.remove(), n.flow.remove(), clearTimeout(n.timer));
    this.nodes.clear();
    for (const n of all) {
      const el = h(
        "button",
        { class: `web-node${n.who ? " who" : ""}${n.off ? " off" : ""}`, type: "button", "aria-label": n.who ? `${n.name}, character` : `${n.name}, ability`, onclick: () => this.show(n.id) },
        h("i"),
        h("span", null, n.name),
      );
      if (n.colour) el.style.setProperty("--node", n.colour);
      const line = document.createElementNS(NS, "path"),
        flow = document.createElementNS(NS, "path");
      line.setAttribute("class", "web-line");
      flow.setAttribute("class", "web-flow");
      flow.setAttribute("pathLength", "100");
      if (n.colour) flow.style.stroke = n.colour;
      this.svg.append(line, flow);
      this.el.append(el);
      this.nodes.set(n.id, { el, line, flow, timer: 0 });
    }
    this.layout();
  }

  layout() {
    const c = this.hooks.centre();
    const w = window.innerWidth - c.inset,
      height = window.innerHeight;
    this.svg.setAttribute("viewBox", `0 0 ${window.innerWidth} ${height}`);
    const spots = webLayout(this.nodes.size, w, height, c.x, c.r);
    let i = 0;
    for (const n of this.nodes.values()) {
      const p = spots[i++];
      n.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      n.el.classList.toggle("left", p.side < 0);
      // the thread leaves the ring's edge facing the node, and arrives level
      const dx = p.x - c.x,
        dy = p.y - c.y,
        d = Math.hypot(dx, dy) || 1;
      const sx = c.x + (dx / d) * c.r,
        sy = c.y + (dy / d) * c.r;
      const mid = (sx + p.x) / 2;
      const path = `M${sx.toFixed(1)} ${sy.toFixed(1)}C${mid.toFixed(1)} ${sy.toFixed(1)} ${mid.toFixed(1)} ${p.y.toFixed(1)} ${(p.x - p.side * 9).toFixed(1)} ${p.y.toFixed(1)}`;
      n.line.setAttribute("d", path);
      n.flow.setAttribute("d", path);
    }
    if (this.openCard) this.place(this.openCard);
  }

  /** Something is really being used: light its node and send light along its thread. */
  light(id: string, what = "", ms = 2600) {
    const n = this.nodes.get(id);
    if (!n) return;
    if (what) {
      const u = this.used.get(id);
      this.used.set(id, { at: Date.now(), what, count: (u?.count ?? 0) + 1 });
    }
    if (!n.timer) this.layout();
    for (const e of [n.el, n.line, n.flow]) e.classList.add("lit");
    clearTimeout(n.timer);
    n.timer = window.setTimeout(() => {
      n.timer = 0;
      for (const e of [n.el, n.line, n.flow]) e.classList.remove("lit");
    }, ms);
  }

  tool(name: string, result: string) {
    const id = abilityOf(name);
    if (id) this.light(id, `${name.replace(/^mcp__/, "").replace(/_+/g, " ")}: ${result.split("\n")[0].slice(0, 80)}`);
  }

  private show(id: string) {
    if (this.openCard === id) return void this.closeCard();
    this.openCard = id;
    const u = this.used.get(id);
    const last = u ? h("p", { class: "web-last" }, h("b", null, `${ago(u.at)}${u.count > 1 ? ` · ${u.count} times since you opened ADA` : ""}`), u.what) : h("p", { class: "web-last" }, "Not used yet since you opened ADA.");
    const chip = (t: string) =>
      h("button", { class: "chip", type: "button", onclick: () => { this.closeCard(); /\s$/.test(t) ? this.hooks.fill(t) : this.hooks.say(t); } }, t.trim() + (/\s$/.test(t) ? "…" : ""));
    const close = h("button", { class: "ib", type: "button", "aria-label": "Close", onclick: () => this.closeCard() }, icon("close"));
    if (id.startsWith("who:")) {
      const c = this.hooks.characters().find((x) => `who:${x.id}` === id);
      if (!c) return;
      this.card.replaceChildren(
        h("header", null, h("i", { style: { background: c.colour } }), h("h3", null, c.name), close),
        h("p", null, c.tagline),
        ...(c.expertise.length ? [h("ul", null, c.expertise.slice(0, 4).map((x) => h("li", null, x)))] : []),
        last,
        h("div", { class: "web-ask" }, c.onStage ? chip(`${c.name}, `) : h("button", { class: "chip", type: "button", onclick: () => { this.closeCard(); this.hooks.bring(c.id); } }, `Bring ${c.name} on stage`)),
      );
    } else {
      const a = ABILITIES.find((x) => x.id === id)!;
      this.card.replaceChildren(h("header", null, h("i"), h("h3", null, a.name), close), h("ul", null, a.does.map((x) => h("li", null, x))), last, h("div", { class: "web-ask" }, a.ask.map(chip)));
    }
    this.card.setAttribute("aria-label", this.card.querySelector("h3")?.textContent ?? "");
    this.card.hidden = false;
    this.place(id);
    close.focus({ preventScroll: true });
  }

  private place(id: string) {
    const n = this.nodes.get(id);
    if (!n) return;
    const r = n.el.getBoundingClientRect(),
      c = this.card.getBoundingClientRect();
    const right = window.innerWidth - this.hooks.centre().inset;
    const x = n.el.classList.contains("left") ? r.right + 14 : r.left - c.width - 14;
    this.card.style.left = `${Math.max(12, Math.min(right - c.width - 12, x))}px`;
    this.card.style.top = `${Math.max(76, Math.min(window.innerHeight - c.height - 110, r.top - 30))}px`;
  }
}
