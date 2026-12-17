import { shotBytes } from "./desktop.js";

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
    const shot = shotBytes(name);
    if (shot) images.push({ name, mime: shot.mime, data: shot.buf.toString("base64") });
    return "";
  });
  return { text: text.trim(), images };
}

export const stripImages = (result: string) => result.replace(MARK, "").trim();
