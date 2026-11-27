import {
  type DocCategory,
  type DocType,
  type SearchHit,
  normalizeDocumentStatus,
} from "@paperstate/shared";
import { libsqlClient } from "../../db/client.js";

export function buildFtsMatchQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-zA-Z0-9\u00C0-\u024F_.-]/g, ""))
    .filter((t) => t.length > 0);

  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(" ");
}

export async function indexDocumentInFts(doc: {
  id: string;
  workspaceId: string;
  title: string;
  originalFilename: string;
  extractedText?: string | null;
  notesText?: string | null;
  propertiesText?: string | null;
}): Promise<void> {
  await libsqlClient.execute({
    sql: `DELETE FROM documents_fts WHERE document_id = ?`,
    args: [doc.id],
  });

  await libsqlClient.execute({
    sql: `INSERT INTO documents_fts (
      document_id, workspace_id, title, original_filename, extracted_text, notes_text, properties_text
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [
      doc.id,
      doc.workspaceId,
      doc.title,
      doc.originalFilename,
      doc.extractedText ?? "",
      doc.notesText ?? "",
      doc.propertiesText ?? "",
    ],
  });
}

export async function removeDocumentFromFts(documentId: string): Promise<void> {
  await libsqlClient.execute({
    sql: `DELETE FROM documents_fts WHERE document_id = ?`,
    args: [documentId],
  });
}

export async function searchDocumentsFts(params: {
  query: string;
  workspaceIds: string[];
  projectId?: string;
  limit?: number;
}): Promise<SearchHit[]> {
  if (params.workspaceIds.length === 0) return [];
  const ftsQuery = buildFtsMatchQuery(params.query);
  if (!ftsQuery) return [];

  const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
  const placeholders = params.workspaceIds.map(() => "?").join(", ");
  const projectClause = params.projectId ? "AND d.project_id = ?" : "";
  const sqlArgs: (string | number)[] = [ftsQuery, ...params.workspaceIds];
  if (params.projectId) sqlArgs.push(params.projectId);
  sqlArgs.push(limit);

  const result = await libsqlClient.execute({
    sql: `
      SELECT
        d.id AS document_id,
        d.workspace_id AS workspace_id,
        w.name AS workspace_name,
        w.color AS workspace_color,
        d.project_id AS project_id,
        p.name AS project_name,
        p.color AS project_color,
        d.doc_type AS doc_type,
        d.category AS category,
        d.title AS title,
        d.original_filename AS original_filename,
        d.mime_type AS mime_type,
        d.status AS status,
        d.size_bytes AS size_bytes,
        d.created_at AS created_at,
        COALESCE(
          NULLIF(snippet(documents_fts, 4, '[[', ']]', '…', 18), ''),
          NULLIF(snippet(documents_fts, 6, '[[', ']]', '…', 18), ''),
          NULLIF(snippet(documents_fts, 2, '[[', ']]', '…', 18), ''),
          d.original_filename
        ) AS snippet
      FROM documents_fts
      INNER JOIN documents d ON d.id = documents_fts.document_id
      INNER JOIN workspaces w ON w.id = d.workspace_id
      LEFT JOIN projects p ON p.id = d.project_id
      WHERE documents_fts MATCH ?
        AND d.workspace_id IN (${placeholders})
        ${projectClause}
        AND d.deleted_at IS NULL
      ORDER BY bm25(documents_fts)
      LIMIT ?
    `,
    args: sqlArgs,
  });

  return result.rows.map((row) => ({
    documentId: String(row.document_id),
    workspaceId: String(row.workspace_id),
    workspaceName: String(row.workspace_name),
    workspaceColor: row.workspace_color ? String(row.workspace_color) : null,
    projectId: row.project_id ? String(row.project_id) : null,
    projectName: row.project_name ? String(row.project_name) : null,
    projectColor: row.project_color ? String(row.project_color) : null,
    docType: (row.doc_type ? String(row.doc_type) : "file") as DocType,
    category: (row.category ? String(row.category) : "asset") as DocCategory,
    title: String(row.title),
    originalFilename: String(row.original_filename),
    mimeType: String(row.mime_type),
    status: normalizeDocumentStatus(String(row.status)),
    sizeBytes: Number(row.size_bytes),
    snippet: String(row.snippet ?? ""),
    createdAt: Number(row.created_at),
  }));
}
