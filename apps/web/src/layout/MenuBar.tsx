import { Copy, FilePlus, FolderOpen, Info, Keyboard, Maximize, Mic, Moon, Music, Plus, Redo2, Save, Share, Sun, Trash2, Undo2 } from "lucide-react";
import { APP_VERSION, ASSETS, SCENE_TEMPLATES } from "@pms/shared";
import { useEditor } from "../editor/EditorContext";
import { useProject } from "../project/ProjectContext";
import type { LayoutApi } from "../dock/useLayout";
import { LAYOUT_PRESETS } from "../dock/presets";
import { useDialog } from "../ui/Dialog";
import { MenuList, type MenuEntry } from "../ui/MenuList";
import { Popover } from "../ui/Popover";
import { useToast } from "../ui/Toast";
import { useTheme } from "../ui/theme";
import { toggleFullscreen } from "./TopBar";

/** Desktop-style menu bar. Every item shows its shortcut. */
export function MenuBar({ layout }: { layout: LayoutApi }) {
  const ed = useEditor();
  const store = useProject();
  const dialog = useDialog();
  const toast = useToast();
  const [theme, setTheme] = useTheme();
  const sel = ed.selection;
  const sceneId = ed.currentSlot?.id;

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
    ] },
    { label: "Edit", items: [
      { label: "Undo", icon: Undo2, shortcut: "Ctrl+Z", disabled: !store.canUndo, onClick: store.undo },
      { label: "Redo", icon: Redo2, shortcut: "Ctrl+Y", disabled: !store.canRedo, onClick: store.redo },
      "sep",
      { label: "Duplicate", icon: Copy, shortcut: "Ctrl+D", disabled: sel.kind !== "object" && sel.kind !== "scene", onClick: ed.actions.duplicateSelection },
      { label: "Delete", icon: Trash2, shortcut: "Del", disabled: sel.kind === "none" || sel.kind === "camera", onClick: ed.actions.deleteSelection },
      { label: "Deselect", shortcut: "Esc", disabled: sel.kind === "none", onClick: () => ed.select({ kind: "none" }) },
    ] },
    { label: "View", items: [
      { section: "Theme" },
      { label: "Dark", icon: Moon, checked: theme === "dark", onClick: () => setTheme("dark") },
      { label: "Light", icon: Sun, checked: theme === "light", onClick: () => setTheme("light") },
      { section: "Layout" },
      ...Object.entries(LAYOUT_PRESETS).map(([k, p]) => ({ label: p.label, hint: p.hint, onClick: () => layout.applyPreset(k) })),
      "sep",
      { label: "Full screen", icon: Maximize, shortcut: "F11", onClick: toggleFullscreen },
    ] },
    { label: "Scene", items: [
      { section: "Add scene" },
      ...Object.entries(SCENE_TEMPLATES).map(([k, t]) => ({ label: t.label, icon: Plus, hint: t.hint, onClick: () => ed.actions.addScene(k) })),
      "sep",
      { label: "Rename current scene…", disabled: !sceneId, onClick: () => sceneId && void ed.actions.renameScene(sceneId) },
      { label: "Duplicate current scene", disabled: !sceneId, onClick: () => sceneId && ed.actions.duplicateScene(sceneId) },
      { label: "Delete current scene", danger: true, disabled: !sceneId || ed.layout.length <= 1, onClick: () => sceneId && void ed.actions.deleteScene(sceneId) },
      { section: "Add object" },
      ...ASSETS.filter((a) => a.category === "object").map((a) => ({ label: a.name, onClick: () => ed.actions.addAsset(a.id) })),
    ] },
    { label: "Timeline", items: [
      { label: ed.playing ? "Pause" : "Play", shortcut: "Space", onClick: ed.togglePlay },
      { label: "Go to start", shortcut: "Home", onClick: () => ed.seek(0) },
      { label: "Go to end", shortcut: "End", onClick: () => ed.seek(ed.total) },
      { label: "Back 1 second", shortcut: "J", onClick: () => ed.seek(Math.max(0, ed.time - 1)) },
      { label: "Previous frame", shortcut: "←", onClick: () => ed.seek(Math.max(0, ed.time - 1 / ed.fps)) },
      { label: "Next frame", shortcut: "→", onClick: () => ed.seek(Math.min(ed.total, ed.time + 1 / ed.fps)) },
    ] },
    { label: "Help", items: [
      { label: "Keyboard shortcuts", icon: Keyboard, onClick: ed.actions.showShortcuts },
      { label: "About Motion Studio", icon: Info, onClick: () => dialog.info({ title: "About Motion Studio", body: <p>Motion Studio v{APP_VERSION}<br />Procedural motion-graphics studio. Read PROJECT.md for the roadmap.</p> }) },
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
