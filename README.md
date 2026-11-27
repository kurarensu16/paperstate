# Paperstate

**Local-first, open-source Project Documentation Studio.**

Paperstate gives developers, freelancers, and small teams one fast, private hub to write, organize, version, search, sync, and export software project documentation—structured around an **Organizations → Projects** hierarchy with a live Markdown & Mermaid studio and universal inline file viewing.

---

## Key Capabilities

- **Organizations → Projects Hierarchy & RBAC:** Group projects by organization (*Personal*, *Work*, *Client A*) with role-based access (`owner`, `admin`, `member`, `viewer`), project starter kits, repo/live URLs, tech stack badges, and custom metadata properties.
- **Native Markdown Studio + Live Mermaid Diagrams:** Read / Split / Write modes, GFM tables, copyable code blocks, auto-generated Table of Contents, autosave (`Cmd/Ctrl+S`), **`Ctrl+V` inline screenshot paste**, and an independent **Light / Dark** document viewer toggle.
- **Documentation Blueprint & Starter Kits:** Track 6 core engineering specs (*Overview, SRS, System Architecture, Database Schema, API Spec, Setup Guide*) plus ADRs and Meeting/Handoff notes, or scaffold a new project from a starter kit (*Full-Stack App*, *API / Service*, *Research / Notes*).
- **Project & Organization-Wide Action Radar:** Automatically aggregates unchecked `- [ ]` Markdown checklists (toggleable live) and `In Review` / `Outdated` docs per project or across every project in an organization.
- **Drag-and-Drop Sidebar, Tags & Cross-Doc Links:** Drag docs and folders in/out of sections, filter by Status + Tags, save named Revision Snapshots with line diffs and auto-backup restore, and connect docs via typed links and `[[Wiki]]` backlinks.
- **Universal Inline File Viewer & SQLite FTS5 Search (`Ctrl+K`):** View PDFs, `.docx`, `.xlsx`/`.csv`, `.pptx`, `.zip` archives, `.svg`/images (zoomable), video/audio (HTTP `206` Range streaming), sandboxed HTML, source code/JSON, and raw hex dumps—with background text extraction and full-text search.
- **2-Way Local `docs/` Sync, Export & Bulk Import:** Pull/push Markdown docs directly with a local repository's `docs/` folder, export a merged `*-context.md` for AI coding agents, export structured `*-docs.zip` archives, or bulk-import existing `.zip` documentation bundles.
- **In-App Quick Guide (`?`) & Direct Local Run:** Built-in interactive guide and zero-Docker local execution on Node.js 22 with local SQLite (`@libsql/client`).

---

## Quick Start (Local, No Docker)

```bash
npm install
npm run dev
```

- **Web App:** `http://localhost:5173`
- **API Server:** `http://127.0.0.1:3000`
- **Data Directory:** `./app-data/` (local SQLite DB + file storage)

### Production Local Run (Single Port)

```bash
npm run build
npm start
# Opens everything at http://localhost:3000
```

### Automated Tests & Typecheck

```bash
npm run typecheck
npm test
```

---

## Tech Stack

- **Frontend (`apps/web`):** React 19, TypeScript, Vite, Tailwind CSS v4, **UI SDK** (`@ui-sdk/react`, `@ui-sdk/core`), **Phosphor Icons**, TanStack Query, **Graphite Studio** theme, lazy-loaded `mermaid`, `mammoth`, `xlsx`, `jszip`.
- **Backend (`apps/server`):** Node.js 22, Hono, Drizzle ORM, SQLite (`@libsql/client`, WAL mode + FTS5), `unpdf`, `mammoth`, `xlsx`, `jszip`, atomic local `StorageAdapter`.
- **Shared (`packages/shared`):** Zod validation schemas, DTO contracts, RBAC helpers, and Markdown templates.
