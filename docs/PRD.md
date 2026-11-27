# Paperstate — Product Requirements Document (PRD)

## 1. Overview & Vision

**Paperstate** is an open-source, self-hosted **workspace and document management platform**.

Most self-hosted document tools either feel heavy and dated (multi-container enterprise setups) or act purely as passive cold-storage archives with flat tag lists. Paperstate bridges that gap: it delivers a **fast, minimalist, single-container archive** upgraded with **first-class Workspace Management** and **actionable document workflows**.

### Positioning
> **Your calm, self-hosted hub for workspaces and the documents that run them.**

---

## 2. Target Users

### Primary
- **Individuals & homelab / self-hosters** organizing receipts, invoices, warranties, taxes, IDs, and household records across Personal and Family workspaces.
- **Freelancers & solo consultants** managing client-specific workspaces (contracts, SOWs, invoices, project specs, deliverables).
- **Small teams & agencies (2–20 people)** needing shared document workspaces with clean permissions, expiration reminders, and audit trails without enterprise bloat.

---

## 3. Product Principles

1. **Zero-Mutation Archiving:** Original uploaded files are never modified, compressed destructively, or overwritten. Derived data (OCR text, thumbnails, metadata) is stored separately.
2. **Workspace-First Structure:** Every document, folder, tag, rule, and reminder belongs to a workspace with explicit access control.
3. **Lightweight & Self-Hostable by Default:** Must run cleanly on a modest machine or homelab in a single Docker container using SQLite and local disk—zero mandatory external services.
4. **Calm, Fast UX:** Minimalist interface, keyboard-first navigation (`Cmd/Ctrl+K`), crisp typography, dark/light mode, and zero decorative clutter.
5. **API-First & Composable:** Every core action is exposed via a typed REST API so CLI tools, scripts, watch folders, and future integrations work cleanly.
6. **Cloud-Ready Without Compromise:** Database and blob storage stay behind clean abstractions so the exact same app can scale to S3/R2 and PostgreSQL later.

---

## 4. Core Product Primitives

### 4.1 Workspaces
Isolated environments (e.g., *Personal*, *Acme Client*, *Company Finance*) with:
- Name, slug, icon/color, description, and status (`active`, `archived`).
- **Workspace Overview:** Recent uploads, upcoming due/expiration reminders, pinned folders, and recent activity.
- **Members & RBAC:** `owner`, `admin`, `member`, `viewer`.
- **Workspace Settings:** Storage quota, default retention/archive rules, custom property definitions, API keys, and audit log.

### 4.2 Documents
First-class archived records supporting PDFs, images (PNG/JPEG/WebP), Markdown/plain text, and general binary files (DOCX/XLSX/ZIP):
- Immutable original file with SHA-256 content hash and duplicate detection.
- Automatic text extraction (PDF text layer + OCR fallback for scanned PDFs/images) and thumbnail generation.
- Title, summary/notes, document date (distinct from upload date), status (`inbox`, `active`, `needs_review`, `archived`).
- **Versioning (Phase 2):** Upload revised versions of a contract or spec while preserving prior versions.
- **Document Links (Phase 2):** Relate documents to each other (e.g., *Invoice* ↔ *Contract* ↔ *Payment Receipt*).

### 4.3 Organization: Folders + Tags + Custom Properties
- **Folders / Collections:** Hierarchical folders within a workspace (optional—documents can live in workspace root / Inbox or in nested folders).
- **Tags:** Colored, workspace-scoped labels with many-to-many assignment.
- **Custom Properties:** Workspace-defined typed metadata fields (`text`, `number`, `currency`, `date`, `select`, `boolean`) such as *Vendor*, *Amount*, *Invoice #*, or *Contract End Date*.
- **Smart Views (Phase 2):** Saved filter queries (e.g., *"Unpaid Invoices > $500"* or *"Expiring in 30 Days"*).

### 4.4 Actionable Workflows (Upgrades Over Passive Archives)
- **Reminders & Expirations:** Attach due dates or expiration alerts to documents (e.g., warranty expiry, contract renewal, bill due date) with status (`open`, `completed`, `dismissed`).
- **Document Notes & Checklists:** Lightweight Markdown note and checklist items attached to a document or workspace (e.g., *"Verify VAT number"*, *"Send signed copy to client"*).

### 4.5 Search & Discovery
- **SQLite FTS5 Full-Text Search** across document title, filename, extracted/OCR text, Markdown notes, and custom property values.
- **Global Command Palette (`Cmd/Ctrl+K`):** Switch workspaces, jump to folders/documents, run filtered searches, or trigger quick upload.

### 4.6 Ingestion & Automation
- **Web Upload:** Drag-and-drop single or batch upload into any workspace/folder.
- **Watch Folder (Phase 2):** Auto-ingest files dropped into a configured local/mounted directory.
- **Ingestion Rules (Phase 2):** Deterministic if/then rules evaluated on upload (e.g., *if OCR text contains `"AWS"` → add tag `Cloud`, move to `Finance/Invoices`, set `Vendor = AWS`*).
- **CLI & API Ingestion (Phase 3):** Upload and query via `paperstate` CLI and REST API keys.
- **Email Ingestion & Optional AI Extraction (Phase 3):** Forward attachments via webhook/email bridge; opt-in BYO-LLM metadata/tag extraction (disabled by default).

### 4.7 Sharing & Auditability
- **Public Share Links (Phase 2):** Read-only external links for a document or folder with optional password and expiration timestamp.
- **Workspace Activity Log:** Immutable timeline of uploads, edits, permission changes, rule triggers, and share link events.

---

## 5. Phased Scope & Roadmap

### Phase 1 — Core MVP (Build First)
**Goal:** A fast, self-hostable workspace & document manager you can use daily.

- [ ] User authentication (email/password, secure HTTP-only sessions) + first-run setup.
- [ ] Multi-workspace management (create, switch, edit, archive) + RBAC (`owner`, `admin`, `member`, `viewer`) + member invitations.
- [ ] Document upload (drag-and-drop, multi-file), SHA-256 deduplication, download, delete/trash.
- [ ] Built-in viewer/preview for PDF, images, and Markdown/text files.
- [ ] Background text extraction (PDF text + basic OCR) and thumbnail generation.
- [ ] Nested folders + colored tags + workspace custom properties.
- [ ] Fast full-text search (SQLite FTS5) + `Cmd/Ctrl+K` command palette.
- [ ] Workspace overview (recent docs, counts, quick upload) + clean dark/light UI.
- [ ] Single-container `Dockerfile` + `docker-compose.yml`.

### Phase 2 — Workspace & Workflow Upgrades
**Goal:** Deliver the upgrades that clearly differentiate Paperstate from passive archives.

- [ ] Document reminders & expiration tracking (with workspace "Upcoming" view).
- [ ] Document Markdown notes & lightweight action checklists.
- [ ] Automated ingestion rules (conditions on filename, MIME, OCR text → apply tags, move folder, set properties).
- [ ] Watch-folder ingestion worker.
- [ ] Document versioning & related-document linking.
- [ ] Smart Views (saved filter presets).
- [ ] Expiring & password-protected share links (single doc or folder).
- [ ] Workspace activity & audit log viewer.

### Phase 3 — Ecosystem, Automation & Cloud Readiness
**Goal:** Power-user extensibility and multi-tenant hosted deployment readiness.

- [ ] Scoped API keys + documented OpenAPI spec.
- [ ] `paperstate` CLI (`upload`, `search`, `watch`, `sync`).
- [ ] Outbound webhooks (`document.created`, `document.tagged`, `reminder.due`).
- [ ] Email ingestion bridge.
- [ ] Optional BYO-LLM auto-tagging & structured field extraction (Ollama / OpenAI / Gemini — strictly opt-in).
- [ ] S3/R2 storage adapter + PostgreSQL adapter for hosted cloud deployment.

---

## 6. Explicit Non-Goals (Out of Scope)

To protect speed, simplicity, and maintainability, Paperstate will **not** build:

| Non-Goal | Reason |
|---|---|
| Real-time collaborative document editing (Google Docs / Notion clone) | Archiving & managing files is the core job; lightweight Markdown notes are enough. |
| Full project management / Kanban / Sprint tracking | Workspaces track document lifecycles and reminders, not engineering sprints. |
| PDF editor / e-signature engine | Violates zero-mutation archiving and adds massive complexity. |
| Mandatory cloud account or telemetry | Self-hosted instances must work 100% offline with zero phone-home. |
| Mandatory AI dependency | OCR, rules, and FTS5 search must work completely locally without any LLM. |

---

## 7. Phase 1 Success Criteria

Phase 1 is complete when a user can:
1. Run `docker compose up` (or `pnpm dev`) and finish first-run setup in under 60 seconds.
2. Create multiple workspaces (e.g., *Personal* and *Client A*) and switch between them instantaneously.
3. Drag-and-drop 20 PDFs/images, have text extracted in the background, and find any document by a word inside its body via `Cmd+K` in under 100ms.
4. Organize files with both nested folders, tags, and custom metadata fields.
5. Invite a second user to one workspace as a `viewer` while keeping other workspaces completely isolated.
