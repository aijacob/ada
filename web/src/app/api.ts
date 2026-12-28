async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as any).error || `HTTP ${res.status}`);
  return j as T;
}

export const api = {
  get: <T = any>(p: string) => call<T>("GET", p),
  post: <T = any>(p: string, b: unknown = {}) => call<T>("POST", p, b),
  put: <T = any>(p: string, b: unknown) => call<T>("PUT", p, b),
  patch: <T = any>(p: string, b: unknown) => call<T>("PATCH", p, b),
  del: <T = any>(p: string) => call<T>("DELETE", p),
};

type Handler = (e: any) => void;

/** The live link to the cortex: reconnects by itself and replays the scene join. */
export class Link {
  private ws?: WebSocket;
  private handlers = new Map<string, Set<Handler>>();
  private queue: string[] = [];
  private retry = 500;
  sceneId = "solo";
  connected = false;

  connect() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.connected = true;
      this.retry = 500;
      ws.send(JSON.stringify({ type: "join", sceneId: this.sceneId }));
      for (const m of this.queue.splice(0)) ws.send(m);
      this.emit({ type: "link", up: true });
    };
    ws.onmessage = (ev) => {
      try {
        this.emit(JSON.parse(ev.data));
      } catch {
        /* ignore */
      }
    };
    ws.onclose = () => {
      this.connected = false;
      this.emit({ type: "link", up: false });
      setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(8000, this.retry * 1.7);
    };
  }

  send(m: Record<string, unknown>) {
    const s = JSON.stringify({ sceneId: this.sceneId, ...m });
    if (this.ws?.readyState === 1) this.ws.send(s);
    else this.queue.push(s);
  }

  /** Sound for her ears. Dropped, not queued, while the link is down: old sound is no use later. */
  sound(pcm: ArrayBuffer): boolean {
    if (this.ws?.readyState !== 1 || this.ws.bufferedAmount > 400_000) return false;
    this.ws.send(pcm);
    return true;
  }

  on(type: string, fn: Handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(fn);
    return () => this.handlers.get(type)!.delete(fn);
  }

  private emit(e: any) {
    for (const fn of this.handlers.get(e.type) ?? []) fn(e);
    for (const fn of this.handlers.get("*") ?? []) fn(e);
  }
}
