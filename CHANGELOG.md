# Changelog

Each version is tagged in Git (`vX.Y`) and backed up with `pnpm backup`. Newest version first.

## v0.2.0: Scene format + manual editor (2026-11-26, waiting for tag)

**Added: workspace and look**
- Blender-style dock layout:
  - resizable areas; a type dropdown per area; duplicate by splitting; max 6 areas
  - collapse/restore, close, independent row/column proportions
  - six-panel "Studio" default, compact mode with an always-visible X
  - named saved layouts; presets and reset in a Layouts menu
- Theme polish: surface levels, lucide icons, segmented controls, redesigned top bar and panel headers, adaptive timeline ruler, frame counter.
- **Menu bar** (File, Edit, View, Scene, Timeline, Help) with shortcuts; **project menu** (switch, new, rename); undo/redo buttons.
- **Design system:** toasts, dialogs (prompt/confirm/info), dropdown menus, right-click menus, **dark/light theme** switch.

**Added: projects and scenes**
- **Projects** on disk: `studio-data/projects/<id>/project.json` + `scenes/<id>/` with `scene.json` and part files (background, camera, lighting, particles, objects), `assets/*/manifest.json` copies (copy-on-use), `history/` snapshots (last 30), and an `index.html` loader. Mirrored in the DB `projects` table.
- **Autosave** (1.5 s) + Ctrl+S, unsaved-changes guard, window title with a dirty dot; **undo/redo** (100 steps, drags count as one step).
- **Data-driven scene runtime** (`docRuntime`) with 10 built-in assets:
  - objects: Earth, rocky planet, sphere, box, torus, orbit ring
  - backgrounds: star field, nebula, solid color
  - particles: space dust
- Scene templates: Earth in space, Planet and orbit, Empty scene.

**Added: editing**
- **Viewport:** click to select, **move/rotate/scale gizmos** (W/E/R), drag assets in, right-click menu.
- **Inspector:**
  - object transform with ◆ keyframe buttons and auto-key
  - asset parameters, visible/lock options
  - scene settings, object list, background, lighting, camera (keyable), particles, history restore
  - audio clip and keyframe editors
  - drag-to-change number fields
- **Asset library** (built-ins: search, categories, add, drag) and a new **Asset preview** panel.
- **Multi-scene timeline:**
  - scene clips: add, reorder by drag, trim length, duplicate, rename, delete; play all
  - keyframe rows (drag to retime, right-click for easing or delete)
- **Audio:**
  - Voice and Music tracks; import by menu or file drop; waveform
  - move, trim both edges, volume, fades
  - Web Audio preview
  - **mixed into the export** (AAC)

**Changed**
- Export now renders the whole project timeline (all scenes + audio) and saves the project first. The output format is stored in the project.
- The Properties panel became the Inspector.

**Fixed**
- A collapsed panel no longer leaves empty space next to its neighbors.
- Narrow timeline labels no longer overlap; the playhead is visible at 0 s.
- Gizmo drags were reset by re-evaluation (new `draw()`); the timeline width was measured before the project loaded; stale gizmo attachment after a scene switch.

**Tested**
- Typecheck (5 packages); 47 unit tests (shared 9, engine 8, rendering 2, web 28); determinism test.
- Scripted end-to-end run:
  - new project; 3 scenes; sphere keyed at 0 s and 2 s (auto-key); Earth moved with the gizmo (one undo restores it)
  - voice clip imported; undo/redo; autosave; reload restores everything
  - scene reorder and trim, audio move and trim, key retime and easing, context menus, shortcuts dialog, light theme
  - 19 s 1080p export = 570 frames + AAC stereo

## v0.1.0: Foundation (2026-11-26, tag `v0.1`)

**Added**
- pnpm TypeScript monorepo: `apps/web` (React + Vite), `apps/server` (Fastify), `packages/shared`, `packages/engine`, `packages/rendering`.
- Deterministic Three.js runtime: `renderAt(t)` with a seeded RNG. WebGL dithering is off.
- Procedural "Earth demo" scene: continents, oceans, ice, city lights, clouds, atmosphere, seeded twinkling stars, camera dolly. No texture files.
- Editor shell in the "Graphite Pro + Cyan" theme:
  - top bar with workspace tabs, a full-screen button and Export
  - Scene Viewer with safe areas and transport controls
  - timeline with ruler, clip, playhead and scrubbing
  - export panel
  - status bar (database, FFmpeg/NVENC, GPU, version)
  - splash screen with system checks
- Frame-accurate export: headless Edge on the RTX GPU → PNG frames → FFmpeg (NVENC or libx264) → MP4. Options: 720p–4K, 16:9 / 9:16 / 1:1, 24–60 fps, quality presets, seed. "Show in folder".
- Desktop feel: desktop shortcut + launcher (Edge app window), PWA manifest, F11, no page scroll or text selection, Space/Home/End/arrow shortcuts.
- PostgreSQL layer: connection, a migration runner, `001_init.sql` (users, workspaces, projects), and `scripts/setup-db.ps1`.
- `pnpm backup` (data copy + database dump), icon generator, determinism test.
- Docs: `PROJECT.md` (master), `PRODUCT_OVERVIEW.md`, `docs/SPEC.md`, `CLAUDE.md`.

**Tested**
- Typecheck passes; 8 unit tests pass.
- Determinism passes, within ±1 level on ≤0.002% of values.
- Exports: 1080p30 (NVENC, 3 s in 5.7 s), 4K30 (NVENC), 1080×1920 60 fps (CPU).
- UI export, backup.

- Database `motion_studio` connected; `001_init.sql` applied and verified (added after the tag, same version).
