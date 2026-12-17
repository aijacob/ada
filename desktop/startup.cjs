// Starting with the computer.
// The regular installers use the system's own list (Windows' Run list, macOS login items).
// The Microsoft Store edition can't: Windows starts it through the package's startup task
// (declared in build/appxmanifest.xml, on by default, with --hidden so ADA waits in the tray).
const { app } = require("electron");
const { execFile } = require("node:child_process");

const STORE = process.platform === "win32" && !!process.windowsStore;
const TASK = "AdaStartup";

// Windows PowerShell can call the startup task API (WinRT) for the package it was started from
// (asked for the whole package: a helper process has the package's identity but isn't ADA's own app,
// so asking for "this app's" task by name finds nothing)
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
  function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $null = $t.Wait(-1); $t.Result }
  $null = [Windows.ApplicationModel.StartupTask,Windows.ApplicationModel,ContentType=WindowsRuntime]
  $all = Await ([Windows.ApplicationModel.StartupTask]::GetForCurrentPackageAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.ApplicationModel.StartupTask]])
  $task = $all | Where-Object { $_.TaskId -eq '${TASK}' } | Select-Object -First 1
  if (-not $task) { 'Unknown (the package has no ${TASK} startup task)'; return }
  if ($env:ADA_WANT -eq 'on') { (Await ($task.RequestEnableAsync()) ([Windows.ApplicationModel.StartupTaskState])).ToString(); return }
  if ($env:ADA_WANT -eq 'off') { $task.Disable() }
  $task.State.ToString()
} catch {
  'Unknown (' + $_.Exception.Message.Trim() + ')'
}
`;

function storeTask(want) {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      // encoded: a multi-line script survives the command line exactly
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")],
      { windowsHide: true, timeout: 20_000, env: { ...process.env, ADA_WANT: want || "" } },
      (err, out, errOut) => {
        const last = (t) => String(t || "").trim().split(/\r?\n/).filter(Boolean).pop() || "";
        resolve(err ? `Unknown (${last(errOut) || last(err.message)})` : last(out) || "Unknown");
      },
    );
  });
}

// the last known state of the Store startup task: Enabled, Disabled, DisabledByUser, DisabledByPolicy, EnabledByPolicy
let storeState = "Enabled";

/** Whether ADA starts with the computer (the Store answer is the last one read; see refresh()). */
function isOn() {
  if (STORE) return /^Enabled/.test(storeState);
  try {
    return app.getLoginItemSettings().openAtLogin;
  } catch {
    return false;
  }
}

/** Read the Store startup task again. Resolves to its state ("" outside the Store edition). */
async function refresh() {
  if (!STORE) return "";
  storeState = await storeTask("");
  return storeState;
}

/**
 * Turn starting with the computer on or off. Resolves to true when it is now as asked.
 * In the Store edition, Windows may only let the person turn it back on from Settings › Apps › Startup;
 * then this resolves false and the caller opens that page.
 */
async function set(on) {
  if (!STORE) {
    app.setLoginItemSettings({ openAtLogin: on, openAsHidden: true, args: ["--hidden"] });
    return true;
  }
  storeState = await storeTask(on ? "on" : "off");
  if (!on) storeState = await storeTask("");
  return /^Enabled/.test(storeState) === on;
}

module.exports = { STORE, isOn, refresh, set, SETTINGS_PAGE: "ms-settings:startupapps" };
