import { ChevronDown, FilePlus, FolderOpen, Pencil } from "lucide-react";
import { useEditor } from "../editor/EditorContext";
import { setProjectName } from "../project/ops";
import { useProject } from "../project/ProjectContext";
import { useDialog } from "../ui/Dialog";
import { MenuList } from "../ui/MenuList";
import { Popover } from "../ui/Popover";

/** Project switcher in the top bar: current name, recent projects, new, rename. */
export function ProjectMenu() {
  const ed = useEditor();
  const store = useProject();
  const dialog = useDialog();
  const name = store.state?.project.name ?? (store.loading ? "Loading…" : "No project");
  return (
    <Popover buttonClassName="tb-project" align="start" width={280} title="Projects"
      button={<><span className="tb-project-name">{name}</span>{store.dirty && <span className="dirty-dot" title="Unsaved changes" />}<ChevronDown size={13} /></>}>
      {(close) => (
        <MenuList close={close} items={[
          { section: "Projects" },
          ...store.projects.map((p) => ({
            label: p.name, icon: FolderOpen, checked: p.id === store.state?.project.id,
            hint: `${p.scenes} scene${p.scenes === 1 ? "" : "s"} · ${new Date(p.updatedAt).toLocaleDateString()}`,
            onClick: () => void store.open(p.id),
          })),
          "sep",
          { label: "New project…", icon: FilePlus, onClick: () => void ed.actions.newProject() },
          { label: "Rename project…", icon: Pencil, disabled: !store.state, onClick: async () => {
            const n = await dialog.prompt({ title: "Rename project", label: "Project name", initial: store.state?.project.name, confirmText: "Rename" });
            if (n) { store.apply((s) => setProjectName(s, n)); void store.refreshProjects(); }
          } },
        ]} />
      )}
    </Popover>
  );
}
