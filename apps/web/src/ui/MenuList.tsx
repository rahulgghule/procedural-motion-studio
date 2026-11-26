import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";

export type MenuEntry =
  | { label: string; icon?: LucideIcon; shortcut?: string; onClick: () => void; disabled?: boolean; danger?: boolean; checked?: boolean; hint?: string }
  | { section: string }
  | "sep";

/** Shared item list for dropdown menus, the menu bar and right-click menus. */
export function MenuList({ items, close }: { items: MenuEntry[]; close: () => void }) {
  return (
    <>
      {items.map((it, i) => {
        if (it === "sep") return <div key={i} className="menu-sep" />;
        if ("section" in it) return <div key={i} className="menu-label">{it.section}</div>;
        const I = it.icon;
        return (
          <button key={i} className={`menu-item ${it.danger ? "danger" : ""}`} disabled={it.disabled} role="menuitem"
            onClick={() => { close(); it.onClick(); }}>
            <span className="menu-icon">{it.checked ? <Check size={14} /> : I ? <I size={14} strokeWidth={1.75} /> : null}</span>
            <span className="menu-text">{it.label}{it.hint && <small>{it.hint}</small>}</span>
            {it.shortcut && <kbd className="menu-kbd">{it.shortcut}</kbd>}
          </button>
        );
      })}
    </>
  );
}
