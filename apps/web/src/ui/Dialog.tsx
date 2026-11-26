import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

interface PromptOpts { title: string; label?: string; initial?: string; placeholder?: string; confirmText?: string }
interface ConfirmOpts { title: string; message: string; confirmText?: string; danger?: boolean }
interface InfoOpts { title: string; body: ReactNode }

interface DialogApi {
  prompt: (o: PromptOpts) => Promise<string | null>;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  info: (o: InfoOpts) => void;
}

const Ctx = createContext<DialogApi | null>(null);
export function useDialog(): DialogApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDialog outside DialogProvider");
  return v;
}

type Open =
  | { kind: "prompt"; o: PromptOpts; resolve: (v: string | null) => void }
  | { kind: "confirm"; o: ConfirmOpts; resolve: (v: boolean) => void }
  | { kind: "info"; o: InfoOpts };

/** Modal dialogs (prompt, confirm, info) with Esc/Enter handling. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null);
  const prompt = useCallback((o: PromptOpts) => new Promise<string | null>((resolve) => setOpen({ kind: "prompt", o, resolve })), []);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setOpen({ kind: "confirm", o, resolve })), []);
  const info = useCallback((o: InfoOpts) => setOpen({ kind: "info", o }), []);
  const api = useMemo(() => ({ prompt, confirm, info }), [prompt, confirm, info]);
  return (
    <Ctx.Provider value={api}>
      {children}
      {open && <DialogView open={open} onClose={() => setOpen(null)} />}
    </Ctx.Provider>
  );
}

function DialogView({ open, onClose }: { open: Open; onClose: () => void }) {
  const [value, setValue] = useState(open.kind === "prompt" ? open.o.initial ?? "" : "");
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const cancel = () => {
    if (open.kind === "prompt") open.resolve(null);
    if (open.kind === "confirm") open.resolve(false);
    onClose();
  };
  const ok = () => {
    if (open.kind === "prompt") {
      if (!value.trim()) { setError("Enter a name first"); return; }
      open.resolve(value.trim());
    }
    if (open.kind === "confirm") open.resolve(true);
    onClose();
  };
  useEffect(() => {
    inputRef.current?.select();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); cancel(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && cancel()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={open.o.title}>
        <div className="dialog-head">
          <span>{open.o.title}</span>
          <button className="icon-btn" aria-label="Close" onClick={cancel}><X size={14} /></button>
        </div>
        <form className="dialog-body" onSubmit={(e) => { e.preventDefault(); ok(); }}>
          {open.kind === "prompt" && (
            <>
              {open.o.label && <label className="dialog-label">{open.o.label}</label>}
              <input ref={inputRef} className="input" value={value} maxLength={80} placeholder={open.o.placeholder}
                onChange={(e) => { setValue(e.target.value); setError(""); }} autoFocus />
              {error && <div className="menu-error">{error}</div>}
            </>
          )}
          {open.kind === "confirm" && <p className="dialog-text">{open.o.message}</p>}
          {open.kind === "info" && <div className="dialog-text">{open.o.body}</div>}
          <div className="dialog-actions">
            {open.kind !== "info" && <button type="button" className="btn" onClick={cancel}>Cancel</button>}
            <button type="submit" className={`btn ${open.kind === "confirm" && open.o.danger ? "danger-fill" : "primary"}`} autoFocus={open.kind !== "prompt"}>
              {open.kind === "info" ? "Close" : open.kind === "prompt" ? open.o.confirmText ?? "OK" : open.o.confirmText ?? "Confirm"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
