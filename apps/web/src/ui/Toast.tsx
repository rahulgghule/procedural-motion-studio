import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, CheckCircle2, Copy, Info, TriangleAlert, X } from "lucide-react";
import { recordError } from "./errorLog";

type Kind = "info" | "success" | "error";
interface ToastItem { id: number; text: string; kind: Kind }
interface ToastApi { show: (text: string, kind?: Kind) => void }

const Ctx = createContext<ToastApi>({ show: () => {} });
export const useToast = () => useContext(Ctx);

let next = 1;
/** How long a notification stays (ms). Hovering pauses the timer. */
const LIFETIME: Record<Kind, number> = { info: 4000, success: 4000, error: 6000 };

/**
 * Notifications bottom-right. The box grows with the text (long errors wrap and scroll), every
 * notification has Copy and Close, and it disappears after a few seconds unless the mouse is over it.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const close = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const show = useCallback((text: string, kind: Kind = "info") => {
    const id = next++;
    if (kind === "error") recordError("toast", text);
    setItems((l) => [...l.slice(-3), { id, text, kind }]);
  }, []);
  const api = useMemo(() => ({ show }), [show]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <Toast key={t.id} item={t} onClose={() => close(t.id)} />)}
      </div>
    </Ctx.Provider>
  );
}

function Toast({ item, onClose }: { item: ToastItem; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [hover, setHover] = useState(false);
  const left = useRef(LIFETIME[item.kind]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (hover) return;
    const started = Date.now();
    const t = window.setTimeout(() => closeRef.current(), left.current);
    return () => { window.clearTimeout(t); left.current = Math.max(800, left.current - (Date.now() - started)); };
  }, [hover]);
  const I = { info: Info, success: CheckCircle2, error: TriangleAlert }[item.kind];
  const copy = () => {
    void navigator.clipboard?.writeText(item.text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1200); }).catch(() => undefined);
  };
  return (
    <div className={`toast ${item.kind}`} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <I size={15} strokeWidth={1.75} />
      <span className="toast-text selectable">{item.text}</span>
      <div className="toast-actions">
        <button className="icon-btn" title={copied ? "Copied" : "Copy the message"} aria-label="Copy" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />}</button>
        <button className="icon-btn" title="Close" aria-label="Close" onClick={onClose}><X size={13} /></button>
      </div>
      {!hover && <i className="toast-timer" style={{ animationDuration: `${left.current}ms` }} />}
    </div>
  );
}
