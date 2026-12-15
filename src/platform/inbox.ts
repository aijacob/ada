import { join } from "node:path";
import { JsonFile } from "../util/json-store.js";
import { newId, truncate } from "../util/misc.js";

export interface InboxItem {
  id: string;
  ts: number;
  /** where it came from: ada, loop, task, approval, mail, calendar, delegate */
  source: string;
  title: string;
  body: string;
  characterId?: string;
  status: "new" | "done";
}

/** Things that need the user's attention, collected in one place. */
export class Inbox {
  private file: JsonFile<{ items: InboxItem[] }>;

  constructor(dataDir: string, private onChange: (count: number) => void = () => {}) {
    this.file = new JsonFile(join(dataDir, "inbox.json"), { items: [] });
  }

  get items() {
    return this.file.value.items;
  }

  unread() {
    return this.items.filter((i) => i.status === "new").length;
  }

  add(x: { source: string; title: string; body?: string; characterId?: string }): InboxItem {
    const item: InboxItem = { id: newId("i_"), ts: Date.now(), source: x.source.slice(0, 30), title: truncate(x.title, 160), body: truncate(x.body ?? "", 4000), characterId: x.characterId, status: "new" };
    this.items.unshift(item);
    if (this.items.length > 500) this.items.length = 500;
    this.file.touch();
    this.onChange(this.unread());
    return item;
  }

  update(id: string, patch: Partial<Pick<InboxItem, "status">>): InboxItem | null {
    const it = this.items.find((i) => i.id === id);
    if (!it) return null;
    if (patch.status === "new" || patch.status === "done") it.status = patch.status;
    this.file.touch();
    this.onChange(this.unread());
    return it;
  }

  remove(id: string): boolean {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return false;
    this.items.splice(i, 1);
    this.file.touch();
    this.onChange(this.unread());
    return true;
  }

  clearDone(): number {
    const before = this.items.length;
    this.file.value.items = this.items.filter((i) => i.status !== "done");
    this.file.touch();
    this.onChange(this.unread());
    return before - this.items.length;
  }

  flush() {
    this.file.flush();
  }
}
