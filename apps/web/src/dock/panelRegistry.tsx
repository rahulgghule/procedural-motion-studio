import type { ComponentType } from "react";
import { Eye, FileCode2, Film, Layers, Library, Monitor, Share, SlidersHorizontal, Sparkles, type LucideIcon } from "lucide-react";
import type { PanelType } from "./layoutTree";
import { SceneViewer } from "../panels/SceneViewer/SceneViewer";
import { ScenePanel } from "../panels/Scene/ScenePanel";
import { Timeline } from "../panels/Timeline/Timeline";
import { ExportPanel } from "../panels/ExportPanel/ExportPanel";
import { InspectorPanel } from "../panels/Inspector/InspectorPanel";
import { AssetsPanel } from "../panels/Library/AssetsPanel";
import { AssetPreviewPanel } from "../panels/AssetPreview/AssetPreviewPanel";
import { AiPanel } from "../panels/Placeholder/AiPanel";
import { CodePanel } from "../panels/Code/CodePanel";

/** Every panel type a dock area can show. Add new panel types here (and to PANEL_TYPES). */
export const PANELS: Record<PanelType, { label: string; icon: LucideIcon; Component: ComponentType }> = {
  viewport: { label: "Viewport", icon: Monitor, Component: SceneViewer },
  scene: { label: "Scene", icon: Layers, Component: ScenePanel },
  timeline: { label: "Timeline", icon: Film, Component: Timeline },
  properties: { label: "Inspector", icon: SlidersHorizontal, Component: InspectorPanel },
  assets: { label: "Asset library", icon: Library, Component: AssetsPanel },
  preview: { label: "Asset preview", icon: Eye, Component: AssetPreviewPanel },
  export: { label: "Export", icon: Share, Component: ExportPanel },
  ai: { label: "AI chat", icon: Sparkles, Component: AiPanel },
  code: { label: "Source code", icon: FileCode2, Component: CodePanel },
};
