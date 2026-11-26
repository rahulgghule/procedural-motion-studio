/**
 * Keyboard shortcuts (Blender-style). Global shortcuts work everywhere; viewport and
 * timeline shortcuts work when that panel is active (click it first). This list is
 * shown on Help → Keyboard shortcuts; the handlers live in EditorContext.tsx.
 */
export const SHORTCUT_SECTIONS: { title: string; note: string; items: [string, string][] }[] = [
  {
    title: "Global shortcuts",
    note: "Work everywhere in the app.",
    items: [
      ["Space", "Play / pause"],
      ["Ctrl + S", "Save now (autosave is always on)"],
      ["Ctrl + Z", "Undo"],
      ["Ctrl + Shift + Z  or  Ctrl + Y", "Redo"],
      ["Ctrl + E", "Export video"],
      ["Ctrl + ,", "Settings (models, budgets, usage)"],
      ["Ctrl + D", "Duplicate the selection"],
      ["Delete", "Delete the selection"],
      ["Esc", "Leave camera preview, or deselect"],
      ["Home / End", "Go to start / end"],
      ["← / →", "Previous / next frame"],
      ["Ctrl + Space", "Maximize / restore the active panel"],
      ["F11", "Full screen"],
    ],
  },
  {
    title: "Viewport shortcuts",
    note: "Click the viewport first.",
    items: [
      ["Click", "Select a layer (2D layers are picked first)"],
      ["G", "Move tool"],
      ["R", "Rotate tool"],
      ["S", "Scale tool"],
      ["0", "Camera preview on / off (pure output, no guides)"],
      ["X", "Delete the selected layer"],
      ["Shift + D", "Duplicate the selected layer"],
      ["Drag (camera selected)", "Orbit the camera around its target"],
      ["Shift + drag (camera selected)", "Pan the camera"],
      ["Mouse wheel (camera selected)", "Zoom (field of view)"],
    ],
  },
  {
    title: "Timeline shortcuts",
    note: "Click the timeline first.",
    items: [
      ["J / K / L", "Back 1 second / pause / play"],
      ["↑ / ↓", "Previous / next scene"],
      ["I", "Insert keyframes (position, rotation, scale) for the selected layer"],
      ["Delete", "Delete the selected keyframe, clip or scene"],
      ["Drag a scene", "Reorder scenes"],
      ["Drag a clip edge", "Change scene length / trim audio"],
      ["Right-click a keyframe", "Easing, delete"],
    ],
  },
  {
    title: "Inspector fields",
    note: "Number fields in the Inspector and Asset Review.",
    items: [
      ["Drag left / right", "Change the value"],
      ["Shift + drag / Ctrl + drag", "Fine / coarse change"],
      ["Click, then type", "Enter an exact value (Enter applies, Esc cancels)"],
      ["◆", "Add / remove a keyframe at the playhead"],
    ],
  },
];
