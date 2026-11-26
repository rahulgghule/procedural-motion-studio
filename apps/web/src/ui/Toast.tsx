import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";

type Kind = "info" | "success" | "error";
interface ToastItem { id: number; text: string; kind: Kind }
interface ToastApi { show: (text: string, kind?: Kind) => void }

const Ctx = createContext<ToastApi>({ show: () => {} });
export const useToast = () => useContext(Ctx);

let next = 1;

/** Small notifications bottom-right. Errors stay until closed; others hide after 3.5 s. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const close = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const show = useCallback((text: string, kind: Kind = "info") => {
    const id = next++;
    setItems((l) => [...l.slice(-3), { id, text, kind }]);
    if (kind !== "error") window.setTimeout(() => close(id), 3500);
  }, [close]);
  const api = useMemo(() => ({ show }), [show]);
  const Icon = { info: Info, success: CheckCircle2, error: TriangleAlert };
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => {
          const I = Icon[t.kind];
          return (
            <div key={t.id} className={`toast ${t.kind}`}>
              <I size={15} strokeWidth={1.75} />
              <span className="selectable">{t.text}</span>
              <button className="icon-btn" aria-label="Close" onClick={() => close(t.id)}><X size={13} /></button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
