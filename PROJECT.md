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
| change the database or a data format | §11 Data model (DB changes need a new file in `db/migrations/`) |
| change a command, port or env variable | §12 |
| make a design decision | §15 Decisions |
| find a bug you can't fix now | §16 Known issues |
| end a session | add 1–3 lines to §17 Session log, and update §2 |

**Style rules:**
- Keep it **short**: bullets and tables, no essays.
- If a section grows past ~60 lines, move the detail to `docs/` and leave a 2-line summary plus a link.
- Write facts about the **real code**, with paths. Planned items stay in §14 only.
- Bump `APP_VERSION` (`packages/shared/src/index.ts`) and every `package.json` `version` when a version starts (`X.Y.0-dev`) and at release (`X.Y.0`).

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
| **Current version** | **v0.2.0**: Scene format + manual editor. All 12 items built and tested; the "Done when" test passes (2026-11-26) |
| **v0.2 state** | ✅ Done. Released: tagged `v0.2`, pushed to GitHub, backed up (2026-11-26) |
| **Next version** | **v0.3**: Asset library + Asset Review (§14) |
| **Last stable tag** | `v0.2` (2026-11-26) · earlier: `v0.1` |
| **Remote** | GitHub, private: `rahulgghule/procedural-motion-studio` (code only; `studio-data/` stays local) |
| **Last updated** | 2026-11-26 (v0.2 build session) |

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
1. **Deterministic:** a scene is a pure function of (scene data, time, seed, size). Preview = export = re-render later.
2. **Reuse the engine and assets, never lock creativity.** The library is a toolbox, not fixed templates.
3. **Separate parts:** object / behavior / camera / style / timeline. A scene is saved as separate part files.
4. **Small context:** AI receives only the part file it needs, never the whole project.
5. **Copy-on-use:** a scene records copies of the asset manifests it uses, so library originals are never changed by a scene.
6. **Asset quality first:** nothing enters the library without review, metadata, rating and approval (v0.3).
7. **Every decision becomes training data** (ratings, approvals, edits), for future fine-tuning.
8. **Provider-independent AI.** Models are added and switched in Settings (v0.4).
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
- **Look:** "Graphite Pro + Cyan" pro-editor theme (SPEC §9.6), Blender-style dock layout (SPEC §9.8), desktop feel (SPEC §9.7).

**Non-goals (for now):** training a custom model before the data exists; a vector database before metadata search is measured; thousands of fixed camera clips; an .exe installer; auto-switching models; AI voiceover.

---

## 4. Technology stack

| Area | Choice (version) | Why |
|---|---|---|
| Language | TypeScript 5.9 (strict) everywhere | One language and shared types |
| Packages | pnpm 9.15 workspaces (monorepo) | Clear modules in one repo |
| UI | React 18.3 + Vite 5.4 | Editor interface (React does **not** render the 3D scene) |
| State | React context + `immer` 10 (immutable edits, undo history reducer) | Pure, testable project operations |
| Icons | lucide-react 0.460 (outline, MIT) | Consistent professional icon set |
| 3D/2D engine | Three.js 0.170: custom deterministic runtimes + `TransformControls` (gizmos) | Scene rendering, shaders, manual editing |
| Fonts | Inter + JetBrains Mono via `@fontsource` (offline) | Design system |
| Server | Node 22 + Fastify 5 (+ `tsx` to run TypeScript) | API, project storage, jobs, later agents |
| Database | PostgreSQL 17 via `pg` 8 (SQL migrations) | Users, workspaces, project index; later assets and usage |
| Render harness | `playwright-core` 1.49 driving the **installed Edge/Chrome** | Headless, frame-accurate capture |
| Encoding | FFmpeg 8: PNG pipe → H.264 (**NVENC** or libx264) + AAC audio mix (`filter_complex`) | MP4 output |
| Audio | Web Audio API (preview), ffprobe + ffmpeg (duration, waveform peaks) | Voice and music clips |
| Validation | zod 3 (shared schemas; the server validates every saved project) | Never trust client data |
| Tests | vitest 2 (shared, engine, rendering, web) + `test:determinism` script | Pure logic + determinism |
| Planned | LangGraph.js (v0.5), Ollama, Gemini, Claude CLI (v0.4), pgvector (v0.8) | See §14 |

**Hardware target:** Windows 11, NVIDIA RTX 4060 Laptop (8 GB VRAM), NVENC (H.264/HEVC/AV1).

---

## 5. Architecture

```
Browser window (Edge --app, F11)
 └─ apps/web (React)
      Providers: Toast → Dialog → ContextMenu → ProjectProvider (store, undo, autosave) → EditorProvider (time, selection, actions, shortcuts)
      Shell: TopBar (menu bar, project menu, workspace tabs, undo/redo, Layouts, Export) · DockArea (up to 6 panels) · StatusBar
      Panels: Viewport · Timeline · Inspector · Asset library · Asset preview · Export · AI chat (placeholder)
      Viewport/preview use packages/engine createDocRuntime (WebGL on the RTX GPU)
      │  /api/* ──(Vite proxy)──► apps/server (Fastify, 127.0.0.1:4310)
      │                            ├─ /api/projects…   → projects/store.ts (studio-data/projects/<id>/ part files) + DB mirror
      │                            ├─ /api/projects/:id/audio → projects/audio.ts (save, ffprobe, peaks)
      │                            ├─ /api/export      → routes/exportJobs.ts → packages/rendering
      │                            └─ /api/health      → system/probe.ts
packages/rendering ── headless Edge ──► apps/web/render.html?project=<id> (same engine)
      for frame i: renderFrame(t = i/fps) → PNG → FFmpeg (+ audio clips via filter_complex) → MP4
```

**Edit flow:**
1. A UI action calls `store.apply(op, key)` with a pure op from `project/ops.ts`.
2. The undo reducer (`project/history.ts`) records it; the same `key` within 800 ms counts as one step (so a drag is one undo).
3. Autosave runs 1.5 s later: `PUT /api/projects/:id`. The server validates with zod and writes the part files and history snapshots.

**Preview flow:**
1. `EditorProvider.time` (global) is turned into a scene and local time with `locate()`.
2. The Viewport calls `runtime.setDoc(scene)` (it only rebuilds what changed), then `renderAt(local)`.

**Export flow:**
1. The project is saved first.
2. `POST /api/export {projectId}`; the server reads the project from disk and builds the audio mix.
3. The render page draws every frame of every scene; FFmpeg encodes video and audio together.

---

## 6. Folder structure

```
Automating Youtube/
├── procedural-motion-studio/            ← APP CODE (Git repo)
│   ├── PROJECT.md · PRODUCT_OVERVIEW.md · CHANGELOG.md · CLAUDE.md · README.md
│   ├── docs/SPEC.md · docs/design-reference/
│   ├── apps/web/src/
│   │   ├── App.tsx  main.tsx  render/main.ts (headless render page)
│   │   ├── project/   (ops.ts, history.ts, ProjectContext.tsx: store, undo, autosave)
│   │   ├── editor/    (EditorContext.tsx: time, selection, actions, shortcuts; audioPreview.ts)
│   │   ├── dock/      (Blender-style layout: layoutTree, DockArea, PanelFrame, presets, saved layouts)
│   │   ├── panels/    (SceneViewer, Timeline, Inspector, ExportPanel, AssetPreview, Placeholder/{Assets,Ai})
│   │   ├── layout/    (TopBar, MenuBar, ProjectMenu, LayoutMenu, StatusBar, Splash)
│   │   ├── ui/        (Toast, Dialog, ContextMenu, MenuList, Popover, ScrubInput, Segmented, theme, Icon)
│   │   └── styles/    (tokens.css, app.css, editor.css)
│   ├── apps/server/src/ (index, config, routes/{exportJobs,projects}, projects/{store,audio}, db/, system/, scripts/)
│   ├── packages/shared/src/  (index.ts export schema; scene/: types, keyframes, timeline, assets, templates, schema)
│   ├── packages/engine/src/  (rng, runtime (code scenes), docRuntime (data scenes), assets/, scenes/, shaders/)
│   ├── packages/rendering/src/ (browser, ffmpeg, audioMix, exportVideo)
│   ├── db/migrations/ · scripts/
└── studio-data/                         ← YOUR DATA (not in Git; `pnpm backup`)
    ├── projects/<id>/                   ← one folder per project (format: §11.2)
    ├── renders/  backups/  tmp/
    └── library/  review-queue/  themes/  datasets/   (filled from v0.3+)
```

---

## 7. Feature → file map

| Feature | Files |
|---|---|
| App version | `packages/shared/src/index.ts` (`APP_VERSION`), all `package.json` |
| Export request schema, resolutions, fps | `packages/shared/src/index.ts` (`ExportRequestSchema`, `frameSize`) |
| Scene/project data types | `packages/shared/src/scene/types.ts` |
| Keyframe sampling, easing, upsert | `packages/shared/src/scene/keyframes.ts` |
| Timeline math (scene layout, locate time) | `packages/shared/src/scene/timeline.ts` |
| Built-in asset definitions (params, manifests) | `packages/shared/src/scene/assets.ts` |
| Scene templates, new project, ids, slugs | `packages/shared/src/scene/templates.ts` |
| Server validation of saved projects | `packages/shared/src/scene/schema.ts` |
| Data-driven scene runtime (setDoc, renderAt, pick, draw) | `packages/engine/src/docRuntime.ts` |
| Built-in asset implementations | `packages/engine/src/assets/{objects,backgrounds,particles}.ts`, registry `assets/index.ts` |
| Code-scene runtime + Earth demo (tests) | `packages/engine/src/runtime.ts`, `scenes/earthDemo.ts` (also holds the shared Earth/star shaders) |
| Seeded RNG, noise shader | `packages/engine/src/rng.ts`, `shaders/noise.ts` |
| **Project edits** (scenes, objects, transforms, keys, camera, audio) | `apps/web/src/project/ops.ts` (+ `ops.test.ts`) |
| Undo/redo history (coalescing) | `apps/web/src/project/history.ts` (+ test) |
| Project store: load/open/create, autosave, unsaved guard, window title, audio import, history restore | `apps/web/src/project/ProjectContext.tsx` |
| Editor state: time, playback, selection, gizmo mode, actions, keyboard shortcuts | `apps/web/src/editor/EditorContext.tsx` |
| Audio preview playback | `apps/web/src/editor/audioPreview.ts` |
| Viewport: picking, gizmos (W/E/R), drop assets, right-click | `apps/web/src/panels/SceneViewer/SceneViewer.tsx` |
| Timeline: scene clips (reorder, trim), key rows (drag, easing), audio tracks (move, trim, drop import) | `apps/web/src/panels/Timeline/Timeline.tsx` |
| Inspector (object, scene, camera, lighting, background, particles, history, audio clip, keyframe) | `apps/web/src/panels/Inspector/InspectorPanel.tsx`, `fields.tsx` |
| Asset library panel (built-ins: search, categories, add, drag) | `apps/web/src/panels/Placeholder/AssetsPanel.tsx` |
| Asset preview panel | `apps/web/src/panels/AssetPreview/AssetPreviewPanel.tsx` |
| Export panel (project output, encoding, range) + job polling | `apps/web/src/panels/ExportPanel/ExportPanel.tsx`, `useExport.ts` |
| Dock layout (split tree, presets, saved layouts, compact mode) | `apps/web/src/dock/*` (`layoutTree.ts` + tests, `useLayout.ts`, `savedLayouts.ts`, `presets.ts`, `DockArea.tsx`, `PanelFrame.tsx`, `panelRegistry.tsx`) |
| Menu bar (File/Edit/View/Scene/Timeline/Help) | `apps/web/src/layout/MenuBar.tsx` |
| Project menu (switch, new, rename) | `apps/web/src/layout/ProjectMenu.tsx` |
| Top bar, Layouts menu, status bar (save state), splash | `apps/web/src/layout/{TopBar,LayoutMenu,StatusBar,Splash}.tsx` |
| Toasts, dialogs (prompt/confirm/info), right-click menus, menu items | `apps/web/src/ui/{Toast,Dialog,ContextMenu,MenuList,Popover}.tsx` |
| Drag-to-change number field, segmented control, theme switch | `apps/web/src/ui/{ScrubInput,Segmented}.tsx`, `ui/theme.ts` |
| Design tokens, base styles, editor component styles | `apps/web/src/styles/{tokens,app,editor}.css` |
| Headless render page (project or code scene; `view=1` live) | `apps/web/render.html`, `apps/web/src/render/main.ts` |
| API client | `apps/web/src/api/client.ts` |
| Server entry, config, env | `apps/server/src/index.ts`, `config.ts`, `.env.example` |
| Project storage on disk + DB mirror + history snapshots | `apps/server/src/projects/store.ts` |
| Audio upload (validation, ffprobe, peaks) | `apps/server/src/projects/audio.ts` |
| Project API routes | `apps/server/src/routes/projects.ts` |
| Export jobs (project or code scene), open folder | `apps/server/src/routes/exportJobs.ts` |
| Audio mix filter graph | `packages/rendering/src/audioMix.ts` (+ test) |
| Browser capture, FFmpeg pipe, export orchestration | `packages/rendering/src/{browser,ffmpeg,exportVideo}.ts` |
| Health checks, DB pool + migrations, determinism test | `apps/server/src/system/probe.ts`, `db/`, `scripts/determinism.ts` |
| Scripts: DB setup, backup, launcher, shortcut, icons | `scripts/*` |

---

## 8. Frontend (how it works)

- **Providers:** `App.tsx` wraps Toast → Dialog → ContextMenu → `ProjectProvider` → `EditorProvider` → `Shell` (TopBar, DockArea, StatusBar).
- **Project store** (`ProjectContext`):
  - On start it opens the last project (localStorage `pms.lastProject`), else the newest, else creates "My first project".
  - `apply(op, key)` goes through the undo reducer. **Autosave** runs 1.5 s after the last edit.
  - A `beforeunload` guard warns about unsaved changes; the window title shows `● Name` while dirty.
- **Editor state** (`EditorContext`):
  - Global `time` with real-time playback (stops at the end). `locate()` gives `currentScene` and `localTime`.
  - `selection`: none | scene | object | camera | audio | key. `gizmo`: translate / rotate / scale.
  - `exportOpts`, `previewAsset`, and **`actions`** (add/duplicate/delete scene, add asset, delete/duplicate selection, import audio, new project, export, shortcuts). Menus, shortcuts and right-click menus all use these actions.
- **Viewport:**
  - One `createDocRuntime` per viewport; `setDoc` on every edit.
  - **Click** picks an object (raycast); `TransformControls` attaches to the selected object.
  - On `objectChange` it calls `setTransform` (auto-key if the property is animated). The gizmo's `change` event only calls `draw()` (re-evaluating there would reset the drag).
  - Accepts dragged assets (`application/x-pms-asset`).
- **Inspector:** fields use `ScrubInput` (drag left/right, click to type) and ◆ key buttons (add or remove a key at the playhead). Rotation is shown in degrees and stored in radians.
- **Timeline:**
  - Pixels per second are fit to width (adaptive ruler).
  - Drags are window-level and snap to frames; the scale is frozen during a drag.
  - Rows: Scenes, key rows (selected object's position/rotation/scale, or the camera when a scene is selected), Voice, Music.
- **Shortcuts:** see `SHORTCUTS` in `EditorContext.tsx` (Space, J/K/L, ←/→, Home/End, W/E/R, Esc, Del, Ctrl+D/Z/Y/S/E, F11).
- **Dock layout:** SPEC §9.8 (split tree, ≤6 panels, saved layouts, compact mode). Panel types: Viewport, Timeline, Export, Asset library, Asset preview, Inspector, AI chat.
- **Styling:** CSS variables only (`tokens.css`); dark/light via `<html data-theme>` (View menu, localStorage `pms.theme`).

## 9. Backend (how it works)

- **Fastify** on `127.0.0.1:4310` (localhost only); Vite proxies `/api`. `config.ts` loads `.env` and resolves `studio-data`.
- **Projects API** (`routes/projects.ts`):

  | Route | Does |
  |---|---|
  | `GET /api/projects` | List projects |
  | `POST /api/projects {name}` | Create (slug id + default Earth scene) |
  | `GET /api/projects/:id` | Read (assembled from part files) |
  | `PUT /api/projects/:id` | Validate (zod) and write; deleted scenes' folders are removed |
  | `GET /api/projects/:id/scenes/:sid/history` and `…/history/:file` | List snapshots / read one |
  | `POST /api/projects/:id/audio` | Upload: raw body, `x-filename` header, mp3/wav/m4a/aac/ogg/opus/flac, ≤500 MB → `{file, duration, peaks}` |
  | `GET /api/projects/:id/file?path=…` | Stream a file; the path must stay inside the project folder |

- **Export API:**
  - `POST /api/export` with `{projectId, …output, encoder, quality}` (whole timeline + audio), or `{sceneId, duration, seed, …}` (code scene, used by tests).
  - Jobs run one at a time and are kept in memory; poll with `GET /api/export/:id`.
  - `POST /api/open-folder` only allows paths inside `renders/`.
- **DB:** the pool exists only if `DATABASE_URL` is set; migrations run on start. `store.ts` mirrors each project in the `projects` table (best effort: the folder is the source of truth).

## 10. Engine and rendering

- **Data scenes** (`docRuntime.ts`):
  - Built from a `SceneDoc`. Background, particles and objects come from `ASSET_IMPL`.
  - `setDoc` reconciles: `setParams` updates in place when possible, otherwise the asset is rebuilt. A seed change rebuilds everything.
  - Each object gets RNG `createRng(seed).fork("obj:"+id)`, so adding an object never changes another one.
  - `renderAt(t)`: lighting (sun from azimuth/elevation), camera (keys for position/target), each object's transform from base or keys (`sampleVec3`), then `asset.update(t, env)`.
- **Asset contract** (`assets/types.ts`): `factory(ctx, params) → { root, update(t, env), setParams?(p): boolean, dispose() }`. `env.pxScale = height/1080` keeps point sizes equal at 4K.
- **Built-in assets:**
  - Objects: earth, planet, sphere, box, torus, ring.
  - Backgrounds: starfield, nebula, solid.
  - Particles: dust.
  - Metadata and parameters live in `shared/scene/assets.ts`.
- **Determinism rules:** no `Math.random`/`Date` in scenes; state is a function of `t`; WebGL dithering is off; the render page warms up shaders. The test passes within ±1 level (§16).
- **Export:**
  - Edge headless (`--use-angle=d3d11`) renders on the RTX GPU.
  - Video: PNG frames → FFmpeg `h264_nvenc` (cq 28/21/17) or `libx264` (crf 26/20/16).
  - Audio: `buildAudioMix()` trims (`atrim`), sets volume, fades (`afade`), positions each clip (`adelay`), mixes them (`amix normalize=0`) and pads or trims to the exact video length. Encoded as AAC 192k.
- **Measured (RTX 4060):** 1080p ≈ 16 fps render; a 3-scene 19 s project with audio exports correctly (570 frames, AAC stereo).

## 11. Data model

### 11.1 Database configuration

| Setting | Value |
|---|---|
| Server | PostgreSQL 17.5, Windows service `postgresql-x64-17` |
| Host / port | `localhost` / `5432` (local only) |
| Database | `motion_studio` |
| App user | `pms` (owns `motion_studio`; the only account the app uses) |
| App password | **only in `.env`** → `DATABASE_URL=postgres://pms:<password>@localhost:5432/motion_studio` (random, generated at setup) |
| Admin user | `postgres` (owner's install account). Its password is known only to the owner, **not stored** by the app; used only by `scripts/setup-db.ps1` |

- Only the server connects (`apps/server/src/db/index.ts`). The browser never touches the DB, and no credentials exist in frontend code.
- `.env` is git-ignored; `.env.example` is the template. **Never** write a real password into docs, code or commits (the repo is on GitHub).
- **Reset:** run `scripts/setup-db.ps1` (new random `pms` password, rewrites `.env`, runs migrations), or edit `.env`. Then restart.
- **pgAdmin:** host `localhost`, port `5432`, user `pms`, password from `.env`, database `motion_studio`.

### 11.2 Project folder (`studio-data/projects/<id>/`)

```
project.json                 ProjectDoc: name, output {resolution, aspect, fps}, scenes [ids in order], audio [AudioClip]
audio/<file>                 imported audio (safe unique names)
scenes/<sceneId>/
  scene.json                 { version, id, name, duration, seed, parts[] }
  background.json            { asset, params }
  camera.json                { position, target, fov, tracks {position?, target?} }
  lighting.json              { sunAzimuth, sunElevation, sunIntensity, ambient, color }
  particles.json             { enabled, asset, params }
  objects.json               { objects: [{ id, name, asset, params, transform {position, rotation(rad), scale},
                               tracks {position?, rotation?, scale?: Key[]}, locked, visible }] }
  assets/<assetId>/manifest.json   copy of the asset manifest when first used (copy-on-use record)
  history/<timestamp>.json   full scene snapshot each time the scene changes on save (last 30)
  index.html                 loader: opens the scene in render.html?…&view=1 (app must be running)
```

- **Keyframe:** `{ t (scene-local s), v [x,y,z], ease: linear|easeIn|easeOut|easeInOut|step }`. The ease shapes the segment to the next key.
- **AudioClip:** `{ id, name, file "audio/…", track voice|music, start, offset (trim-in), duration, sourceDuration, volume 0–2, fadeIn, fadeOut, peaks[≤2000] }`.
- **In memory:** `ProjectState = { project: ProjectDoc, scenes: Record<id, SceneDoc> }`. Validation: `ProjectStateSchema` (`shared/scene/schema.ts`).
- **DB tables** (`db/migrations/001_init.sql`): `users`, `workspaces`, `projects(workspace_id, name, data_path, …)`, `schema_migrations`. Seeded with Owner / Main.

---

## 12. Commands

Run these from `procedural-motion-studio/`.

| Task | Command |
|---|---|
| Install | `pnpm install` |
| Run (dev) | `pnpm dev` → UI http://localhost:5173 , API http://localhost:4310 |
| Launch like an app | desktop shortcut **Motion Studio** (`scripts/start-studio.ps1`) |
| Typecheck all | `pnpm typecheck` |
| Unit tests (shared, engine, rendering, web) | `pnpm test` |
| Determinism test (needs `pnpm dev` running) | `pnpm test:determinism` |
| Set up database (owner, once) | `powershell -ExecutionPolicy Bypass -File scripts\setup-db.ps1` |
| Apply migrations | `pnpm db:migrate` (also automatic on server start) |
| Backup (data + DB) | `pnpm backup` → `studio-data/backups/<date>_v<version>/` |
| Regenerate icons / create desktop shortcut | `pnpm icons` / `powershell -ExecutionPolicy Bypass -File scripts\create-desktop-shortcut.ps1` |

**Env (`.env`):** `DATABASE_URL`, `STUDIO_DATA_DIR` (default `../studio-data`), `SERVER_PORT` (4310), `WEB_URL` (http://localhost:5173), optional `RENDER_BROWSER_PATH`.

**How to extend:**
- **New built-in asset:**
  1. Add its definition (id, category, params with defaults) to `shared/scene/assets.ts`.
  2. Write its factory in `engine/src/assets/*.ts` (deterministic `update(t)`, `setParams` where cheap).
  3. Register it in `assets/index.ts`, and add an icon in `AssetsPanel.tsx`.
- **New project edit:** add a pure function to `project/ops.ts` with a test in `ops.test.ts`. Call it with `store.apply(op, key)`, using a `key` for drag-like edits.
- **New scene template:** add it to `SCENE_TEMPLATES` in `shared/scene/templates.ts`.
- **New panel type:** add it to `PANEL_TYPES` (`dock/layoutTree.ts`) and `PANELS` (`dock/panelRegistry.tsx`).
- **New API route:** add it in `apps/server/src/routes/`, register it in `src/index.ts`, and validate the input with zod.
- **New DB table:** add a new numbered SQL file in `db/migrations/`. Never edit an applied migration.

---

## 13. Versioning and backups

- **Git** in `procedural-motion-studio/`. A stable version is a tag `vX.Y` plus a `CHANGELOG.md` entry plus `pnpm backup`.
- **GitHub (off-site code backup):** private repo `rahulgghule/procedural-motion-studio`, remote `origin`, branch `main`. The GitHub CLI (`gh`) is logged in on this PC.
- **Release steps:**
  1. Tick the checklist and update §2.
  2. Update `CHANGELOG.md`.
  3. Commit.
  4. `git tag -a vX.Y -m "…"`
  5. `git push origin main --tags`
  6. `pnpm backup`
- **Restore code:** `git checkout v0.1`. To run an old version next to the current one: `git worktree add ../pms-v0.1 v0.1`.
- **Restore data:** copy from `studio-data/backups/<snapshot>/studio-data/`; restore the DB with `psql -d <db> -f database.sql`.
- `studio-data/` is **never** in Git. Large files (renders, frames) are never committed.

---

## 14. Version roadmap

Legend: ✅ done · 🟨 in progress · ⬜ not started · `[~]` code ready, waiting on the owner. Full detail per item: SPEC §19.

**MVP = v0.1 → v0.6.** The MVP loop: script + storyboard → shot list (+ cost) → scenes from library + Claude-made assets → Asset Review → manual and prompt editing → timeline with audio → 4K/9:16 export, with token tracking.

### v0.1: Foundation ✅ (tag `v0.1`)
Monorepo, PostgreSQL + migration, Git + GitHub, docs, `studio-data` + backup, deterministic runtime, Earth test scene, frame-accurate NVENC export (1080p/4K/9:16), determinism test, desktop shortcut + app window + F11 + splash.

### v0.2: Scene format + manual editor ✅ (tag `v0.2`)
- [x] **Blender-style dock layout:** split tree, splitters, panel type dropdown, duplicate, ≤6 panels, collapse, close, six-panel "Studio" default, compact mode with X, named saved layouts
- [x] **Theme polish:** surfaces, lucide icons, segmented controls, top bar, adaptive timeline ruler
- [x] **Scene folder format:** `scene.json` + part files (background, camera, lighting, particles, objects), `assets/*/manifest.json` copies, `history/` snapshots, `index.html` loader
- [x] **Projects:** create, open, rename, autosave (1.5 s) + Ctrl+S, DB `projects` mirror, project menu
- [x] **Design system completion:** toasts, dialogs (prompt/confirm/info), dropdown menus, right-click menus, dark/light switch (View menu). The panel-type picker stays a native select
- [x] **Asset preview panel + Inspector** (object, scene, camera, lighting, background, particles, audio, keyframe)
- [x] **Select objects** (click/raycast); **move/rotate/scale gizmos** (W/E/R); drag-to-change numeric fields
- [x] **Keyframes with easing** on object and camera tracks; auto-key; manual edits saved in `objects.json`; `locked` flag
- [x] **Undo/redo** (100 steps, drags coalesced), autosave, scene history restore, unsaved-changes guard
- [x] **Multi-scene timeline:** add (templates), reorder (drag), trim (drag edge), duplicate, delete, rename; play all
- [x] **Audio import:** voice and music tracks, waveform, move, trim both edges, volume, fades, drop files; Web Audio preview; **mixed into the export**
- [x] **Desktop behavior:** menu bar with shortcuts, right-click menus (viewport, scenes, keys, audio), full shortcut set, tooltips (native titles), window title with project name and dirty dot

**Done when:** you build 3 scenes by hand, edit objects with gizmos and keyframes, play them together with music, save, reopen, and export. ✅ Verified 2026-11-26 by a scripted run: 3 scenes; sphere keyed at 0 s and 2 s; Earth moved with the gizmo; voice clip imported; undo/redo; autosave; reload; 19 s 1080p export with AAC audio (570 frames).

### v0.3: Asset library + Asset Review ⬜
- [ ] Asset metadata schema (SPEC §7.2) in PostgreSQL; asset module = code + `manifest.json` + thumbnail + preview + docs (folders in `studio-data/library/`)
- [ ] Library browser: rendered thumbnails, zoom, hover preview, search, filters, folders; drag and drop into scenes (copy-on-use into the scene's `assets/`)
- [ ] Manual import (GLB, SVG, textures, fonts); automatic thumbnail and preview rendering
- [ ] Asset Review: play, try parameters, edit metadata, rate 1–10, approve/reject with reason, batch actions
- [ ] Versions and variants; promote an edited scene copy to review; review decisions stored as training data
- [ ] Assets workspace tab (full-screen library + Review queue)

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
- [ ] "Instruct AI" in Asset Review; prompt edits of **single scene part files** (only that file is sent); AI respects `locked` objects; everything logged to usage and the dataset

**Done when:** "make a purple nebula background" → Claude creates it → it appears in Asset Review next to similar assets → approved → used in a scene via prompt.

### v0.6: Full pipeline + themes = MVP ⬜
- [ ] New project wizard; storyboard → shot list; dry run + cost estimate
- [ ] Contextual asset retrieval and ranking (SPEC §7.6); missing assets auto-created → review
- [ ] Scenes built one by one onto the timeline; theme template editor
- [ ] Full export panel (SPEC §10 main options) + render queue (jobs stored in the DB)

**Done when:** the MVP loop works on a real 5–10 scene script.

### After the MVP
- **v0.7 Video Review:** per-project review, AI visual review (frames or video), timestamp notes, limited auto-fix.
- **v0.8 Smarter library:** pgvector semantic search, image-embedding similarity, retrieval learning, collections, dependency map, "update available".
- **v0.9 Pro export + polish:** ProRes/AV1/alpha/PNG sequence, platform presets, 16:9↔9:16 reframing, health page, caching, crash recovery, project zip, timeline zoom.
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
| 2026-11-26 | Determinism tolerance: ±1 level on ≤0.01% of values (GPU shader-swap rounding) |
| 2026-11-26 | App code and data live in separate folders; `studio-data/` is never in Git; code is backed up to private GitHub |
| 2026-11-26 | DB passwords are never written in docs; docs name the DB, host, port and user, and point to `.env` |
| 2026-11-26 | Editor layout = Blender-style split tree, max 6 panels, saved per browser |
| 2026-11-26 | **Scenes are data** (`scene.json` + JSON part files) interpreted by `docRuntime`; per-part *code* modules come with library and AI assets (v0.3/v0.5). The v0.1 code scene (`earthDemo`) stays for the determinism test |
| 2026-11-26 | All edits are pure `immer` ops + an undo reducer; ids are generated outside the reducer (StrictMode-safe) |
| 2026-11-26 | Autosave on (1.5 s debounce); the server validates every save with zod and keeps 30 history snapshots per scene |
| 2026-11-26 | Export reads the project from disk (it saves first), so what is exported = what is saved |

## 16. Known issues

- **GPU rounding:** frames can differ by 1 level on a handful of pixels between browser sessions (driver shader optimization). Invisible, but not byte-identical. A warm-up in `render/main.ts` reduces it.
- **Export speed:** frames travel as base64 PNG (1080p ≈ 16 fps, 4K ≈ 6 fps). A faster raw-pixel path is possible later (v0.9).
- **Export jobs** are kept in memory (lost when the server restarts). They move to the DB with the render queue (v0.6).
- **Layouts and the theme** are saved per browser (localStorage), not per project yet.
- **Gizmo editing** uses the scene's own camera view. There's no free editor camera or orbit navigation yet, and no box/multi-select.
- **Timeline:** always fit-to-width (no zoom/scroll yet; planned v0.9). Key rows show only the selected object or camera.
- **Undo history** lives in memory (lost on reload); saved scene history snapshots remain.
- **Built-in assets only:** library and AI assets come in v0.3/v0.5. Asset cards use icons, not rendered thumbnails.
- **Compact panel mode** unmounts panel content while too small (a Viewport rebuilds its preview when enlarged).
- **Audio preview** (Web Audio) and export (FFmpeg) use the same clip settings but can differ slightly in fade curve shape.

## 17. Session log

- **2026-11-26 (v0.1):** built the foundation (engine, editor shell, NVENC export, DB, backup, launcher, docs). Tagged `v0.1` and pushed to private GitHub. Database `motion_studio` connected.
- **2026-11-26 (v0.2 start):** Blender-style dock layout, theme polish, DB configuration docs, six-panel default, compact mode, saved layouts, top bar redesign.
- **2026-11-26 (v0.2 finish):**
  - Data-driven scenes (`docRuntime`, 10 built-in assets) and project storage (part files, manifests, history, DB mirror, audio upload)
  - Project store with undo/autosave; editor actions and shortcuts
  - Viewport picking + gizmos; Inspector; asset library and preview panels
  - Multi-scene timeline with keys and audio; export with audio mix
  - Menu bar, project menu, toasts, dialogs, context menus, light theme
  - Fixed: gizmo drag reset by re-evaluation (added `draw()`), timeline width measured before load, stale gizmo attachment
  - Tested: typecheck, 47 unit tests, determinism, scripted end-to-end run (§14 v0.2 "Done when")
  - Released: commit, tag `v0.2`, push to GitHub, `pnpm backup`
  - **Next:** v0.3 (Asset library + Asset Review)
