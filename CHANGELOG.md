# Changelog

Each version is tagged in Git (`vX.Y`) and backed up with `pnpm backup`. Newest version first.

## v0.2.0: Scene format + manual editor (in progress)

**Added so far**
- Blender-style dock layout:
  - resizable areas; a type dropdown per area (Viewport, Timeline, Export, Asset library, Properties, AI chat)
  - duplicate by splitting right/down (for example, two timelines); max 6 areas
  - collapse/restore, close, independent row/column proportions
  - Layout presets (Default, Editing, Two timelines, Six panels); the layout is remembered per browser
- Shared editor state (`EditorContext`) so every panel instance stays in sync.
- Properties panel (scene, output, system info) and placeholder Asset library / AI chat panels.
- Theme polish: refined surface levels and borders, lucide icon set, segmented controls, redesigned panel headers, transport bar (play button, timecode), timeline track headers, export panel groups, and status bar.
- Docs: database configuration section in `PROJECT.md` (§11.1); SPEC §9.8 (flexible workspace).

- UI corrections:
  - six-panel "Studio" layout is the default
  - compact mode for small panels (icon + always-visible X, "Too small · Remove")
  - named saved layouts in a new Layouts menu (presets, save, restore, delete, reset)
  - redesigned top bar (identity · underline workspace tabs · tools │ Export)
  - adaptive timeline ruler and icon-only track headers in narrow panels
  - frame counter in the viewport transport

**Fixed**
- A collapsed panel no longer leaves empty space next to its neighbors.
- Timeline ruler labels no longer overlap in narrow panels; the playhead is visible at 0 s.

**Tested**
- Typecheck; 23 unit tests (8 engine + 15 layout and saved layouts).
- Scripted browser test: presets, 6-panel limit, collapse/expand, close, type change, resize, saved across reload.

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
