import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MenuList, type MenuEntry } from "./MenuList";

type OpenFn = (e: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void }, items: MenuEntry[]) => void;
const Ctx = createContext<OpenFn>(() => {});
/** Returns open(event, items) for right-click menus. */
export const useContextMenu = () => useContext(Ctx);

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[] } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const open = useCallback<OpenFn>((e, items) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, items });
  }, []);
  const close = useCallback(() => setMenu(null), []);

  useEffect(() => {
    if (!menu) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", close);
    };
  }, [menu, close]);

  // Keep the menu inside the window.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !menu) return;
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.min(menu.x, window.innerWidth - r.width - 6)}px`;
    el.style.top = `${Math.min(menu.y, window.innerHeight - r.height - 6)}px`;
  }, [menu]);

  return (
    <Ctx.Provider value={open}>
      {children}
      {menu && (
        <div ref={ref} className="popover context-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
          <MenuList items={menu.items} close={close} />
        </div>
      )}
    </Ctx.Provider>
  );
}
