# Changelog

Each version is tagged in Git (`vX.Y`) and backed up with `pnpm backup`. Newest version first.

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
