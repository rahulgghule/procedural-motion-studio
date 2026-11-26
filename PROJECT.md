# PROJECT.md: Procedural Motion Studio (master file)

> **This is the single source of truth.** Any AI or developer reads this file first and needs nothing else to understand, continue or rebuild the project: no old chats, no full codebase scan.
> Detailed design (exact colors, every export option, asset metadata fields, agent behavior) lives in [`docs/SPEC.md`](docs/SPEC.md). Open only the section you need.

---

## 1. Rules for AI agents (read before doing anything)

### 1.1 Session protocol
1. **Read this whole file.** Do not scan the codebase.
2. Read **§2 Current status**.
3. Asked to work on version **vN**? Check that **vN-1 is ✅ Done** in §14.
   - **If it isn't done:** stop, tell the owner what's missing, and ask whether to finish it first.
4. Read vN's checklist and its **"Done when"** test in §14.
5. Use **§7 Feature → file map** to open only the files the task needs, plus their direct imports.
6. Build **one checklist item at a time**. Test it before moving on (§12 commands).
7. After each item, **update this file** (§1.2).
8. When every item works and the "Done when" test passes:
   - mark vN ✅ and update `CHANGELOG.md`
   - **ask the owner** before creating the Git tag `vN` and running `pnpm backup`
9. Never mark untested work as done. Never describe planned features as if they exist.

### 1.2 How to update this file (mandatory after every change)

| If you… | Update |
|---|---|
| finish a checklist item | tick it in §14, then update §2 |
| add, move or delete a file or folder | §6 Folder structure and §7 File map |
| add or change a feature | §7, plus §8 / §9 / §10 if behavior changed |
| add, remove or upgrade a dependency | §4 Tech stack |
| change the database or a data format | §11 Data model (and add a migration in `db/migrations/`) |
| change a command, port or env variable | §12 |
| make a design decision | §15 Decisions |
| find a bug you can't fix now | §16 Known issues |
| end a session | add 1–3 lines to §17 Session log, and update §2 |

**Style rules:**
- Keep it **short**: bullet points and tables, no essays. Each section should stay readable at a glance.
- If a section grows past ~60 lines, move the detail to `docs/` and leave a 2-line summary plus a link.
- Write facts about the **real code**, with paths. Planned items stay in §14 only.
- Update `APP_VERSION` in `packages/shared/src/index.ts` and `version` in every `package.json` when a version starts.

### 1.3 Ready-made prompts for the owner

- **Start or continue a version:**
  > Read PROJECT.md and follow its rules for AI agents. Then work on version v0.X.
- **Small task:**
  > Read PROJECT.md first. Then: \<task\>. Open only the files the file map points to, and update PROJECT.md when done.
- **End of a session:**
  > Update PROJECT.md (status, checklist, file map, session log) and CHANGELOG.md for what we did today.

---

## 2. Current status

| | |
|---|---|
| **Current version** | **v0.2.0-dev** (in progress). v0.1 ✅ done |
| **v0.2 progress** | 🟨 2 of 12 items done: Blender-style dock layout ✅, theme polish ✅ (§14). Next item: scene folder format |
| **Next version** | v0.3: Asset library + Asset Review |
| **Last stable tag** | `v0.1` (2026-11-26) |
| **Remote** | GitHub, private: `rahulgghule/procedural-motion-studio` (code only; `studio-data/` stays local) |
| **Last updated** | 2026-11-26 (v0.1 build session) |

---

## 3. Project understanding

**What it is:** a locally hosted, web-based **motion-graphics video studio**. It turns a script and storyboard into finished 2D/3D videos. It **reuses a growing, reviewed asset library**, uses **AI** for planning and creating, and gives **full manual control**. It runs on the owner's PC (localhost) but looks and behaves like professional desktop software.

**End goal (pipeline, built gradually):**
1. New project: script, storyboard, theme.
2. The Master AI splits the script into shots and searches the library for assets.
3. Claude creates any missing assets, which go to **Asset Review**.
4. Each shot becomes a **scene folder** with copied assets.
5. Scenes go on a timeline. You edit by hand or by prompt, then AI review, then export (up to 4K, 16:9 / 9:16).

**Core principles**
1. **Deterministic:** a scene is a pure function of (time, seed, size). Preview = export = re-render later.
2. **Reuse the engine and assets, never lock creativity.** The library is a toolbox, not fixed templates.
3. **Separate parts:** object / behavior / camera / style / timeline.
4. **Small context:** AI receives only the files it needs (per-part scene files). Never the whole project.
5. **Every scene uses copies of assets** (copy-on-use), so library originals are never changed by a scene.
6. **Asset quality first:** nothing enters the library without review, metadata, rating and approval.
7. **Every decision becomes training data** (ratings, approvals, edits), for future fine-tuning.
8. **Provider-independent AI.** Models are added and switched in Settings.
9. **Safe AI:** allowlisted tools only; generated code is sandboxed and tested.
10. **This file is always true.**

**Decided choices**
- **Users:** the owner + a second creator (later). One local profile in v0.x.
- **Hosting:** web app on localhost, opened in its own window (Edge `--app` / PWA). Remote URL access comes later (v1.1).
- **AI (v0.4+):**
  - One **Master model** for all management work, switched with one click: **Qwen 3 8B (Ollama, local)** ⇄ **Gemini Flash (free API)**.
  - **Claude Opus 5.5** for creative work, through the owner's **subscription via the headless Claude Code CLI** (no API key).
  - On failure or limit, the app **stops and asks**. It never auto-switches.
- **Audio:** manual import only. AI voice is a later plug-in (v1.4).
- **Look:** "Graphite Pro + Cyan" pro-editor theme (SPEC §9.6). Desktop feel (SPEC §9.7).

**Non-goals (for now):** training a custom model before the data exists; a vector database before metadata search is measured; thousands of fixed camera clips; an .exe installer; auto-switching models; AI voiceover.

---

## 4. Technology stack

| Area | Choice (version) | Why |
|---|---|---|
| Language | TypeScript 5.9 (strict) everywhere | One language and shared types |
| Packages | pnpm 9.15 workspaces (monorepo) | Clear modules in one repo |
| UI | React 18.3 + Vite 5.4 | Editor interface (React does **not** render the 3D scene) |
| Icons | lucide-react 0.460 (outline, MIT) | Consistent professional icon set |
| 3D/2D engine | Three.js 0.170 (custom deterministic runtime) | Scene rendering, shaders |
| Fonts | Inter + JetBrains Mono via `@fontsource` (offline) | Design system |
| Server | Node 22 + Fastify 5 (+ `tsx` to run TypeScript) | API, jobs, files, later agents |
| Database | PostgreSQL 17 via `pg` 8 (SQL migrations) | Users, projects, later assets and usage |
| Render harness | `playwright-core` 1.49 driving the **installed Edge/Chrome** (no extra download) | Headless, frame-accurate capture |
| Encoding | FFmpeg 8 (PNG pipe → H.264 via **NVENC** or libx264) | MP4 output |
| Validation | zod 3 (shared schemas) | Validates API inputs |
| Tests | vitest 2 (engine + web layout logic) + `test:determinism` script | Engine purity, layout operations, determinism |
| Planned | LangGraph.js (v0.5), Ollama, Gemini, Claude CLI (v0.4), pgvector (v0.8) | See §14 |

**Hardware target:** Windows 11, NVIDIA RTX 4060 Laptop (8 GB VRAM), NVENC (H.264/HEVC/AV1).

---

## 5. Architecture

```
Browser window (Edge --app, F11 full screen)
 └─ apps/web  (React UI: TopBar · SceneViewer · ExportPanel · Timeline · StatusBar)
      │  uses packages/engine directly for the live preview (WebGL on the RTX GPU)
      │  /api/*  ──(Vite proxy)──►  apps/server  (Fastify, 127.0.0.1:4310)
      │                              ├─ /api/health     → system/probe.ts (DB, FFmpeg, NVENC, GPU, browser)
      │                              ├─ /api/export     → routes/exportJobs.ts → packages/rendering
      │                              └─ db/ (pg pool, migrations on start)
      │
packages/rendering ── launches headless Edge ──► apps/web/render.html (same engine, same scene)
      │   for frame i: renderFrame(t = i/fps) → PNG → FFmpeg stdin → MP4 in studio-data/renders/
```

**Preview flow:** `App` holds `time` → `SceneViewer` calls `runtime.renderAt(time)`. Playback only advances `time`; the scene never reads a clock.

**Export flow:**
1. `POST /api/export` creates a job (queued, one at a time).
2. `exportVideo()` launches the browser and opens `render.html?scene&w&h&seed`.
3. The page warms up the GPU (6 renders).
4. For each frame: `window.__studio.renderFrame(t)` returns a PNG, which goes straight to FFmpeg.
5. The UI polls `GET /api/export/:id` for progress.

**Future (planned):** agents (LangGraph) live in `packages/agent`, the model router in `packages/models`, the asset library in `packages/assets`, and scene folders under `studio-data/projects/*/scenes/*` (§14).

---

## 6. Folder structure

```
Automating Youtube/
├── procedural-motion-studio/          ← APP CODE (Git repo)
│   ├── PROJECT.md                     ← this file (master)
│   ├── PRODUCT_OVERVIEW.md            ← business/product overview (non-technical)
│   ├── CHANGELOG.md                   ← per-version changes
│   ├── CLAUDE.md                      ← pointer: "read PROJECT.md first"
│   ├── README.md                      ← quick start
│   ├── docs/SPEC.md                   ← full detailed design (read sections on demand)
│   ├── docs/design-reference/         ← UI look reference image
│   ├── apps/web/                      ← React UI + render target (Vite)
│   │   └── src/{dock,editor,panels,layout,ui,styles,api,lib,render,workspaces}
│   ├── apps/server/                   ← Fastify API, jobs, DB, scripts
│   ├── packages/shared/               ← shared types, zod schemas, APP_VERSION
│   ├── packages/engine/               ← deterministic runtime, RNG, scenes, shaders
│   ├── packages/rendering/            ← headless browser capture + FFmpeg export
│   ├── db/migrations/                 ← SQL migrations (001_init.sql …)
│   └── scripts/                       ← setup-db, backup, launcher, shortcut, icons
└── studio-data/                       ← YOUR DATA (not in Git; backed up by `pnpm backup`)
    ├── library/  review-queue/  themes/  projects/  datasets/   (filled from v0.2+)
    ├── renders/                       ← exported videos
    ├── backups/                       ← backup snapshots (date_version)
    └── tmp/
```

---

## 7. Feature → file map

| Feature | Files |
|---|---|
| App version | `packages/shared/src/index.ts` (`APP_VERSION`), all `package.json` |
| Export options (resolutions, fps, aspect, encoder, quality), API schema | `packages/shared/src/index.ts` (`frameSize`, `ExportRequestSchema`) |
| Seeded random numbers | `packages/engine/src/rng.ts` |
| Scene contract (`SceneModule`, `evaluate(t)`) | `packages/engine/src/types.ts` |
| Deterministic runtime (renderer, camera, `renderAt`) | `packages/engine/src/runtime.ts` |
| Earth demo scene (planet, clouds, atmosphere, stars) | `packages/engine/src/scenes/earthDemo.ts` |
| Noise shader (simplex + fBm) | `packages/engine/src/shaders/noise.ts` |
| Scene registry | `packages/engine/src/scenes/index.ts` |
| Engine unit tests | `packages/engine/src/engine.test.ts` |
| App shell (splash, health polling, workspace switch, right-click block) | `apps/web/src/App.tsx` |
| Shared editor state (time, playback loop, settings, export job, keyboard shortcuts) | `apps/web/src/editor/EditorContext.tsx` (`useEditor()`) |
| **Dock layout logic** (split tree: split/duplicate, close, collapse, resize, change type, validate; max 6) | `apps/web/src/dock/layoutTree.ts` (+ `layoutTree.test.ts`) |
| Layout presets (**Studio = default, all 6 panels**, Editing, Simple, Two timelines) | `apps/web/src/dock/presets.ts` (`DEFAULT_PRESET`) |
| Layout state, remembered per browser (localStorage `pms.layout.edit.v2`) + saved-layout actions | `apps/web/src/dock/useLayout.ts` |
| Named saved layouts (save, replace by name, delete, validate; localStorage `pms.layouts.saved.v1`) | `apps/web/src/dock/savedLayouts.ts` |
| Dock renderer + drag splitters | `apps/web/src/dock/DockArea.tsx` |
| Panel header (type dropdown, split right/down, collapse, always-visible X) + compact "too small" mode | `apps/web/src/dock/PanelFrame.tsx` |
| Panel type registry (type → label, icon, component) | `apps/web/src/dock/panelRegistry.tsx` |
| Top bar (identity · workspace tabs · Layouts menu, AI status, full screen · Export) | `apps/web/src/layout/TopBar.tsx` |
| Layouts menu (presets, saved layouts, save current, reset to default) | `apps/web/src/layout/LayoutMenu.tsx` |
| Dropdown popover (outside click / Esc closes) | `apps/web/src/ui/Popover.tsx` |
| Status bar (job, panel count, server, DB, FFmpeg, GPU, version) | `apps/web/src/layout/StatusBar.tsx` |
| Splash screen | `apps/web/src/layout/Splash.tsx` |
| Viewport panel (canvas, safe areas, transport, timecode) | `apps/web/src/panels/SceneViewer/SceneViewer.tsx` |
| Timeline panel (toolbar, track headers, ruler, clip, playhead, scrub) | `apps/web/src/panels/Timeline/Timeline.tsx` |
| Export panel UI + job polling | `apps/web/src/panels/ExportPanel/ExportPanel.tsx`, `useExport.ts` |
| Properties panel (scene, output, system info, seed) | `apps/web/src/panels/Properties/PropertiesPanel.tsx` |
| Asset library / AI chat panels (placeholders until v0.3 / v0.4) | `apps/web/src/panels/Placeholder/AssetsPanel.tsx`, `AiPanel.tsx` |
| Placeholder workspaces (Plan, Assets, Review, Render) | `apps/web/src/workspaces/ComingSoon.tsx` |
| Design tokens (colors, fonts, spacing, surface levels; dark + light) | `apps/web/src/styles/tokens.css` |
| Component, dock and layout styles | `apps/web/src/styles/app.css` |
| Segmented control | `apps/web/src/ui/Segmented.tsx` |
| Logo (UI icons come from `lucide-react`) | `apps/web/src/ui/Icon.tsx`, `apps/web/public/icons/`, `scripts/assets/motion-studio.ico` |
| API client | `apps/web/src/api/client.ts` |
| Timecode formatting | `apps/web/src/lib/timecode.ts` |
| Headless render target page | `apps/web/render.html`, `apps/web/src/render/main.ts` |
| Installable app window (PWA) | `apps/web/public/manifest.webmanifest`, `apps/web/public/sw.js`, `apps/web/src/main.tsx` |
| Vite config (ports, `/api` proxy, two pages) | `apps/web/vite.config.ts` |
| Server entry, routes registration | `apps/server/src/index.ts` |
| Config, env, data paths | `apps/server/src/config.ts`, `.env.example` |
| Export jobs API + open folder | `apps/server/src/routes/exportJobs.ts` |
| Health checks | `apps/server/src/system/probe.ts` |
| Database pool + migrations | `apps/server/src/db/index.ts`, `apps/server/src/db/migrate-cli.ts`, `db/migrations/*.sql` |
| Determinism test | `apps/server/src/scripts/determinism.ts` |
| Browser launch + frame capture | `packages/rendering/src/browser.ts` |
| FFmpeg encoder args + pipe | `packages/rendering/src/ffmpeg.ts` |
| Export orchestration | `packages/rendering/src/exportVideo.ts` |
| DB setup (owner runs it) | `scripts/setup-db.ps1` |
| Backup | `scripts/backup.mjs` |
| Launcher + desktop shortcut | `scripts/start-studio.ps1`, `scripts/create-desktop-shortcut.ps1` |
| Icon generation | `scripts/make-icons.mjs` |

---

## 8. Frontend (how it works)

- **Entry:** `main.tsx` loads fonts, `tokens.css`, `app.css`, renders `<App/>`, and registers `sw.js`.
- **Shell:** `App` = top bar (40px) + workspace + status bar (24px), with a fixed full-screen grid and no page scroll. The Edit workspace is a `DockArea`; other workspaces are placeholders.
- **Dock layout (Blender-style), detail in SPEC §9.8:**
  - The layout is a **split tree**. A `row` split = children side by side; a `column` split = stacked. Each split has its own size weights, so every row and column has independent proportions.
  - **Per panel:** type dropdown (Viewport, Timeline, Export, Asset library, Properties, AI chat), split right or down (duplicates the panel), collapse (becomes a 30px strip; click to restore), close. Max **6** panels.
  - **Splitters:** 4px gutters between cells. Drag to resize (min 64px). A splitter next to a collapsed panel is locked.
  - **Rules** (in `layoutTree.ts`): you can't collapse the last expanded panel in a split; closing unwraps single-child splits; flex weights are normalized over expanded children.
  - **Default:** the "Studio" preset with all 6 panels (Assets · Viewport · Properties / Timeline · Export · AI chat).
  - **Small panels:** under 220×120 px a panel switches to compact mode (icon + X in the header; body shows "Too small · Remove"). Under 300 px wide, the split buttons hide. The X is always visible.
  - **Narrow panels adapt:** the timeline ruler picks 1/2/5/10 s label spacing from its width; track headers become icons under 480 px; the viewport transport drops side info under 460 px.
  - **Saving:** the current layout is remembered per browser (validated on load). The **Layouts** menu offers presets, **named saved layouts** (save, replace same name, restore, delete) and "Reset to default".
- **Top bar:** three groups. Left = logo, app name, project. Centre = workspace tabs with an accent underline. Right = Layouts, AI status, full screen │ Export. One control height (28px). The version appears only in the status bar.
- **State:** `EditorProvider` (`editor/EditorContext.tsx`) holds `time`, `playing`, `settings` (export settings, which also drive the preview aspect and seed), `health` and the export job. Every panel instance uses `useEditor()`, so duplicate panels stay in sync.
- **Playback:** a `requestAnimationFrame` loop in `EditorProvider` advances `time` and loops at the duration. Seeking pauses and snaps to frames.
- **Preview rendering:**
  - Each Viewport panel owns its own runtime and WebGL canvas, created per scene and seed.
  - A `ResizeObserver` fits the 16:9 / 9:16 / 1:1 frame; the drawing buffer is the CSS size × device pixel ratio (max 2).
- **Desktop feel (v0.1 part):**
  - no text selection or page scroll; browser right-click menu disabled
  - shortcuts: Space (play), Home/End, ←/→ (one frame); F11 and a button for full screen
  - splash screen with system checks; status bar
- **Styling rule:** components use only CSS variables from `tokens.css`. The theme is switched by `<html data-theme>`. Track colors are tokens.

## 9. Backend (how it works)

- **Fastify** on `127.0.0.1:4310` (localhost only). Vite proxies `/api` to it.
- **Config:** `config.ts` loads `.env` (`process.loadEnvFile`) and resolves `studio-data` (default `../studio-data`), then creates the `renders/`, `backups/` and `tmp/` folders.
- **Routes:**
  - `GET /api/health`: version, database status, FFmpeg version and NVENC encoders, GPU (`nvidia-smi`), render browser path. Slow probes are cached.
  - `POST /api/export`: validates with zod and queues a job. Jobs run **one at a time** (a promise chain), with in-memory job state.
  - `GET /api/export/:id`: job progress (`status`, `frame/totalFrames`, `encoderUsed`, `outputPath`, `error`).
  - `POST /api/open-folder`: opens Explorer with the file selected. **Only paths inside `studio-data/renders`** are allowed.
- **Database:**
  - The pool is created only if `DATABASE_URL` is set.
  - On start it applies pending `db/migrations/*.sql` inside a transaction, tracked in `schema_migrations`.
  - If no database is set up, the app still works and the status bar shows "Database not set up".

## 10. Engine and rendering

- **Scene contract:** `SceneModule { id, name, duration, setup(ctx) → { evaluate(t), resize?, dispose } }`.
  - `evaluate(t)` must set the **whole** state from `t`: no deltas, no `Date`, no `Math.random`.
  - Use `ctx.rng` (seeded, with `fork(label)` for independent streams).
  - Sizes that depend on resolution (for example point sizes) scale with `height/1080`, so 4K matches the preview.
- **Runtime:** `createRuntime(module, {canvas, width, height, seed, quality, preserveDrawingBuffer})` → `renderAt(t)`, `resize`, `gpuInfo`, `dispose`. Pixel ratio is 1 (the caller passes real pixels). WebGL dithering is off.
- **Earth demo:** shader-based procedural planet (fBm continents, ice, specular oceans, night city lights, rim light), cloud layer, back-face atmosphere glow, 3,000–4,500 seeded twinkling stars, 23.4° tilt, 10 s camera dolly. No texture files.
- **Export:**
  - Edge/Chrome headless with `--use-angle=d3d11` uses the RTX GPU.
  - PNG frames are piped to FFmpeg: `h264_nvenc -preset p5 -tune hq -rc vbr -cq {28|21|17}`, or `libx264 -crf {26|20|16}`.
  - Output is `yuv420p` with `+faststart`.
  - File name: `<scene>_<W>x<H>_<fps>fps_<timestamp>.mp4`.
- **Measured speed (RTX 4060):** 1080p ≈ 16 fps (3 s of video in 5.7 s); 4K ≈ 6 fps.
- **Determinism result:** frames match across browser sessions to within ±1 level on ≤0.002% of values. The cause is the GPU driver swapping in an optimized shader build, which is invisible. The test allows max 1 level on ≤0.01% of values (§16).

## 11. Data model

### 11.1 Database configuration

| Setting | Value |
|---|---|
| Server | PostgreSQL 17.5, Windows service `postgresql-x64-17` |
| Host / port | `localhost` / `5432` (local only) |
| Database | `motion_studio` |
| App user | `pms` (owns `motion_studio`; the only account the app uses) |
| App password | **only in `.env`** → `DATABASE_URL=postgres://pms:<password>@localhost:5432/motion_studio`. A random value generated at setup |
| Admin user | `postgres` (the owner's install account). Its password is known only to the owner and is **not stored** by the app. Used only by `scripts/setup-db.ps1` |

**How it's used:**
- Only the server connects (`apps/server/src/db/index.ts`: a `pg` pool from `DATABASE_URL`).
- Pending migrations in `db/migrations/` are applied on start.
- The browser never talks to the database, and no credentials exist in frontend code.

**Where the credentials live:**
- `procedural-motion-studio/.env` holds the real values. It's git-ignored (check with `git check-ignore .env`).
- `.env.example` is the template with placeholders, committed.
- **Never** write a real password into `PROJECT.md`, `docs/`, code or commits (the repo is pushed to GitHub).

**How to configure or reset:**
- Run `scripts/setup-db.ps1`. It asks for the admin password, creates or updates `pms` with a new random password, creates the DB, rewrites `DATABASE_URL` in `.env`, and runs migrations.
- Or edit `DATABASE_URL` in `.env` by hand.
- Restart the app afterwards.

**To view the database in pgAdmin:** host `localhost`, port `5432`, user `pms`, password from `.env`, database `motion_studio`.

### 11.2 Tables and formats

- **PostgreSQL** (`db/migrations/001_init.sql`):
  - `users(id, name, created_at)`
  - `workspaces(id, name, owner_id→users, created_at)`
  - `projects(id, workspace_id→workspaces, name, data_path, created_at, updated_at)`
  - `schema_migrations(version, applied_at)`
  - Seeds a default user "Owner" and workspace "Main".
- **ExportRequest** (`packages/shared`): `{ sceneId, resolution: 720p|1080p|1440p|2160p, aspect: 16:9|9:16|1:1, fps, duration (0.5–600 s), seed, encoder: auto|nvenc|cpu, quality: draft|standard|high }`.
- **Planned formats** (detail in SPEC): `scene.json` + per-part files + `assets/` copies (SPEC §5, v0.2); asset `manifest.json` metadata (SPEC §7.2, v0.3); usage log (SPEC §12, v0.4); training records (SPEC §13).

## 12. Commands

Run these from `procedural-motion-studio/`.

| Task | Command |
|---|---|
| Install | `pnpm install` |
| Run (dev) | `pnpm dev` → UI http://localhost:5173 , API http://localhost:4310 |
| Launch like an app | desktop shortcut **Motion Studio** (`scripts/start-studio.ps1`) |
| Typecheck all | `pnpm typecheck` |
| Unit tests | `pnpm test` |
| Determinism test (needs `pnpm dev` running) | `pnpm test:determinism` |
| Set up database (owner, once) | `powershell -ExecutionPolicy Bypass -File scripts\setup-db.ps1` |
| Apply migrations | `pnpm db:migrate` (also runs automatically when the server starts) |
| Backup (data + DB) | `pnpm backup` → `studio-data/backups/<date>_v<version>/` |
| Regenerate icons | `pnpm icons` |
| Create desktop shortcut | `powershell -ExecutionPolicy Bypass -File scripts\create-desktop-shortcut.ps1` |
| Production build of UI | `pnpm build` |

**Env (`.env`, see `.env.example`):** `DATABASE_URL`, `STUDIO_DATA_DIR` (default `../studio-data`), `SERVER_PORT` (4310), `WEB_URL` (http://localhost:5173), optional `RENDER_BROWSER_PATH`.

**How to extend:**
- **New scene:** create `packages/engine/src/scenes/<name>.ts` implementing `SceneModule`, register it in `scenes/index.ts`, follow the §10 rules, and add a unit test for its state function.
- **New export option:** add it to `packages/shared` (schema + constants), then `packages/rendering/src/ffmpeg.ts` (args), then `ExportPanel.tsx` (UI).
- **New API route:** add a file in `apps/server/src/routes/` and register it in `src/index.ts`. Validate input with a zod schema from `packages/shared`.
- **New DB table:** add a new numbered SQL file in `db/migrations/`. Never edit an applied migration.

---

## 13. Versioning and backups

- **Git** in `procedural-motion-studio/`. A stable version is a tag `vX.Y` plus a `CHANGELOG.md` entry plus `pnpm backup`.
- **GitHub (off-site code backup):** private repo `rahulgghule/procedural-motion-studio`, remote `origin`, branch `main`. Push after each version: `git push origin main --tags`. The GitHub CLI (`gh`) is logged in on this PC.
- **Release steps:**
  1. Tick the checklist and update §2.
  2. Update `CHANGELOG.md`.
  3. Commit.
  4. `git tag -a vX.Y -m "..."`
  5. `git push origin main --tags`
  6. `pnpm backup`
- **Restore code:** `git checkout v0.1`. To run an old version next to the current one: `git worktree add ../pms-v0.1 v0.1`.
- **Restore data:** copy from `studio-data/backups/<snapshot>/studio-data/`; restore the DB with `psql -d <db> -f database.sql`.
- `studio-data/` is **never** in Git. Large files (renders, frames) are never committed.

---

## 14. Version roadmap

Legend: ✅ done · 🟨 in progress · ⬜ not started · `[~]` code ready, waiting on the owner. Full detail per item: SPEC §19.

**MVP = v0.1 → v0.6.** The MVP loop: script + storyboard → shot list (+ cost) → scenes from library + Claude-made assets → Asset Review → manual and prompt editing → timeline with audio → 4K/9:16 export, with token tracking.

### v0.1: Foundation ✅
- [x] pnpm monorepo: `apps/web`, `apps/server`, `packages/{shared,engine,rendering}`
- [x] PostgreSQL: database `motion_studio` with app role `pms` (credentials only in `.env`), `001_init.sql` applied, tested (tables plus seeded Owner/Main; re-running the migration is a no-op)
- [x] Git repository: first commit, tag `v0.1`, pushed to the private GitHub repo
- [x] `PROJECT.md`, `PRODUCT_OVERVIEW.md`, `CHANGELOG.md`, `CLAUDE.md`, `docs/SPEC.md`
- [x] `studio-data/` structure + `pnpm backup` (tested)
- [x] Deterministic runtime `renderAt(t)` with seeded RNG (unit tested)
- [x] Earth + stars test scene in a viewport with timeline scrubbing and playback
- [x] Frame-accurate export → FFmpeg NVENC/CPU → MP4 (tested at 1080p, 4K and 9:16 60 fps)
- [x] Determinism test (passes within ±1 level tolerance)
- [x] Desktop shortcut, app window (Edge `--app` + PWA manifest), F11 full screen, splash screen

**Done when:** you open the app, see the Earth spinning, scrub the timeline, and export an MP4. ✅ (verified 2026-11-26)

### v0.2: Scene format + manual editor 🟨
- [x] **Blender-style dock layout** (SPEC §9.8):
  - split tree, drag-resize splitters, panel type dropdown, duplicate (split right/down), max 6, collapse/restore, close, independent row/column proportions
  - **six-panel "Studio" default**, compact mode with X for small panels, **named saved layouts**, presets, reset
  - 15 unit tests + scripted browser tests
- [x] **Theme polish:** refined surface levels and borders, lucide icons, segmented controls, pro panel headers, transport (frame counter), adaptive timeline, export, status bar, **redesigned top bar** and dropdown menus
- [ ] Scene folder format: `index.html`, `scene.json`, per-part files (background, camera, lighting, particles, objects), `assets/` copies, `history/`
- [ ] Project create/open/save (`studio-data/projects/*`, DB `projects`), Ctrl+S
- [ ] Design system completion: toasts, dialogs, custom dropdown menus, dark/light switch in Settings (buttons, inputs, segmented, tabs are done)
- [ ] Asset Preview monitor panel type + real Inspector (object transform) replacing the v0.1 Properties info panel
- [ ] Select objects; move/rotate/scale gizmos; exact numeric values (drag to change)
- [ ] Keyframes with easing on object tracks; manual edits saved and locked in `scene.json`
- [ ] Undo/redo, autosave, scene history restore, unsaved-changes guard
- [ ] Multi-scene timeline: add, reorder, trim; play all
- [ ] Audio import: voiceover and music clips (trim, move, volume, fade) and mixing into the export
- [ ] Desktop behavior (SPEC §9.7): real menu bar, right-click menus, full shortcut set (W/E/R, J/K/L, Ctrl+Z/S/D), tooltips, window title with project name

**Done when:** you build 3 scenes by hand, edit objects with gizmos and keyframes, play them together with music, save, reopen, and export.

### v0.3: Asset library + Asset Review ⬜
- [ ] Asset metadata schema (SPEC §7.2) in PostgreSQL; asset module = code + `manifest.json` + thumbnail + preview + docs
- [ ] Library browser: thumbnails, zoom, hover preview, search, filters, folders; drag and drop into scenes (copy-on-use)
- [ ] Manual import (GLB, SVG, textures, fonts); automatic thumbnail and preview rendering
- [ ] Asset Review: play, try parameters, edit metadata, rate 1–10, approve/reject with reason, batch actions
- [ ] Versions and variants; promote an edited scene copy to review; review decisions stored as training data

**Done when:** you import, review, rate and approve assets and use them in scenes. Editing a scene copy never changes the original.

### v0.4: Model router + Settings + usage tracking ⬜
- [ ] Settings → Models tab (SPEC §9.5) in Simple mode; model registry (offline + API), test connection, benchmark
- [ ] **Master toggle** (Qwen 3 8B via Ollama ⇄ Gemini Flash), one click in the top bar
- [ ] **Claude via subscription** provider (headless Claude Code CLI, `--model opus`, JSON usage, no tools)
- [ ] Stop-and-ask on failure or limit (Switch & continue / Wait / Cancel)
- [ ] Token and cost log per call; usage dashboard; budgets and warnings; encrypted key storage
- [ ] Per-task routing slots in code (all → Master); full Settings screen structure

**Done when:** both Master options and Claude answer a test call, usage shows tokens and cost, and a forced limit triggers stop-and-ask.

### v0.5: Agents + asset creation ⬜
- [ ] LangGraph.js workflow base; Master agent (prompt refinement, theme injection, file selection); Claude creative agent; librarian agent
- [ ] Sandbox test for generated code; automatic thumbnails; similarity check (text + code + visual hash) with side-by-side compare
- [ ] "Instruct AI" in Asset Review; prompt edits of **single scene parts** (only that file is sent); everything logged to usage and the dataset

**Done when:** "make a purple nebula background" → Claude creates it → it appears in Asset Review next to similar assets → approved → used in a scene via prompt.

### v0.6: Full pipeline + themes = MVP ⬜
- [ ] New project wizard; storyboard → shot list; dry run + cost estimate
- [ ] Contextual asset retrieval and ranking (SPEC §7.6); missing assets auto-created → review
- [ ] Scenes built one by one onto the timeline; theme template editor
- [ ] Full export panel (SPEC §10 main options) + render queue

**Done when:** the MVP loop works on a real 5–10 scene script.

### After the MVP
- **v0.7 Video Review:** per-project review, AI visual review (frames or video), timestamp notes, limited auto-fix.
- **v0.8 Smarter library:** pgvector semantic search, image-embedding similarity, retrieval learning, collections, dependency map, "update available".
- **v0.9 Pro export + polish:** ProRes/AV1/alpha/PNG sequence, platform presets, 16:9↔9:16 reframing, health page, caching, crash recovery, project zip.
- **v1.0 Stable:** hardening, tested backup and restore, training dataset export, complete docs.
- **Future:** v1.1 remote access and login · v1.2 multi-user · v1.3 own LoRA model · v1.4 AI voice and captions · v2.0 product steps.

---

## 15. Decisions log

| Date | Decision |
|---|---|
| 2026-11-26 | Web app on localhost (not .exe); app window via Edge `--app` + PWA; F11 full screen |
| 2026-11-26 | Master model: Qwen 3 8B (local) ⇄ Gemini Flash, one click; Claude Opus 5.5 via subscription CLI; stop-and-ask, no auto-switch |
| 2026-11-26 | Theme "Graphite Pro + Cyan" (SPEC §9.6), reference image in `docs/design-reference/` |
| 2026-11-26 | Render with the **installed Edge/Chrome** via `playwright-core` (no Chromium download) |
| 2026-11-26 | v0.1 scenes are code modules (`packages/engine/src/scenes`); scene folders start in v0.2 |
| 2026-11-26 | Determinism tolerance: ±1 level on ≤0.01% of values (GPU shader-swap rounding) |
| 2026-11-26 | App code and data live in separate folders; `studio-data/` is never in Git |
| 2026-11-26 | Code is backed up to a private GitHub repo (`rahulgghule/procedural-motion-studio`); data is backed up locally with `pnpm backup` |
| 2026-11-26 | DB passwords are never written in docs (the repo is on GitHub). Docs name the DB, host, port and user, and point to `.env` |
| 2026-11-26 | Editor layout = Blender-style split tree, max 6 panels, saved per browser (localStorage). Moves to per-project storage with projects (v0.2) |

## 16. Known issues

- **GPU rounding:** frames can differ by 1 level on a handful of pixels between browser sessions (driver shader optimization). Invisible, but not byte-identical. A 6-frame warm-up in `render/main.ts` reduces it.
- **Export transfer:** frames travel as base64 PNG, so 4K is ≈6 fps. A faster raw-pixel path is possible later (v0.9).
- **Job state:** export jobs are kept in memory (lost when the server restarts). They move to the DB with the render queue (v0.6).
- **Layout storage:** the current layout and named saved layouts live per browser (localStorage), not in the DB or per project yet (planned with projects). Panel type uses a native dropdown (a custom menu comes with the design-system item).
- **Compact mode** unmounts a panel's content while it's too small. A Viewport rebuilds its preview when enlarged again (no data is lost).

## 17. Session log

- **2026-11-26:** Planning finished (SPEC). Built v0.1:
  - monorepo, deterministic engine + procedural Earth scene, editor shell (top bar, viewer, timeline, export panel, status bar, splash), export pipeline (Edge headless → FFmpeg NVENC)
  - DB layer + migration, backup, launcher + desktop shortcut, icons, docs
  - Tested: typecheck, 8 unit tests, determinism (pass with tolerance), exports at 1080p30 (NVENC), 4K30 (NVENC) and 1080×1920 60 fps (CPU), UI export button, backup
  - Committed, tagged `v0.1`, and pushed to the private GitHub repo
  - Database connected: role `pms` + DB `motion_studio` (they already existed from an earlier setup run; the role got a new password, stored in `.env`), migration applied, status bar shows "Database connected". **v0.1 ✅ Done**
  - **Next:** start v0.2
- **2026-11-26 (v0.2 start):**
  - Documented the DB configuration (§11.1)
  - Built the Blender-style dock layout (split tree, splitters, type dropdown, duplicate, collapse, close, max 6, presets, saved per browser) and moved panels onto a shared `EditorContext`
  - Polished the theme (tokens, lucide icons, segmented controls, headers, transport, timeline)
  - Fixed: collapsed panels left empty space (normalized flex weights)
  - Tested: typecheck, 19 unit tests, and a scripted browser test (presets, 6-panel limit, collapse/expand, close, type change, resize ±px and clamp, save across reload)
  - **Next v0.2 item:** scene folder format
- **2026-11-26 (UI corrections):**
  - Six-panel "Studio" default (layout storage key bumped to v2)
  - Compact mode with an always-visible X / Remove for small panels
  - Named saved layouts (Layouts menu: presets, saved, save, reset)
  - Redesigned top bar (3 groups, underline tabs, no version pill)
  - Adaptive timeline ruler and track headers; frame counter in the transport (the GPU name moved to the status bar only)
  - Tested: 23 unit tests, plus scripted browser checks (default 6 panels, tiny → X → remove, save/restore after reload, empty-name error, reset)
