// Starting with the computer.
// The regular installers use the system's own list (Windows' Run list, macOS login items).
// The Microsoft Store edition can't: Windows starts it through the package's startup task
// (declared in build/appxmanifest.xml, on by default, with --hidden so ADA waits in the tray).
//
// Windows keeps each packaged app's startup task state in the registry, under the package family
// name, and Settings › Apps › Startup reads and writes the same value. ADA's Store package writes
// to the real registry (see the manifest), so it reads and sets that value with Windows' own reg.exe.
// (The WinRT StartupTask API can't be used from a helper process: it answers "Element not found".)
const { execFile } = require("node:child_process");
// loaded when needed, so the pure parts can be tested without Electron
const electronApp = () => require("electron").app;

const STORE = process.platform === "win32" && !!process.windowsStore;
const TASK = "AdaStartup";
const STATES = ["Disabled", "DisabledByUser", "Enabled", "DisabledByPolicy", "EnabledByPolicy"];

/**
 * The package family name, from where Windows installed the app:
 * ...\WindowsApps\<Name>_<Version>_<Arch>_<Resource>_<PublisherId>\app\ADA.exe gives <Name>_<PublisherId>.
 */
function familyName(exe = process.execPath) {
  const m = /WindowsApps[\\/]([^_\\/]+)_[^_\\/]+_[^_\\/]*_[^_\\/]*_([^\\/]+)[\\/]/i.exec(exe);
  return m ? `${m[1]}_${m[2]}` : "";
}

const key = (pfn) => `HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\SystemAppData\\${pfn}\\${TASK}`;

function reg(args) {
  return new Promise((resolve) => {
    execFile("reg.exe", args, { windowsHide: true, timeout: 10_000 }, (err, out) => resolve({ ok: !err, out: String(out || ""), err }));
  });
}

/** The task's state: one of STATES, "Enabled" when Windows hasn't recorded one yet (the manifest turns it on). */
async function readState() {
  const pfn = familyName();
  if (!pfn) return "Unknown (not running from an installed package)";
  const r = await reg(["query", key(pfn), "/v", "State"]);
  if (!r.ok) return "Enabled";
  const m = /State\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(r.out);
  return m ? STATES[parseInt(m[1], 16)] ?? `Unknown (${m[1]})` : "Enabled";
}

async function writeState(on) {
  const pfn = familyName();
  if (!pfn) return false;
  const r = await reg(["add", key(pfn), "/v", "State", "/t", "REG_DWORD", "/d", on ? "2" : "0", "/f"]);
  return r.ok;
}

// the last known state of the Store startup task
let storeState = "Enabled";

/** Whether ADA starts with the computer (the Store answer is the last one read; see refresh()). */
function isOn() {
  if (STORE) return /^Enabled/.test(storeState);
  try {
    return electronApp().getLoginItemSettings().openAtLogin;
  } catch {
    return false;
  }
}

/** Read the Store startup task again. Resolves to its state ("" outside the Store edition). */
async function refresh() {
  if (!STORE) return "";
  storeState = await readState();
  return storeState;
}

/**
 * Turn starting with the computer on or off. Resolves to true when it is now as asked.
 * When a policy decides (DisabledByPolicy/EnabledByPolicy), it can't be changed here; the caller
 * then opens Settings › Apps › Startup.
 */
async function set(on) {
  if (!STORE) {
    electronApp().setLoginItemSettings({ openAtLogin: on, openAsHidden: true, args: ["--hidden"] });
    return true;
  }
  if (!/ByPolicy$/.test(await readState())) await writeState(on);
  storeState = await readState();
  return /^Enabled/.test(storeState) === on;
}

module.exports = { STORE, isOn, refresh, set, familyName, key, SETTINGS_PAGE: "ms-settings:startupapps" };
