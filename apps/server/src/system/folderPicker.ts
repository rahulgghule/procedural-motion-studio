import { spawn } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";

/**
 * Opens the native Windows folder picker on this PC (the server runs locally)
 * and returns the chosen absolute path, or null if cancelled.
 */
export function pickFolder(initial?: string): Promise<string | null> {
  const init = initial && isAbsolute(initial) && existsSync(initial) ? initial.replace(/'/g, "''") : "";
  const script = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "$f = New-Object System.Windows.Forms.FolderBrowserDialog",
    "$f.Description = 'Choose where Extral Studio saves exported videos'",
    "$f.ShowNewFolderButton = $true",
    init ? `$f.SelectedPath = '${init}'` : "",
    "$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }",
    "if ($f.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($f.SelectedPath) }",
  ].filter(Boolean).join("; ");
  return new Promise((resolve, reject) => {
    const p = spawn("powershell.exe", ["-NoProfile", "-STA", "-Command", script], { windowsHide: true });
    let out = "";
    p.stdout.on("data", (d) => (out += String(d)));
    p.on("error", reject);
    p.on("close", () => resolve(out.trim() || null));
  });
}

/** Validates an export folder: absolute, creatable, a directory. */
export function ensureExportDir(dir: string): string {
  if (!isAbsolute(dir)) throw new Error("Export location must be a full folder path");
  mkdirSync(dir, { recursive: true });
  if (!statSync(dir).isDirectory()) throw new Error("Export location is not a folder");
  return dir;
}
