# Extral Studio (repo: procedural-motion-studio)

A local, web-based studio that turns scripts into 2D/3D motion-graphics videos using a growing asset library and AI.

- **Developers and AI agents:** read [`PROJECT.md`](PROJECT.md) first. It is the master file.
- **Product overview:** [`PRODUCT_OVERVIEW.md`](PRODUCT_OVERVIEW.md)

## Quick start (Windows)

You need Node 22+, pnpm 9, FFmpeg on PATH, Edge or Chrome, and PostgreSQL 17.

```powershell
pnpm install
pnpm dev
```

Open http://localhost:5173, or double-click the **Extral Studio** desktop shortcut.

To set up the database (once):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-db.ps1
```
