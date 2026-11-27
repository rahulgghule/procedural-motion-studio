import { ListChecks, MessageSquareWarning, Settings, Copy, FilePlus, FolderOpen, FolderOutput, Info, Keyboard, Maximize, Maximize2, Mic, Moon, Music, Redo2, Save, Share, Sun, Trash2, Undo2, Video } from "lucide-react";
import { APP_VERSION } from "@pms/shared";
import { useEditor } from "../editor/EditorContext";
import { useProject } from "../project/ProjectContext";
import type { LayoutApi } from "../dock/useLayout";
import { useDialog } from "../ui/Dialog";
import { BrandLogo } from "../ui/Icon";
import { openFeedback } from "../ui/Feedback";
import { useAi } from "../ai/AiContext";
import { MenuList, type MenuEntry } from "../ui/MenuList";
import { Popover } from "../ui/Popover";
import { useToast } from "../ui/Toast";
import { useTheme } from "../ui/theme";
import { toggleFullscreen } from "./TopBar";

/** Desktop-style menu bar. Every item shows its shortcut. */
export function MenuBar({ layout }: { layout: LayoutApi }) {
  const ai = useAi();
  const ed = useEditor();
  const store = useProject();
  const dialog = useDialog();
  const toast = useToast();
  const [theme, setTheme] = useTheme();
  const sel = ed.selection;

  const menus: { label: string; items: MenuEntry[] }[] = [
    { label: "File", items: [
      { label: "New project…", icon: FilePlus, onClick: () => void ed.actions.newProject() },
      { section: "Open project" },
      ...store.projects.slice(0, 8).map((p) => ({ label: p.name, icon: FolderOpen, hint: `${p.scenes} scene${p.scenes === 1 ? "" : "s"}`, checked: p.id === ed.project?.project.id, onClick: () => void store.open(p.id) })),
      "sep",
      { label: "Save", icon: Save, shortcut: "Ctrl+S", onClick: () => void store.save().then((ok) => ok && toast.show("Saved", "success")) },
      { label: "Import voiceover…", icon: Mic, onClick: () => ed.actions.importAudio("voice") },
      { label: "Import music…", icon: Music, onClick: () => ed.actions.importAudio("music") },
      "sep",
      { label: "Export video", icon: Share, shortcut: "Ctrl+E", onClick: () => void ed.actions.exportVideo() },
      { label: "Settings…", icon: Settings, shortcut: "Ctrl+,", onClick: () => ai.openSettings() },
      { label: "Export location…", icon: FolderOutput, hint: ed.project?.project.output.exportDir ?? "asks on first export", onClick: () => void ed.actions.chooseExportFolder() },
    ] },
    { label: "Edit", items: [
      { label: "Undo", icon: Undo2, shortcut: "Ctrl+Z", disabled: !store.canUndo, onClick: store.undo },
      { label: "Redo", icon: Redo2, shortcut: "Ctrl+Y", disabled: !store.canRedo, onClick: store.redo },
      "sep",
      { label: "Duplicate", icon: Copy, shortcut: "Ctrl+D", disabled: sel.kind !== "object" && sel.kind !== "scene", onClick: ed.actions.duplicateSelection },
      { label: "Delete", icon: Trash2, shortcut: "Del", disabled: sel.kind === "none" || sel.kind === "camera" || sel.kind === "layer" || sel.kind === "asset", onClick: ed.actions.deleteSelection },
      { label: "Deselect", shortcut: "Esc", disabled: sel.kind === "none", onClick: () => ed.select({ kind: "none" }) },
    ] },
    { label: "View", items: [
      { section: "Theme" },
      { label: "Dark", icon: Moon, checked: theme === "dark", onClick: () => setTheme("dark") },
      { label: "Light", icon: Sun, checked: theme === "light", onClick: () => setTheme("light") },
      { section: "Viewport" },
      { label: "Camera preview", icon: Video, shortcut: "0", checked: ed.viewMode === "camera", onClick: () => ed.setViewMode(ed.viewMode === "camera" ? "edit" : "camera") },
      { label: "Maximize active panel", icon: Maximize2, shortcut: "Ctrl+Space", disabled: !ed.activePanel, onClick: () => ed.activePanel && layout.toggleMaximize(ed.activePanel.id) },
      "sep",
      { label: "Full screen", icon: Maximize, shortcut: "F11", onClick: toggleFullscreen },
    ] },
    { label: "Help", items: [
      { label: "Keyboard shortcuts", icon: Keyboard, onClick: ed.actions.showShortcuts },
      { label: "Report a problem / idea…", icon: MessageSquareWarning, onClick: openFeedback },
      { label: "My feedback", icon: ListChecks, onClick: () => ai.openSettings("feedback") },
      { label: "About Extral Studio", icon: Info, onClick: () => dialog.info({ title: "About Extral Studio", body: <div className="about-body"><BrandLogo className="about-logo" /><p>Extral Studio v{APP_VERSION}<br />Procedural motion-graphics studio. Read PROJECT.md for the roadmap.</p></div> }) },
    ] },
  ];

  return (
    <nav className="menubar" aria-label="Menu">
      {menus.map((m) => (
        <Popover key={m.label} buttonClassName="mb-btn" align="start" width={250} button={m.label}>
          {(close) => <MenuList items={m.items} close={close} />}
        </Popover>
      ))}
    </nav>
  );
}
