import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { shotDir } from "./desktop.js";

export interface ToolImage {
  name: string;
  mime: string;
  data: string; // base64
}

const MARK = /\s*\[\[image:([\w.-]+)\]\]/g;

/** Pull the screenshots a tool attached out of its result text. */
export function takeImages(result: string): { text: string; images: ToolImage[] } {
  const images: ToolImage[] = [];
  const text = result.replace(MARK, (_m, name: string) => {
    const file = join(shotDir(), name);
    if (/^shot-[\w]+\.(jpg|png)$/.test(name) && existsSync(file)) images.push({ name, mime: name.endsWith(".png") ? "image/png" : "image/jpeg", data: readFileSync(file).toString("base64") });
    return "";
  });
  return { text: text.trim(), images };
}

export const stripImages = (result: string) => result.replace(MARK, "").trim();
