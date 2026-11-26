import { useCallback, useEffect, useState } from "react";

/**
 * Small per-user UI preferences kept in this browser (survive restarts).
 * Every read/write is guarded: storage can be blocked, and the app must still work.
 */
const EVT = "extral-pref";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}

export function usePref<T extends object>(key: string, fallback: T): [T, (patch: Partial<T>) => void] {
  const [value, setValue] = useState<T>(() => read(key, fallback));
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === key) setValue(read(key, fallback)); };
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const update = useCallback((patch: Partial<T>) => {
    setValue((cur) => {
      const next = { ...cur, ...patch };
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage blocked: keep it for this session only */ }
      queueMicrotask(() => window.dispatchEvent(new CustomEvent(EVT, { detail: key })));
      return next;
    });
  }, [key]);
  return [value, update];
}

/** Background shown behind previews: the scene's own background, or a flat colour. */
export interface BgPref { mode: "scene" | "flat"; color: string }
export const PREVIEW_BG_KEY = "extral.previewBg";
export const VIEWPORT_BG_KEY = "extral.viewportBg";
export const PREVIEW_BG_DEFAULT: BgPref = { mode: "flat", color: "#0b0c10" };
export const VIEWPORT_BG_DEFAULT: BgPref = { mode: "scene", color: "#202228" };
