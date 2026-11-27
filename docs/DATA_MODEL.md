# Paperstate — Data Model & Storage Layout

## 1. Conventions

- **Primary Keys:** ULID strings (`TEXT PRIMARY KEY`, e.g., `01JEXAMPLE...`) — sortable, globally unique, URL-safe, and cloud-portable.
- **Timestamps:** ISO-8601 UTC strings (`TEXT`, e.g., `2026-11-25T09:30:00.000Z`) or Unix epoch ms integers (use **Unix epoch ms `INTEGER`** consistently for fast sorting and simple Drizzle mapping).
- **Soft Delete:** Documents support `deleted_at` (trash bin) before permanent purge and blob cleanup.
- **SQLite Pragmas (on startup):**
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA busy_timeout = 5000;`
  - `PRAGMA synchronous = NORMAL;`

---

## 2. Entity Relationship Overview

```text
users ──< sessions
  │
  └──< workspace_members >── workspaces
                                 │
          ┌──────────────────────┼──────────────────────┬─────────────────┐
          ▼                      ▼                      ▼                 ▼
       folders               documents                 tags       custom_properties
     (self-tree)                 │                      │                 │
                                 ├──< document_tags >───┘                 │
                                 ├──< document_property_values >──────────┘
                                 ├──< document_versions (Phase 2)
                                 ├──< document_links    (Phase 2)
                                 ├──< document_notes    (Phase 2)
                                 ├──< reminders         (Phase 2)
                                 ├──< share_links       (Phase 2)
                                 └──  documents_fts     (FTS5 index)
```

---

## 3. Core Tables (Phase 1 MVP)

### `users`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PK` | ULID |
| `email` | `TEXT UNIQUE NOT NULL` | Lowercased |
| `name` | `TEXT NOT NULL` | Display name |
| `password_hash` | `TEXT NOT NULL` | Argon2id / scrypt hash |
| `is_instance_admin` | `INTEGER NOT NULL DEFAULT 0` | First registered user = `1` |
| `created_at` | `INTEGER NOT NULL` | Epoch ms |
| `updated_at` | `INTEGER NOT NULL` | Epoch ms |

### `sessions`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PK` | ULID |
| `user_id` | `TEXT NOT NULL FK -> users.id` | `ON DELETE CASCADE` |
| `token_hash` | `TEXT UNIQUE NOT NULL` | SHA-256 hash of cookie token |
| `expires_at` | `INTEGER NOT NULL` | Epoch ms |
| `created_at` | `INTEGER NOT NULL` | Epoch ms |

### `workspaces`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PK` | ULID |
| `name` | `TEXT NOT NULL` | e.g. `"Personal"`, `"Acme Client"` |
| `slug` | `TEXT UNIQUE NOT NULL` | URL-friendly slug |
| `description` | `TEXT` | Optional short summary |
| `icon` | `TEXT` | Emoji or Lucide icon key |
| `color` | `TEXT` | Accent hex or token |
| `status` | `TEXT NOT NULL DEFAULT 'active'` | `active` \| `archived` |
| `storage_quota_bytes` | `INTEGER` | Null = unlimited |
| `created_by` | `TEXT NOT NULL FK -> users.id` | |
| `created_at` | `INTEGER NOT NULL` | |
| `updated_at` | `INTEGER NOT NULL` | |

### `workspace_members`
| Column | Type | Notes |
|---|---|---|
| `workspace_id` | `TEXT NOT NULL FK -> workspaces.id` | `ON DELETE CASCADE` |
| `user_id` | `TEXT NOT NULL FK -> users.id` | `ON DELETE CASCADE` |
| `role` | `TEXT NOT NULL` | `owner` \| `admin` \| `member` \| `viewer` |
| `joined_at` | `INTEGER NOT NULL` | |
| **PK** | `(workspace_id, user_id)` | |

### `folders`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PK` | ULID |
| `workspace_id` | `TEXT NOT NULL FK -> workspaces.id` | `ON DELETE CASCADE` |
| `parent_id` | `TEXT FK -> folders.id` | Null = workspace root; `ON DELETE CASCADE` |
| `name` | `TEXT NOT NULL` | |
| `color` | `TEXT` | Optional |
| `created_by` | `TEXT NOT NULL FK -> users.id` | |
| `created_at` | `INTEGER NOT NULL` | |
| `updated_at` | `INTEGER NOT NULL` | |
| **Index** | `(workspace_id, parent_id)` | Unique `(workspace_id, parent_id, name)` |

### `documents`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PK` | ULID |
| `workspace_id` | `TEXT NOT NULL FK -> workspaces.id` | `ON DELETE CASCADE` |
| `folder_id` | `TEXT FK -> folders.id` | Null = Inbox / unfiled; `ON DELETE SET NULL` |
| `title` | `TEXT NOT NULL` | Editable display title (defaults to filename) |
| `original_filename` | `TEXT NOT NULL` | Preserved original upload name |
| `mime_type` | `TEXT NOT NULL` | Verified MIME type |
| `size_bytes` | `INTEGER NOT NULL` | Original file byte size |
| `sha256` | `TEXT NOT NULL` | Hex digest for deduplication & integrity |
| `storage_key` | `TEXT NOT NULL` | Logical key resolved by `StorageAdapter` |
| `thumbnail_key` | `TEXT` | Logical key for WebP thumbnail (nullable) |
| `page_count` | `INTEGER` | Populated for PDFs |
| `extracted_text` | `TEXT` | Extracted PDF / OCR / text content |
| `processing_status` | `TEXT NOT NULL DEFAULT 'pending'` | `pending` \| `processing` \| `ready` \| `failed` |
| `processing_error` | `TEXT` | Populated if extraction fails |
| `status` | `TEXT NOT NULL DEFAULT 'inbox'` | `inbox` \| `active` \| `needs_review` \| `archived` |
| `document_date` | `INTEGER` | Optional real date of document (e.g. invoice date) |
| `uploaded_by` | `TEXT NOT NULL FK -> users.id` | |
| `deleted_at` | `INTEGER` | Soft-delete timestamp (trash) |
| `created_at` | `INTEGER NOT NULL` | |
| `updated_at` | `INTEGER NOT NULL` | |
| **Indexes** | `(workspace_id, deleted_at, created_at)`, `(workspace_id, folder_id)`, `(workspace_id, sha256)`, `(workspace_id, status)` | |

### `tags` & `document_tags`
- `tags`: `id (PK)`, `workspace_id (FK)`, `name`, `color`, `created_at`. Unique `(workspace_id, name)`.
- `document_tags`: `document_id (FK)`, `tag_id (FK)`. Composite PK `(document_id, tag_id)`.

### `custom_properties` & `document_property_values`
- `custom_properties`: `id (PK)`, `workspace_id (FK)`, `name`, `key`, `type` (`text` \| `number` \| `currency` \| `date` \| `select` \| `boolean`), `options_json` (for `select` / currency code), `created_at`. Unique `(workspace_id, key)`.
- `document_property_values`: `document_id (FK)`, `property_id (FK)`, `value_text`, `value_number`, `value_date` (typed columns allow fast filtering/sorting!). Composite PK `(document_id, property_id)`.

### `jobs` (In-Process Background Queue)
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PK` | ULID |
| `type` | `TEXT NOT NULL` | `process_document` \| `evaluate_rules` \| `cleanup_blob` |
| `payload_json` | `TEXT NOT NULL` | JSON parameters |
| `status` | `TEXT NOT NULL DEFAULT 'queued'` | `queued` \| `running` \| `completed` \| `failed` |
| `attempts` | `INTEGER NOT NULL DEFAULT 0` | |
| `max_attempts` | `INTEGER NOT NULL DEFAULT 3` | |
| `run_at` | `INTEGER NOT NULL` | Scheduled epoch ms |
| `locked_until` | `INTEGER` | Lease expiration |
| `last_error` | `TEXT` | |
| `created_at` | `INTEGER NOT NULL` | |
| `updated_at` | `INTEGER NOT NULL` | |

### `documents_fts` (SQLite FTS5 Virtual Table)
```sql
CREATE VIRTUAL TABLE documents_fts USING fts5(
  document_id UNINDEXED,
  workspace_id UNINDEXED,
  title,
  original_filename,
  extracted_text,
  notes_text,
  properties_text,
  tokenize = 'unicode61 remove_diacritics 2'
);
```
Updated explicitly inside a transaction whenever a document is created, edited, extracted, noted, or deleted.

---

## 4. Phase 2 & 3 Extension Tables (Designed Now, Built Later)

- **`reminders`:** `id`, `workspace_id`, `document_id (nullable)`, `title`, `due_at`, `status` (`open` \| `completed` \| `dismissed`), `remind_before_days`, `created_by`, `created_at`.
- **`document_notes`:** `id`, `workspace_id`, `document_id`, `content_md`, `updated_by`, `updated_at`.
- **`document_versions`:** `id`, `document_id`, `version_number`, `original_filename`, `mime_type`, `size_bytes`, `sha256`, `storage_key`, `uploaded_by`, `created_at`.
- **`document_links`:** `source_document_id`, `target_document_id`, `relation_type` (`related` \| `replaces` \| `supports` \| `invoice_for`), `created_at`.
- **`ingestion_rules`:** `id`, `workspace_id`, `name`, `enabled`, `priority`, `conditions_json`, `actions_json`, `created_at`.
- **`share_links`:** `id`, `workspace_id`, `target_type` (`document` \| `folder`), `target_id`, `token_hash`, `password_hash`, `expires_at`, `download_allowed`, `created_by`, `created_at`.
- **`activity_logs`:** `id`, `workspace_id`, `actor_id`, `action`, `target_type`, `target_id`, `metadata_json`, `created_at`.
- **`api_keys`:** `id`, `workspace_id (nullable for user-wide)`, `user_id`, `name`, `key_prefix`, `key_hash`, `scopes_json`, `last_used_at`, `expires_at`, `created_at`.

---

## 5. Filesystem Blob Storage Layout (`APP_DATA_DIR`)

```text
app-data/
├── db/
│   └── paperstate.sqlite        # Primary database (+ -wal / -shm)
├── storage/
│   ├── originals/
│   │   └── <workspace_id>/
│   │       └── <sha256[0..2]>/
│   │           └── <document_id>_<sha256>
│   └── thumbnails/
│       └── <workspace_id>/
│           └── <document_id>.webp
├── watch/                       # (Phase 2) Drop-in ingestion folders per workspace
└── tmp/                         # Atomic upload staging (cleaned on startup)
```

### Deduplication & Deletion Rule
- Uploading a file with an existing `sha256` in the same workspace warns the user (or returns duplicate metadata with `allowDuplicate=true` override).
- Deleting a document moves it to Trash (`deleted_at` set). Purging from Trash enqueues a `cleanup_blob` job that deletes the file from `StorageAdapter` only if no other document/version references that `storage_key`.
