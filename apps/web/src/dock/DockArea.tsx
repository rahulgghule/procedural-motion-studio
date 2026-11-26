import { Fragment, type PointerEvent as ReactPointerEvent } from "react";
import { allPanels, canCollapse, countPanels, type LayoutNode, type SplitDir, type SplitNode } from "./layoutTree";
import { PanelFrame } from "./PanelFrame";
import type { LayoutApi } from "./useLayout";

const MIN_PX = 64;
const isCollapsed = (n: LayoutNode) => n.kind === "panel" && !!n.collapsed;

/** Renders the whole layout tree with draggable splitters between areas. */
export function DockArea({ api }: { api: LayoutApi }) {
  const total = countPanels(api.layout);
  const max = api.maximized ? allPanels(api.layout).find((p) => p.id === api.maximized && !p.collapsed) : undefined;
  return (
    <div className="dock-root">
      {max ? (
        // Maximized: this panel fills the workspace; the layout underneath is kept unchanged.
        <div className="dock-cell" style={{ flex: 1 }}><PanelFrame panel={max} total={total} api={api} collapsible={false} maximized /></div>
      ) : (
        <NodeView node={api.layout} api={api} total={total} />
      )}
    </div>
  );
}

function NodeView({ node, api, total, orient }: { node: LayoutNode; api: LayoutApi; total: number; orient?: SplitDir }) {
  if (node.kind === "panel") {
    return <PanelFrame panel={node} orient={orient} total={total} api={api} collapsible={canCollapse(api.layout, node.id)} />;
  }
  // Normalize weights over expanded children: CSS flex-grow values summing to < 1
  // would leave empty space when a sibling is collapsed.
  const expandedSum = node.children.reduce((s, c, i) => (isCollapsed(c) ? s : s + node.sizes[i]!), 0) || 1;
  return (
    <div className={`dock-split ${node.dir}`}>
      {node.children.map((child, i) => (
        <Fragment key={child.id}>
          {i > 0 && <Splitter split={node} index={i - 1} api={api} />}
          <div className="dock-cell" style={isCollapsed(child) ? { flex: "0 0 auto" } : { flex: `${node.sizes[i]! / expandedSum} 1 0px` }}>
            <NodeView node={child} api={api} total={total} orient={node.dir} />
          </div>
        </Fragment>
      ))}
    </div>
  );
}

function Splitter({ split, index, api }: { split: SplitNode; index: number; api: LayoutApi }) {
  const locked = isCollapsed(split.children[index]!) || isCollapsed(split.children[index + 1]!);
  const horizontal = split.dir === "row";

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (locked || e.button !== 0) return;
    const el = e.currentTarget;
    const prev = el.previousElementSibling as HTMLElement;
    const next = el.nextElementSibling as HTMLElement;
    const pa = horizontal ? prev.offsetWidth : prev.offsetHeight;
    const pb = horizontal ? next.offsetWidth : next.offsetHeight;
    const start = horizontal ? e.clientX : e.clientY;
    const wa = split.sizes[index]!;
    const wb = split.sizes[index + 1]!;
    el.setPointerCapture(e.pointerId);
    el.classList.add("active");
    document.body.classList.add(horizontal ? "resizing-x" : "resizing-y");
    const move = (ev: PointerEvent) => {
      const d = (horizontal ? ev.clientX : ev.clientY) - start;
      const npa = Math.min(Math.max(pa + d, MIN_PX), pa + pb - MIN_PX);
      api.resize(split.id, index, ((wa + wb) * npa) / (pa + pb));
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.classList.remove("active");
      document.body.classList.remove("resizing-x", "resizing-y");
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  return (
    <div
      className={`dock-splitter ${split.dir} ${locked ? "locked" : ""}`}
      onPointerDown={onPointerDown}
      role="separator"
      aria-orientation={horizontal ? "vertical" : "horizontal"}
    />
  );
}
