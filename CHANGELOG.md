# Changelog

Each version is tagged in Git (`vX.Y`) and backed up with `pnpm backup`. Newest version first.

## v0.5.0: Agents + AI asset creation (in progress)

**Added**
- **Create with AI** (Asset Review, and "Create asset" in the AI chat): the Master model turns your words into a brief, Claude writes the asset's code, it is safety-checked and test-rendered in the background (with up to 3 automatic fixes), the librarian writes tags, and it lands in the review queue with a thumbnail. Live progress for every step.
- **Code assets:** AI-made assets are real code with their own parameters. They play in the editor and in exports, and a scene keeps its own copy of the code it uses. A broken asset shows nothing instead of crashing.
- **Similarity check:** every new asset is compared with the library (text, look, parameters, code). Asset Review shows the closest ones and a side-by-side **Compare** with both previews playing, differences and four choices: keep the old one, replace (new version), keep both (variants), reject the duplicate.
- **Instruct AI:** change an AI-made asset in words; the result arrives as a new version for review.
- **Edit the scene by prompt** in the AI chat ("make the background purple"): only the part that must change is sent to the model, the answer is checked, locked layers are never touched, and it is one undo step. Chat modes: Auto, Edit scene, Create asset, Ask.
- Manual import of a code asset through the same pipeline (API).
- A crashing panel now shows its error with "Try again" instead of blanking the app.
- **Notifications:** the box grows with the message (long errors wrap and scroll instead of spilling out), has **Copy** and **✕** buttons, and closes by itself after about 6 s (4 s for info), staying open while the mouse is over it. A 403 now says the provider refused access to that model, not that the key is wrong.
- **Fetch models:** in Add model / Edit, enter a base URL and key and click **Fetch models** to see every model the provider offers (free ones first, with prices and context size when the provider reports them). Click one to use it, or tick several and add them all with the same key. Works for OpenAI-compatible services (e.g. TokenRouter, OpenRouter), Gemini and Ollama.
- **More AI services with an API key:** the Add model form has ready presets for TokenRouter, DeepSeek, OpenRouter, Groq, Mistral, Cerebras, Together AI, Gemini, or any other OpenAI-compatible service (paste its base URL).
- **Auto-switch models** (Settings → Models, for building and testing): every enabled model can do every task; if one is out of tokens or quota, busy, offline or has a bad key, the next one in your chosen order is used automatically, and the app tells you which one answered.
- Busy AI services (errors 500–504) are retried automatically (after 2, 5 and 10 s) before giving up; Test gives up after 30 s.
- The sandbox also renders new assets at a second, bigger size: if the picture changes a lot (sizes in pixels not scaled), the model is asked to fix it before the asset reaches review.
- Similarity: very dark or flat thumbnails no longer count as "looking the same"; text similarity handles short vs long descriptions; similarity can be re-checked per asset.

**Fixed**
- Keyboard shortcuts: darker, blurrier backdrop so the shortcuts are easier to read.
- Export → "Show in folder" did nothing (it forgot exported files when the server restarted, and didn't allow your export folder).

## v0.4.0: Model router + Settings + usage tracking (in progress)

**Added**
- **Settings screen** (Ctrl+, · File → Settings · gear in the top bar): Models, Task routing, Budgets & alerts, Usage, plus the later sections listed with the version they arrive in.
- **Models:** one list for offline and API models (Ollama, LM Studio, Google Gemini, any OpenAI-compatible API, Claude through the Claude Code CLI). Add/edit/remove, Ollama auto-detect and download, Test connection, Benchmark (speed, time, JSON validity). API keys are write-only and stored encrypted on this PC.
- **Master toggle** in the top bar: Local (Qwen 3 8B) ⇄ Cloud (Gemini Flash). **Creative model:** Claude Opus via your subscription, with an optional "ask before every Claude call".
- **Stop and ask:** when a model is offline, out of quota, missing a key or over budget, the task pauses with Switch & continue / Wait / Cancel. Nothing switches by itself.
- **Usage tracking:** every AI call is logged (model, task, project, tokens, cost, time, result). Dashboard with today / 7 days / month / all time, a 14-day chart, breakdowns by model, task and project, recent calls and CSV export. Always-visible usage chip in the top bar.
- **Budgets:** daily and monthly limits with a warning threshold; per-model free-tier limits (requests per minute/day).
- **Task routing** (Advanced): every backend task has a slot (Master, Creative or a specific model) and a suggested fallback.
- **AI chat panel** now talks to the Master model through the router.
- **Export time left:** the Export panel, its button and the status bar show an estimate ("about 20 s left").

**Changed**
- **Settings is a workspace tab** next to Plan, Edit, Assets, Review and Render, with a redesigned layout.
- The top bar shows the name "Extral Studio" as text (the logo stays on the loading screen and in About). The Export button left the top bar: use File → Export video, Ctrl+E or the Export panel.

**Fixed**
- Two type errors that slipped into v0.3 (a test file and the Source code tab); they had no effect at runtime.
- File, Edit, View, Help and the project menu opened but showed nothing (their dropdowns were clipped since the v0.3 name change).

## v0.3.0: Asset library + Asset Review (2026-11-26, tag `v0.3`)

**Added: asset library (code assets)**
- Library in PostgreSQL (`assets`, `asset_events`) and `studio-data/library/<id>/` (manifest + thumbnail). Built-in assets are seeded on start; thumbnails render automatically.
- **Assets are code.** New 2D screen layers: text, rectangle, circle, line/arrow (appear, fade in/out, opacity). 3D code objects as before.
- **Space per layer:** 3D World (moves in perspective) or 2D Screen (locked to the frame, never distorted). Backgrounds can be locked to the camera.
- **Camera moves as code assets:** dolly, orbit, pan, crane, zoom, shake, each with start/duration/ease and its own params.
- Asset library panel: thumbnails, search, categories (3D, 2D, Backgrounds, Particles, Camera moves). Clicking an asset shows its params in the Inspector; add it with those values.

**Added: Asset Review (Assets workspace)**
- Queue / Library / Rejected lists with batch approve/reject.
- Live preview with parameter sliders; name, description, category, subcategory, tags, rating 1–10, notes.
- Approve as a new asset, a version or a variant; request changes; reject (reason required). Every decision is stored as training data.
- "Save to library" on a layer, background or camera move sends a copy to review. The scene copy and the original stay separate.

**Added: editor**
- **Scene panel:** scenes list (click to open, drag to reorder) and the active scene's layers (drag order, 2D/3D badge, lock, hide), plus Camera, Lighting, Particles and Background rows.
- **Viewport:** always the scene camera; camera preview (0) and a full-screen preview; with the Camera selected, drag = orbit, Shift+drag = pan, wheel = zoom; a flat 2D gizmo for screen layers.
- **Inspector:** 3D/2D switch, 2D transform in pixels, camera position/look at/zoom/roll and camera-move params, background lock, library asset page.
- **Timeline:** Camera row with the camera-move clip (drag to move, drag the edges to trim).
- **Maximize/restore** any panel (button, double-click the header, Ctrl+Space). The active panel is highlighted and decides which shortcuts apply.
- **Keyboard shortcuts:** Blender-style groups (global; viewport G/R/S/0/X; timeline J/K/L/I/↑↓) and a full Help → Keyboard shortcuts page.
- **Export location:** asked once with a folder dialog, saved in the project, changeable in the Export panel or the File menu. A finished export shows its full path.
- Projects get their own folder structure: `audio/ renders/ reviews/ plan/ scenes/`.

**Added: corrections round (owner's second list)**
- **New name: Extral Studio.** Logo in the top bar, splash and About; the Extral icon is the browser-tab icon (favicon) and app icon.
- **Source code tab** next to Inspect. Nothing selected = `project.ts` (imports every scene); a scene = its module (imports the code assets it uses); a layer, camera, background, particles or library asset = how it is used plus the asset's real engine code. The same modules are written to the project's `code/` folder on save.
- **Demo robot:** a rigged chibi robot made from code (idle, wave, hug, rocket fist, jump, walk, sleep; colours, outline, chest logo). Camera moves are now previewed on it instead of Earth.
- **Export one scene or a scene range** (Export panel → Range). Scene order, timing and transitions are kept; audio is trimmed and shifted to match. File names get `_scene3` / `_scenes3-6`.
- Asset preview follows a selection in the Scene panel or viewport (layer, background, particles, camera move).
- Category **dropdown** in the Asset library and the Asset Review list (All, 3D, 2D, Backgrounds, Particles, Cameras, plus any custom category).
- **Preview backgrounds:** Asset preview can use the scene's background or a flat colour (colour picker); the viewport has a flat-colour option. Both are remembered and never change the export.
- **Keyboard shortcuts** open as a glass panel with 2–4 columns depending on the window width (vertical scroll only).

**Changed**
- The menu bar is now File, Edit, View, Help (the Scene and Timeline menus and the View layout list were duplicates).
- Gizmo keys are G/R/S (Blender) instead of W/E/R.
- Older projects open unchanged (missing fields get defaults).

## v0.2.0: Scene format + manual editor (2026-11-26, tag `v0.2`)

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
