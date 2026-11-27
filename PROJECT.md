# PROJECT.md: Extral Studio (master file)

> **Name:** the app is called **Extral Studio** (renamed from "Motion Studio" on 2026-11-26). The repository, package scope `@pms/*` and the database `motion_studio` keep their old names.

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
| **Current version** | **v0.6.0 (built, not tagged)**: Full pipeline + themes = MVP, plus the v0.4/v0.5 work (all committed locally; tags and push wait for the owner) |
| **v0.3 state** | ✅ Released 2026-11-26 (tag `v0.3`, pushed, backed up) |
| **v0.4 state** | 🟡 Built: registry, encrypted keys, providers (Ollama, LM Studio, Gemini, OpenAI-compatible, Claude CLI), router with stop-and-ask, usage log + dashboard + budgets, Settings screen, top-bar Master toggle and usage chip, working AI chat. Typecheck clean, 63 tests, browser run. **Blocked on the owner:** install Ollama + `qwen3:8b`, add a Gemini API key, sign in the Claude CLI once (`claude` → `/login`); then run the "Done when" check and release |
| **v0.5 state** | 🟡 Built: code assets (SDK, safety check, engine runtime, storage, copy-on-use), sandbox test + thumbnail, similarity check + compare, LangGraph create-asset workflow with auto-fix, Instruct AI, scene-part edits by prompt in the AI chat, error boundaries. Typecheck clean, 73 tests; a hand-written "Purple nebula" passed the whole pipeline. **AI steps not run yet:** no model answers on this PC (same blocker as v0.4) |
| **v0.6 state** | 🟡 Built: Plan tab (script → AI shot list → dry run with asset matches and cost → build scenes with retrieval + theme + layout, each checked for errors/black frames), themes + editor, contextual retrieval/ranking, LangGraph chat agent with tools + selection focus + saved history, one-element-only assets, H.264/H.265 + CRF/bitrate + audio export options, Render tab with a DB-backed queue (cancel, re-run, history). 82 tests; pipeline and agent run end to end with Gemini |
| **Next version** | **v0.7**: Video Review (§14) |
| **Last stable tag** | `v0.3` (2026-11-26) · earlier: `v0.2`, `v0.1` |
| **Remote** | GitHub, private: `rahulgghule/procedural-motion-studio` (code only; `studio-data/` stays local) |
| **Last updated** | 2026-11-26 (v0.4 build) |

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
| Camera moves (dolly/orbit/pan/crane/zoom/shake) as pure code | `packages/shared/src/scene/cameraMotion.ts` (+ test) |
| Defaults for older saved projects (space, roll, motion, locked) | `packages/shared/src/scene/normalize.ts` |
| Server validation of saved projects | `packages/shared/src/scene/schema.ts` |
| Data-driven scene runtime (setDoc, renderAt, pick, draw) | `packages/engine/src/docRuntime.ts` |
| Built-in asset implementations | `packages/engine/src/assets/{objects,backgrounds,particles,screen2d}.ts`, registry `assets/index.ts` |
| Code-scene runtime + Earth demo (tests) | `packages/engine/src/runtime.ts`, `scenes/earthDemo.ts` (also holds the shared Earth/star shaders) |
| Seeded RNG, noise shader | `packages/engine/src/rng.ts`, `shaders/noise.ts` |
| **Project edits** (scenes, objects, transforms, keys, camera, audio) | `apps/web/src/project/ops.ts` (+ `ops.test.ts`) |
| Undo/redo history (coalescing) | `apps/web/src/project/history.ts` (+ test) |
| Project store: load/open/create, autosave, unsaved guard, window title, audio import, history restore | `apps/web/src/project/ProjectContext.tsx` |
| Editor state: time, playback, selection, gizmo, view mode (edit/camera), active panel, actions, keyboard shortcuts | `apps/web/src/editor/EditorContext.tsx` |
| Shortcut list (Help → Keyboard shortcuts page) | `apps/web/src/editor/shortcuts.ts`, `apps/web/src/layout/ShortcutsPage.tsx` |
| Library state, auto thumbnails, preview documents | `apps/web/src/library/{LibraryContext.tsx,previewDoc.ts}` |
| Scene panel (scenes list + layers, drag reorder, camera/lighting/particles/background rows) | `apps/web/src/panels/Scene/ScenePanel.tsx` |
| Asset Review (Assets workspace) | `apps/web/src/workspaces/AssetReviewPage.tsx` |
| Branding (logo, favicon) | `apps/web/public/brand/` (logo files used as provided), `apps/web/public/icons/` (square favicons padded from the icon), `apps/web/src/ui/Icon.tsx` (`BrandLogo`) |
| Source code tab (project as code modules) | `packages/shared/src/scene/codegen.ts` (generator), `apps/web/src/panels/Code/CodePanel.tsx` (tab + highlighter), `apps/web/src/panels/Code/implSource.ts` (cuts asset implementations out of the engine sources) |
| Demo robot (camera-move preview subject) | `packages/engine/src/assets/robot.ts`, def in `packages/shared/src/scene/assets.ts` (`robot`), used by `apps/web/src/library/previewDoc.ts` |
| Per-user UI preferences (preview backgrounds, Inspector tab) | `apps/web/src/ui/prefs.ts` (`usePref`, localStorage, guarded), `apps/web/src/ui/BgControl.tsx` |
| Category dropdown (library + review) | `apps/web/src/panels/Library/AssetsPanel.tsx` (`CategorySelect`, `categoryOptions`) |
| AI types, settings, tasks, model presets (shared) | `packages/shared/src/ai.ts` (`PROVIDER_INFO`, `MODEL_PRESETS`, `AI_TASKS`, `DEFAULT_AI_SETTINGS`, `AiRunSchema`) |
| AI providers (Ollama, LM Studio, Gemini, OpenAI-compatible, Claude CLI) | `apps/server/src/ai/providers.ts` |
| Model router (routing, limits, budgets, stop-and-ask, test, benchmark) | `apps/server/src/ai/router.ts` |
| AI registry, settings, usage log (DB) | `apps/server/src/ai/store.ts`, `db/migrations/003_ai.sql` |
| API key encryption (AES-256-GCM) | `apps/server/src/ai/secrets.ts` (key file `studio-data/secrets/master.key`) |
| AI API routes | `apps/server/src/routes/ai.ts` (`/api/ai/*`) |
| AI state in the app + stop-and-ask dialog | `apps/web/src/ai/AiContext.tsx` (`useAi`, `run`) |
| Settings workspace tab (Models, Task routing, Budgets, Usage, planned sections) | `apps/web/src/workspaces/SettingsPage.tsx`, `apps/web/src/styles/v04.css` |
| Top-bar Master toggle + usage chip | `apps/web/src/layout/TopBar.tsx` (`MasterToggle`, `UsageChip`) |
| Export time left | `apps/web/src/lib/eta.ts` (`exportEta`) |
| Code assets: SDK, safety check, draft schema | `packages/shared/src/scene/codeAssets.ts` (`ASSET_SDK`, `validateAssetCode`, `CodeAssetDraftSchema`) |
| Code asset runtime (compile, crash containment) | `packages/engine/src/assets/codeRuntime.ts` (`registerCodeAsset`) |
| Loading code assets in a page | `apps/web/src/library/codeRegistry.ts` (editor + render page) |
| Sandbox test | `packages/rendering/src/browser.ts` (`sandboxTest`), `apps/web/src/render/sandbox.ts` |
| Similarity check | `packages/shared/src/scene/similarity.ts`, `apps/web/src/library/phash.ts` (dHash) |
| New-asset pipeline (check → sandbox → store → similarity) | `apps/server/src/ai/assetPipeline.ts` |
| Agents: create-asset workflow (LangGraph) | `apps/server/src/ai/agents.ts` (`startCreateAsset`, jobs) |
| Scene-part edit agent | `apps/server/src/ai/sceneEdit.ts`, op `setScenePart` |
| Asset Review AI tools (create, Instruct AI, code, compare) | `apps/web/src/workspaces/ReviewAiTools.tsx`, `apps/web/src/styles/v05.css` |
| Error boundary | `apps/web/src/ui/ErrorBoundary.tsx` |
| Chat agent (LangGraph tools, focus) | `apps/server/src/ai/chatAgent.ts`, `apps/web/src/panels/Placeholder/AiPanel.tsx` |
| Chat history | `GET/PUT /api/projects/:id/chat` → `plan/chat.json` |
| Asset retrieval + ranking | `packages/shared/src/scene/retrieval.ts` (`rankAssets`, `guessCategory`) |
| Themes | `packages/shared/src/scene/theme.ts` (`BUILTIN_THEMES`, `applyTheme`), op `setProjectTheme` |
| Plan: shots, dry run, build | `packages/shared/src/scene/plan.ts`, `apps/server/src/ai/pipeline.ts`, `apps/web/src/workspaces/PlanPage.tsx` |
| Scene technical check | `apps/web/src/render/sandbox.ts` (`checkScene`), `packages/rendering/src/browser.ts` (`openSandbox`) |
| Export options (codec, CRF, bitrate, audio) | `packages/rendering/src/ffmpeg.ts` (`encoderArgs`), `ExportRequestSchema` |
| Render queue (DB) | `db/migrations/005_render_jobs.sql`, `apps/server/src/routes/exportJobs.ts`, `apps/web/src/workspaces/RenderPage.tsx` |
| AI chat panel | `apps/web/src/panels/Placeholder/AiPanel.tsx` |
| Export one scene / a scene range | `packages/shared/src/scene/timeline.ts` (`sceneRangeWindow`, `clipAudioToWindow`), `ExportRequestSchema.scenes`, `apps/server/src/routes/exportJobs.ts`, `apps/web/src/render/main.ts` (`from`/`to`), Export panel Range group |
| Audio preview playback | `apps/web/src/editor/audioPreview.ts` |
| Viewport: picking (2D first), 3D + 2D gizmos (G/R/S), camera preview (0), full-screen preview, camera drag/zoom, drop assets, right-click | `apps/web/src/panels/SceneViewer/SceneViewer.tsx` |
| Timeline: scene clips (reorder, trim), camera-move clips (move, trim), key rows (drag, easing), audio tracks (move, trim, drop import) | `apps/web/src/panels/Timeline/Timeline.tsx` |
| Inspector (layer 2D/3D, camera pose/lens/movement, lighting, background lock, particles, scene + history, library asset, audio clip, keyframe) | `apps/web/src/panels/Inspector/InspectorPanel.tsx`, `fields.tsx` |
| Asset library panel (approved library assets: thumbnails, search, categories, add, drag) | `apps/web/src/panels/Library/AssetsPanel.tsx` |
| Asset preview panel | `apps/web/src/panels/AssetPreview/AssetPreviewPanel.tsx` |
| Export panel (project output, export location, encoding, range, full output path) + job polling | `apps/web/src/panels/ExportPanel/ExportPanel.tsx`, `useExport.ts` |
| Dock layout (split tree, presets, saved layouts, compact mode, maximize) | `apps/web/src/dock/*` (`layoutTree.ts` + tests, `useLayout.ts`, `savedLayouts.ts`, `presets.ts`, `DockArea.tsx`, `PanelFrame.tsx`, `panelRegistry.tsx`) |
| Menu bar (File/Edit/View/Help) | `apps/web/src/layout/MenuBar.tsx` |
| Project menu (switch, new, rename) | `apps/web/src/layout/ProjectMenu.tsx` |
| Top bar, Layouts menu, status bar (save state), splash | `apps/web/src/layout/{TopBar,LayoutMenu,StatusBar,Splash}.tsx` |
| Toasts, dialogs (prompt/confirm/info), right-click menus, menu items | `apps/web/src/ui/{Toast,Dialog,ContextMenu,MenuList,Popover}.tsx` |
| Drag-to-change number field, segmented control, theme switch | `apps/web/src/ui/{ScrubInput,Segmented}.tsx`, `ui/theme.ts` |
| Design tokens, base styles, editor component styles | `apps/web/src/styles/{tokens,app,editor,v03}.css` |
| Headless render page (project or code scene; `view=1` live) | `apps/web/render.html`, `apps/web/src/render/main.ts` |
| API client | `apps/web/src/api/client.ts` |
| Server entry, config, env | `apps/server/src/index.ts`, `config.ts`, `.env.example` |
| Project storage on disk + DB mirror + history snapshots | `apps/server/src/projects/store.ts` |
| Audio upload (validation, ffprobe, peaks) | `apps/server/src/projects/audio.ts` |
| Project API routes | `apps/server/src/routes/projects.ts` |
| Export jobs (project or code scene, export location), open folder, folder picker route | `apps/server/src/routes/exportJobs.ts` |
| Windows folder picker, export folder check | `apps/server/src/system/folderPicker.ts` |
| Asset library: DB store, built-in seeding, review, thumbnails, manifests | `apps/server/src/library/store.ts`, `routes/library.ts`, `db/migrations/002_assets.sql` |
| Audio mix filter graph | `packages/rendering/src/audioMix.ts` (+ test) |
| Browser capture, FFmpeg pipe, export orchestration | `packages/rendering/src/{browser,ffmpeg,exportVideo}.ts` |
| Health checks, DB pool + migrations, determinism test | `apps/server/src/system/probe.ts`, `db/`, `scripts/determinism.ts` |
| Scripts: DB setup, backup, launcher, shortcut, icons | `scripts/*` |

---

## 8. Frontend (how it works)

- **Providers:** `App.tsx` wraps Toast → Dialog → ContextMenu → `ProjectProvider` → `LibraryProvider` → `EditorProvider` → `Shell` (TopBar, DockArea or AssetReviewPage, StatusBar, ShortcutsPage). Shell handles Ctrl+Space (maximize the active panel).
- **Project store** (`ProjectContext`):
  - On start it opens the last project (localStorage `pms.lastProject`), else the newest, else creates "My first project".
  - `apply(op, key)` goes through the undo reducer. **Autosave** runs 1.5 s after the last edit.
  - A `beforeunload` guard warns about unsaved changes; the window title shows `● Name` while dirty.
- **Editor state** (`EditorContext`):
  - Global `time` with real-time playback (stops at the end). `locate()` gives `currentScene` and `localTime`.
  - `selection`: none | scene | object | camera | layer (lighting/background/particles) | asset (library) | audio | key. `gizmo`: translate / rotate / scale.
  - `viewMode`: edit | camera (preview, no helpers). `activePanel` (set on pointer-down in a panel) decides which shortcut group is live.
  - `exportOpts`, `previewAsset`, and **`actions`** (add/duplicate/delete scene, add asset, delete/duplicate selection, import audio, new project, export, shortcuts). Menus, shortcuts and right-click menus all use these actions.
- **Viewport:**
  - One `createDocRuntime` per viewport; `setDoc` on every edit.
  - **Always the scene camera.** Two passes: 3D world, then 2D screen layers (orthographic overlay, 1080-px-tall units).
  - **Click** picks a layer (2D first). A 3D `TransformControls` (scene camera) or a flat 2D one (overlay camera; X/Y move and scale, Z rotate) attaches.
  - Camera selected: drag = orbit around Look at, Shift+drag = pan, wheel = FOV. This edits the base pose (auto-keys if animated).
  - On `objectChange` it calls `setTransform` (auto-key if the property is animated). The gizmo's `change` event only calls `draw()` (re-evaluating there would reset the drag).
  - Accepts dragged assets (`application/x-pms-asset`).
- **Inspector:** fields use `ScrubInput` (drag left/right, click to type) and ◆ key buttons (add or remove a key at the playhead). Rotation is shown in degrees and stored in radians.
- **Timeline:**
  - Pixels per second are fit to width (adaptive ruler).
  - Drags are window-level and snap to frames; the scale is frozen during a drag.
  - Rows: Scenes, key rows (selected object's position/rotation/scale, or the camera when a scene is selected), Voice, Music.
- **Shortcuts:** Blender-style, in three groups (global, viewport, timeline). Listed in `editor/shortcuts.ts`, handled in `EditorContext.tsx`; Help → Keyboard shortcuts shows the full page.
- **Dock layout:** SPEC §9.8 (split tree, ≤6 panels, saved layouts, compact mode, maximize/restore). Panel types: Viewport, Scene, Timeline, Inspector, Asset library, Asset preview, Export, AI chat.
- **Library:** `LibraryProvider` loads `/api/library` (every 30 s), renders missing thumbnails off-screen (320×200 PNG → `PUT …/thumbnail`), and creates review items ("Save to library").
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
  - Output folder = the project's `output.exportDir` (absolute, created if missing), else `projects/<id>/renders/`. The editor asks once (`POST /api/system/pick-folder` opens a Windows folder dialog) and saves it in the project.
  - `POST /api/open-folder` only allows paths inside `renders/` or files this server exported.
- **Library API** (`routes/library.ts`): `GET /api/library` (filters status/q/category), `GET/PATCH /api/library/:id`, `POST /api/library` (new item → review), `POST /api/library/:id/review` (approve as new/version/variant, request changes, reject with a required reason), `POST /api/library/batch-review`, `GET/PUT /api/library/:id/thumbnail`. Every change is logged in `asset_events` (training data). Built-ins are seeded on start.
- **DB:** the pool exists only if `DATABASE_URL` is set; migrations run on start. `store.ts` mirrors each project in the `projects` table (best effort: the folder is the source of truth).

## 10. Engine and rendering

- **Data scenes** (`docRuntime.ts`):
  - Built from a `SceneDoc`. Background, particles and objects come from `ASSET_IMPL`.
  - `setDoc` reconciles: `setParams` updates in place when possible, otherwise the asset is rebuilt. A seed change rebuilds everything.
  - Each object gets RNG `createRng(seed).fork("obj:"+id)`, so adding an object never changes another one.
  - `renderAt(t)`: lighting; camera pose (base or keys) → `applyCameraMotion` (the code camera move) → look at → roll; a locked background follows the camera; each layer's transform from base or keys (`sampleVec3`), then `asset.update(t, env)`.
  - **Space per layer:** `world` layers live in the 3D scene. `screen` layers live in `overlay` (orthographic camera at z=1000, near 1, far 2000; x/y in px, rotation z, scale x/y) and are drawn on top, ordered by layer index.
- **Asset contract** (`assets/types.ts`): `factory(ctx, params) → { root, update(t, env), setParams?(p): boolean, dispose() }`. `env.pxScale = height/1080` keeps point sizes equal at 4K.
- **Built-in assets:**
  - 3D objects: earth, planet, sphere, box, torus, ring.
  - 2D screen layers (`screen2d.ts`, canvas textures, Inter font): text, rect, circle, line/arrow, with appear/fade in/fade out/opacity.
  - Camera moves (pure code in `shared/scene/cameraMotion.ts`): dolly, orbit, pan, crane, zoom, shake.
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
project.json                 ProjectDoc: name, output {resolution, aspect, fps, exportDir?}, scenes [ids in order], audio [AudioClip]
audio/<file>                 imported audio (safe unique names)
renders/  reviews/  plan/    default export folder; reserved for Video Review (v0.7) and the pipeline plan (v0.6)
scenes/<sceneId>/
  scene.json                 { version, id, name, duration, seed, parts[] }
  background.json            { asset, params, locked (follows the camera), library? }
  camera.json                { position, target, fov, roll, tracks {position?, target?}, motion: { asset, params {start, duration, ease, …}, library? } | null }
  lighting.json              { sunAzimuth, sunElevation, sunIntensity, ambient, color }
  particles.json             { enabled, asset, params }
  objects.json               { objects: [{ id, name, asset, params, space world|screen, transform {position, rotation(rad), scale},
                               tracks {position?, rotation?, scale?: Key[]}, locked, visible, library? {id, version} }] }
  assets/<assetId>/manifest.json   copy of the asset manifest when first used (copy-on-use record)
  assets/lib-<id>@<version>/manifest.json   copy of the library item's manifest (preset + metadata) this scene uses
  history/<timestamp>.json   full scene snapshot each time the scene changes on save (last 30)
  index.html                 loader: opens the scene in render.html?…&view=1 (app must be running)
code/project.ts              the project as code: entry module that imports every scene module (generated on save, read-only)
code/scenes/NN-name.ts       one module per scene: imports the code assets it uses (same text as the Source code tab)
```

- **AI tables** (`003_ai.sql`): `ai_models(id, name, provider, model_id, base_url, price_in/out per 1M, rpm, rpd, private, enabled, caps, status, bench)`, `ai_secrets(model_id, ciphertext, iv, tag)` (AES-256-GCM; key file `studio-data/secrets/master.key`, never in Git), `ai_settings(key 'router' → AiSettings)`, `ai_usage(created_at, project_id, scene_id, agent, task, provider, model_id, model, input/output/cached tokens, cost_usd, billed, latency_ms, status ok|error|stopped, error)`. `billed = false` for subscription/free calls: `cost_usd` is then the API-equivalent estimate.
- **Code assets** (`004_code_assets.sql`): `assets.code` (the JavaScript `create` function), `assets.def` (name, category, space, tags, params schema), `assets.phash` (thumbnail dHash), `assets.similar_assets` (similarity result). A code asset is its own `base`. Files: `studio-data/library/<id>/code.js`; scenes that use one keep a copy in `scenes/<id>/assets/<assetId>/code.js`.
- **Plan and chat files:** `plan/plan.json` (script, notes, theme id, scene count/length, budget, create-missing, shots), `plan/chat.json` (AI chat history, last 200 messages). `project.json` has an optional `theme` (palette, background, title, lighting, camera).
- **Render queue** (`005_render_jobs.sql`): `render_jobs(id, project_id, label, request jsonb, status queued|rendering|encoding|done|error|cancelled, frame, total_frames, output_path, encoder_used, error, created/started/finished)`.
- **Claude CLI sandbox:** `studio-data/ai-sandbox/` is the empty working folder for headless Claude calls (no tools, no MCP, no project files).
- **Source code view:** `project.ts` → `scenes/NN-name.ts` → `@extral/assets/<id>` components (Earth, Text, Dolly, …). Generated from the scene files by `codegen.ts`; the scene files stay the source of truth. Only changed params are written. The Source code tab also shows the real engine implementation of the selected asset.

- **Keyframe:** `{ t (scene-local s), v [x,y,z], ease: linear|easeIn|easeOut|easeInOut|step }`. The ease shapes the segment to the next key.
- **AudioClip:** `{ id, name, file "audio/…", track voice|music, start, offset (trim-in), duration, sourceDuration, volume 0–2, fadeIn, fadeOut, peaks[≤2000] }`.
- **In memory:** `ProjectState = { project: ProjectDoc, scenes: Record<id, SceneDoc> }`. Validation: `ProjectStateSchema` (`shared/scene/schema.ts`).
- **DB tables** (`db/migrations/001_init.sql`): `users`, `workspaces`, `projects(workspace_id, name, data_path, …)`, `schema_migrations`. Seeded with Owner / Main.
- **Library** (`002_assets.sql`): `assets(id, name, description, category, subcategory, tags[], base, params jsonb, version, parent_id, source builtin|user|promoted|ai, status review|approved|rejected, rating 1–10, review_notes, rejection_reason, thumbnail, timestamps)` and `asset_events(asset_id, action, data jsonb, created_at)` (training data). Files: `studio-data/library/<id>/{manifest.json, thumbnail.png}`.
- **A library item = a preset of a built-in code asset** (`base` + `params` + metadata). Editing a scene's copy never changes the library item; "Save to library" sends a new item to review. Custom code modules arrive with AI generation (v0.5).

---

## 12. Commands

Run these from `procedural-motion-studio/`.

| Task | Command |
|---|---|
| Install | `pnpm install` |
| Run (dev) | `pnpm dev` → UI http://localhost:5173 , API http://localhost:4310 |
| Launch like an app | desktop shortcut **Extral Studio** (`scripts/start-studio.ps1`) |
| Typecheck all | `pnpm typecheck` (never add `-s`: silent mode hides the compiler errors; `pnpm -r --no-bail typecheck` shows every package) |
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

### v0.3: Asset library + Asset Review ✅ (tag `v0.3`, 2026-11-26)
- [x] Asset metadata in PostgreSQL (`assets`, `asset_events`); `studio-data/library/<id>/` with `manifest.json` + `thumbnail.png`; built-ins seeded
- [x] Library browser: rendered thumbnails, search, category chips (3D, 2D, Backgrounds, Particles, Camera moves); click = inspect params; double-click, + or drag = add (copy-on-use manifests)
- [x] Asset Review (Assets workspace): queue / library / rejected, live preview + parameter sliders, metadata, rating 1–10, notes, approve as new/version/variant, request changes, reject with a reason, batch approve/reject, thumbnail re-render
- [x] Versions and variants; promote a scene copy ("Save to library" on a layer, background or camera move); every decision logged as training data
- [x] **Assets are code:** 2D screen layers (text, rect, circle, line/arrow) and code 3D objects; **space per layer** (3D World / 2D Screen, never distorted by the camera); background lock to camera
- [x] **Camera moves are code assets** with params (dolly, orbit, pan, crane, zoom, shake), shown as a clip on the timeline's Camera row (drag/trim changes the params) and edited in the Inspector
- [x] Viewport always uses the scene camera: edit mode and camera preview (0), full-screen preview, camera select + drag orbit/pan/wheel zoom, position/look-at/FOV/roll
- [x] Scene panel: scenes list (click, drag to reorder) + layers of the active scene (drag order, 2D/3D badge, lock/eye) + Camera/Lighting/Particles/Background rows
- [x] Maximize/restore any panel (button, header double-click, Ctrl+Space); the active panel drives shortcuts
- [x] Export location: asked once (folder dialog), saved in the project, changeable; the real output path is shown
- [x] Projects in their own folders (`audio/ renders/ reviews/ plan/ scenes/`)
- [x] Blender-style shortcuts in groups + Help → Keyboard shortcuts page; removed the duplicate Scene/Timeline menus and View layout presets
- [x] Corrections (owner's second list): Extral Studio name + logo + favicon; glass shortcuts panel in 2–4 responsive columns; **Source code tab** next to Inspect (project / scene / layer / camera / library asset as code + the asset's engine code); Scene-panel selection shows in Asset preview; category dropdowns in the library and Asset Review; preview backgrounds (scene or flat colour picker; viewport flat colour, remembered); **demo robot** for camera-move previews; **export the whole video, one scene or a scene range**
- [ ] Moved to later: manual import of GLB/SVG/fonts (owner decided assets are code, not meshes), similarity check (v0.5 with AI assets), hover preview and zoom in the library

**Done when:** you review, rate and approve assets and use them in scenes; editing a scene copy never changes the original. ✅ Verified 2026-11-26: built-ins seeded with thumbnails; a promoted asset approved with a rating; a rejection without a reason refused (400), with a reason accepted; 2D text added, moved with the 2D gizmo, rendered over a dollying Earth; camera orbit by drag; camera preview, maximize and the shortcuts page; a 720p NVENC export written to a chosen export folder with the 2D text in the frame.

### v0.4: Model router + Settings + usage tracking 🟡 (built 2026-11-26; release after the AI setup on this PC)
- [x] Settings → Models tab (SPEC §9.5) in Simple mode; model registry (offline + API, Ollama auto-detect + download), test connection, benchmark (3 standard tasks: tokens/s, time, JSON validity)
- [x] **Master toggle** (Qwen 3 8B via Ollama ⇄ Gemini Flash), one click in the top bar
- [x] **Claude via subscription** provider (headless Claude Code CLI, `--model opus`, JSON usage, no tools, no MCP, clean environment, empty sandbox folder)
- [x] Stop-and-ask on failure or limit (Switch & continue / Wait / Cancel); approval gate "Ask before every Claude call"
- [x] Token and cost log per call; usage dashboard (today/7 days/month/all, 14-day chart, by model/task/project, recent calls, CSV); daily/monthly budgets with a warning threshold; per-model free-tier limits; encrypted key storage
- [x] Per-task routing slots in code (all → Master, asset creation → Creative; Advanced table to change them); full Settings screen structure (later sections listed with their version)
- [x] AI chat panel works through the router (task "chat")
- [ ] Claude via API key provider (official Anthropic SDK): later, when needed

**Done when:** both Master options and Claude answer a test call, usage shows tokens and cost, and a forced limit triggers stop-and-ask.

### v0.5: Agents + asset creation 🟡 (built 2026-11-27; AI steps verified once a model answers)
- [x] LangGraph.js workflow base; Master agent (prompt refinement, picks the scene part to send); Claude creative agent (with automatic fix loop, 3 attempts); librarian agent (metadata). Theme injection arrives with themes (v0.6)
- [x] Sandbox test for generated code (headless render: compile, crash, speed, determinism, visible); automatic thumbnails; similarity check (text + code + params + visual dHash) with side-by-side compare and keep/replace/variant/reject
- [x] "Instruct AI" in Asset Review (result = new version in review); prompt edits of **single scene parts** in the AI chat (only that part is sent, validated, one undo step); AI never changes `locked` layers; usage logged per call, asset decisions and prompts in `asset_events`
- [x] Code assets: `ASSET_SDK` contract, static safety check, compiled with shadowed globals, crash-contained, loaded by the editor and the render page; manual import (POST /api/library/code)
- [x] Error boundaries: a crashing panel or workspace shows its error instead of blanking the app

**Done when:** "make a purple nebula background" → Claude creates it → it appears in Asset Review next to similar assets → approved → used in a scene via prompt.

### v0.6: Full pipeline + themes = MVP 🟡 (built 2026-11-27; owner checks it on a real 5–10 scene script)
- [x] New project wizard (Plan tab: script, notes, scene count/length, format, budget); Master agent: script → shot list; dry run (asset matches per need, missing assets, AI calls and cost, budget check)
- [x] Contextual asset retrieval and ranking (SPEC §7.6: exact words > tags > description, weak synonyms, theme fit, rating, review penalty, "why" for each pick); missing assets auto-created → review (optional)
- [x] Scenes built one by one (retrieval + theme + object layout + 2D title), each checked in the headless sandbox (errors, black frames), placed on the timeline as one undo step (replace or append); theme template editor with live preview, 4 built-in themes, apply to all scenes
- [x] Full export options (H.264/H.265 on GPU or CPU, quality preset / CRF / bitrate, audio bitrate + sample rate, range) + Render tab with a render queue stored in the DB (progress, time left, cancel, re-run, history, interrupted jobs marked)
- [x] Owner additions: AI chat history saved per project; LangGraph chat agent with tools (list/add/update/delete scenes, edit scene, search/add assets, remove layers, create assets); the chat works on the selected item (chip) or decides from the message; AI assets must be ONE element (SDK rule + sandbox scope check)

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
| 2026-11-26 | **Assets are code** (three.js / canvas), not imported meshes. A library item = base code asset + params + metadata |
| 2026-11-26 | Each layer has a space: 3D World or 2D Screen (screen layers are locked to the frame). Text and backgrounds default to screen/locked |
| 2026-11-26 | Camera moves are code assets with params; the timeline and Inspector edit those params (AI chat will too) |
| 2026-11-26 | The viewport always shows the scene camera (edit mode vs camera preview); no separate editor camera |
| 2026-11-26 | Export location is one project setting, asked once, changeable |
| 2026-11-26 | App renamed **Extral Studio**; the owner's logo files are used unchanged (favicon padded to a square, not cropped or stretched) |
| 2026-11-26 | The project is shown as a tree of TypeScript modules (project → scenes → code assets), generated from the scene files and written to `code/` on save. Read-only for now; editing code by prompt comes with the agents (v0.5) |
| 2026-11-26 | Camera moves are previewed on the demo robot (code model from the owner's demo), not on Earth |
| 2026-11-26 | Preview backgrounds (Asset preview: scene or flat colour; viewport: flat colour) are display-only per-user preferences and never change the export |
| 2026-11-27 | v0.6: no in-between version numbers (owner): the pipeline, themes, export and the chat agent ship together as v0.6 |
| 2026-11-27 | The chat agent uses a JSON tool protocol on top of the router (works with every provider), runs as a LangGraph loop on a copy of the project, and the app applies the result as one undo step |
| 2026-11-27 | An AI asset is ONE element (object, background or particle effect), enforced by the SDK prompt and a sandbox scope check |
| 2026-11-27 | Scene building uses no AI: retrieval + theme + layout are deterministic; AI is only used for the shot list and for missing assets |
| 2026-11-27 | **Auto-switch mode** (owner's request, for building/testing while no local model is installed): any enabled model does any task, failures skip to the next model in `autoOrder` without asking. Off = the original stop-and-ask behaviour |
| 2026-11-27 | Key-based services are added as "OpenAI-compatible" models with presets (DeepSeek, OpenRouter, Groq, Mistral, Cerebras, Together) instead of one provider type each |
| 2026-11-27 | AI-made assets are JavaScript with a fixed SDK (`create(ctx, params)`), checked statically, compiled with dangerous globals shadowed, crash-contained, sandbox-tested, and used in scenes only after approval. Personal local use; a stronger isolation (iframe/worker) can come later |
| 2026-11-27 | The create-asset workflow is a LangGraph state graph run as a background job; a model stop ends the job and the app asks, then restarts it with the chosen model |
| 2026-11-27 | Scene edits by prompt go through the Master in two steps (pick the part, edit only that part) and are validated before the app applies them as one undo step |
| 2026-11-26 | AI failures never auto-switch: the router stops and asks (Switch & continue / Wait / Cancel). Switching a Master side flips the top-bar toggle |
| 2026-11-26 | AI budgets count money actually billed; subscription (Claude CLI) and free calls are logged with an API-equivalent estimate but don't use the budget |
| 2026-11-26 | The Claude CLI provider runs with no tools, no MCP and a clean environment in an empty sandbox folder, so it can only return text |
| 2026-11-26 | Export ranges render a window of the same timeline (scene order, timing and transitions unchanged); audio is re-timed to the window |

## 16. Known issues

- **GPU rounding:** frames can differ by 1 level on a handful of pixels between browser sessions (driver shader optimization). Invisible, but not byte-identical. A warm-up in `render/main.ts` reduces it.
- **Export speed:** frames travel as base64 PNG (1080p ≈ 16 fps, 4K ≈ 6 fps). A faster raw-pixel path is possible later (v0.9).
- **Export jobs** are kept in memory (lost when the server restarts). They move to the DB with the render queue (v0.6).
- **Layouts and the theme** are saved per browser (localStorage), not per project yet.
- **Gizmo editing** uses the scene camera (by design). No box/multi-select yet.
- **2D layers that are fully faded** at the playhead can't be clicked in the viewport; select them in the Scene panel.
- **Timeline:** always fit-to-width (no zoom/scroll yet; planned v0.9). Key rows show only the selected object or camera.
- **Undo history** lives in memory (lost on reload); saved scene history snapshots remain.
- **Library items are presets** of built-in code assets. New code modules (and the similarity check) come with AI asset generation in v0.5. There's no asset delete yet (reject instead).
- **AI setup on this PC:** Ollama is not installed, Gemini has no key, and the standalone Claude CLI is not signed in (the desktop app uses its own login). Until then every AI call stops and asks. Test calls from development are in the usage log.
- **Source code tab** is read-only and generated; `@extral/studio` / `@extral/assets` are names used in the code view, not published packages yet.
- **Desktop shortcut** keeps its old name "Motion Studio" until `scripts/create-desktop-shortcut.ps1` is run again (it now creates "Extral Studio").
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
- **2026-11-26 (v0.3):**
  - Library in PostgreSQL + `studio-data/library`, built-in seeding, review API with training-data events, thumbnails rendered in the browser
  - Code assets: 2D screen layers (text, shapes, line/arrow), space per layer, background lock, camera moves as code with timeline clips
  - Scene panel, Inspector rewrite, viewport camera preview / full screen / camera navigation / 2D gizmo, maximize, Blender-style shortcut groups + page, export location
  - Fixed: the 2D gizmo couldn't be grabbed (the overlay camera sat inside the handle shapes; moved it to z=1000)
  - Tested: typecheck, 55 unit tests, browser end-to-end run (§14 v0.3 "Done when"); test data removed afterwards
  - **Next:** owner's OK → commit, tag `v0.3`, push, backup; then v0.4
- **2026-11-26 (v0.3 corrections):**
  - Renamed to Extral Studio (top bar, splash, About, tab title, manifest, favicons, server/scripts text)
  - Source code tab + `codegen.ts` (project → scene modules → code assets), written to `code/` on save; asset implementations shown from the engine sources
  - Demo robot code asset (from the owner's demo model) as the camera-move preview subject; camera thumbnails re-rendered
  - Category dropdowns; Asset preview follows Scene-panel/viewport selection; preview and viewport background choice (saved per user)
  - Glass shortcuts panel with 2–4 columns; export of one scene or a range (audio re-timed)
  - Fixed: a lost backslash in the implementation extractor (helpers were missing from the code view)
  - Tested: typecheck, 60 unit tests; browser: robot preview, code tab for none/scene/layer/asset, flat backgrounds, shortcuts columns, a scenes 2–3 export (35 frames = 3.5 s at 10 fps, checked with ffprobe)
- **2026-11-26 (v0.3 release + v0.4 build):**
  - Released v0.3: commit, tag `v0.3`, push, `pnpm backup`
  - v0.4: shared AI types; DB migration 003 (models, encrypted keys, settings, usage); providers (Ollama, LM Studio, Gemini, OpenAI-compatible, Claude CLI); router with approval gate, free-tier limits, budgets and stop-and-ask; test + benchmark; usage summary + CSV
  - Web: AI context + stop-and-ask dialog, Settings screen (Models, Task routing, Budgets, Usage, planned sections), top-bar Master toggle + usage chip + Settings (Ctrl+,), working AI chat
  - Fixed: `pnpm -s typecheck` had been hiding two type errors since v0.3 (now fixed; always run typecheck without `-s`); the AI chat crashed on an effect that returned a Promise (`scrollIntoView`); a reserved SQL alias (`month`); top bar crowding at ~1024 px
  - Tested: typecheck clean, 63 unit tests; browser: Ollama offline → stop-and-ask → Switch to Gemini (toggle flips) → no key → stop-and-ask → Cancel keeps the message; forced limit (Gemini 1/day) → stop-and-ask; Settings and Usage render
  - **Next:** owner installs Ollama + qwen3:8b, adds a Gemini key, runs `claude` → `/login`; then verify "Done when" and release v0.4
- **2026-11-26 (v0.4 owner feedback):**
  - Fixed: File / Edit / View / Help and the project menu showed nothing. Cause: `.tb-left { overflow: hidden }` (added in the v0.3 corrections) clipped every dropdown. Removed; the project name now shrinks with an ellipsis instead
  - Top bar: the app name "Extral Studio" as text instead of the logo (logo stays on the splash and About); Export button removed (File → Export, Ctrl+E, Export panel)
  - Settings is now a workspace tab next to Plan / Edit / Assets / Review / Render (Ctrl+, and the usage chip switch to it)
  - Settings redesigned: grouped side navigation with icons, Master options as two tiles, model cards with status, switches, budget meters, usage stat cards and breakdown bars, cleaner Add/Edit model dialog
  - Export shows the estimated time left (Export panel, its button and the status bar), from the frame rate so far
  - Ollama download running in the Terminal panel ("Ollama install" tab) with live progress
- **2026-11-27 (v0.5 build):**
  - Owner feedback: darker/blurrier shortcuts backdrop; "Show in folder" fixed (allowed files were only remembered in memory, lost on server restarts; Explorer path quoting); v0.4 committed locally
  - Code assets (SDK, safety check, runtime, storage, loading, copy-on-use), sandbox test, similarity check + compare, LangGraph create-asset workflow with auto-fix, Instruct AI, scene-part edits in the AI chat (Auto / Edit scene / Create asset / Ask), error boundaries
  - Fixed: `similar` is a reserved word in PostgreSQL (column renamed `similar_assets`); LangGraph node named like a state key; `eval` can't be a strict-mode parameter; narrow Asset Review layout overlap
  - Tested: typecheck clean, 73 unit tests; a hand-written "Purple nebula" went through check → sandbox (1.5 s) → Asset Review with thumbnail → 53% similar to the built-in Nebula; compare dialog; create-asset job stops and asks when no model answers
  - **Next:** a working model (Claude CLI login and/or Gemini key) to run the v0.5 "Done when"; then release v0.4 + v0.5
- **2026-11-27 (v0.5 Gemini run):**
  - Gemini set up by the owner (Master + Creative). Gemini Flash returned 503 (overloaded): added automatic retries for 500–504 and a 30 s Test timeout; switched the model id to `gemini-flash-lite-latest` (answers in ~4 s)
  - First real AI run: "make a purple nebula background" → brief → code → sandbox caught a crash → automatic fix → metadata → Asset Review in 20 s. Instruct AI made v1.1.0 with brighter clouds
  - Fixed: step labels named Claude when Gemini worked; dark thumbnails matched each other at 97% (flat dHashes now ignored; text similarity uses overlap too; POST /api/library/:id/similarity re-checks); assets whose pixel sizes don't scale looked different in the thumbnail and the editor (the sandbox now compares 320×200 with 960×600 and sends it back for a fix; SDK rule made explicit)
  - Added: model presets (DeepSeek, OpenRouter, Groq, Mistral, Cerebras, Together, custom) and **auto-switch mode** with a try order; turned on for testing. Verified: Qwen offline → Gemini answered automatically
  - Added **Fetch models** (POST /api/ai/provider-models; key used once, not stored or returned; an existing model's saved key can be reused) with search, Free-only filter, click to use, tick to add several (keys copied server-side, encrypted); TokenRouter preset (`https://api.tokenrouter.com/v1`). Verified against OpenRouter's public list (477 models, 14 free)
- **2026-11-27 (v0.6 build):**
  - One-element assets (SDK + sandbox scope check); chat history per project; LangGraph chat agent with 10 tools and selection focus; retrieval + ranking; themes + editor; Plan tab (shots, dry run, build with sandbox checks); export codec/CRF/bitrate/audio; Render tab with DB queue
  - Tested: 82 unit tests; agent "add a scene … with the star field" (3 tools, 4 s) and "make it twice as big" on the selected Earth; pipeline on a 4-sentence script → 4 shots → dry run → 4 scenes built and checked (2 s); retrieval fixed (Moon → Rocky planet, star field → Star field, dolly → Dolly); real H.265 CRF export through the queue (hevc_nvenc, verified with ffprobe); Plan/Render/chat in the browser
  - **Next:** owner runs the MVP loop on a real 5–10 scene script; then tag/push/backup
- **2026-11-27 (v0.6 agent fixes, owner feedback):**
  - Agent work moved to an app-level ChatProvider (`apps/web/src/ai/ChatContext.tsx`): continues across tabs; top-bar "AI working" chip with Stop; server cancel (`POST /api/ai/jobs/:id/cancel`, children too)
  - Job runtime `apps/server/src/ai/jobs.ts`: registry, cancel, `loggedTask` (prompt + raw reply per call), `waitForJob`; logs on the job and in `studio-data/logs/ai-jobs.jsonl`; `GET /api/ai/jobs/:id/log`; Log dialog in the chat
  - create_asset waits and places the new asset in the scene (also in Asset Review); pipeline "create missing" waits and uses the asset; retrieval includes assets in review; recipe: element by element, camera move, one part per edit_scene
  - Fixed: several JSON tool calls in one reply were read as the final answer (now all run in order)
  - Tested: the owner's space-station prompt → new scene, existing planet background + new "Modular Space Station" + orbit ring + dust, layout edit (the particles asset failed because every model was over its limit; the agent fell back); background run while on the Settings tab; Log dialog
