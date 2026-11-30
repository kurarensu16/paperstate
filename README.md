<p align="center">
  <img src="./docs/logo.svg" alt="Paperstate logo" width="68" height="68" />
</p>

<h1 align="center">Paperstate</h1>

<p align="center">
  <strong>Local-first desktop and web documentation studio for software projects.</strong>
</p>

<p align="center">
  <a href="https://github.com/kurarensu16/paperstate/releases/latest">
    <img src="https://img.shields.io/badge/Download_for_Windows-.exe_(Latest_Release)-111827?style=for-the-badge&logo=windows&logoColor=white" alt="Download Paperstate for Windows" />
  </a>
</p>

Keep your specs, Mermaid architecture diagrams, ADRs, client PDFs, and spreadsheets in one fast local app. Sync Markdown straight to each repo's `docs/` folder, search every file offline with SQLite FTS5, and export a single `Context .md` for your AI coding tools.

Runs as a native **Windows desktop app** (Electron) or a local web app on Node.js 22. No cloud account, no subscription, and no Docker required.

---

## Download

Get the latest Windows desktop build from **[GitHub Releases](https://github.com/kurarensu16/paperstate/releases/latest)**:

- **Windows Portable (`.exe`):** Download `Paperstate 0.1.0.exe` and double-click to launch — no installation or account required.
- **First-launch note:** Because the build is currently unsigned, Windows SmartScreen may show *"Windows protected your PC"*. Click **More info → Run anyway** to launch.
- **Your data stays local:** All workspaces, SQLite data, and uploaded files are stored on your own device (`%APPDATA%\Paperstate\data`), and you can export a 1-click **Full Backup (`.zip`)** anytime from the top-right account menu.

---

## Why Paperstate

Developer documentation usually ends up split across three places: Markdown files buried in Git repos, client PDFs and spreadsheets in Google Drive, and half-finished specs in Notion. Paperstate puts all of them under one roof without locking your files in someone else's cloud.

| | Google Drive | Notion | Obsidian | Paperstate |
| --- | --- | --- | --- | --- |
| **Local-first & offline** | No | Limited | Yes | Yes (SQLite + local disk) |
| **Built for software projects** | No | Manual setup | Needs plugins | Out of the box (Orgs → Projects) |
| **Markdown + live Mermaid** | No | Basic | Yes | Yes (Read / Split / Write + TOC) |
| **Inline PDF, Word, Excel, PPTX, ZIP** | Cloud only | Download / embed | Limited | All viewable inline + indexed |
| **2-way repo `docs/` folder sync** | No | No | Manual | Built in (Pull / Push / Both) |
| **1-click AI agent context export** | No | No | Manual | `*-context.md` + `*-docs.zip` |

## Who it is built for

- **Developers juggling 5–20 repos** who want one place to see every project's architecture, database schema, API spec, and open tasks.
- **Freelancers and agencies under NDA** who need client specs, `.xlsx` data, and `.pdf` contracts to stay on their own machine.
- **Engineers using AI coding agents** (Cursor, Claude Code, Codex, Antigravity) who want structured project specs and 1-click `Context .md` export.
- **CS and capstone teams** writing SRS, System Architecture, ERDs, and Setup Guides from repeatable templates.

---

## What you get out of the box

### Organizations → Projects structure
Group projects by context (*Personal*, *Work*, *Client A*). Each project tracks its repository URL, live URL, tech stack, folder tree, tags, and custom metadata fields.

### Documentation Blueprint & Starter Kits
Start from a blank project or scaffold folders and pre-filled Markdown templates in one click (*Full-Stack App*, *API / Service*, *Research / Notes*). The Project Hub tracks coverage across 6 core specs (Overview, SRS, System Architecture, Database Schema, API Spec, Setup Guide) with lifecycle states (`Draft`, `In Review`, `Approved`, `Outdated`).

### Native Markdown studio
Write in Read, Split, or Write mode with live Mermaid diagrams, GFM tables, copyable code blocks, auto-generated Table of Contents, autosave (`Ctrl+S`), and `Ctrl+V` inline screenshot paste. Flip any document between Light and Dark paper independently of the app theme.

### Action Radar (Project & Organization-wide)
Every unchecked `- [ ]` task in your Markdown specs rolls up into Open Spec Checklists, where you can check items off live. Docs marked `In Review` or `Outdated` surface in Needs Attention, both per project and across an entire organization.

### Universal inline file viewer & `Ctrl+K` search
Drop PDFs, `.docx`, `.xlsx`/`.csv`, `.pptx`, `.zip` archives, `.svg`/images (with zoom), video/audio (with HTTP `206` Range streaming), HTML, source code, JSON, or raw binaries. Paperstate renders them inline and extracts text in the background into SQLite FTS5 for instant search across every organization and project.

### Revision snapshots, drag-and-drop & `[[Wiki Links]]`
Save named checkpoints with line-by-line diffs and automatic backup before restoring. Organize docs by dragging them in and out of sidebar folders, filter by Status and Tags, and link specs via `[[Wiki]]` backlinks or typed relations (`implements`, `supersedes`, `depends_on`).

### 2-way local `docs/` sync, export & full backup
Link any project to a local repository's `docs/` folder (with a native folder picker in the desktop app) to pull and push Markdown changes in both directions. Export a merged `*-context.md` for AI agents, export a project `*-docs.zip` with your folder tree and assets, bulk-import an existing `.zip`, or download a 1-click **Full Backup `.zip`** (SQLite database + all stored files) from the account menu or Organization Settings.

---

## Quick Start

### Run as a Windows Desktop App (recommended)

```bash
npm install
npm run desktop
```

Opens Paperstate in a native desktop window with auto-login local mode and a native folder browser for `docs/` sync.

To build a standalone Windows installer and portable `.exe` (written to `apps/desktop/release/`):

```bash
npm run build:desktop
```

### Run locally in the browser

```bash
npm install
npm run dev
```

- **Web UI:** `http://localhost:5173`
- **API Server:** `http://127.0.0.1:3000`
- **Local Data:** `./app-data/` (SQLite database + uploaded files)

### Production local server (single port)

```bash
npm run build
npm start
# Serves both UI and API at http://localhost:3000
```

### Typecheck & API integration tests

```bash
npm run typecheck
npm test
```

---

## Tech Stack

- **Desktop (`apps/desktop`):** Electron 35, `electron-builder` (Windows NSIS + portable `.exe`), embedded local Hono server.
- **Frontend (`apps/web`):** React 19, TypeScript, Vite 6, Tailwind CSS v4, UI SDK (`@ui-sdk/react`, `@ui-sdk/core`), Phosphor Icons, TanStack Query, lazy-loaded `mermaid`, `mammoth`, `xlsx`, and `jszip`.
- **Backend (`apps/server`):** Node.js 22, Hono, Drizzle ORM, SQLite (`@libsql/client`, WAL mode + FTS5), `unpdf`, `mammoth`, `xlsx`, `jszip`, local atomic `StorageAdapter`.
- **Shared (`packages/shared`):** Zod validation schemas, TypeScript DTOs, RBAC helpers, and engineering doc templates.

---

## License

Paperstate is licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE).

