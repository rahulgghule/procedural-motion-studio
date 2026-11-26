# Extral Studio: Detailed Specification (SPEC)

> The product was named Procedural Motion Studio when this spec was written; it is now **Extral Studio**.

> **Read `../PROJECT.md` first.** It is the master file: current status, rules, architecture and roadmap. This SPEC holds the **full detail** of the agreed design (exact colors, export options, asset metadata fields, agent behavior, and so on). Open only the section you need for the current task. Where this SPEC and `PROJECT.md` disagree about what is *built*, `PROJECT.md` wins; this SPEC describes the *intended* design.

*Sources: (1) the PDF "Procedural Motion Graphics Video Generator v1.0" (18 Nov 2026), (2) the owner's spoken requirements, and (3) the owner's "Additional Project Requirements" (26 Nov 2026). Written as the pre-build understanding document, then moved here when v0.1 started (26 Nov 2026).*

---

## 1. The idea in one paragraph

Procedural Motion Studio is a **locally hosted, web-based video studio** that turns a **script and storyboard into a finished 2D/3D motion-graphics video**. It reuses a **growing, reviewed asset library**: objects, backgrounds, camera moves, particle effects, materials and transitions. **Claude** does the creative work (new assets, new choreography). **Free or local models** do the management work: reading scripts, splitting shots, writing prompts, cataloguing, tagging and checking. Every scene is a **self-contained folder** with its own copies of the assets it uses, so edits are safe and cheap in tokens. You can edit every scene **by prompt** or **by hand**, review all **new assets** in a dedicated **Asset Review** system, and review each project's scenes in **Video Review**. Every AI call is **tracked for tokens and cost**. Nothing Claude creates is wasted: it becomes a reusable library asset *and* a training example for your own future models.

**How it differs from HyperFrames-style tools:** those generate everything from scratch on every request. This studio **remembers, reuses and improves** its own assets, keeps scenes **modular** so small changes cost few tokens, and gives you **full manual control** on top of automation.

---

## 2. Core principles (kept from the PDF, extended)

1. **Reuse the engine and assets, never lock creativity.** The library is a toolbox, not a set of fixed templates. The AI can always invent new choreography.
2. **Keep the parts separate:** what an object *is*, how it *moves*, the *camera*, the *style/theme*, and the *timeline*.
3. **Structured over random code.** Scenes are described by a validated recipe (`scene.json`), and code is generated only for genuinely new capabilities.
4. **Deterministic.** Any scene can be drawn at any exact timestamp, with a saved random seed. Preview and export always match.
5. **Small context, small cost.** Only the files that matter are sent to an AI model, never the whole project or library.
6. **Asset quality is a top priority.** Nothing enters the permanent library without review, metadata, rating and approval.
7. **Every decision becomes data.** Ratings, approvals, rejections and edits are stored in a structured form for future fine-tuning.
8. **Provider-independent AI.** Any model can be added, swapped or reassigned to any task from Settings.
9. **Safe AI.** Models only call allowed tools. Generated code runs sandboxed and is tested before it is trusted.
10. **The documentation is always true.** Technical docs are updated with every change, so any new AI session can continue the work without old chat history.

---

## 3. Hosting, users and hardware

- **Web app on localhost:** the server runs on your PC and you use it in a browser (for example `http://localhost:5173`). It is not a desktop app.
- **Hardware:** NVIDIA **RTX 4060, 8 GB VRAM**. This shapes three things:
  - **Local models:** 7–9B models run comfortably. 12–14B models are tight. Bigger models spill into system RAM and get slow.
  - **Video encoding:** the RTX 4060 has **NVENC** hardware encoding (H.264, HEVC and **AV1**), which makes exports much faster.
  - **GPU sharing:** a local LLM and Three.js rendering compete for the same 8 GB of VRAM, so heavy local models should pause during renders. Settings will include an option for this.
- **Future remote access:** later, other people may open the app through a URL while it runs on your PC.
  - **Built in from day one:** user, workspace and ownership fields in the database, a login layer that starts switched off, and a server that listens on localhost only by default.
  - **Added later:** real login, permissions and a secure tunnel (for example Cloudflare Tunnel or Tailscale), with no rewrite needed.
- **Users:** you and your brother at first, each with your own profile, projects and themes, sharing one core asset library.

---

## 4. The full pipeline (script → finished video)

```
1. NEW PROJECT
   paste script + scene descriptions + storyboard
   choose pipeline, theme template, output format (16:9 or 9:16)

2. PLAN (master agent, free/local model)
   split the storyboard into shots → shot list (scene 01..N)
   each shot brief: composition, camera, objects, mood, duration, text
   apply theme rules (palette, fonts, materials, lighting, transitions)
   → show the shot list + COST ESTIMATE to you for a quick OK  (optional "dry-run" step)

3. FIND ASSETS (retrieval, section 7.6)
   for each shot: search the library by category, tags, description, visuals,
   ratings and context → pick the best compatible assets

4. CREATE MISSING ASSETS (creative agent = Claude)
   master agent sends Claude ONLY: the shot brief, theme rules, the asset SDK rules
   Claude writes the asset → sandbox test → thumbnail + preview rendered
   SIMILARITY CHECK against the library → goes to ASSET REVIEW (draft)
   (the scene can use the draft right away; the library only gets it after approval)

5. BUILD SCENE
   create projects/<project>/scenes/scene-NN/
   copy the chosen assets into scene-NN/assets/
   write scene.json + per-part files (background, camera, lighting, particles...)

6. PREVIEW + AUTO-CHECK
   low-quality preview render → technical checks (errors, black frames)
   → optional AI visual check → a limited number of auto-fixes

7. REPEAT for scene 02, 03 ... N

8. TIMELINE
   all scenes placed in order + imported voiceover/music
   you review in VIDEO REVIEW, edit by prompt or by hand, play everything

9. EXPORT
   final render (frame-accurate) → FFmpeg (NVENC) → MP4 / other formats
```

---

## 5. Folder structure

> **As built in v0.2:** the scene part files are **JSON data** (`background.json`, `camera.json`, `lighting.json`, `particles.json`, `objects.json`), interpreted by the engine's data-scene runtime, not separate `.js` files. Per-part code modules arrive with library and AI-generated assets (v0.3/v0.5). The exact on-disk format is in `PROJECT.md` §11.2.

The **app code** and **your data** live in separate folders. That way code versions (Git) never overwrite your library or projects, and the data can be backed up on its own schedule.

```
Automating Youtube/
├── procedural-motion-studio/        ← APP CODE (Git repository, versioned v0.1, v0.2 ...)
│   ├── PROJECT.md                   ← THE file every AI session reads first: idea, status, versions, stack, file map (section 15)
│   ├── PRODUCT_OVERVIEW.md          ← business/product document (section 15)
│   ├── CLAUDE.md                    ← short pointer: "read PROJECT.md first, keep it updated"
│   ├── CHANGELOG.md                 ← what changed in every version
│   ├── apps/web/                    ← React UI
│   ├── apps/server/                 ← Fastify API, agents, jobs
│   ├── packages/…                   ← shared schemas, engine, runtime, agents, retrieval, rendering, usage…
│   └── db/migrations/
│
└── studio-data/                     ← YOUR DATA (not in Git; backed up separately)
    ├── library/                     ← permanent approved assets (originals)
    │   ├── objects/earth/v3/        ← code, manifest.json, thumbnail.png, preview.mp4, docs.md
    │   ├── backgrounds/nebula-purple/v1/
    │   ├── cameras/…  particles/…  materials/…  transitions/…  text-styles/…
    │   └── (search index is kept in PostgreSQL)
    ├── review-queue/                ← drafts waiting in Asset Review
    ├── themes/                      ← your theme templates
    ├── projects/
    │   └── project-01-solar-system/
    │       ├── project.json         ← script, storyboard, shot list, theme, scene order, audio
    │       ├── scenes/
    │       │   └── scene-01/
    │       │       ├── index.html   ← small loader; imports only files in this folder
    │       │       ├── scene.json   ← recipe: objects, timeline, keyframes, manual edits, seed
    │       │       ├── background.js  camera.js  lighting.js  particles.js  objects.js
    │       │       ├── history/     ← earlier versions of this scene (undo / restore)
    │       │       └── assets/
    │       │           └── earth/   ← COPY of library/objects/earth/v3 (records source + version)
    │       ├── audio/               ← imported voiceover and music
    │       ├── reviews/             ← Video Review notes for this project
    │       └── renders/             ← previews + final exports
    ├── datasets/                    ← training data exports (JSONL)
    └── backups/                     ← database dumps + data snapshots
```

**Rules:**

- **Copy-on-use:** a scene uses its own copy of each asset, so editing the copy never changes the library.
- **Promote back:** an improved copy can be sent to Asset Review as a **new version or variant** of the original.
- **Per-part files:** "change the background" sends only `background.js` (plus a short summary of the scene) to Claude.
- **Library updates:** when the library gets a better Earth (v4), scenes that use v3 are not silently changed. The app shows "update available", and you choose whether to update.

---

## 6. AI agents and the model router

### 6.1 Agents

| Agent | Default model type | Responsibility |
|---|---|---|
| **Master agent** | Free API or local model | Reads the script and storyboard, splits shots, refines prompts, injects theme rules, builds master prompts, chooses which files to send to Claude, coordinates the other agents |
| **Creative agent** | **Claude** | New assets, new backgrounds, effects and camera choreography, creative edits. Returns code plus a name and a description of what the asset is and does |
| **Librarian agent** | Free or local | Writes structured metadata, categories, tags and parameter descriptions. Runs the similarity check and sends assets to Asset Review |
| **Retrieval ranker** | Free or local | Judges which candidate assets fit the scene's context (section 7.6) |
| **Scene review agent** | Vision-capable model | Checks preview frames or clips for visual problems and suggests fixes |
| **Utility tasks** | Free or local | Summaries, renaming, description cleanup, dataset preparation |

### 6.2 Example: "I don't like this background"

1. The **master agent** (free) reads your request, the theme template and the scene summary, then writes a precise master prompt.
2. It sends **only** `scene-03/background.js` and the master prompt to **Claude**.
3. **Claude** returns only the new `background.js`.
4. If the background is a **small change**, it stays in the scene. If it's **completely new**, it goes to Asset Review as a candidate library asset, with a similarity check.
5. The preview updates, and token usage for that edit is logged.

### 6.3 Model router (provider-independent)

- **Model registry:** add any model with a display name, provider, model ID, API key and base URL, plus capability flags (vision, video input, tool calling, context size) and prices.
- **Supported provider types:** Anthropic (Claude), Google Gemini, Groq, OpenRouter, Cerebras, Mistral, any OpenAI-compatible API, local Ollama, local LM Studio.
- **Task routing:** every backend task is listed in Settings, and you assign a model and a fallback chain to each one.
- **Fallbacks:** if a model fails, hits a rate limit or is over budget, the router moves to the next model in the chain.
- **Structured outputs:** every agent reply is checked against a strict schema. Invalid replies are retried (a limited number of times) or escalated to a stronger model.
- **Secrets:** API keys are stored encrypted on the local server and are never sent to the browser or written into scene files.
- **Claude-specific savings:** **prompt caching** keeps the long, unchanging instructions (asset SDK rules, theme rules) cached, so repeated asset requests cost much less for that part.

### 6.4 Starting model setup (decided 26 Nov 2026)

**Keep it simple at the start:** one Master model for all management work, plus Claude for creative work.

| Role | Choice | Notes |
|---|---|---|
| **Master** (all management tasks) | **Option A:** 🖥 Qwen 3 8B (local, Ollama) · **Option B:** ☁ Gemini Flash (free API) | **One-click toggle** in the top bar (`Master: Local ⇄ Cloud`). The same task can be run on both to compare. Mistral can replace Gemini as the cloud option if Gemini's daily limit is too small |
| **Creative** (new assets, backgrounds, effects, camera moves) | **Claude Opus 5.5** | The only creator at the start, since the library is empty |

**How Claude is connected (subscription, not API):**
- The owner has a **Claude subscription, not an API key**. So the creative agent calls Claude through the **locally installed Claude Code CLI in headless mode** (`claude -p … --model opus --output-format json`), using the owner's subscription login.
- The CLI returns token usage in its JSON output, which feeds the usage dashboard.
- It runs with **no extra tools enabled** and in a separate working folder, so it can only return code and text.
- **Limits:** subscription usage limits apply (usage windows). Whether Opus is included depends on the subscription plan. This is for **personal local use only**; if the app is ever shared with others or sold, it must switch to a Claude API key.
- **Exception to the PDF:** the PDF said "do not depend on Claude Code at runtime". That rule is relaxed here on purpose. "Claude (subscription via CLI)" is just one provider type in the router, and **"Claude (API key)" can replace it later in Settings with no code changes**.

**When a model fails or hits a limit: stop and ask, never auto-switch.**
The app pauses the task and shows a message, for example:

> "Gemini Flash reached its daily limit. Switch Master to Qwen 3 8B (local) and continue? [Switch & continue] [Wait] [Cancel]"

The same applies if Ollama isn't running, or if Claude's subscription limit is reached. Nothing switches without your OK. (An "auto-switch" setting can be added later if you want it.)

**Under the hood:** the code still has one routing slot per task, all pointing to "Master" for now. Per-task models (section 9.5 D) become an **"Advanced" option later**, enabled by a Settings change, not a rewrite.

---

## 7. Asset system (top priority)

> **Built in v0.3 (2026-11-26):** assets are **code** (three.js / canvas), never imported meshes. A library item is a preset of a built-in code asset (`base` + `params` + metadata, `studio-data/library/<id>/`), with categories 3D object, 2D screen layer, background, particles and camera move. Each scene layer has a space (3D World or 2D Screen). Review = approve as new/version/variant, request changes, reject with a reason; all decisions go to `asset_events`. Custom code modules and the similarity check (§7.4) come with AI asset generation (v0.5). See PROJECT.md §10–§11.

### 7.1 What counts as an asset

Asset types include:
- procedural 3D objects (Earth, nucleus, molecule…) and imported GLB models
- 2D illustrations and SVGs
- backgrounds (nebula, star field, gradient…)
- particle systems and effects (glow, sparks, trails)
- materials and shaders
- camera moves and controllers
- behaviours (orbit, explode, follow…)
- lighting setups and transitions
- text and typography styles
- scene fragments (useful reusable chunks of scenes)

Each scene also records which camera move, particles and background it used, so those can become assets too.

### 7.2 Asset metadata (every asset)

| Field | Example |
|---|---|
| `id` | `bg.nebula-purple` |
| `name` / `description` | "Purple nebula with slow drifting dust" |
| `category` / `subcategory` | background / space |
| `tags` | nebula, space, purple, glow, stars |
| `parameters` | typed list with defaults and limits (colour, density, speed…) |
| `version` | 1.2.0 (+ link to previous versions and variants) |
| `parentId` / `variantOf` | if it's an improved version or variation |
| `source` | claude-generated / manual / imported / promoted-from-scene |
| `createdBy` / `createdAt` / `updatedAt` | creator and timestamps |
| `model` / `promptRef` | which model made it and the prompt record (for training data) |
| `dimension` / `supportedStyles` | 2D, 3D or both; which themes and styles it supports |
| `dependencies` / `engineVersion` | what it needs to run |
| `performance` | approximate cost (light / medium / heavy) for preview-quality decisions |
| `rating` | 1–10 |
| `status` | draft / in-review / approved / rejected / deprecated |
| `reviewNotes` / `rejectionReason` | your feedback |
| `thumbnail` / `preview` | rendered image + short clip |
| `usage` | which projects and scenes use it, and how often |
| `license` / `provenance` | where it came from |

### 7.3 Asset Review system (global, separate from Video Review)

**Every new or modified asset lands here**, from any project.

The review screen gives you these controls for each asset:
- **Play** the preview (loop, scrub, rotate the camera around it, view it in each theme).
- **Understand it:** the AI-written explanation of what it does and its parameters, with live sliders to try the parameters.
- **Edit** the description, category, subcategory and tags.
- **Rate** it from 1 to 10.
- **Instruct the AI** ("make the glow softer", "add a parameter for rotation speed") to regenerate it as a new draft.
- **Decide:**
  - approve as a new asset
  - approve as a **new version** of an existing asset
  - approve as a **variant**
  - **reject** (a reason is required)
  - send back for changes
- **View the code** and the code diff.
- **Batch actions** for many drafts at once.
- **Filters:** by project, type, source, date and similarity status.

### 7.4 Similarity check (automatic, on every new asset)

When a new asset arrives (for example a Claude-made nebula), the librarian compares it to the library in four ways:

| Method | How |
|---|---|
| **Visual** | Compares rendered thumbnails and frames (image embeddings + perceptual hash) |
| **Code** | Normalised code comparison and code embeddings |
| **Function** | Overlap of parameters, capabilities and behaviour |
| **Text** | Similarity of name, description, tags and category |

If a similar asset exists, Asset Review shows a **side-by-side comparison**:
- both previews playing in sync
- a list of differences: visual, parameters and code diff
- the similarity score and ratings for each

You then choose one of: keep the old one, replace it with a new version, keep both as variants, or reject the duplicate.

### 7.5 Ratings and feedback as training data

- Rating **1–10**: 9–10 is high quality, 1–2 is low quality.
- Every rating, approval, rejection reason, description edit, tag change and AI instruction is stored as structured data.
- **Ratings never decide alone.** They are one signal among many (see 7.6).

### 7.6 Contextual retrieval (how assets are chosen)

Assets are chosen in three steps:

1. **Understand the need:** "Earth in space, cinematic theme" means the scene needs a planet object plus a space background (galaxy, nebula or star field), lighting and maybe particles.
2. **Find candidates:** search categories, tags, descriptions, text search and (later) semantic and visual search.
3. **Filter for compatibility:** keep assets that support this theme or style, 2D/3D mode, engine version and performance limits. Drop rejected and deprecated assets.
4. **Rank:** a weighted score made of
   **context relevance** (biggest weight) + **theme fit** + **visual and style match** + **rating** + **past success** (approval rate, reuse count) − **performance cost**.
5. **Example:** 10 matches → 5 are actually suitable → the highest-rated *among those 5* that best fits the scene wins.
6. **Explainable:** the app shows *why* each asset was picked ("matches: space background, supports Cinematic theme, rated 9").

### 7.7 Asset lifecycle

```
generated / imported / modified
   → sandbox test + thumbnail + preview
   → metadata (librarian) + similarity check
   → ASSET REVIEW (draft)
   → approve (new / version / variant) | reject | regenerate
   → permanent library (versioned) → reused by retrieval → improved → new version …
```

---

## 8. Video Review (per project)

Every project has its own **Video Review** section, separate from Asset Review:

- a list of all scenes with preview, status (draft / needs fixes / approved) and notes
- **AI review findings** per scene: a frame screenshot, the issue, a suggested fix, and buttons to apply or ignore it
- what AI review checks for: black or empty frames, objects off-screen or clipped, wrong theme colours, unreadable text, broken effects, runtime and shader errors, scene length that doesn't match the shot brief
- **your own notes** pinned to a timestamp ("at 0:04, Earth too dark")
- a review of the full assembled video before export
- the AI auto-fixes only a limited number of times, then asks you

---

## 9. User interface

### 9.1 Editor layout

> Early sketch. The **final layout, colors and fonts** are in **section 9.6 (Design system)**.

```
+------------------------------------------------------------------------------------------+
| File  Edit  Project  Assets  Scene  Timeline  Render  Review  AI  View  Help   [usage $] |
+--------------------+------------------------------------------------+--------------------+
| LEFT PANEL (tabs)  | CONTEXT TOOLBAR (changes with selection)       | RIGHT PANEL (tabs) |
|  Library           | Select  Move  Rotate  Scale  Keyframe  Replace | Properties         |
|   search + filters | Edit prompt  Import asset  Duplicate  Delete   | Import             |
|   folders/tags     +------------------------------------------------+ Export / Render    |
|   thumbnail grid   |                                                |  (all sub-options) |
|   (zoom, hover     |            2D / 3D VIEWPORT                    | Theme              |
|    preview, drag   |   gizmos · camera view · safe-area guides      | AI chat            |
|    & drop)         |   16:9 / 9:16 frame overlay                    | Review             |
|  Scenes            |                                                | History (undo)     |
|  Outliner (objects)+------------------------------------------------+                    |
|                    | PROMPT BAR  "make the Earth spin slower"   [→] |                    |
+--------------------+------------------------------------------------+--------------------+
| TIMELINE   ▶ ⏸ ⏮ ⏭  00:12.04 / 01:45.00     zoom ─────●──                                  |
|  Scenes:  [scene01][scene02][scene03][scene04][scene05] …                                 |
|  Tracks (selected scene): Earth ◆──◆──◆   Camera ◆────◆   Background ◆                    |
|  Audio:   voiceover ▂▃▅▃▂▁▂▃   music ▁▂▂▃▂▂▁                                              |
+------------------------------------------------------------------------------------------+
```

### 9.2 Main screens and tabs

1. **Home / Projects:** recent projects, create new, choose your profile (you or your brother).
2. **New project wizard:** script, storyboard, scene descriptions, pipeline, theme, format, budget.
3. **Editor:** the layout above.
4. **Asset Library:** a full-screen browser with large thumbnails, zoom slider, filters, folders, collections and favourites.
5. **Asset Review:** global review queue (section 7.3).
6. **Video Review:** per project (section 8).
7. **Themes:** create and edit theme templates (palette, fonts, materials, lighting, line style, transitions, sample frames) with live preview.
8. **Render Queue:** job progress, logs, outputs, re-render, cancel.
9. **Usage & Costs:** dashboards (section 11).
10. **Settings:** section 9.4.
11. **System Health:** checks GPU, FFmpeg, database, disk space and model connections.

### 9.3 Manual editing

- Click any object (for example the Earth), and a gizmo appears for **move, rotate and scale**. You can also type exact values in Properties.
- **Keyframes** on the timeline, with easing curves.
- **Drag and drop** from the library into the viewport, onto the timeline or onto an object (to replace it).
- **Undo/redo** of every change, plus a **scene history** to restore earlier versions.
- **Manual edits are locked into `scene.json`**, so AI edits don't overwrite them. The AI is told which properties you locked.
- **Keyboard shortcuts** like a normal editor: W/E/R for move/rotate/scale, Space to play, Ctrl+Z to undo.

### 9.4 Settings (extensive)

| Section | Contents |
|---|---|
| **Models** | model registry, API keys, test connection, capabilities, prices |
| **Task routing** | model + fallbacks per task (shot planning, asset creation, editing, review, tagging, similarity, ranking…) |
| **Budgets & alerts** | limits per run, project, day, month, model and agent; warning thresholds; hard stops |
| **Agents** | retry limits, auto-fix limits, approval gates ("ask before using Claude"), dry-run on or off |
| **Assets** | similarity sensitivity, auto-thumbnail settings, default categories, review rules |
| **Retrieval** | ranking weights (relevance vs rating vs theme fit), minimum rating to auto-use |
| **Render & export defaults** | resolution, fps, codec, quality presets, NVENC on or off, preview quality |
| **Editor** | units, snapping, grid, autosave interval, shortcuts, interface theme (dark/light) |
| **Performance / GPU** | pause local models during render, VRAM limits, preview particle reduction |
| **Storage** | data folder location, backup schedule, cleanup of temporary frames |
| **Profiles & workspaces** | creators, default theme per creator, (later) users and permissions |
| **Remote access** | (later) enable URL access, login, allowed users |
| **Training data** | what to log, export dataset, anonymise |
| **Logs** | AI call logs, errors, retention |

### 9.5 Settings → Models tab (one place for all models)

Every model, offline or API, is managed in **one tab**.

> **At the start (section 6.4):** the tab is in **Simple mode**. It holds the model list, the **Master toggle** (Qwen 3 8B local ⇄ Gemini Flash cloud), and the **Creative model** (Claude Opus 5.5 via subscription). The per-task routing table (D) stays hidden under "Advanced" until we need it.

**A. My models: offline and API in one list**

| Name | Type | Provider | Model ID | Status | Speed (measured) | Actions |
|---|---|---|---|---|---|---|
| Qwen 3 8B | 🖥 Offline | Ollama | `qwen3:8b` | 🟢 Ready | 41 tokens/s | Test · Benchmark · Edit · Remove |
| Gemini Flash | ☁ API | Google | `gemini-…-flash` | 🟢 Connected | 190 tokens/s | Test · Benchmark · Edit · Remove |
| Claude Opus 5.5 | ☁ API | Anthropic | `claude-opus-5-5` | 🟢 Connected | — | Test · Edit · Remove |

**B. "+ Add model" form**

- **Type:** Offline (Ollama / LM Studio) or API.
  - **Offline:** the app **auto-detects** models installed in Ollama or LM Studio, and you pick from the list. A "Download model" button pulls new ones through Ollama.
  - **API:** choose the provider (Anthropic, Gemini, Mistral, Groq, OpenRouter, OpenAI-compatible…), then paste the API key and model ID. The base URL is pre-filled.
- **Display name** (your own label).
- **Capabilities:** text, vision, video input, tool calling, context size. These are auto-filled where possible.
- **Price** per million tokens (0 for free/offline). Used for cost tracking.
- **Free-tier limits** (requests per minute and per day), so the router knows when to switch.
- **Private** checkbox: this model may receive private data (local models and Claude).
- **Test connection** and **Benchmark** (see C).

**C. Benchmark button**

The app runs a few standard tasks (tag an asset, refine a prompt, plan 5 shots) on *your* PC or connection and shows the real numbers: tokens/second, time to first word, total time per task, and how often its JSON was valid. You compare models with facts instead of guesses.

**D. Task routing: primary and secondary per task**

| Task | Primary model | Secondary (fallback) | Backup 3 (optional) | Private? |
|---|---|---|---|---|
| Shot planning | [ Mistral ▾ ] | [ Qwen 3 8B ▾ ] | [ Claude Haiku 5.5 ▾ ] | ☐ |
| Prompt refinement | [ Groq gpt-oss ▾ ] | [ Qwen 3 8B ▾ ] | [ — ▾ ] | ☐ |
| Asset creation | [ Claude Opus 5.5 ▾ ] | [ Claude Sonnet 5.5 ▾ ] | [ — ▾ ] | ☐ |
| Metadata / tags | [ Qwen 3 8B ▾ ] | [ Groq ▾ ] | [ — ▾ ] | ☑ |
| Video review | [ Gemini Flash ▾ ] | [ Gemma 4 E4B ▾ ] | [ Claude Sonnet 5.5 ▾ ] | ☐ |
| … every backend task listed … | | | | |

- Each dropdown shows only models with the needed capability. For example, video review only lists models that accept video or images.
- **The router switches to the secondary model when:** the primary fails, hits a rate limit, goes over budget, returns invalid output twice, or is offline (for example Ollama not running).
- **Per-project override:** a project can use different models than the global defaults.
- Every switch is logged, so the usage page shows "planned with Mistral, fell back to Qwen at 14:02".

### 9.6 Design system: "Graphite Pro + Cyan" (chosen 26 Nov 2026)

**Reference image:** [`design-reference/editor-look-reference.jpg`](design-reference/editor-look-reference.jpg). It shows a professional editing suite on an ultrawide monitor: dark graphite panels, a dense thumbnail bin, preview monitors, and a large multi-track timeline with cyan/teal and blue clips. This is a **look and feel reference only**. The app is our own original design, not a copy of any existing editor.

**Chosen direction:** the neutral graphite base of theme A ("Graphite Pro") with the cyan accent of theme B ("Midnight Studio"), in a pro editor layout. Dark is the default. A light theme is available in Settings.

#### 9.6.1 Design principles

1. **Content first.** The interface is neutral gray so scene colors are judged correctly. Color in the UI is used only for meaning (selection, track type, status).
2. **Dense but calm.** Professional density (many panels, small text) with clear grouping, thin borders and plenty of alignment. No clutter, no decoration.
3. **Flat.** No gradients, glows or heavy shadows on panels. Depth comes from 3–4 gray levels. A subtle shadow is allowed only on floating menus and dialogs.
4. **One accent.** Cyan marks the active and selected thing and the main action. Everything else stays gray.
5. **Wide-screen ready.** Panels dock, resize and collapse. The timeline and monitors take the extra space on ultrawide screens.
6. **Keyboard friendly.** Every main action has a shortcut, and focus states are always visible.

#### 9.6.2 Color tokens: dark theme (default)

| Token | Hex | Use |
|---|---|---|
| `--bg-base` | `#141518` | App background behind panels |
| `--bg-panel` | `#1C1D21` | Panels (library, inspector, timeline) |
| `--bg-raised` | `#24262B` | Panel headers, inputs, track headers |
| `--bg-hover` | `#2C2F35` | Hover, active tab background |
| `--bg-viewport` | `#0B0C0E` | Monitors and 3D viewport surround |
| `--border` | `#33363D` | Hairline borders and dividers (1px) |
| `--border-strong` | `#454952` | Focused panel and input borders |
| `--text-primary` | `#DCDEE2` | Main text |
| `--text-secondary` | `#8A8E97` | Labels, secondary info, timecode ruler |
| `--text-disabled` | `#5A5E66` | Disabled items |
| `--accent` | `#2EC4D6` | Selection, active tool, play, focus ring, primary button |
| `--accent-hover` | `#4FD3E2` | Accent hover |
| `--accent-muted` | `rgba(46,196,214,0.15)` | Selected row and thumbnail background |
| `--on-accent` | `#05262B` | Text on cyan buttons |

**Status colors:**

| Token | Hex | Use |
|---|---|---|
| `--success` | `#3FB27F` | Approved, connected, render done |
| `--warning` | `#E5A93B` | Budget warning, needs review, rate limit near |
| `--danger` | `#E5484D` | Errors, rejected, delete, **timeline playhead** |
| `--info` | `#5B8DEF` | Info messages, links |

**Timeline track and clip colors** (each clip has a filled body, a 1px lighter border, and white text):

| Track type | Color | Hex |
|---|---|---|
| Scenes (V1), even/odd alternation | Teal / Blue | `#1F8E98` / `#3B6FD4` |
| Effects and particles (V2) | Purple | `#7A5CC9` |
| Text and titles (T1) | Slate | `#4A5160` |
| Camera moves | Amber-brown | `#9A6B2F` |
| Voiceover (A1) | Green waveform on 18% green fill | `#3E9E6A` |
| Music (A2) | Blue-teal waveform on 18% fill | `#2E7A8F` |
| Sound effects (A3) | Olive | `#7F8F3A` |
| Selected clip (any type) | 1.5px cyan outline | `#2EC4D6` |
| Playhead | Red line + red handle | `#E5484D` |
| Markers | Yellow | `#E5C33B` |

**Asset status badges** (library and Asset Review): Draft = gray, In review = amber, Approved = green, Rejected = red, Deprecated = dim gray with a strike-through. **Rating:** 1–10 shown as a small bar or number (9–10 green, 5–8 neutral, 1–4 amber).

**Viewport colors:** gizmo axes X = red `#E5484D`, Y = green `#3FB27F`, Z = blue `#5B8DEF`, selected axis = cyan. Grid lines `#2A2D33`. Safe-area guides 40% white dashed. The selection outline is cyan.

#### 9.6.3 Color tokens: light theme (optional)

| Token | Hex |
|---|---|
| `--bg-base` | `#EEF0F3` |
| `--bg-panel` | `#FFFFFF` |
| `--bg-raised` | `#F6F7F9` |
| `--bg-hover` | `#ECEEF2` |
| `--bg-viewport` | `#1A1B1E` (monitors stay dark, so video is judged correctly) |
| `--border` | `#DDE0E5` |
| `--text-primary` | `#1D2127` |
| `--text-secondary` | `#646B76` |
| `--accent` | `#0E8FA0` (darker teal for contrast on white) |
| `--on-accent` | `#FFFFFF` |

The track colors stay the same in both themes.

#### 9.6.4 Typography

| Use | Font | Size / weight |
|---|---|---|
| UI text | **Inter** (open source; fallback: Segoe UI, system-ui) | 12px regular for panels, 13px for forms and dialogs |
| Panel titles, tabs | Inter | 12px medium (500) |
| Page headings | Inter | 16–20px medium |
| Small labels (ruler, badges) | Inter | 10–11px |
| **Timecode, numbers, code** | **JetBrains Mono** (open source) | 11–12px, tabular numbers |

Only two weights are used: 400 and 500. Text is sentence case everywhere. Numbers in Inspector fields are right-aligned with fixed-width digits so values don't jump while scrubbing.

#### 9.6.5 Spacing, shape and size

- **Spacing scale:** 2, 4, 6, 8, 12, 16, 24 px. Panels have 6px gaps between them and 8px inner padding.
- **Corner radius:** 3px for thumbnails, clips, small inputs; 4px for panels and buttons; 8px for dialogs.
- **Borders:** 1px `--border` hairlines; no shadows on docked panels.
- **Control height:** 24px (compact panels), 28px (forms), 32px (dialogs).
- **Icons:** one consistent outline icon set (Lucide or Tabler), 16px in toolbars and 14px in dense lists.
- **Thumbnails:** 16:10 cards with the name at the bottom-left and a status badge top-right; size adjustable with the zoom slider (from 64px to 320px wide).
- **Track heights:** video 24px, audio 32px (waveform), resizable; track headers are 56–140px wide with name, mute/solo/lock and visibility toggles.

#### 9.6.6 Main layout (Edit workspace)

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ Motion Studio  [Plan][Edit][Assets][Review][Render]   tokens 41k·$0.38  Master:⇄  [Export]│
├────────────┬───────────────────────┬────────────────────────────┬────────────────────┤
│ ASSET      │  ASSET PREVIEW        │  SCENE VIEWER              │ INSPECTOR          │
│ LIBRARY    │  (selected asset,     │  (current scene, gizmos,   │ transform, params, │
│ search     │   plays, rotates)     │   16:9 / 9:16 safe areas)  │ effects, keyframes │
│ thumbnail  │  ⏮ ▶ ⏭                │  ⏮ ▶ ⏭  00:00:12:04        │                    │
│ grid       ├───────────────────────┴────────────────────────────┤ (tabs: Inspector · │
│ folders    │ AI  "make the Earth spin slower…"            [Send]│  Export · AI chat ·│
│            │                                                    │  History)          │
├────────────┴────────────────────────────────────────────────────┴────────────────────┤
│ TIMELINE   ▶ Play all   zoom ─●─                                                      │
│  T1 Text    [Title]                      [Caption]                                    │
│  V2 FX        [particles · dust]     [glow burst]                                     │
│  V1 Scenes [scene 01][scene 02][ scene 03 ][scene 04][scene 05]        │ red playhead  │
│  A1 Voice  ▂▃▅▃▂▁▂▃▅▆▅▃▂▁▂▃▅▃▂▁▂▃▅▆▅▃▂                                                │
│  A2 Music  ▁▂▂▃▂▂▁▂▂▃▂▂▁▂▂▃▂▂▁▂▂▃▂▂▁▂▂                                                │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

- **Top bar:** app name, the **workspace tabs**, always-visible token usage and cost, the **Master model toggle**, and the primary **Export** button (cyan; the only cyan button on screen).
- **Panels** are dockable and resizable, and the layout is saved per workspace. "Reset layout" is in the View menu.
- **Ultrawide (3440px+):** the library gets more columns, both monitors grow, and the timeline shows more time. **1920px:** the layout above. **Minimum 1280px:** the Asset Preview monitor folds into a tab next to the Scene Viewer.

#### 9.6.7 Workspace layouts

| Workspace | Layout |
|---|---|
| **Plan** | Left: script and storyboard editor. Centre: shot list cards (scene number, brief, duration, assets found or missing, cost). Right: theme selector, budget, dry-run estimate, "Generate scenes" button |
| **Edit** | The layout in 9.6.6 |
| **Assets** | Full-screen library: large thumbnail grid, folders and collections on the left, filters on top, and a detail panel on the right (preview player, metadata, rating, versions, where used). The **Asset Review** queue is its own tab here, with a side-by-side compare view for similar assets |
| **Review** | Project **Video Review**: scene list with status on the left, large player in the centre with timestamp notes on its timeline, and AI findings on the right (screenshot, issue, fix, apply/ignore) |
| **Render** | Export settings and presets on the left, render queue with progress and logs in the centre, finished outputs on the right |
| **Settings** | Left navigation (Models, Budgets, Agents, Assets, Render, Editor, Storage…), forms on the right |

#### 9.6.8 Components (how they look)

- **Primary button:** cyan fill with dark text, used once per view (Export, Generate, Approve). **Secondary button:** gray fill `--bg-raised` with a 1px border. **Ghost button:** text only, for toolbars. **Danger button:** red text, red fill only in confirm dialogs.
- **Inputs:** `--bg-raised`, 1px border, cyan focus ring; numeric fields can be **dragged left/right to change the value** (like pro tools).
- **Panel header:** 24px tall, `--bg-raised`, title on the left and actions (⋯, collapse) on the right.
- **Tabs:** text tabs; the active one has a `--bg-hover` background and cyan text.
- **Thumbnails:** hover plays a short preview; a selected thumbnail has a cyan outline and a muted cyan background; a drag ghost shows while dragging.
- **Toasts:** bottom-right, small, auto-hide; errors stay until dismissed.
- **Stop-and-ask dialog** (model limit or failure): centred, 8px radius, clear message and three buttons: Switch & continue (primary) · Wait · Cancel.
- **Progress:** thin cyan bars; long jobs show steps ("Planning ✓ → Finding assets ✓ → Building scene 3 of 10…").
- **Empty states:** a short invitation plus an action ("Start your first project · Create project").

#### 9.6.9 Motion and feedback

- UI animations are short and subtle: 120 ms for hover and press, 180 ms for panels opening, no bouncing.
- The playhead and scrubbing are real-time; the UI never animates while you scrub.
- Every action shows feedback within 100 ms (button press state, spinner for longer tasks).

#### 9.6.10 Accessibility

- Text contrast is at least 4.5:1 against its background (WCAG AA). The tokens above were chosen for this.
- Focus is always visible (2px cyan ring).
- Color is never the only signal: status badges also have text, and track types also have labels.
- The UI scale can be set from 90% to 125% in Settings → Editor, for big and small monitors.

#### 9.6.11 Implementation notes

- All colors, fonts and sizes are **CSS variables in one file** (`packages/ui/src/tokens.css`). The dark and light themes are two sets of the same variables, switched by a `data-theme` attribute.
- **No hard-coded colors in components.** That way, new themes (for example a Violet or Amber accent) can be added later by adding a token set.
- Track colors and status colors are also tokens, so they're consistent in the timeline, library and review screens.
- `PROJECT.md` will hold a short version of this section plus the path to `tokens.css`.

### 9.7 Desktop-software feel (runs on localhost, looks like real software)

**Goal:** although it runs in the browser on localhost, Motion Studio must look and behave like professional desktop software (in the spirit of Blender or a pro video editor), not like a website.

**Window and launch**
- **Desktop shortcut "Motion Studio"** (own icon): starts the local server and opens the app.
- **Installable app (PWA):** opens in its own window with its own taskbar icon, with no browser tabs or address bar.
- **F11 = full screen**, plus a full-screen button in the View menu. The layout fills the whole screen edge to edge.
- **Splash screen** while starting: logo, version, loading steps (server, database, GPU check, Ollama).
- **Window title** shows the project name and unsaved state: `● Solar System — Motion Studio v0.3`.

**Behaves like software, not a web page**
- **The page never scrolls.** The layout is fixed to the screen size, and only panels scroll inside themselves.
- **Real menu bar** (File, Edit, View, Assets, Scene, Timeline, Render, Review, AI, Help) with dropdowns, sub-menus, separators and **shortcuts shown next to each item**.
- **Custom right-click menus** everywhere (clip, asset, object, track) instead of the browser's menu.
- **No text selection or image dragging** on interface elements. Only real text fields are selectable.
- **App keyboard shortcuts take over browser ones:** Ctrl+S saves the project, Ctrl+Z/Y undo/redo, Space plays, Delete removes, Ctrl+D duplicates, W/E/R move/rotate/scale, J/K/L for timeline playback. A **shortcut editor** is in Settings.
- **Unsaved-changes guard:** closing the window with unsaved work asks first. Autosave runs in the background.
- **Custom thin scrollbars** and **tool cursors** (move, rotate, scale, scrub, resize) matching the theme.
- **Tooltips** after a short hover show the name and shortcut ("Rotate (E)").
- **Status bar at the bottom:** autosave state, render/job progress, GPU and VRAM use, Master model, connection status, app version.
- **Dockable panels** that can be resized, collapsed, swapped and reset. The layout is saved per workspace.
- **Smooth performance:** 60 fps viewport and timeline scrubbing. Heavy work (AI, rendering, thumbnails) runs in the background and never freezes the interface.

**Stays easy to update:** it's still a localhost web app underneath, so updates are one command (or an "Update" button), and it can be wrapped as a real `.exe` later (Tauri/Electron) without a rewrite (section 3).

### 9.8 Blender-style flexible workspace (added 26 Nov 2026, built in v0.2)

The Edit workspace is **not** a fixed three-panel layout. It's a set of **areas**, like Blender:

| Capability | Behavior |
|---|---|
| **Resize** | Drag the gutter between any two areas, horizontally or vertically (min 64 px each) |
| **Panel type** | Every area header has a dropdown: Viewport, Timeline, Export, Asset library, Properties, AI chat. Any area can become any type (for example, Export → Timeline) |
| **Duplicate** | "Split right" or "Split down" duplicates an area, so several instances of the same panel can be open (for example, two Timelines or two Viewports) |
| **Limit** | Up to **6** visible areas. The split buttons are disabled at 6 |
| **Collapse** | An area collapses to a 30 px strip (vertical in a row, horizontal in a column) showing its icon and name. Click to restore. The last expanded area in a group can't collapse |
| **Close** | Removes an area; its space goes to its neighbors. The last area can't be closed |
| **Flexible proportions** | Each row and column has its own size weights. Example: row 1 = Viewport 46% · Assets 30% · Properties 24%; row 2 = Timeline 50% · Export 26% · AI 24%. Any area can be split, starting from any position |
| **Default** | "Studio": all six panels (Assets · Viewport · Properties / Timeline · Export · AI chat) |
| **Too small** | Under 220×120 px an area shows only its icon and an X, and the body says "Too small · Remove". The X is always visible at every size |
| **Presets** | Layouts menu: Studio, Editing, Simple, Two timelines, plus "Reset to default" |
| **Saved layouts** | Name and save the current arrangement (structure, sizes, panel types, collapsed state). Restore or delete it later from the Layouts menu. Saving under the same name replaces the old one |
| **Memory** | The current layout is remembered (per browser now; per project once projects exist) |

**Model:** a split tree. A `row` split holds children side by side; a `column` split stacks them. Each split has `sizes[]` weights. Splitting in the parent's direction adds a sibling; splitting in the other direction nests a new split. Closing unwraps single-child splits. All operations are pure functions with unit tests (`apps/web/src/dock/layoutTree.ts`). Every panel instance reads the shared editor state, so duplicates stay in sync (same playhead time).

---

## 10. Export and rendering

| Option | Values |
|---|---|
| **Aspect ratio** | **16:9 (primary)**, **9:16 (Shorts)**, 1:1, 4:5, custom |
| **Resolution** | 720p, **1080p**, 1440p (2K), **2160p (4K)**, and the vertical equivalents (1080×1920, 2160×3840), custom |
| **Frame rate** | 24, 25, 30, 50, 60, custom |
| **Video codec** | H.264, H.265/HEVC, AV1, ProRes (editing), VP9; PNG/EXR image sequence |
| **Encoder** | NVIDIA NVENC (fast, GPU) or CPU (x264/x265, higher quality per bit) |
| **Quality control** | presets (draft / standard / high / master), CRF/CQ value, bitrate (CBR/VBR), max bitrate, two-pass |
| **Colour** | Rec.709 SDR (default), 8- or 10-bit, pixel format |
| **Transparency** | alpha output (ProRes 4444 / WebM VP9 / PNG sequence) for compositing |
| **Audio** | include audio tracks, codec (AAC/Opus/WAV), bitrate, sample rate, loudness normalisation |
| **Range** | full timeline, selected scenes, in/out range, single frame (PNG) |
| **Platform presets** | YouTube 4K, YouTube 1080p, YouTube Shorts, Instagram Reel, custom saved presets |
| **Output** | file name pattern, folder, open when finished |

**Rendering method (from the PDF):**
1. A headless browser (Playwright + Chromium) loads each scene.
2. It steps the scene to each exact frame timestamp and captures the frame.
3. FFmpeg encodes the frames.
4. The output is validated (duration, fps, size, codec).

Previews use lower quality, but always the same recipe and seed.

**16:9 ↔ 9:16:** scenes are built for one main format, and a "reframe" option adjusts the camera and layout for the other format, with safe-area guides in the viewport.

---

## 11. Audio (current scope and future)

- **Now:** you import voiceover and music manually, place them as clips on audio tracks, then trim, move, set volume and fade, and mix them into the export.
- **Not now:** no AI voice generation and no automatic scene-to-voice sync.
- **Ready for later:** audio clips use a generic "audio source" interface (file / TTS / generated), and the timeline supports **markers and transcript fields**. That means AI voiceover (TTS), automatic syncing and caption generation can be added later as plug-ins without changing the architecture.

---

## 12. AI usage and token monitoring

**Every AI call is logged with:**
date and time, project, scene, agent, task, provider, model, input tokens, output tokens, cached tokens, total tokens, estimated cost, latency, success or failure, and retries.

**Dashboards:**
- totals today, this week, this month and all time
- breakdowns by **model**, **agent**, **task** and **project**
- per project: the full cost of making that video, and the cost per scene
- per task: "asset `bg.nebula-purple` was created by Claude Opus 5.5, used 8,200 input and 3,100 output tokens, cost $0.09"
- history charts and an exportable CSV

**Budgets and warnings:**
- limits per run, project, day, month, model and agent
- configurable warning thresholds (for example a warning at 80% and a stop at 100%)
- a **cost estimate before a pipeline runs** ("planning 12 scenes ≈ $X with current settings")
- an always-visible usage indicator in the top bar

**Prices:** a price table per model, editable in Settings because providers change prices. For free models, rate-limit usage is tracked instead (requests per minute or day used).

---

## 13. Training dataset (for future fine-tuning)

Records are collected automatically from day one and stored in the database, with **JSONL export**:

- **Asset generation:** request → master prompt → theme → model → generated code → metadata → thumbnail → similarity result → rating → approved/rejected + reason
- **Edits:** before code → instruction → after code → result rating
- **Planning:** script/storyboard → shot list → your corrections
- **Retrieval:** scene context → candidates → chosen asset → whether you kept or replaced it

**Use later:** fine-tune a local model with **LoRA** (for example a 7–8B coder model, which is realistic on an RTX 4060 using QLoRA, or a cloud GPU for bigger models) so it creates assets in your style and depends less on Claude. Only high-rated, approved examples are used for training. This pays off after a few hundred good examples.

---

## 14. Model options (researched 26 Nov 2026)

*Based on a web search on 26 Nov 2026. Most sources were third-party blogs that sometimes disagree. **Free tiers change often**, so check each provider's own console when you create the keys. Because the router is provider-independent, any of these can be swapped later in Settings.*

### 14.1 The big picture: free tiers got much smaller in 2026

- **Groq** removed Llama models from its free tier (Aug 2026).
- **Cerebras** ended its free tier (Jul 2026). It now offers only a $5 trial, and needs a card.
- **GitHub Models** was retired (Jul 2026).
- **Gemini Flash** free limits are reported as low as **20 requests per day** on some projects.

**What this means for the design:**
1. **Local models (Ollama) become the backbone** for the frequent small management tasks: tagging, metadata, ranking and summaries. They're free, private and unlimited.
2. **Free cloud APIs** handle tasks that need a smarter model or video input, with fallback chains.
3. **Claude Haiku 5.5 is a very cheap paid safety net** ($0.10 / $0.50 per million tokens in/out). A typical master-agent call of about 6K tokens in and 1.5K out costs about **$0.0014**, so **1,000 calls ≈ $1.40**. That buys reliability when free tiers run out.
4. **Claude Opus 5.5 / Sonnet 5.5** handle the creative work, as planned.

### 14.2 Cloud APIs: current status

| Provider | Free? | Reported free limits | Strengths | Weaknesses | Best use here |
|---|---|---|---|---|---|
| **Anthropic Claude** | Paid | n/a. Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, **Haiku 5.5 $0.10/$0.50** per million tokens | Best creative code, reliable structured output, prompt caching | Costs money | **Asset creation** (Opus/Sonnet); **cheap fallback** for any task (Haiku) |
| **Google Gemini API** | ✅ Free tier | Flash: conflicting reports, **20/day** to ~1,500/day, ~5–10/min. Flash-Lite: ~15/min, 500/day. **Gemma 4: ~30/min, 14,400/day.** Pro models: not free | **Native video input** (ideal for video review), vision, huge context | Low and unclear Flash limits; **free-tier prompts may be used to improve Google products and seen by human reviewers** | **Video review** (Flash), master agent (Flash / Gemma 4) |
| **Groq** | ✅ Free tier | gpt-oss-120b, gpt-oss-20b, qwen3.8-27b (preview): **30/min, 1,000/day, 8K tokens/min, 200K tokens/day** | Extremely fast; strong open models | **8K tokens/min means no big prompts** (long scripts won't fit); catalog changes without notice | Fast short tasks: prompt refinement, classification |
| **Mistral** | ✅ Free tier | **1 request/sec, 500K tokens/min, ~1B tokens/month** (official help page, may be dated) | Very generous token volume; good general and code models | Meant for prototyping; **reportedly requires opting in to data training** | **Master agent primary**: long scripts and shot planning |
| **OpenRouter** | ✅ ":free" models | **20/min, 50/day** (1,000/day after buying $10 of credits once); failed requests count | One key, many models | Free models come and go; quality varies; very low cap without the $10 | Extra fallback only |
| **Cloudflare Workers AI** | ✅ Free | 10,000 "neurons"/day | No card needed; stable | Smaller models | Optional extra fallback |
| **NVIDIA NIM** | ✅ Free | Unpublished limits (around 40/min reported earlier); phone verification | Many strong open models | Unclear limits | Optional fallback |
| **Cerebras** | ❌ No longer free | $5 trial credit, card required | Very fast | Paid | Not recommended |
| **GitHub Models** | ❌ Retired | n/a | n/a | Shut down | Not usable |

**Privacy note:** with free cloud tiers (Gemini unpaid, Mistral free), your scripts, prompts and generated code may be used to train their models. For original YouTube content this is usually acceptable, but anything confidential should go only to **local models or Claude**. Settings will have a "private" flag per task that forces local or paid models.

### 14.3 Local models (Ollama / LM Studio) on an RTX 4060, 8 GB

| Role | Model (check the latest tag at setup) | Approx. VRAM / speed | Use |
|---|---|---|---|
| **General manager** | **Qwen 3 8B** (Q4) | ~5–6 GB, ~40 tokens/s | Librarian, metadata, tags, ranking, offline master agent |
| **Code** | **Qwen 2.5 Coder 7B** (Q4) | ~5 GB, up to ~58 tokens/s | Small code fixes, reading or checking asset code |
| **Vision** | **Gemma 4 E4B** (multimodal) | small, fast | Local frame checks, thumbnail descriptions |
| **Tiny / fast** | Granite 4.2 3B or a small Qwen | ~2–3 GB | Classification, quick tagging |
| **Text embeddings** | nomic-embed / bge class | tiny | Semantic search (v0.8) |
| **Image embeddings** | CLIP / SigLIP class | small | Visual similarity of assets (v0.5 basic, v0.8 full) |

**Limits on 8 GB:** keep the context to about **8K–16K tokens**, run **one model at a time**, and **pause local models during video rendering**. A long script (shot planning) is better done in the cloud.

### 14.4 Per-task setup (for later "Advanced" mode)

> **Decided for the start:** one Master model (Qwen 3 8B local ⇄ Gemini Flash cloud, one-click switch) plus Claude Opus 5.5 via subscription for creative work. See **section 6.4**. The table below is the per-task setup for when Advanced mode is turned on later.

| Task | Primary | Fallback 1 | Fallback 2 (paid, cheap) |
|---|---|---|---|
| **Asset creation / creative edits** | **Claude Opus 5.5** | Claude Sonnet 5.5 | n/a |
| **Master agent: shot planning, long scripts** | Mistral (free) | Gemini Flash (free) | Claude Haiku 5.5 |
| **Master agent: short prompt refinement** | Groq gpt-oss-120b (free) | local Qwen 3 8B | Claude Haiku 5.5 |
| **Librarian: metadata, tags, descriptions** | **local Qwen 3 8B** | Groq gpt-oss-20b | Claude Haiku 5.5 |
| **Retrieval ranking** | **local Qwen 3 8B** | Groq | Claude Haiku 5.5 |
| **Video / scene review** | Gemini Flash (video input) | local Gemma 4 E4B (frames) | Claude Sonnet 5.5 (frames) |
| **Embeddings + visual similarity** | **local** (free, private) | n/a | n/a |

**Keys to create when we reach v0.4:** Anthropic (paid), Google AI Studio (Gemini), Mistral, Groq, plus Ollama installed locally. OpenRouter, Cloudflare and NVIDIA are optional.

**Sources (26 Nov 2026):**
- **Gemini:** [apidog](https://apidog.com/blog/gemini-api-free-tier/), [imisofts](https://imisofts.com/blog/gemini-api-free-tier-limits/), [aifreeapi](https://www.aifreeapi.com/en/posts/google-gemini-api-free-tier), [Gemini API terms (archived)](https://ai.google.dev/gemini-api/terms-archive/terms_10_07_25)
- **Groq:** [klymentiev](https://klymentiev.com/blog/groq-pricing), [fireplexity](https://fireplexity.org/groq-free-tier/)
- **OpenRouter:** [klymentiev](https://klymentiev.com/blog/openrouter-free-tier), [requesty](https://www.requesty.ai/blog/openrouter-free-models)
- **Cerebras:** [Cerebras rate limits](https://inference-docs.cerebras.ai/support/rate-limits)
- **Mistral:** [Mistral help center](https://help.mistral.ai/en/articles/225174-what-are-the-limits-of-the-free-tier), [Mistral docs](https://docs.mistral.ai/deployment/ai-studio/tier)
- **Other providers:** [OpenRouter comparison](https://openrouter.ai/blog/tutorials/free-llm-apis-compared/), [awesome-freellm-apis](https://github.com/open-free-llm-api/awesome-freellm-apis)
- **Local models:** [localaimaster RTX 4060](https://localaimaster.com/gpu/best-ai-models-rtx-4060), [modelfit RTX 4060](https://modelfit.io/gpu/rtx-4060/), [localaimaster 8GB coding](https://localaimaster.com/vram/best-coding-llm-8gb-vram)

---

## 15. Documentation system

Two permanent documents live in the root of the app code:

### `PROJECT.md`: the single entry point for every AI session

**Purpose:** you open a new chat, give the AI the project folder, and say:

> "Read PROJECT.md and start working on version 0.3."

That one file is enough for the AI to understand:
- what the project is
- which version is finished
- which version is next
- what that version must contain
- which code files to open

It does **not** read the whole codebase or depend on old chat history. This keeps token use low.

**Sections of `PROJECT.md`, in this order:**

| # | Section | What it contains |
|---|---|---|
| 1 | **Rules for AI agents** | The session protocol below, plus: inspect only the relevant files, keep API keys server-side, keep boundaries between modules, update this file after every change |
| 2 | **Current status** | Current version, last completed version, version in progress, next step, known issues (template below) |
| 3 | **Project understanding** | Short version of the idea, core principles, what we want and what we **don't** want (non-goals) |
| 4 | **Technology stack** | Every technology, its version and why it's used |
| 5 | **Architecture** | Modules, how they talk to each other, the pipeline, agents, data flow |
| 6 | **Folder structure** | App code + `studio-data/`, what lives where |
| 7 | **Feature → file map** | For each feature, the exact files that implement it, e.g. *"Export: `packages/rendering/src/exportProfiles.ts`, UI `apps/web/src/panels/ExportPanel.tsx`, FFmpeg `packages/rendering/src/ffmpeg.ts`"* |
| 8 | **Data model** | Database tables, `scene.json` format, asset metadata format |
| 9 | **Version roadmap** | Every version (v0.1 … v1.0 and later) with its status, feature checklist and "done when" test (the content of section 19 of this document) |
| 10 | **How to run / test / build** | Commands, environment variables, ports |
| 11 | **How to extend** | How to add an asset type, a model provider, an export format, a setting |
| 12 | **Session log** | Short dated entries: what was done, what's left, next step |

**"Current status" block (always at the top, always true):**

```
## Current status
- Current stable version:   v0.2   (Git tag: v0.2, date: ...)
- In progress:              v0.3 — Asset library + Asset Review
- v0.3 progress:            4 / 9 features done (see roadmap checklist)
- Next step:                Build the Asset Review approve/reject screen
- Known issues:             ...
- Last updated:             2027-01-12 by Claude session
```

**Session protocol (written in `PROJECT.md` as rules the AI must follow):**

1. Read `PROJECT.md` fully. Do not scan the codebase.
2. Read **Current status**.
3. If you're asked to work on version **vN**, check that **vN-1 is marked Done** and tagged in Git.
   - **If it isn't done:** stop, tell the user what's missing from vN-1, and ask whether to finish it first.
4. Read vN's **feature checklist** and **"done when"** test in the roadmap.
5. Use the **feature → file map** to open only the files that version needs, plus their direct dependencies.
6. Build one feature at a time and test each one.
7. After each feature, update `PROJECT.md`:
   - tick the checklist box
   - update the file map, stack, structure or data model if they changed
   - add a session log entry
   - update Current status
8. When every feature in vN works and the "done when" test passes:
   - mark vN **Done** and update `CHANGELOG.md`
   - **ask the user** before creating the Git tag `vN` and running the data backup
9. Never mark something done that isn't tested. Never describe planned features as if they exist.

**Size control:** `PROJECT.md` should stay short enough to read in one go. If a section grows very large (for example a detailed spec for one version), it moves to `docs/` and `PROJECT.md` links to it. The AI opens that file only when it's working on that part.

**`CLAUDE.md`:** a 3-line file that Claude Code reads automatically in every new session. It says: *"Read PROJECT.md first and follow its rules for AI agents."*

### `PRODUCT_OVERVIEW.md` (for users, business and stakeholders)

It covers the idea, the problems it solves, target users, features, workflows, unique advantages, use cases, business opportunities (for example an agency service, a SaaS version, selling asset packs or themes) and the future vision. It contains no technical details.

**Also kept:** `CHANGELOG.md` (per version), plus small `README.md` files inside major packages.

---

## 16. Versioning and backups

- **Git** holds the full code history, with **tagged stable versions**: `v0.1`, `v0.2`, `v0.3`, …
- **Restoring a version** takes one command, with no AI and no rewriting:
  - `git checkout v0.3` switches the code back to version 0.3.
  - A **Git worktree** can also run an old version *next to* the current one in its own folder, without making duplicate copies by hand.
- **`CHANGELOG.md`** lists, per version: features added, bugs fixed, known issues and status.
- **Data is backed up separately**, because Git doesn't hold the library or projects:
  - a **database dump** (pg_dump) plus a **snapshot of `studio-data/`** at each version tag, and on a schedule
  - snapshots are incremental, so large asset and render files aren't copied again and again
  - temporary frames and renders are excluded
- **Database migrations** are versioned too, so an old app version knows which data format it expects.
- **Optional off-site backup:** a private GitHub repository for the code, and an external drive or cloud folder for the data.

---

## 17. Technology stack

| Area | Choice |
|---|---|
| Language | TypeScript (strict) everywhere |
| UI | React + Vite, a professional editor layout (dockable panels) |
| Server | Node.js + Fastify (localhost), job queue for long tasks |
| Realtime | WebSocket/SSE for progress (renders, agent steps, usage) |
| Engine | Three.js + custom deterministic runtime, GSAP for easing and timelines |
| Manual editing | Three.js TransformControls + custom keyframe system |
| Agents | LangGraph.js (steps, branches, limited retries, pauses for your approval) |
| Models | provider-independent router (Claude, Gemini, Groq, OpenRouter, Ollama, LM Studio, OpenAI-compatible) |
| Database | PostgreSQL 17 (already installed) + pgvector later for semantic/visual search |
| Sandbox | isolated worker for testing generated asset code (timeouts, no secrets) |
| Rendering | Playwright + Chromium frame capture → FFmpeg 8 (already installed) with NVENC |
| Packages | pnpm monorepo |
| Versioning | Git + tags + CHANGELOG; data backups via pg_dump + snapshots |

---

## 18. Extra features I recommend adding

1. **Dry-run plan + cost estimate** before generating a whole video: approve the shot list first, then spend tokens.
2. **Scene history and undo** for every scene, so any earlier state can be restored.
3. **Asset dependency map:** see which projects use which asset version, plus "update available" notices.
4. **Collections and favourites** in the library (for example "Space pack", "Science diagrams").
5. **Theme preview gallery:** see one sample scene rendered in every theme.
6. **Safe-area guides and reframing** for 16:9 ↔ 9:16.
7. **Prompt templates library:** save good prompts and shot brief formats.
8. **Response caching:** identical AI requests aren't paid for twice.
9. **Job queue with pause/resume:** long pipelines survive a browser refresh or restart.
10. **Autosave** plus crash recovery.
11. **System health page:** GPU, VRAM, FFmpeg, database and model connections at a glance.
12. **Project export/import as a zip** (with its assets), so a project can be shared or backed up.
13. **License/provenance tracking** for imported assets (important if videos are monetised).
14. **Performance budget per scene** (warn if a scene is too heavy to render smoothly).

---

## 19. Version roadmap (MVP and every version after it)

The whole vision above is the **architecture from day one**. Features are **built in order**, one version at a time.

**Every version follows the same cycle:**
1. Build the features.
2. Test each one.
3. Update `PROJECT.md` and `CHANGELOG.md`.
4. Create a Git tag.
5. Back up the data.

A version usually takes **several working sessions**, not one prompt. This whole section is copied into `PROJECT.md` (section 9), where each feature becomes a checkbox the AI ticks off.

### 19.1 Overview

| Stage | Versions | Result |
|---|---|---|
| **MVP** | v0.1 → v0.6 (6 versions) | First complete working loop: script in, finished video out |
| **After MVP** | v0.7 → v0.9 (3 versions) | Smarter, more automatic, more professional |
| **Stable** | v1.0 | Polished, fully tested, ready for daily use |
| **Future** | v1.1 → v2.0 | Remote access, multi-user, your own trained model, AI voice |

**Status legend** (used in `PROJECT.md`): ⬜ Not started · 🟨 In progress · ✅ Done (tagged)

### 19.2 MVP definition

The MVP is complete (at v0.6) when this works end to end:

> Create a project, paste a script and storyboard, choose a theme and get a shot list with a cost estimate. The app builds scenes from library assets, and Claude creates the missing ones. New assets go through Asset Review (metadata, rating, similarity check, approve/reject). You can edit scenes by prompt (only the relevant part file is sent) and by hand (select, move/rotate/scale, keyframes, drag from library). All scenes appear on one timeline with imported audio, and you export 1080p/2K/4K MP4 at 24/30/60 fps in 16:9 or 9:16. Model routing is set in Settings, and every AI call's tokens and cost are logged.

**Not in the MVP:** AI video review, semantic/visual embedding search, ProRes/AV1/alpha export, 16:9 ↔ 9:16 reframing, remote access, multi-user, fine-tuning, AI voice.

---

### 19.3 MVP versions

#### v0.1 — Foundation ⬜
**Goal:** the hardest foundation works: a deterministic scene that exports to video.
- [ ] pnpm monorepo: `apps/web` (React + Vite), `apps/server` (Fastify), `packages/*`
- [ ] PostgreSQL connection + first migrations (users, workspaces, projects)
- [ ] Git repository, `.gitignore`, first tag workflow
- [ ] `PROJECT.md`, `PRODUCT_OVERVIEW.md`, `CHANGELOG.md`, `CLAUDE.md` created
- [ ] `studio-data/` folder structure + backup script (pg_dump + data snapshot)
- [ ] Deterministic Three.js runtime: `evaluateAt(time)` with a saved random seed
- [ ] Test scene (rotating Earth + stars) in a browser viewport with a time slider
- [ ] Frame-accurate export: Playwright/Chromium capture → FFmpeg (NVENC) → MP4
- [ ] Determinism test: the same frame rendered twice gives an identical image
- [ ] Desktop shortcut "Motion Studio" (starts server + opens app), installable app window (PWA), F11 full screen, splash screen (section 9.7)

**Done when:** you open localhost, see the Earth spinning, drag through time, and export an MP4.

#### v0.2 — Scene format + manual editor ⬜
**Goal:** build and edit scenes by hand, and play several in a row.
- [ ] Scene folder format: `index.html`, `scene.json`, per-part files (background, camera, lighting, particles, objects), `assets/` copies, `history/`
- [ ] Design system (section 9.6): `tokens.css` with dark + light themes, Inter + JetBrains Mono, base components (buttons, inputs, panels, tabs, toasts, dialogs)
- [ ] Edit workspace layout (section 9.6.6): top bar with workspace tabs, asset library, Asset Preview + Scene Viewer monitors, Inspector, AI prompt bar, multi-track timeline; dockable, resizable panels
- [ ] Select objects; move/rotate/scale gizmos; exact numeric values
- [ ] Keyframes with easing on object tracks
- [ ] Undo/redo, autosave, scene history restore
- [ ] Manual edits saved and locked in `scene.json`
- [ ] Multi-scene timeline: add, reorder, trim scenes; play all
- [ ] Audio import: voiceover and music clips (trim, move, volume, fade)
- [ ] Desktop-software behaviour (section 9.7): real menu bar with shortcuts, right-click menus, no page scroll, no UI text selection, app shortcuts override browser ones (Ctrl+S, Ctrl+Z, Space, W/E/R, J/K/L), unsaved-changes guard, tooltips, custom scrollbars and cursors, status bar, window title with project name

**Done when:** you build 3 scenes by hand, edit objects with gizmos and keyframes, and play them together with music.

#### v0.3 — Asset library + Asset Review ⬜
**Goal:** a real, managed, reusable library (top priority).
- [ ] Asset metadata schema (ID, name, description, category, subcategory, tags, parameters, version, source, dates, rating, status…) in PostgreSQL
- [ ] Asset module standard: code + `manifest.json` + thumbnail + preview + docs
- [ ] Library browser: thumbnail grid, zoom, hover preview, search, filters, folders
- [ ] Drag and drop from the library into a scene → copy-on-use into `scene/assets/`
- [ ] Manual import: GLB, SVG, textures, fonts
- [ ] Automatic thumbnail and preview rendering for assets
- [ ] **Asset Review screen:** play, try parameters, edit description/category/tags, rate 1–10, approve/reject with reason, batch actions
- [ ] Versions and variants; "promote" an edited scene copy back to review
- [ ] Every review decision stored as training data

**Done when:** you import assets, review and rate them, approve them into the library, and drag them into scenes. Editing a scene copy never changes the original.

#### v0.4 — Model router + Settings + usage tracking ⬜
**Goal:** all AI connections and cost control are ready before any AI works.
- [ ] Settings → Models tab (section 9.5) in Simple mode: one list of offline + API models
- [ ] **Master toggle** in the top bar: Qwen 3 8B (Ollama) ⇄ Gemini Flash (free API), one click
- [ ] **Claude via subscription** provider: headless Claude Code CLI (`--model opus`, JSON output → usage), no tools, separate folder
- [ ] **Stop-and-ask** on failure or limit (Gemini limit, Ollama down, Claude limit): pause + "Switch & continue / Wait / Cancel"
- [ ] Model registry: name, provider, model ID, API key, base URL, capabilities, prices, free-tier limits, private flag; "test connection"
- [ ] Auto-detect Ollama / LM Studio models; download through Ollama
- [ ] Benchmark button (tokens/s, time to first word, time per task, valid-JSON rate)
- [ ] Providers: Anthropic, Gemini, Groq, OpenRouter, OpenAI-compatible, Ollama, LM Studio
- [ ] Per-task routing slots in code (all → Master for now); the routing table UI stays hidden under "Advanced"
- [ ] Encrypted API key storage (server only)
- [ ] Token and cost logging per call (task, agent, model, project, scene)
- [ ] Usage dashboard: by model, agent, task, project; history; CSV export
- [ ] Budgets (run/project/day/month/model/agent), warning thresholds, hard stops
- [ ] Usage indicator in the top bar
- [ ] Full Settings screen structure (all sections from 9.4, even those filled later)

**Done when:** you add Claude plus a free model, assign them to tasks, make a test call, and see its tokens and cost in the dashboard. Budget warnings work.

#### v0.5 — AI agents + asset creation ⬜
**Goal:** the AI creates assets and edits scenes, cheaply and safely.
- [ ] LangGraph.js workflow base (steps, limited retries, approval pauses)
- [ ] **Master agent** (free model): refines prompts, injects theme rules, picks which files to send
- [ ] **Creative agent** (Claude): creates assets with a name, description and parameters
- [ ] **Librarian agent** (free model): metadata, categories, tags → Asset Review
- [ ] Sandbox test for generated code (timeouts, no secrets)
- [ ] **Similarity check** (text + code + visual hash) with side-by-side compare in Asset Review
- [ ] "Instruct AI" in Asset Review → regenerated draft
- [ ] **Prompt edits of single parts:** "change the background" sends only `background.js`
- [ ] Claude prompt caching for fixed instructions
- [ ] All agent calls logged to usage and the training dataset

**Done when:** you ask for "a purple nebula background". Claude makes it, it appears in Asset Review next to any similar existing nebula, you approve it, and you can change any scene's background by prompt with only that file sent.

#### v0.6 — Full pipeline + themes ✅ = MVP ⬜
**Goal:** script in, finished video out.
- [ ] New project wizard: script, storyboard, scene descriptions, theme, format, budget
- [ ] Master agent: storyboard → shot list with shot briefs
- [ ] **Dry run:** shot list + cost estimate shown for your approval
- [ ] **Contextual asset retrieval:** context → compatibility → ranking (relevance, theme fit, rating), with an explanation of each choice
- [ ] Missing assets created automatically and sent to review
- [ ] Scenes built one by one and placed on the timeline
- [ ] Theme template editor with live preview; themes applied to scenes
- [ ] Basic technical checks after each scene (errors, black frames)
- [ ] Export panel: 720p/1080p/2K/4K, 24/25/30/50/60 fps, 16:9 / 9:16 / 1:1, H.264/H.265, quality presets, CRF/bitrate, audio settings, range
- [ ] Render queue with progress

**Done when:** the full MVP loop in 19.2 works on a real 5–10 scene script.

---

### 19.4 After the MVP

#### v0.7 — Video Review ⬜
- [ ] Video Review section per project; status per scene (draft / needs fixes / approved)
- [ ] AI visual review of preview frames or clips (Gemini video input / Claude frames)
- [ ] Checks: black frames, off-screen objects, wrong theme colours, unreadable text, broken effects, wrong length
- [ ] Findings with screenshot, issue, suggested fix, apply/ignore
- [ ] Your notes pinned to timestamps
- [ ] Limited auto-fix, then ask you
- [ ] Full-video review before export

**Done when:** the AI finds a deliberately broken scene's problem and fixes it after you approve.

#### v0.8 — Smarter library ⬜
- [ ] pgvector semantic search (text embeddings, local model)
- [ ] Visual similarity with image embeddings (CLIP/SigLIP class, local)
- [ ] Stronger similarity scoring (code embeddings + visual + function)
- [ ] Retrieval learns from your choices (kept vs replaced assets)
- [ ] Collections, favourites
- [ ] Asset dependency map; "update available" for scenes using older versions

**Done when:** searching "dreamy space backdrop" finds the right nebula even without matching tags, and duplicates are caught by look.

#### v0.9 — Professional export + polish ⬜
- [ ] ProRes, AV1, VP9, alpha output, PNG/EXR sequence, 10-bit, two-pass
- [ ] Loudness normalisation, audio codec options
- [ ] Platform presets (YouTube 4K, YouTube 1080p, Shorts, Reels) + saved custom presets
- [ ] 16:9 ↔ 9:16 reframing with safe-area guides
- [ ] Performance budget per scene; GPU option to pause local models during render
- [ ] System Health page
- [ ] AI response caching, crash recovery, job pause/resume
- [ ] Project export/import as zip

**Done when:** one project exports as YouTube 4K *and* a reframed Shorts version.

#### v1.0 — Stable release ⬜
- [ ] Bug fixing and hardening across all features
- [ ] Backup and restore tested (code tag + database + data)
- [ ] Training dataset export (JSONL) ready
- [ ] `PROJECT.md`, `PRODUCT_OVERVIEW.md` and `CHANGELOG.md` complete and accurate

**Done when:** a full video is produced from script to export with no blocking bugs, and restoring v0.9 and back to v1.0 works.

---

### 19.5 Future versions

| Version | Features |
|---|---|
| **v1.1** | Remote access through a URL (secure tunnel), login, permissions |
| **v1.2** | Multi-user collaboration (shared/private assets, both creators working at once) |
| **v1.3** | Your own model: LoRA fine-tuning of a local model on approved, high-rated assets; add it to the router |
| **v1.4** | AI voiceover (TTS), automatic scene–voice sync, captions |
| **v2.0** | Bigger product steps based on experience (e.g. asset/theme marketplace, hosted SaaS version) |

### 19.6 Feature → version map

| Feature | Version |
|---|---|
| Deterministic engine, viewport, MP4 export (basic) | v0.1 |
| Git versioning, PROJECT.md, CHANGELOG, backups | v0.1 |
| Scene folders, copied assets, per-part files | v0.2 |
| Manual editing (gizmos, keyframes, undo), timeline, play all | v0.2 |
| Audio import on timeline | v0.2 |
| Asset library browser, thumbnails, drag and drop | v0.3 |
| Asset metadata, ratings, **Asset Review** | v0.3 |
| Asset versions/variants, promote from scene | v0.3 |
| Model registry, API keys, task routing, fallbacks | v0.4 |
| Token/cost tracking, usage dashboard, budgets, warnings | v0.4 |
| Master / creative (Claude) / librarian agents | v0.5 |
| AI asset creation + sandbox test | v0.5 |
| Similarity check + side-by-side compare (basic) | v0.5 |
| Prompt edits of single scene parts | v0.5 |
| Script/storyboard → shot list → scenes (full pipeline) | v0.6 |
| Dry run + cost estimate | v0.6 |
| Contextual asset retrieval and ranking | v0.6 |
| Theme templates | v0.6 |
| Export panel (resolutions, fps, ratios, H.264/H.265, quality) | v0.6 |
| **Video Review** + AI visual review + auto-fix | v0.7 |
| Semantic + visual embedding search, smarter similarity | v0.8 |
| Collections, dependency map, "update available" | v0.8 |
| ProRes/AV1/alpha, platform presets, reframing 16:9 ↔ 9:16 | v0.9 |
| System Health, caching, crash recovery, project zip | v0.9 |
| Training dataset export, full hardening | v1.0 |
| Remote access + login | v1.1 |
| Multi-user collaboration | v1.2 |
| Own fine-tuned model (LoRA) | v1.3 |
| AI voiceover, auto-sync, captions | v1.4 |

### 19.7 Why this order

- **v0.1 first:** the deterministic engine and export are the hardest part. If they fail, nothing else matters.
- **Manual editing and the library (v0.2–v0.3) come before AI.** The AI needs a place to put its work, and you need a way to fix it.
- **Usage tracking (v0.4) comes before any Claude call,** so no token is ever spent without being counted.
- **The pipeline (v0.6) comes last in the MVP** because it uses every piece built before it.

---

## 20. Honest notes and risks

1. **Free models are weaker and rate-limited.** Strict output validation and fallback chains are required. Some management tasks may need Haiku 5.5 or a strong free model to be reliable.
2. **AI visual review catches obvious problems, not taste.** You remain the final approver.
3. **Similarity detection** is very good at catching near-duplicates, but "similar idea, different look" still needs your judgment, which is why the side-by-side view exists.
4. **8 GB VRAM** limits local models to roughly 7–9B for smooth use. Bigger models are slow or need the cloud.
5. **Fine-tuning** only pays off after a few hundred approved, high-rated examples. Data collection starts on day one so we're ready.
6. **The MVP is still large.** That's why it's split into v0.1–v0.6, each one usable and tested on its own.

---

## 21. Decisions needed from you before we start

1. **Confirm this understanding** (or correct anything).
2. ~~Models~~ **Decided (section 6.4):** one Master model (Qwen 3 8B ⇄ Gemini Flash, one click), Claude Opus 5.5 via subscription for creative work, stop-and-ask on failures. *Still open:* are you OK with free Gemini using your prompts for training?
3. **Data location:** is `Automating Youtube/studio-data/` fine, or should the library live on another drive?
4. **Off-site backup:** do you want a private GitHub repository for the code (needs your GitHub account)?
5. ~~Claude default~~ **Decided:** Claude Opus 5.5 via the owner's subscription (Claude Code CLI). Switch to an API key later if needed.
6. **Similarity behaviour:** when a near-duplicate is found, should the app **always ask you**, or auto-reject obvious duplicates above a set similarity score?
