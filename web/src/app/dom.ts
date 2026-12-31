type Kid = Node | string | number | null | undefined | false | Kid[];

/** Tiny hyperscript: h("button", { class: "b", onclick }, "Save"). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Record<string, any> | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "html") el.innerHTML = String(v);
    else if (k in el && !["list", "form", "type"].includes(k)) (el as any)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  append(el, kids);
  return el;
}

function append(el: Element, kids: Kid[]) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T | null;

const P = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const ICONS: Record<string, string> = {
  mic: P('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  micOff: P('<path d="M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.7 5.2M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18"/>'),
  send: P('<path d="M5 12h13M13 6l6 6-6 6"/>'),
  studio: P('<circle cx="12" cy="7" r="3.2"/><path d="M5.5 20c.8-3.6 3.4-5.6 6.5-5.6s5.7 2 6.5 5.6"/><path d="M19 3.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>'),
  memory: P('<path d="M12 4c-3 0-5 1.6-5 3.6 0 .5.1.9.3 1.3A3.3 3.3 0 0 0 5 12c0 1.2.6 2.2 1.6 2.8-.1.3-.1.6-.1.9C6.5 18 8.7 20 12 20s5.5-2 5.5-4.3c0-.3 0-.6-.1-.9A3.2 3.2 0 0 0 19 12a3.3 3.3 0 0 0-2.3-3.1c.2-.4.3-.8.3-1.3C17 5.6 15 4 12 4z"/><path d="M12 4v16"/>'),
  commands: P('<path d="M4 17l5-5-5-5M11 19h9"/>'),
  settings: P('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  map: P('<circle cx="12" cy="12" r="3"/><circle cx="4.5" cy="6" r="1.8"/><circle cx="19.5" cy="7" r="1.8"/><circle cx="5" cy="18" r="1.8"/><circle cx="19" cy="17.5" r="1.8"/><path d="M9.6 10.2L6 7.1M14.6 10.5l3.3-2.6M9.7 14l-3.3 2.9M14.5 13.8l3 2.6"/>'),
  camera: P('<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  look: P('<path d="M3 18l6-10 3.5 5.5L15 10l6 8z"/><circle cx="17.5" cy="5.5" r="1.8"/>'),
  expand: P('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  pulse: P('<path d="M3 12h4l2.5-6 5 12 2.5-6H21"/>'),
  close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  face: P('<circle cx="12" cy="12" r="8.5"/><path d="M8.6 10v.2M15.4 10v.2M8.6 14.4c1.9 2 4.9 2 6.8 0"/>'),
  picture: P('<path d="M4 8h3.5L9 5.5h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.4"/>'),
  dress: P('<path d="M9 4l-5.500 3 1.600 4L8 10v10h8V10l2.900 1 1.600-4L15 4a3 3 0 0 1-6 0z"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  trash: P('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  up: P('<path d="M6 15l6-6 6 6"/>'),
  down: P('<path d="M6 9l6 6 6-6"/>'),
  play: P('<path d="M7 5l12 7-12 7z"/>'),
  console: P('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>'),
  mind: P('<circle cx="5" cy="7" r="1.9"/><circle cx="5" cy="17" r="1.9"/><circle cx="12" cy="4.5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19.5" r="1.9"/><circle cx="19" cy="9" r="1.9"/><circle cx="19" cy="15.5" r="1.9"/><path d="M6.7 6.2l3.6-1.1M6.4 8.3l4 2.7M6.4 15.7l4-2.7M6.7 17.8l3.6 1.1M13.7 5.6l3.8 2.3M13.8 11.4l3.4-1.7M13.8 12.8l3.5 1.8M13.6 18.5l3.8-2"/>'),
  good: P('<path d="M7 11v9H4v-9zM7 11l4-7.5c1.6 0 2.6 1.2 2.3 2.8L12.7 9H18a2 2 0 0 1 2 2.4l-1.3 6.9A2 2 0 0 1 16.7 20H7"/>'),
  bad: P('<path d="M17 13V4h3v9zM17 13l-4 7.5c-1.6 0-2.6-1.2-2.3-2.8L11.3 15H6a2 2 0 0 1-2-2.4l1.3-6.9A2 2 0 0 1 7.3 4H17"/>'),
  day: P('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>'),
  you: P('<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>'),
  world: P('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5s1.3-6.1 3.9-8.5z"/>'),
  inbox: P('<path d="M4 13l2.5-8h11L20 13v6H4z"/><path d="M4 13h4.5l1 2h5l1-2H20"/>'),
  pin: P('<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>'),
  stop: P('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  volume: P('<path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  mute: P('<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>'),
};

export function icon(name: string): HTMLSpanElement {
  const s = h("span", { "aria-hidden": "true", style: { display: "contents" } });
  s.innerHTML = ICONS[name] ?? "";
  return s;
}

let toastTimer = 0;
export function toast(text: string, kind = "") {
  let el = $(".toast");
  if (!el) {
    el = h("div", { class: "toast", role: "status" });
    document.body.append(el);
  }
  el.className = `toast ${kind}`;
  el.textContent = text;
  requestAnimationFrame(() => el!.classList.add("show"));
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove("show"), 3600);
}

/** The desktop app keeps the window's settings in a file: its address changes, and browser storage with it. */
const desk = (): { get(k: string): string | null; set(k: string, v: string): void } | undefined => (window as any).adaDesktop?.prefs;

export const store = {
  get<T>(k: string, d: T): T {
    try {
      const v = desk()?.get(k) ?? localStorage.getItem(`ada:${k}`);
      return v === null || v === undefined ? d : (JSON.parse(v) as T);
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    const s = JSON.stringify(v);
    try {
      desk()?.set(k, s);
    } catch {
      /* an older desktop app: browser storage below */
    }
    try {
      localStorage.setItem(`ada:${k}`, s);
    } catch {
      /* private mode */
    }
  },
};

export function debounce<T extends (...a: any[]) => void>(fn: T, ms: number): T {
  let t = 0;
  return ((...a: any[]) => {
    clearTimeout(t);
    t = window.setTimeout(() => fn(...a), ms);
  }) as T;
}
