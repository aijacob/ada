/**
 * Places on the computer by the name people say: "open my PC", "open downloads",
 * "open settings", "open the recycle bin". Each resolves to something the system opens.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface Place {
  label: string;
  /** a folder path, a shell: location, a settings link, or an app to start */
  target: string;
  kind: "folder" | "shell" | "link" | "app";
}

const home = homedir();
const folder = (label: string, ...names: string[]): Place | null => {
  for (const n of names) {
    const p = join(home, n);
    if (existsSync(p)) return { label, target: p, kind: "folder" };
  }
  return { label, target: join(home, names[0]), kind: "folder" };
};

/** The place for a spoken name on this computer, or null. */
export function placeFor(spoken: string, platform = process.platform): Place | null {
  const s = spoken
    .toLowerCase()
    .replace(/^(the|my|this|our)\s+/, "")
    .replace(/\s+(folder|window|app|please)$/, "")
    .trim();
  const win = platform === "win32";
  const mac = platform === "darwin";
  if (/^(pc|computer|laptop|this pc|my pc|my computer|this computer|drives?)$/.test(s))
    return win ? { label: "This PC", target: "shell:MyComputerFolder", kind: "shell" } : mac ? { label: "your Mac", target: "/", kind: "folder" } : { label: "your computer", target: "/", kind: "folder" };
  if (/^(file explorer|explorer|files|file manager|finder)$/.test(s))
    return win ? { label: "File Explorer", target: "explorer.exe", kind: "app" } : mac ? { label: "Finder", target: "Finder", kind: "app" } : { label: "Files", target: home, kind: "folder" };
  if (/^(downloads?|download folder)$/.test(s)) return folder("Downloads", "Downloads");
  if (/^(documents?|docs)$/.test(s)) return folder("Documents", "Documents", join("OneDrive", "Documents"));
  if (/^desktop$/.test(s)) return folder("Desktop", "Desktop", join("OneDrive", "Desktop"));
  if (/^(pictures|photos|images)$/.test(s)) return folder("Pictures", "Pictures", join("OneDrive", "Pictures"));
  if (/^(music|songs)$/.test(s)) return folder("Music", "Music");
  if (/^(videos|movies)$/.test(s)) return folder("Videos", mac ? "Movies" : "Videos");
  if (/^(home|home folder|user folder)$/.test(s)) return { label: "your home folder", target: home, kind: "folder" };
  if (/^(recycle bin|trash|bin)$/.test(s))
    return win ? { label: "Recycle Bin", target: "shell:RecycleBinFolder", kind: "shell" } : mac ? { label: "Trash", target: join(home, ".Trash"), kind: "folder" } : { label: "Trash", target: join(home, ".local", "share", "Trash", "files"), kind: "folder" };
  if (/^(settings|system settings|pc settings|windows settings|preferences|system preferences)$/.test(s))
    return win ? { label: "Windows Settings", target: "ms-settings:", kind: "link" } : mac ? { label: "System Settings", target: "System Settings", kind: "app" } : null;
  if (/^(wi-?fi|wifi settings|network|internet settings)$/.test(s)) return win ? { label: "Wi-Fi settings", target: "ms-settings:network-wifi", kind: "link" } : mac ? { label: "Wi-Fi settings", target: "x-apple.systempreferences:com.apple.Network-Settings.extension", kind: "link" } : null;
  if (/^(bluetooth|bluetooth settings)$/.test(s)) return win ? { label: "Bluetooth settings", target: "ms-settings:bluetooth", kind: "link" } : mac ? { label: "Bluetooth settings", target: "x-apple.systempreferences:com.apple.BluetoothSettings", kind: "link" } : null;
  if (/^(display|display settings|screen settings)$/.test(s)) return win ? { label: "Display settings", target: "ms-settings:display", kind: "link" } : mac ? { label: "Display settings", target: "x-apple.systempreferences:com.apple.Displays-Settings.extension", kind: "link" } : null;
  if (/^(sound|sound settings|audio settings)$/.test(s)) return win ? { label: "Sound settings", target: "ms-settings:sound", kind: "link" } : mac ? { label: "Sound settings", target: "x-apple.systempreferences:com.apple.Sound-Settings.extension", kind: "link" } : null;
  if (/^(apps|installed apps|programs|apps and features)$/.test(s)) return win ? { label: "Installed apps", target: "ms-settings:appsfeatures", kind: "link" } : mac ? { label: "Applications", target: "/Applications", kind: "folder" } : null;
  if (/^(control panel)$/.test(s) && win) return { label: "Control Panel", target: "control.exe", kind: "app" };
  if (/^(task manager|activity monitor)$/.test(s)) return win ? { label: "Task Manager", target: "taskmgr.exe", kind: "app" } : mac ? { label: "Activity Monitor", target: "Activity Monitor", kind: "app" } : null;
  if (/^(start menu|start)$/.test(s) && win) return null;
  const drive = /^(?:drive|disk|local disk)\s+([a-z])$|^([a-z])\s+drive$/.exec(s);
  if (drive && win) return { label: `drive ${(drive[1] ?? drive[2]).toUpperCase()}`, target: `${(drive[1] ?? drive[2]).toUpperCase()}:\\`, kind: "folder" };
  return null;
}
