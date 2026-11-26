import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Dropdown popover anchored to a button. Closes on outside click or Escape.
 * `children` receives a close() function for items that should close the menu.
 */
export function Popover(props: {
  button: ReactNode;
  buttonClassName?: string;
  title?: string;
  align?: "start" | "end";
  width?: number;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="popover-anchor" ref={ref}>
      <button
        className={`${props.buttonClassName ?? "btn ghost"} ${open ? "pressed" : ""}`}
        title={props.title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {props.button}
      </button>
      {open && (
        <div className={`popover ${props.align === "start" ? "start" : "end"}`} role="menu" style={{ width: props.width ?? 260 }}>
          {props.children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
