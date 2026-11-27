# Paperstate — API Contract & UI Blueprint

## 1. REST API Conventions

- **Base Path:** `/api/v1`
- **Format:** JSON (`application/json`), except file uploads (`multipart/form-data`) and file downloads/previews (binary streams).
- **OpenAPI Docs:** Served at `/api/v1/openapi.json` (and optional Scalar/Swagger UI in dev).
- **Error Envelope:**
  ```json
  {
    "error": {
      "code": "WORKSPACE_FORBIDDEN",
      "message": "You do not have permission to upload to this workspace."
    }
  }
  ```
- **Pagination:** Cursor-based (`?cursor=<id>&limit=50`) for document lists and activity feeds.

---

## 2. Phase 1 API Endpoints

### System & Auth
| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/health` | Liveness + DB check |
| `GET` | `/api/v1/setup/status` | Check if first-run admin account is needed |
| `POST` | `/api/v1/auth/register` | Create first admin (or invited user) |
| `POST` | `/api/v1/auth/login` | Issue HTTP-only session cookie |
| `POST` | `/api/v1/auth/logout` | Revoke session |
| `GET` | `/api/v1/auth/me` | Current user + workspace list |

### Workspaces & Members
| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/workspaces` | Auth | List user's workspaces with doc counts |
| `POST` | `/api/v1/workspaces` | Auth | Create workspace (caller becomes `owner`) |
| `GET` | `/api/v1/workspaces/:wsId` | `viewer+` | Workspace details & summary stats |
| `PATCH` | `/api/v1/workspaces/:wsId` | `admin+` | Update name, icon, color, status |
| `DELETE` | `/api/v1/workspaces/:wsId` | `owner` | Archive or permanently delete workspace |
| `GET` | `/api/v1/workspaces/:wsId/members` | `viewer+` | List members & roles |
| `POST` | `/api/v1/workspaces/:wsId/members` | `admin+` | Add/invite member with role |
| `PATCH` | `/api/v1/workspaces/:wsId/members/:userId` | `admin+` | Change member role |
| `DELETE` | `/api/v1/workspaces/:wsId/members/:userId` | `admin+` | Remove member |

### Documents
| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/workspaces/:wsId/documents` | `viewer+` | Filterable list (`folderId`, `tagId`, `status`, `q`, `trashed`, `sort`) |
| `POST` | `/api/v1/workspaces/:wsId/documents` | `member+` | Multipart upload (`file`, optional `folderId`, `title`, `tagIds`) |
| `GET` | `/api/v1/workspaces/:wsId/documents/:docId` | `viewer+` | Full document metadata, tags, properties, processing status |
| `PATCH` | `/api/v1/workspaces/:wsId/documents/:docId` | `member+` | Update title, folder, status, documentDate, tags, custom properties |
| `DELETE` | `/api/v1/workspaces/:wsId/documents/:docId` | `member+` | Soft-delete to trash (`?permanent=true` to purge) |
| `POST` | `/api/v1/workspaces/:wsId/documents/:docId/restore` | `member+` | Restore from trash |
| `GET` | `/api/v1/workspaces/:wsId/documents/:docId/content` | `viewer+` | Stream original file (`?download=true` sets attachment header) |
| `GET` | `/api/v1/workspaces/:wsId/documents/:docId/thumbnail` | `viewer+` | Stream WebP thumbnail |
| `POST` | `/api/v1/workspaces/:wsId/documents/:docId/reprocess` | `member+` | Re-enqueue OCR / text extraction |

### Folders, Tags, Properties & Search
| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET / POST` | `/api/v1/workspaces/:wsId/folders` | `viewer+` / `member+` | List folder tree / create folder |
| `PATCH / DELETE` | `/api/v1/workspaces/:wsId/folders/:folderId` | `member+` | Rename, move, or delete folder |
| `GET / POST` | `/api/v1/workspaces/:wsId/tags` | `viewer+` / `member+` | List / create tags |
| `PATCH / DELETE` | `/api/v1/workspaces/:wsId/tags/:tagId` | `member+` | Update / delete tag |
| `GET / POST` | `/api/v1/workspaces/:wsId/properties` | `viewer+` / `admin+` | List / define custom metadata properties |
| `PATCH / DELETE` | `/api/v1/workspaces/:wsId/properties/:propId` | `admin+` | Update / delete property definition |
| `GET` | `/api/v1/search` | Auth | Global FTS5 search across user's workspaces (`?q=&workspaceId=`) |

*(Phase 2 adds `/reminders`, `/notes`, `/versions`, `/links`, `/rules`, `/shares`, and `/activity` under `/api/v1/workspaces/:wsId/...`.)*

---

## 3. UI Navigation & Screen Map

### Application Shell (Minimalist Papra / Linear Aesthetic)
```text
+--------------------+---------------------------------------------------+
| [Workspace Switch] |  Search (Cmd+K)                    [+ Upload] [●] |
+--------------------+---------------------------------------------------+
| Overview           |                                                   |
| Inbox         (4)  |   Main Workspace View                             |
| All Documents      |   - Crisp list/grid toggle                        |
| Reminders    (P2)  |   - Filter chips (Folder, Tag, Status, Type)      |
|                    |   - Instant slide-over or split Document Viewer   |
| FOLDERS            |                                                   |
|  ▸ Finance         |                                                   |
|  ▸ Contracts       |                                                   |
|  ▸ Specs           |                                                   |
|                    |                                                   |
| TAGS               |                                                   |
|  ● Tax             |                                                   |
|  ● Urgent          |                                                   |
|                    |                                                   |
| Trash              |                                                   |
| Workspace Settings |                                                   |
+--------------------+---------------------------------------------------+
```

### Phase 1 Routes (`apps/web`)
| Route | Screen | Key Elements |
|---|---|---|
| `/setup` | First-Run Setup | Create initial admin user & first workspace. |
| `/login` | Sign In | Clean single-card login. |
| `/w/:slug` | Workspace Overview | Recent uploads, inbox count, storage usage, quick drag-and-drop zone. |
| `/w/:slug/documents` | Document Explorer | Filter bar (status, tag, folder, MIME), table/grid toggle, multi-select batch actions, drag-and-drop upload anywhere. |
| `/w/:slug/documents/:id` | Document Detail | Left: native PDF/image/Markdown preview + zoom/download. Right: editable title, status, folder, tags, custom properties, extracted text viewer, processing badge. |
| `/w/:slug/trash` | Trash | Soft-deleted documents with Restore and Permanently Delete actions. |
| `/w/:slug/settings` | Workspace Settings | Tabs: General, Members & Roles, Tags, Custom Properties. |
| Global Modal (`Cmd/Ctrl+K`) | Command Palette | Instant FTS5 search with highlighted snippets, workspace switching, quick navigation, and upload shortcut. |

---

## 4. UI & Visual Design Rules

- **Component Layer:** Built on **UI SDK** (`@ui-sdk/react` + `@ui-sdk/core`) with Tailwind CSS v4 (`@layer ui-sdk;` before `@import "tailwindcss";`), using built-in headless primitives for `Tree` (folders), `Command` (`Cmd+K`), `Combobox`/`Select` (tags & properties), `Date Picker` (document dates & reminders), `Tabs`, `Menu`, and `Field`.
- **Default Theme — Graphite Studio (Light & Dark):**
  - **Light:** Canvas `#F8F9FA`, Surface `#FFFFFF`, Subtle `#F1F3F5`, Border `#E4E7EC`, Ink `#111318`, Muted `#64748B`, Primary CTA `#111318`, Focus/Highlight `#4F46E5`.
  - **Dark:** Canvas `#0C0D10`, Surface `#13151A`, Subtle `#1C1F26`, Border `#262A34`, Ink `#F4F5F7`, Muted `#8B92A5`, Primary CTA `#F4F5F7`, Focus/Highlight `#818CF8`.
  - **Semantic Statuses:** Inbox `#3B82F6`, Active/Ready `#10B981`, Needs Review/Expiring `#F59E0B`, Overdue/Failed `#EF4444`, Archived `#6B7280`.
  - **Typography:** `Geist Sans` (UI) + `Geist Mono` (file sizes, SHA-256 hashes, timestamps, keyboard shortcuts).
  - **Icons:** `@phosphor-icons/react` (`regular` weight for inactive controls, `fill` / `duotone` for active nav items, folders, and selected states).
- **Density Over Fluff:** Compact table rows showing thumbnail/icon, title, folder, tags, status badge, document date, and file size. No vanity pie charts.
- **Zero-Friction Upload:** Dragging a file anywhere over the main canvas activates a clean dropzone overlay that uploads directly into the active workspace/folder.
- **Keyboard Shortcuts:**
  - `Cmd/Ctrl + K` — Open global search / command palette.
  - `U` — Trigger file upload dialog.
  - `J` / `K` — Move selection down/up in document list.
  - `Enter` — Open selected document.
  - `Esc` — Close preview / modal.
