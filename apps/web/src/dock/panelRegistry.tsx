import type { ComponentType } from "react";
import { Eye, Film, Library, Monitor, Share, SlidersHorizontal, Sparkles, type LucideIcon } from "lucide-react";
import type { PanelType } from "./layoutTree";
import { SceneViewer } from "../panels/SceneViewer/SceneViewer";
import { Timeline } from "../panels/Timeline/Timeline";
import { ExportPanel } from "../panels/ExportPanel/ExportPanel";
import { InspectorPanel } from "../panels/Inspector/InspectorPanel";
import { AssetsPanel } from "../panels/Placeholder/AssetsPanel";
import { AssetPreviewPanel } from "../panels/AssetPreview/AssetPreviewPanel";
import { AiPanel } from "../panels/Placeholder/AiPanel";

/** Every panel type a dock area can show. Add new panel types here (and to PANEL_TYPES). */
export const PANELS: Record<PanelType, { label: string; icon: LucideIcon; Component: ComponentType }> = {
  viewport: { label: "Viewport", icon: Monitor, Component: SceneViewer },
  timeline: { label: "Timeline", icon: Film, Component: Timeline },
  export: { label: "Export", icon: Share, Component: ExportPanel },
  assets: { label: "Asset library", icon: Library, Component: AssetsPanel },
  preview: { label: "Asset preview", icon: Eye, Component: AssetPreviewPanel },
  properties: { label: "Inspector", icon: SlidersHorizontal, Component: InspectorPanel },
  ai: { label: "AI chat", icon: Sparkles, Component: AiPanel },
};
