# Paperstate — System Architecture & Tech Stack

## 1. Architectural Direction

Paperstate is built as a **modular monolith** in a single TypeScript monorepo that runs **directly on Node.js with zero Docker required** (`localhost:3000`, local SQLite + local disk), while also supporting single-container Docker self-hosting and future cloud deployment without architectural rewrites.

```text
+-------------------------------------------------------------------+
|                   CLIENT (Browser / PWA)                          |
|  React 19 + TypeScript + Vite + Tailwind CSS v4 + UI SDK          |
|  TanStack Router | TanStack Query | Cmd+K Palette                 |
+---------------------------------+---------------------------------+
                                  | HTTPS / REST (OpenAPI + JSON)
                                  v
+-------------------------------------------------------------------+
|                 PAPERSTATE SERVER (Node.js + Hono)                |
|                                                                   |
|  +---------------+  +----------------+  +----------------------+  |
|  | Auth & RBAC   |  | Workspace &    |  | Search Service       |  |
|  | Middleware    |  | Document API   |  | (SQLite FTS5)        |  |
|  +---------------+  +----------------+  +----------------------+  |
|                                                                   |
|  +-------------------------------------------------------------+  |
|  | In-Process Background Worker (SQLite Job Queue)             |  |
|  | - PDF text extraction & OCR                                 |  |
|  | - Thumbnail generation                                      |  |
|  | - Ingestion rules & watch-folder scanner (Phase 2)          |  |
|  | - Reminder & webhook dispatcher (Phase 2/3)                 |  |
|  +-------------------------------------------------------------+  |
+------------------+-----------------------------+------------------+
                   |                             |
                   v                             v
+----------------------------------+  +-----------------------------+
|         DATABASE LAYER           |  |       STORAGE LAYER         |
|  Drizzle ORM                     |  |  StorageAdapter interface   |
|  - SQLite + WAL + FTS5 (Default) |  |  - LocalFsAdapter (Default) |
|  - PostgreSQL (Phase 3 Cloud)    |  |  - S3Adapter (Phase 3)      |
+----------------------------------+  +-----------------------------+
```

In production, the Node.js Hono server serves **both** the `/api/v1/*` endpoints and the static built Vite SPA bundle from the same port—zero Nginx or reverse-proxy configuration required for basic self-hosting.

---

## 2. Technology Stack

| Layer | Technology | Rationale |
|---|---|---|
| **Runtime** | Node.js 22 LTS | Rock-solid native SQLite/sharp/PDF ecosystem and predictable Docker builds. |
| **Package Manager** | `pnpm` workspaces | Fast installs, strict dependency isolation, clean monorepo scripts. |
| **Backend Framework** | Hono + `@hono/zod-openapi` | Tiny, fast, Web-Standards-based, automatic OpenAPI docs from Zod schemas. |
| **Database & ORM** | SQLite (`@libsql/client`, local `file:` URL, WAL mode) + Drizzle ORM | Zero-config single-file local DB with prebuilt binaries (no C++ build tools needed on Windows), built-in FTS5, and drop-in Turso cloud compatibility later. |
| **Frontend** | React 19 + TypeScript + Vite | Fast dev loop, mature ecosystem, simple static bundling. |
| **Routing & Data** | TanStack Router + TanStack Query | Type-safe routes/params, effortless caching, optimistic updates. |
| **Styling & UI** | Tailwind CSS v4 + UI SDK (`@ui-sdk/react`, `@ui-sdk/core`) + Phosphor Icons (`@phosphor-icons/react`) | Headless, accessible primitives (Tree, Command, Combobox, Date Picker, Tabs, Menu) styled via Tailwind `data-*` variants, CSS tokens, and multi-weight icons (`regular` / `fill` / `duotone`). |
| **PDF & Image Processing** | `pdf-parse` / `poppler-utils` (`pdftotext`, `pdftoppm`) + `sharp` + `tesseract.js` (or optional system `tesseract`) | Accurate text extraction and crisp WebP thumbnails inside a slim container. |
| **Auth & Crypto** | Argon2id / Node `crypto.scrypt` + HTTP-only secure session cookies | Zero external auth service needed; works completely offline. |
| **Testing** | Vitest + Playwright (critical flows) | Fast unit/API integration tests on in-memory SQLite + E2E smoke checks. |

---

## 3. Monorepo Directory Structure

```text
paperstate/
├── apps/
│   ├── server/                 # Hono API, background worker, DB & storage adapters
│   │   ├── src/
│   │   │   ├── config/         # Typed env parsing (Zod)
│   │   │   ├── db/             # Drizzle schema, migrations, SQLite connection, FTS5 helpers
│   │   │   ├── storage/        # StorageAdapter interface + local-fs implementation
│   │   │   ├── modules/        # Feature-vertical modules (auth, workspaces, documents, folders, tags, properties, search, jobs)
│   │   │   ├── worker/         # SQLite-backed job runner + processors (extract, thumbnail, rules)
│   │   │   ├── middleware/     # Session auth, workspace RBAC guard, error handler, rate limiter
│   │   │   └── index.ts        # Server entrypoint + static web serving
│   │   └── package.json
│   └── web/                    # React + Vite SPA
│       ├── src/
│       │   ├── routes/         # TanStack Router views
│       │   ├── components/     # UI SDK styled primitives (`data-slot`) + domain components
│       │   ├── lib/            # Typed API client, Query client, shortcuts
│       │   └── styles/         # Tailwind tokens & dark/light theme
│       └── package.json
├── packages/
│   ├── shared/                 # Shared Zod schemas, DTO types, role/permission matrix
│   └── cli/                    # (Phase 3) `paperstate` CLI client
├── docs/                       # Product & technical documentation
├── Dockerfile                  # Multi-stage production container
├── docker-compose.yml          # One-command self-hosted setup
├── pnpm-workspace.yaml
└── package.json
```

---

## 4. Key Architectural Subsystems

### 4.1 Storage Abstraction (`StorageAdapter`)
All binary files (original documents and generated thumbnails) go through a small interface:

```ts
export interface StorageAdapter {
  put(key: string, stream: ReadableStream | Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<ReadableStream>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
```

- **Local Filesystem Default:** Writes atomically (write to temp file, then `rename`) inside `APP_DATA_DIR/storage/`.
- **Path Traversal Prevention:** Storage keys are strictly generated server-side from validated ULIDs/SHA-256 digests—user-supplied filenames are **never** used as filesystem paths.
- **Zero-Mutation Guarantee:** Original uploads are stored immutably under `originals/`. Thumbnails live separately under `thumbnails/`.

### 4.2 In-Process Background Job Queue (No Redis Needed)
Self-hosting breaks down when users have to manage Redis + Celery/BullMQ. Instead, Paperstate uses a SQLite-backed `jobs` table:
- When a document is uploaded, the API saves the file + DB record and inserts a `process_document` job in the same transaction, returning `201 Created` immediately.
- A lightweight in-process worker polls (or wakes via an in-process `EventEmitter`) with concurrency limits (default: 2 workers), atomic lease locking (`locked_until`), exponential backoff retries (max 3), and dead-letter error recording.
- Processing pipeline per uploaded document:
  1. **Extract text** (native PDF text layer → fallback to OCR for image-only PDFs / images; direct UTF-8 read for `.md`/`.txt`).
  2. **Index into FTS5** (`documents_fts` virtual table).
  3. **Generate thumbnail** (WebP preview of page 1 / image).
  4. **Evaluate workspace ingestion rules** (Phase 2).

### 4.3 Security & Multi-Workspace Isolation
- **Strict Workspace Scoping:** Every domain route is nested under `/api/v1/workspaces/:workspaceId/...` (except global cross-workspace search, which filters by `workspace_id IN (user's memberships)`).
- **Centralized RBAC Guard:** Middleware checks membership and role before any handler executes:
  - `viewer`: read documents, folders, tags, notes, search, download.
  - `member`: `viewer` + upload/edit documents, manage folders/tags/notes/reminders.
  - `admin`: `member` + manage custom properties, ingestion rules, share links, invite/remove members.
  - `owner`: `admin` + update/delete workspace, transfer ownership, manage billing/quotas.
- **Safe Document Viewing:** Downloads/previews set `Content-Security-Policy: sandbox` and `X-Content-Type-Options: nosniff` so uploaded HTML/SVG/PDF files can never execute scripts in the app's origin.
- **Passwords & Tokens:** Passwords hashed with Argon2id/scrypt; session tokens and API keys stored **hashed (SHA-256)** in SQLite, never in plaintext.

### 4.4 Environment Configuration
All runtime config lives in validated environment variables:

```env
PORT=3000
APP_BASE_URL=http://localhost:3000
APP_DATA_DIR=./app-data
DATABASE_URL=file:./app-data/db/paperstate.sqlite
AUTH_SECRET=replace-with-32-byte-random-secret
STORAGE_DRIVER=local          # local | s3 (Phase 3)
OCR_ENABLED=true
OCR_LANGUAGES=eng
MAX_UPLOAD_SIZE_MB=100
```

### 4.5 Docker Deployment (Single Container)
```yaml
services:
  paperstate:
    image: ghcr.io/your-org/paperstate:latest
    restart: unless-stopped
    ports:
      - "4040:3000"
    volumes:
      - paperstate_data:/app/app-data
    environment:
      APP_BASE_URL: "http://localhost:4040"
      AUTH_SECRET: "change-me-to-a-long-random-secret"

volumes:
  paperstate_data:
```

---

## 5. Cloud-Readiness Rules (Follow from Day One)

Even though Phase 1 targets local/self-hosted SQLite, follow these 4 rules so Phase 3 cloud hosting requires no rewrite:
1. **Use ULIDs/UUIDv7 strings** for all primary keys (no auto-increment integer IDs leaked in URLs).
2. **Never store absolute OS paths in the database**—store relative logical `storage_key` strings resolved by `StorageAdapter`.
3. **Every data table carries `workspace_id`** (with composite indexes starting with `workspace_id`) for strict tenant isolation.
4. **Keep SQLite-specific SQL (like FTS5) behind a `SearchAdapter` interface** so a PostgreSQL `tsvector` adapter can drop in cleanly later.
