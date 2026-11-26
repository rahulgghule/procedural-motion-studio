import { useCallback, useEffect, useState } from "react";

export type Theme = "dark" | "light";
const KEY = "pms.theme";

function read(): Theme {
  try { return localStorage.getItem(KEY) === "light" ? "light" : "dark"; } catch { return "dark"; }
}

/** Dark/light theme switch, remembered per browser. Sets <html data-theme>. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(read);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(KEY, theme); } catch { /* ignore */ }
  }, [theme]);
  return [theme, useCallback((t: Theme) => setTheme(t), [])];
}
