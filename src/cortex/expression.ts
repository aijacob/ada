/**
 * Characters move their light figures by writing inline tags such as
 * [[look:left]], [[mood:joy]] or [[gesture:nod]]. This parser strips them out
 * of a token stream (tags can be split across chunks) and reports them as
 * expressions, so speech never contains brackets.
 */
import { inline, isSound } from "../voice/sounds.js";

export const EXPRESSION_KINDS = ["look", "mood", "gesture"] as const;
export type ExpressionKind = (typeof EXPRESSION_KINDS)[number];

export const LOOK_VALUES = ["left", "right", "up", "down", "user", "center"];
export const GESTURE_VALUES = ["nod", "shake", "bow", "glow", "pulse", "lean-left", "lean-right", "hair", "spin", "profile", "back", "wave", "dance", "hop", "cheer", "shrug", "think", "laugh", "hug", "kiss", "idea", "hips", "stretch", "left", "right"];

const TAG = /\[\[\s*(look|mood|gesture|sound)\s*:\s*([a-z0-9-]{1,40})\s*\]\]/gi;

export class ExpressionParser {
  private buf = "";

  constructor(
    private onText: (t: string) => void,
    private onExpression: (kind: ExpressionKind, value: string) => void,
  ) {}

  push(chunk: string) {
    this.buf += chunk;
    this.drain(false);
  }

  end() {
    this.drain(true);
  }

  private drain(final: boolean) {
    for (;;) {
      const open = this.buf.indexOf("[[");
      if (open < 0) {
        // Hold back a trailing "[" in case it starts a tag.
        const keep = !final && this.buf.endsWith("[") ? 1 : 0;
        this.emit(this.buf.slice(0, this.buf.length - keep));
        this.buf = this.buf.slice(this.buf.length - keep);
        return;
      }
      if (open > 0) {
        this.emit(this.buf.slice(0, open));
        this.buf = this.buf.slice(open);
      }
      const close = this.buf.indexOf("]]");
      if (close < 0) {
        if (!final && this.buf.length < 64) return; // wait for the rest of the tag
        this.emit(this.buf.slice(0, 2));
        this.buf = this.buf.slice(2);
        continue;
      }
      const tag = this.buf.slice(0, close + 2);
      this.buf = this.buf.slice(close + 2);
      TAG.lastIndex = 0;
      const m = TAG.exec(tag);
      const kind = m?.[1].toLowerCase(), value = m?.[2].toLowerCase() ?? "";
      // a sound stays in the words, where it belongs: her voice performs it there, and the screen leaves it out
      if (kind === "sound") isSound(value) && this.emit(inline(value));
      else if (kind) {
        this.onExpression(kind as ExpressionKind, value);
        if (kind === "gesture" && value === "laugh") this.emit(inline("laugh"));
      }
      // Unknown [[...]] tags are dropped silently.
    }
  }

  private emit(s: string) {
    if (s) this.onText(s);
  }
}

/** Remove all tags from finished text (for transcripts and memory). */
export function stripExpressions(text: string): string {
  return text
    .replace(/\[\[[^\]]{0,60}\]\]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim();
}
