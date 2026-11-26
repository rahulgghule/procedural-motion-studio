import { X } from "lucide-react";
import { SHORTCUT_SECTIONS } from "../editor/shortcuts";

const Keys = ({ k }: { k: string }) => (
  <>
    {k.split("  or  ").map((part, i) => (
      <span key={part}>{i > 0 && <span className="muted"> or </span>}{part.split(" + ").map((x, j) => <span key={x + j}>{j > 0 && " + "}<kbd>{x}</kbd></span>)}</span>
    ))}
  </>
);

/**
 * Help → Keyboard shortcuts: a glass panel over the app. Shortcuts flow in 2–4 columns
 * (more on wider screens); the panel scrolls vertically if it is taller than the window.
 */
export function ShortcutsPage({ onClose }: { onClose: () => void }) {
  return (
    <div className="shortcuts-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="shortcuts-glass" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div className="shortcuts-head">
          <div>
            <h1>Keyboard shortcuts</h1>
            <p className="muted small">Blender-style. Global shortcuts work everywhere. Viewport and Timeline shortcuts work when that panel is active: click inside it first (its header is highlighted).</p>
          </div>
          <button className="icon-btn" title="Close (Esc)" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="shortcuts-body">
          <div className="shortcuts-cols">
            {SHORTCUT_SECTIONS.map((s) => (
              <section key={s.title} className="sc-section">
                <div className="sc-section-head">
                  <h2>{s.title}</h2>
                  <p className="muted small">{s.note}</p>
                </div>
                {s.items.map(([k, d]) => (
                  <div key={k + d} className="sc-row">
                    <span className="sc-keys"><Keys k={k} /></span>
                    <span className="sc-desc">{d}</span>
                  </div>
                ))}
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
