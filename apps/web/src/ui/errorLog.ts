/**
 * Recent problems seen in this browser session (error toasts, crashed panels, uncaught errors,
 * console.error). The feedback form attaches them so a report says exactly what went wrong.
 */
export interface LoggedError { t: number; source: "toast" | "crash" | "uncaught" | "console"; message: string }

const MAX = 60;
const entries: LoggedError[] = [];

export function recordError(source: LoggedError["source"], message: unknown) {
  const text = (message instanceof Error ? `${message.message}${message.stack ? `\n${message.stack.split("\n").slice(1, 4).join("\n")}` : ""}` : String(message ?? "")).slice(0, 2000);
  if (!text.trim()) return;
  const last = entries[entries.length - 1];
  if (last && last.message === text && Date.now() - last.t < 2000) return; // same error twice in a row
  entries.push({ t: Date.now(), source, message: text });
  if (entries.length > MAX) entries.splice(0, entries.length - MAX);
}

export const recentErrors = (sinceMs = 30 * 60_000) => entries.filter((e) => Date.now() - e.t < sinceMs);

let installed = false;
/** Listen for uncaught errors and console.error once per page. */
export function installErrorLog() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e) => recordError("uncaught", e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => recordError("uncaught", (e as PromiseRejectionEvent).reason));
  const orig = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    try { recordError("console", args.map((a) => (a instanceof Error ? a.message : typeof a === "string" ? a : JSON.stringify(a))).join(" ")); } catch { /* ignore */ }
    orig(...args);
  };
}
