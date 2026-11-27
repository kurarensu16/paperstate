import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { ulid } from "ulid";
import { env } from "../config/env.js";
import * as schema from "./schema.js";

function ensureLocalDataDirs(): void {
  const dirs = [
    env.APP_DATA_DIR,
    path.join(env.APP_DATA_DIR, "db"),
    path.join(env.APP_DATA_DIR, "storage", "originals"),
    path.join(env.APP_DATA_DIR, "storage", "thumbnails"),
    path.join(env.APP_DATA_DIR, "tmp"),
  ];
  for (const dir of dirs) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

ensureLocalDataDirs();

export const libsqlClient = createClient({
  url: env.DATABASE_URL,
  authToken: env.DATABASE_AUTH_TOKEN,
});

export const db = drizzle(libsqlClient, { schema });

const BOOTSTRAP_SQL: string[] = [
  `PRAGMA journal_mode = WAL`,
  `PRAGMA foreign_keys = ON`,
  `PRAGMA busy_timeout = 5000`,
  `PRAGMA synchronous = NORMAL`,

  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    is_instance_admin INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id)`,

  `CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT,
    icon TEXT,
    color TEXT,
    repo_url TEXT,
    live_url TEXT,
    local_docs_path TEXT,
    last_synced_at INTEGER,
    tech_stack_json TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    storage_quota_bytes INTEGER,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS workspace_members (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (workspace_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS workspace_members_user_id_idx ON workspace_members(user_id)`,

  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    description TEXT,
    icon TEXT,
    color TEXT,
    repo_url TEXT,
    live_url TEXT,
    local_docs_path TEXT,
    last_synced_at INTEGER,
    tech_stack_json TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS projects_workspace_slug_uniq ON projects(workspace_id, slug)`,
  `CREATE INDEX IF NOT EXISTS projects_workspace_idx ON projects(workspace_id)`,

  `CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS folders_workspace_parent_idx ON folders(workspace_id, parent_id)`,

  `CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
    folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
    doc_type TEXT NOT NULL DEFAULT 'file',
    category TEXT NOT NULL DEFAULT 'asset',
    title TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    storage_key TEXT NOT NULL,
    thumbnail_key TEXT,
    page_count INTEGER,
    extracted_text TEXT,
    processing_status TEXT NOT NULL DEFAULT 'pending',
    processing_error TEXT,
    status TEXT NOT NULL DEFAULT 'inbox',
    document_date INTEGER,
    uploaded_by TEXT NOT NULL REFERENCES users(id),
    deleted_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS documents_workspace_deleted_created_idx ON documents(workspace_id, deleted_at, created_at)`,
  `CREATE INDEX IF NOT EXISTS documents_workspace_folder_idx ON documents(workspace_id, folder_id)`,
  `CREATE INDEX IF NOT EXISTS documents_workspace_sha256_idx ON documents(workspace_id, sha256)`,
  `CREATE INDEX IF NOT EXISTS documents_workspace_status_idx ON documents(workspace_id, status)`,

  `CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#64748B',
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS tags_workspace_name_uniq ON tags(workspace_id, name)`,

  `CREATE TABLE IF NOT EXISTS document_tags (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (document_id, tag_id)
  )`,

  `CREATE TABLE IF NOT EXISTS custom_properties (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    key TEXT NOT NULL,
    type TEXT NOT NULL,
    options_json TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS custom_properties_workspace_key_uniq ON custom_properties(workspace_id, key)`,

  `CREATE TABLE IF NOT EXISTS document_property_values (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    property_id TEXT NOT NULL REFERENCES custom_properties(id) ON DELETE CASCADE,
    value_text TEXT,
    value_number REAL,
    value_date INTEGER,
    PRIMARY KEY (document_id, property_id)
  )`,

  `CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    run_at INTEGER NOT NULL,
    locked_until INTEGER,
    last_error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS jobs_status_run_at_idx ON jobs(status, run_at)`,

  `CREATE TABLE IF NOT EXISTS document_snapshots (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    label TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    content TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS document_snapshots_doc_version_idx ON document_snapshots(document_id, version_number)`,

  `CREATE TABLE IF NOT EXISTS document_links (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    source_document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    target_document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    relation_type TEXT NOT NULL DEFAULT 'relates_to',
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS document_links_src_tgt_uniq ON document_links(source_document_id, target_document_id)`,
  `CREATE INDEX IF NOT EXISTS document_links_target_idx ON document_links(target_document_id)`,

  `CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(
    document_id UNINDEXED,
    workspace_id UNINDEXED,
    title,
    original_filename,
    extracted_text,
    notes_text,
    properties_text,
    tokenize = 'unicode61 remove_diacritics 2'
  )`,
];

export async function initDatabase(): Promise<void> {
  for (const statement of BOOTSTRAP_SQL) {
    await libsqlClient.execute(statement);
  }

  // Non-destructive column migrations for existing local SQLite databases
  const wsInfo = await libsqlClient.execute(`PRAGMA table_info(workspaces)`);
  const wsCols = new Set(wsInfo.rows.map((r) => String(r.name)));
  if (!wsCols.has("repo_url")) {
    await libsqlClient.execute(`ALTER TABLE workspaces ADD COLUMN repo_url TEXT`);
  }
  if (!wsCols.has("live_url")) {
    await libsqlClient.execute(`ALTER TABLE workspaces ADD COLUMN live_url TEXT`);
  }
  if (!wsCols.has("tech_stack_json")) {
    await libsqlClient.execute(
      `ALTER TABLE workspaces ADD COLUMN tech_stack_json TEXT`,
    );
  }

  const projInfo = await libsqlClient.execute(`PRAGMA table_info(projects)`);
  const projCols = new Set(projInfo.rows.map((r) => String(r.name)));
  if (!projCols.has("local_docs_path")) {
    await libsqlClient.execute(
      `ALTER TABLE projects ADD COLUMN local_docs_path TEXT`,
    );
  }
  if (!projCols.has("last_synced_at")) {
    await libsqlClient.execute(
      `ALTER TABLE projects ADD COLUMN last_synced_at INTEGER`,
    );
  }

  const folderInfo = await libsqlClient.execute(`PRAGMA table_info(folders)`);
  const folderCols = new Set(folderInfo.rows.map((r) => String(r.name)));
  if (!folderCols.has("project_id")) {
    await libsqlClient.execute(
      `ALTER TABLE folders ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE CASCADE`,
    );
  }
  await libsqlClient.execute(
    `CREATE INDEX IF NOT EXISTS folders_project_parent_idx ON folders(project_id, parent_id)`,
  );

  const tableInfo = await libsqlClient.execute(`PRAGMA table_info(documents)`);
  const existingCols = new Set(tableInfo.rows.map((r) => String(r.name)));

  if (!existingCols.has("project_id")) {
    await libsqlClient.execute(
      `ALTER TABLE documents ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE CASCADE`,
    );
  }
  await libsqlClient.execute(
    `CREATE INDEX IF NOT EXISTS documents_project_idx ON documents(project_id, deleted_at, created_at)`,
  );

  if (!existingCols.has("doc_type")) {
    await libsqlClient.execute(
      `ALTER TABLE documents ADD COLUMN doc_type TEXT NOT NULL DEFAULT 'file'`,
    );
  }
  if (!existingCols.has("category")) {
    await libsqlClient.execute(
      `ALTER TABLE documents ADD COLUMN category TEXT NOT NULL DEFAULT 'asset'`,
    );
  }

  // Non-destructive backfill: ensure existing workspaces with legacy unattached docs/folders
  // get a default project carrying over any workspace-level project metadata
  const legacyWorkspaces = await libsqlClient.execute(`
    SELECT w.id, w.name, w.slug, w.description, w.icon, w.color,
           w.repo_url, w.live_url, w.tech_stack_json, w.created_by, w.created_at, w.updated_at
    FROM workspaces w
    WHERE EXISTS (SELECT 1 FROM documents d WHERE d.workspace_id = w.id AND d.project_id IS NULL)
       OR EXISTS (SELECT 1 FROM folders f WHERE f.workspace_id = w.id AND f.project_id IS NULL)
  `);

  for (const ws of legacyWorkspaces.rows) {
    const wsId = String(ws.id);
    const existingProj = await libsqlClient.execute({
      sql: `SELECT id FROM projects WHERE workspace_id = ? ORDER BY created_at ASC LIMIT 1`,
      args: [wsId],
    });
    let projectId = existingProj.rows[0]?.id
      ? String(existingProj.rows[0].id)
      : null;

    if (!projectId) {
      projectId = ulid();
      await libsqlClient.execute({
        sql: `INSERT INTO projects (
          id, workspace_id, name, slug, description, icon, color,
          repo_url, live_url, tech_stack_json, status, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
        args: [
          projectId,
          wsId,
          String(ws.name),
          String(ws.slug),
          ws.description ? String(ws.description) : null,
          ws.icon ? String(ws.icon) : null,
          ws.color ? String(ws.color) : "#6366F1",
          ws.repo_url ? String(ws.repo_url) : null,
          ws.live_url ? String(ws.live_url) : null,
          ws.tech_stack_json ? String(ws.tech_stack_json) : null,
          String(ws.created_by),
          Number(ws.created_at),
          Number(ws.updated_at),
        ],
      });
    }

    await libsqlClient.execute({
      sql: `UPDATE folders SET project_id = ? WHERE workspace_id = ? AND project_id IS NULL`,
      args: [projectId, wsId],
    });
    await libsqlClient.execute({
      sql: `UPDATE documents SET project_id = ? WHERE workspace_id = ? AND project_id IS NULL`,
      args: [projectId, wsId],
    });
  }

  // Migrate legacy status values into project-doc lifecycle states
  await libsqlClient.execute(
    `UPDATE documents SET status = 'draft' WHERE status = 'inbox'`,
  );
  await libsqlClient.execute(
    `UPDATE documents SET status = 'approved' WHERE status = 'active'`,
  );
  await libsqlClient.execute(
    `UPDATE documents SET status = 'in_review' WHERE status = 'needs_review'`,
  );
  await libsqlClient.execute(
    `UPDATE documents SET status = 'outdated' WHERE status = 'archived'`,
  );

  // Ensure legacy uploaded .md/.markdown files are treated as native editable Markdown docs
  await libsqlClient.execute(`
    UPDATE documents
    SET doc_type = 'markdown',
        mime_type = 'text/markdown'
    WHERE doc_type = 'file'
      AND (
        mime_type = 'text/markdown'
        OR lower(original_filename) LIKE '%.md'
        OR lower(original_filename) LIKE '%.markdown'
      )
  `);
}
