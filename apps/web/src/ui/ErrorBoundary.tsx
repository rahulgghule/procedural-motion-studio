import { Component, type ReactNode } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { recordError } from "./errorLog";

/**
 * Keeps one broken panel or workspace from blanking the whole app: shows the error and a
 * "Try again" button instead. The rest of the editor keeps working.
 */
export class ErrorBoundary extends Component<{ label: string; children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  override componentDidCatch(error: Error) { recordError("crash", `${this.props.label}: ${error.message}`); console.error(`[${this.props.label}]`, error); }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="error-boundary" role="alert">
        <TriangleAlert size={20} />
        <div className="empty-title">{this.props.label} hit a problem</div>
        <div className="muted small selectable">{this.state.error.message}</div>
        <button className="btn" onClick={() => this.setState({ error: null })}><RotateCcw size={13} /> Try again</button>
      </div>
    );
  }
}
