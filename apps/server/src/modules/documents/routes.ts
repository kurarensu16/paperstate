import path from "node:path";
import { Readable } from "node:stream";
import {
  type ChecklistItemDto,
  type CustomPropertyType,
  type DocCategory,
  type DocLinkRelation,
  type DocType,
  type DocumentDetail,
  type DocumentLinkDto,
  type DocumentPropertyValueDto,
  type DocumentSnapshotDetail,
  type DocumentSnapshotSummary,
  type DocumentSummary,
  type ProcessingStatus,
  type ProjectRadarResponse,
  type TagDto,
  type WikiBacklinkDto,
  type ZipImportResponse,
  createDocumentLinkSchema,
  createMarkdownDocumentSchema,
  createSnapshotSchema,
  normalizeDocumentStatus,
  toggleChecklistSchema,
  updateDocumentSchema,
} from "@paperstate/shared";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { Hono } from "hono";
import JSZip from "jszip";
import { ulid } from "ulid";
import { env } from "../../config/env.js";
import { db } from "../../db/client.js";
import {
  customProperties,
  documentLinks,
  documentPropertyValues,
  documentSnapshots,
  documentTags,
  documents,
  folders,
  projects,
  tags,
  users,
  workspaces,
} from "../../db/schema.js";
import { sha256Hex, slugify } from "../../lib/crypto.js";
import {
  type AppEnv,
  requireAuth,
  requireWorkspaceRole,
} from "../../middleware/auth.js";
import { storage } from "../../storage/adapter.js";
import { enqueueJob } from "../../worker/processor.js";
import { indexDocumentInFts, removeDocumentFromFts } from "../search/fts.js";

export const documentRoutes = new Hono<AppEnv>();

documentRoutes.use("*", requireAuth);

const EXT_TO_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
  ".xlsx":
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".ods": "application/vnd.oasis.opendocument.spreadsheet",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".ppt": "application/vnd.ms-powerpoint",
  ".zip": "application/zip",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".txt": "text/plain",
  ".log": "text/plain",
  ".csv": "text/csv",
  ".tsv": "text/tab-separated-values",
  ".json": "application/json",
  ".xml": "application/xml",
  ".yaml": "text/yaml",
  ".yml": "text/yaml",
  ".toml": "text/plain",
  ".ini": "text/plain",
  ".sql": "text/plain",
  ".graphql": "text/plain",
  ".prisma": "text/plain",
  ".proto": "text/plain",
  ".ts": "text/plain",
  ".tsx": "text/plain",
  ".js": "text/plain",
  ".jsx": "text/plain",
  ".py": "text/plain",
  ".go": "text/plain",
  ".rs": "text/plain",
  ".java": "text/plain",
  ".c": "text/plain",
  ".cpp": "text/plain",
  ".cs": "text/plain",
  ".css": "text/css",
  ".html": "text/html",
  ".htm": "text/html",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
};

function inferMimeType(filename: string, providedType: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (EXT_TO_MIME[ext]) {
    if (
      !providedType ||
      providedType === "application/octet-stream" ||
      ext === ".md" ||
      ext === ".markdown" ||
      ext === ".ts" ||
      ext === ".tsx"
    ) {
      return EXT_TO_MIME[ext];
    }
  }
  return providedType || "application/octet-stream";
}

async function loadTagsForDocuments(
  docIds: string[],
): Promise<Map<string, TagDto[]>> {
  const map = new Map<string, TagDto[]>();
  if (docIds.length === 0) return map;

  const rows = await db
    .select({
      documentId: documentTags.documentId,
      id: tags.id,
      workspaceId: tags.workspaceId,
      name: tags.name,
      color: tags.color,
      createdAt: tags.createdAt,
    })
    .from(documentTags)
    .innerJoin(tags, eq(documentTags.tagId, tags.id))
    .where(inArray(documentTags.documentId, docIds))
    .orderBy(asc(tags.name));

  for (const row of rows) {
    const list = map.get(row.documentId) ?? [];
    list.push({
      id: row.id,
      workspaceId: row.workspaceId,
      name: row.name,
      color: row.color,
      documentCount: 0,
      createdAt: row.createdAt,
    });
    map.set(row.documentId, list);
  }
  return map;
}

async function loadPropertiesForDocument(
  documentId: string,
): Promise<DocumentPropertyValueDto[]> {
  const rows = await db
    .select({
      propertyId: customProperties.id,
      key: customProperties.key,
      name: customProperties.name,
      type: customProperties.type,
      valueText: documentPropertyValues.valueText,
      valueNumber: documentPropertyValues.valueNumber,
      valueDate: documentPropertyValues.valueDate,
    })
    .from(documentPropertyValues)
    .innerJoin(
      customProperties,
      eq(documentPropertyValues.propertyId, customProperties.id),
    )
    .where(eq(documentPropertyValues.documentId, documentId))
    .orderBy(asc(customProperties.createdAt));

  return rows.map((row) => ({
    propertyId: row.propertyId,
    key: row.key,
    name: row.name,
    type: row.type as CustomPropertyType,
    valueText: row.valueText,
    valueNumber: row.valueNumber,
    valueDate: row.valueDate,
  }));
}

async function loadLinksAndBacklinks(params: {
  workspaceId: string;
  projectId: string | null;
  documentId: string;
  documentTitle: string;
}): Promise<{
  outgoingLinks: DocumentLinkDto[];
  incomingLinks: DocumentLinkDto[];
  wikiBacklinks: WikiBacklinkDto[];
}> {
  const linkRows = await db
    .select()
    .from(documentLinks)
    .where(
      and(
        eq(documentLinks.workspaceId, params.workspaceId),
        or(
          eq(documentLinks.sourceDocumentId, params.documentId),
          eq(documentLinks.targetDocumentId, params.documentId),
        ),
      ),
    )
    .orderBy(desc(documentLinks.createdAt));

  const relatedDocIds = new Set<string>();
  for (const link of linkRows) {
    relatedDocIds.add(link.sourceDocumentId);
    relatedDocIds.add(link.targetDocumentId);
  }

  const docMetaMap = new Map<
    string,
    { title: string; category: DocCategory; status: ReturnType<typeof normalizeDocumentStatus> }
  >();

  if (relatedDocIds.size > 0) {
    const relatedConditions = [
      eq(documents.workspaceId, params.workspaceId),
      inArray(documents.id, [...relatedDocIds]),
      isNull(documents.deletedAt),
    ];
    if (params.projectId) {
      relatedConditions.push(eq(documents.projectId, params.projectId));
    }
    const docs = await db
      .select({
        id: documents.id,
        title: documents.title,
        category: documents.category,
        status: documents.status,
        deletedAt: documents.deletedAt,
      })
      .from(documents)
      .where(and(...relatedConditions));

    for (const d of docs) {
      docMetaMap.set(d.id, {
        title: d.title,
        category: (d.category || "asset") as DocCategory,
        status: normalizeDocumentStatus(d.status),
      });
    }
  }

  const outgoingLinks: DocumentLinkDto[] = [];
  const incomingLinks: DocumentLinkDto[] = [];

  for (const row of linkRows) {
    const src = docMetaMap.get(row.sourceDocumentId);
    const tgt = docMetaMap.get(row.targetDocumentId);
    if (!src || !tgt) continue;

    const dto: DocumentLinkDto = {
      id: row.id,
      sourceDocumentId: row.sourceDocumentId,
      sourceTitle: src.title,
      sourceCategory: src.category,
      sourceStatus: src.status,
      targetDocumentId: row.targetDocumentId,
      targetTitle: tgt.title,
      targetCategory: tgt.category,
      targetStatus: tgt.status,
      relationType: row.relationType as DocLinkRelation,
      createdAt: row.createdAt,
    };

    if (row.sourceDocumentId === params.documentId) {
      outgoingLinks.push(dto);
    } else {
      incomingLinks.push(dto);
    }
  }

  // Automatic [[Document Title]] wiki backlinks scoped to the same project
  const backlinkConditions = [
    eq(documents.workspaceId, params.workspaceId),
    ne(documents.id, params.documentId),
    eq(documents.docType, "markdown"),
    isNull(documents.deletedAt),
  ];
  if (params.projectId) {
    backlinkConditions.push(eq(documents.projectId, params.projectId));
  }
  const candidateRows = await db
    .select({
      id: documents.id,
      title: documents.title,
      category: documents.category,
      status: documents.status,
      extractedText: documents.extractedText,
    })
    .from(documents)
    .where(and(...backlinkConditions));

  const needle = `[[${params.documentTitle.trim().toLowerCase()}]]`;
  const explicitIncomingIds = new Set(
    incomingLinks.map((l) => l.sourceDocumentId),
  );

  const wikiBacklinks: WikiBacklinkDto[] = [];
  for (const cand of candidateRows) {
    if (explicitIncomingIds.has(cand.id)) continue;
    if ((cand.extractedText ?? "").toLowerCase().includes(needle)) {
      wikiBacklinks.push({
        documentId: cand.id,
        title: cand.title,
        category: (cand.category || "notes") as DocCategory,
        status: normalizeDocumentStatus(cand.status),
      });
    }
  }

  return { outgoingLinks, incomingLinks, wikiBacklinks };
}

async function createSnapshotRecord(params: {
  workspaceId: string;
  documentId: string;
  label: string;
  title: string;
  status: string;
  content: string;
  userId: string;
}): Promise<DocumentSnapshotSummary> {
  const [maxRow] = await db
    .select({
      maxVer: sql<number>`coalesce(max(${documentSnapshots.versionNumber}), 0)`,
    })
    .from(documentSnapshots)
    .where(eq(documentSnapshots.documentId, params.documentId));

  const versionNumber = Number(maxRow?.maxVer ?? 0) + 1;
  const id = ulid();
  const now = Date.now();
  const sizeBytes = Buffer.byteLength(params.content, "utf8");

  await db.insert(documentSnapshots).values({
    id,
    workspaceId: params.workspaceId,
    documentId: params.documentId,
    versionNumber,
    label: params.label,
    title: params.title,
    status: normalizeDocumentStatus(params.status),
    content: params.content,
    sizeBytes,
    createdBy: params.userId,
    createdAt: now,
  });

  const [author] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);

  return {
    id,
    documentId: params.documentId,
    versionNumber,
    label: params.label,
    title: params.title,
    status: normalizeDocumentStatus(params.status),
    sizeBytes,
    createdBy: params.userId,
    createdByName: author?.name ?? "Unknown",
    createdAt: now,
  };
}

function propertiesToSearchText(props: DocumentPropertyValueDto[]): string {
  return props
    .map((p) => {
      const parts = [p.name];
      if (p.valueText) parts.push(p.valueText);
      if (p.valueNumber !== null) parts.push(String(p.valueNumber));
      if (p.valueDate !== null)
        parts.push(new Date(p.valueDate).toISOString().slice(0, 10));
      return parts.join(" ");
    })
    .join(" ");
}

function toSummary(
  row: typeof documents.$inferSelect,
  docTags: TagDto[] = [],
): DocumentSummary {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    projectId: row.projectId ?? null,
    folderId: row.folderId,
    docType: (row.docType || "file") as DocType,
    category: (row.category || "asset") as DocCategory,
    title: row.title,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    pageCount: row.pageCount,
    processingStatus: row.processingStatus as ProcessingStatus,
    processingError: row.processingError,
    status: normalizeDocumentStatus(row.status),
    documentDate: row.documentDate,
    uploadedBy: row.uploadedBy,
    deletedAt: row.deletedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tags: docTags,
  };
}

function toDetail(
  row: typeof documents.$inferSelect,
  docTags: TagDto[],
  properties: DocumentPropertyValueDto[],
  relations: {
    outgoingLinks: DocumentLinkDto[];
    incomingLinks: DocumentLinkDto[];
    wikiBacklinks: WikiBacklinkDto[];
  },
): DocumentDetail {
  return {
    ...toSummary(row, docTags),
    extractedText: row.extractedText,
    properties,
    outgoingLinks: relations.outgoingLinks,
    incomingLinks: relations.incomingLinks,
    wikiBacklinks: relations.wikiBacklinks,
  };
}

function sanitizeDownloadFilename(name: string): string {
  return name.replace(/[\r\n"\\]/g, "_");
}

documentRoutes.get("/", requireWorkspaceRole("viewer"), async (c) => {
  const wsId = c.get("workspaceId");
  const projectId = c.req.query("projectId");
  const status = c.req.query("status");
  const category = c.req.query("category");
  const docType = c.req.query("docType");
  const folderId = c.req.query("folderId");
  const tagId = c.req.query("tagId");
  const trashed = c.req.query("trashed") === "true";
  const sort = c.req.query("sort") ?? "updated";

  const conditions = [
    eq(documents.workspaceId, wsId),
    trashed ? isNotNull(documents.deletedAt) : isNull(documents.deletedAt),
  ];

  if (projectId) {
    conditions.push(eq(documents.projectId, projectId));
  }

  if (status && !trashed) {
    conditions.push(eq(documents.status, status));
  }
  if (category && !trashed) {
    conditions.push(eq(documents.category, category));
  }
  if (docType && !trashed) {
    conditions.push(eq(documents.docType, docType));
  }
  if (folderId === "unfiled") {
    conditions.push(isNull(documents.folderId));
  } else if (folderId) {
    conditions.push(eq(documents.folderId, folderId));
  }

  if (tagId && !trashed) {
    const taggedRows = await db
      .select({ documentId: documentTags.documentId })
      .from(documentTags)
      .where(eq(documentTags.tagId, tagId));
    const taggedIds = taggedRows.map((r) => r.documentId);
    if (taggedIds.length === 0) {
      return c.json({ documents: [] });
    }
    conditions.push(inArray(documents.id, taggedIds));
  }

  const orderBy =
    sort === "oldest"
      ? asc(documents.createdAt)
      : sort === "title"
        ? asc(documents.title)
        : sort === "size"
          ? desc(documents.sizeBytes)
          : sort === "newest"
            ? desc(documents.createdAt)
            : desc(documents.updatedAt);

  const rows = await db
    .select()
    .from(documents)
    .where(and(...conditions))
    .orderBy(orderBy)
    .limit(300);

  const tagMap = await loadTagsForDocuments(rows.map((r) => r.id));

  return c.json({
    documents: rows.map((row) => toSummary(row, tagMap.get(row.id) ?? [])),
  });
});

// Export all non-trashed docs + project metadata as one merged PROJECT_CONTEXT.md
documentRoutes.get(
  "/export/context",
  requireWorkspaceRole("viewer"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const projectId = c.req.query("projectId");
    const [ws] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, wsId))
      .limit(1);

    const [proj] = projectId
      ? await db
          .select()
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.workspaceId, wsId)))
          .limit(1)
      : [];

    const meta = proj ?? ws;

    const rows = await db
      .select()
      .from(documents)
      .where(
        projectId
          ? and(
              eq(documents.workspaceId, wsId),
              eq(documents.projectId, projectId),
              isNull(documents.deletedAt),
            )
          : and(eq(documents.workspaceId, wsId), isNull(documents.deletedAt)),
      )
      .orderBy(asc(documents.category), asc(documents.title));

    let techStack: string[] = [];
    if (meta?.techStackJson) {
      try {
        const parsed = JSON.parse(meta.techStackJson);
        if (Array.isArray(parsed)) techStack = parsed.map(String);
      } catch {
        techStack = [];
      }
    }

    const metaLines: string[] = [
      `# ${meta?.name ?? "Project"} — Documentation Context`,
      `Exported from Paperstate on ${new Date().toISOString().slice(0, 10)} (${rows.length} documents).`,
    ];
    if (meta?.description) metaLines.push(`- **Description:** ${meta.description}`);
    if (meta?.repoUrl) metaLines.push(`- **Repository:** ${meta.repoUrl}`);
    if (meta?.liveUrl) metaLines.push(`- **Live URL:** ${meta.liveUrl}`);
    if (techStack.length > 0)
      metaLines.push(`- **Tech Stack:** ${techStack.join(", ")}`);

    const sections = rows.map((doc) => {
      const body =
        doc.extractedText && doc.extractedText.trim().length > 0
          ? doc.extractedText.trim()
          : `_Binary reference file: ${doc.originalFilename} (${doc.mimeType})_`;
      return `<!-- Document: ${doc.title} | Category: ${doc.category} | Status: ${normalizeDocumentStatus(doc.status)} -->\n\n${body}`;
    });

    const merged = [
      ...metaLines,
      "",
      "---",
      "",
      sections.join("\n\n---\n\n"),
      "",
    ].join("\n");

    const fileSlug = meta ? slugify(meta.name) : "project";
    return new Response(merged, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileSlug}-context.md"`,
      },
    });
  },
);

async function readStreamToBuffer(
  stream: NodeJS.ReadableStream,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

// Export entire project folder structure + Markdown specs + binary assets as a clean .zip
documentRoutes.get(
  "/export/zip",
  requireWorkspaceRole("viewer"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const projectId = c.req.query("projectId");
    const [ws] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, wsId))
      .limit(1);

    const [proj] = projectId
      ? await db
          .select()
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.workspaceId, wsId)))
          .limit(1)
      : [];

    const meta = proj ?? ws;

    const [folderRows, docRows] = await Promise.all([
      db
        .select()
        .from(folders)
        .where(
          projectId
            ? and(eq(folders.workspaceId, wsId), eq(folders.projectId, projectId))
            : eq(folders.workspaceId, wsId),
        )
        .orderBy(asc(folders.name)),
      db
        .select()
        .from(documents)
        .where(
          projectId
            ? and(
                eq(documents.workspaceId, wsId),
                eq(documents.projectId, projectId),
                isNull(documents.deletedAt),
              )
            : and(eq(documents.workspaceId, wsId), isNull(documents.deletedAt)),
        )
        .orderBy(asc(documents.category), asc(documents.title)),
    ]);

    const folderMap = new Map(folderRows.map((f) => [f.id, f]));
    const resolveFolderPath = (folderId: string | null): string => {
      const segments: string[] = [];
      let cursor = folderId;
      let guard = 0;
      while (cursor && guard < 20) {
        const f = folderMap.get(cursor);
        if (!f) break;
        segments.unshift(slugify(f.name));
        cursor = f.parentId;
        guard += 1;
      }
      return segments.join("/");
    };

    const zip = new JSZip();
    const usedPaths = new Set<string>();
    const tocLines: string[] = [
      `# ${meta?.name ?? "Project"} Documentation`,
      "",
      meta?.description ? `${meta.description}\n` : "",
      "## Index",
      "",
    ];

    const contextSections: string[] = [];

    for (const doc of docRows) {
      const folderPrefix = resolveFolderPath(doc.folderId);
      const isMd = doc.docType === "markdown";
      const baseFilename = isMd
        ? `${slugify(doc.title)}.md`
        : sanitizeDownloadFilename(doc.originalFilename);
      const subDir = isMd
        ? folderPrefix
        : folderPrefix
          ? `${folderPrefix}/assets`
          : "assets";

      let targetPath = subDir ? `${subDir}/${baseFilename}` : baseFilename;
      let suffix = 2;
      while (usedPaths.has(targetPath)) {
        const ext = path.extname(baseFilename);
        const stem = baseFilename.slice(0, baseFilename.length - ext.length);
        targetPath = subDir
          ? `${subDir}/${stem}-${suffix}${ext}`
          : `${stem}-${suffix}${ext}`;
        suffix += 1;
      }
      usedPaths.add(targetPath);

      if (isMd) {
        const mdText = doc.extractedText ?? "";
        zip.file(targetPath, mdText);
        contextSections.push(
          `<!-- ${doc.title} (${doc.category} · ${normalizeDocumentStatus(doc.status)}) -->\n\n${mdText}`,
        );
      } else if (await storage.exists(doc.storageKey)) {
        const stream = await storage.getStream(doc.storageKey);
        const buf = await readStreamToBuffer(stream);
        zip.file(targetPath, buf);
      }

      tocLines.push(
        `- [${doc.title}](./${targetPath}) — \`${doc.category}\` · \`${normalizeDocumentStatus(doc.status)}\``,
      );
    }

    if (!usedPaths.has("README.md")) {
      zip.file("README.md", `${tocLines.join("\n")}\n`);
    }
    zip.file(
      "PROJECT_CONTEXT.md",
      `# ${meta?.name ?? "Project"} — Merged Context\n\n${contextSections.join("\n\n---\n\n")}\n`,
    );

    const zipBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    });

    const fileSlug = meta ? slugify(meta.name) : "project";
    return new Response(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Length": String(zipBuffer.length),
        "Content-Disposition": `attachment; filename="${fileSlug}-docs.zip"`,
      },
    });
  },
);

// Bulk import a .zip archive (recreating nested sections & importing .md + assets)
documentRoutes.post(
  "/import/zip",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const user = c.get("user");
    const formData = await c.req.formData().catch(() => null);
    const fileEntry = formData?.get("file");
    const rawProjectId = formData?.get("projectId");
    const projectId =
      typeof rawProjectId === "string" && rawProjectId.trim().length > 0
        ? rawProjectId.trim()
        : null;

    if (!(fileEntry instanceof File)) {
      return c.json(
        { error: { code: "FILE_REQUIRED", message: "A .zip file is required." } },
        400,
      );
    }

    const zipBuf = Buffer.from(await fileEntry.arrayBuffer());
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(zipBuf);
    } catch {
      return c.json(
        {
          error: {
            code: "INVALID_ZIP",
            message: "Uploaded file is not a valid ZIP archive.",
          },
        },
        400,
      );
    }

    const existingFolders = await db
      .select()
      .from(folders)
      .where(
        projectId
          ? and(eq(folders.workspaceId, wsId), eq(folders.projectId, projectId))
          : eq(folders.workspaceId, wsId),
      );

    const folderKeyToId = new Map<string, string>();
    const existingById = new Map(existingFolders.map((f) => [f.id, f]));
    for (const f of existingFolders) {
      const parts: string[] = [];
      let cur: typeof f | undefined = f;
      let guard = 0;
      while (cur && guard < 20) {
        parts.unshift(cur.name.toLowerCase());
        cur = cur.parentId ? existingById.get(cur.parentId) : undefined;
        guard += 1;
      }
      folderKeyToId.set(parts.join("/"), f.id);
    }

    const existingDocs = await db
      .select({ sha256: documents.sha256 })
      .from(documents)
      .where(
        projectId
          ? and(
              eq(documents.workspaceId, wsId),
              eq(documents.projectId, projectId),
              isNull(documents.deletedAt),
            )
          : and(eq(documents.workspaceId, wsId), isNull(documents.deletedAt)),
      );
    const existingHashes = new Set(existingDocs.map((d) => d.sha256));

    let createdFolders = 0;
    let createdDocs = 0;
    let skippedDuplicates = 0;

    const ensureFolderChain = async (segments: string[]): Promise<string | null> => {
      if (segments.length === 0) return null;
      let parentId: string | null = null;
      const prefix: string[] = [];

      for (const seg of segments) {
        prefix.push(seg.toLowerCase());
        const key = prefix.join("/");
        let folderId = folderKeyToId.get(key);
        if (!folderId) {
          folderId = ulid();
          const now = Date.now();
          await db.insert(folders).values({
            id: folderId,
            workspaceId: wsId,
            projectId,
            parentId,
            name: seg.slice(0, 100),
            color: null,
            createdBy: user.id,
            createdAt: now,
            updatedAt: now,
          });
          folderKeyToId.set(key, folderId);
          createdFolders += 1;
        }
        parentId = folderId;
      }
      return parentId;
    };

    const entries = Object.values(zip.files).filter((f) => !f.dir);
    for (const entry of entries) {
      const normalized = entry.name.replace(/\\/g, "/").replace(/^\/+/, "");
      if (
        !normalized ||
        normalized.startsWith("__MACOSX/") ||
        normalized.includes("/.git/") ||
        normalized.startsWith(".git/") ||
        normalized.includes("node_modules/") ||
        normalized.split("/").some((s) => s.startsWith("."))
      ) {
        continue;
      }

      const parts = normalized.split("/").filter(Boolean);
      const filename = parts.pop();
      if (!filename || filename === "PROJECT_CONTEXT.md") continue;

      const buffer = await entry.async("nodebuffer");
      const sha256 = sha256Hex(buffer);
      if (existingHashes.has(sha256)) {
        skippedDuplicates += 1;
        continue;
      }
      existingHashes.add(sha256);

      // Strip synthetic "assets" folder if present from Paperstate's own export
      const folderSegments =
        parts[parts.length - 1]?.toLowerCase() === "assets"
          ? parts.slice(0, -1)
          : parts;
      const folderId = await ensureFolderChain(folderSegments);

      const id = ulid();
      const now = Date.now();
      const mimeType = inferMimeType(filename, "application/octet-stream");
      const isMd = mimeType === "text/markdown";
      const title = filename.replace(/\.[^.]+$/, "") || filename;
      const storageKey = `originals/${wsId}/${sha256.slice(0, 2)}/${id}_${sha256}`;

      await storage.put(storageKey, buffer);
      const initialText = isMd ? buffer.toString("utf8") : null;

      await db.insert(documents).values({
        id,
        workspaceId: wsId,
        projectId,
        folderId,
        docType: isMd ? "markdown" : "file",
        category: isMd ? "notes" : "asset",
        title,
        originalFilename: filename,
        mimeType,
        sizeBytes: buffer.length,
        sha256,
        storageKey,
        thumbnailKey: null,
        pageCount: null,
        extractedText: initialText,
        processingStatus: isMd ? "ready" : "pending",
        processingError: null,
        status: "draft",
        documentDate: null,
        uploadedBy: user.id,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });

      await indexDocumentInFts({
        id,
        workspaceId: wsId,
        title,
        originalFilename: filename,
        extractedText: initialText ?? "",
      });

      if (!isMd) {
        await enqueueJob("process_document", { documentId: id });
      }

      createdDocs += 1;
    }

    const result: ZipImportResponse = {
      createdFolders,
      createdDocs,
      skippedDuplicates,
    };
    return c.json(result, 201);
  },
);

// Project Hub Action Radar: open Markdown `- [ ]` checklists + In Review / Outdated docs
documentRoutes.get("/radar", requireWorkspaceRole("viewer"), async (c) => {
  const wsId = c.get("workspaceId");
  const projectId = c.req.query("projectId");

  const [rows, projectRows] = await Promise.all([
    db
      .select()
      .from(documents)
      .where(
        projectId
          ? and(
              eq(documents.workspaceId, wsId),
              eq(documents.projectId, projectId),
              isNull(documents.deletedAt),
            )
          : and(eq(documents.workspaceId, wsId), isNull(documents.deletedAt)),
      )
      .orderBy(desc(documents.updatedAt)),
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.workspaceId, wsId)),
  ]);

  const projectNameMap = new Map(projectRows.map((p) => [p.id, p.name]));
  const tagMap = await loadTagsForDocuments(rows.map((r) => r.id));

  const openChecklists: ChecklistItemDto[] = [];
  const inReviewDocs: DocumentSummary[] = [];
  const outdatedDocs: DocumentSummary[] = [];

  for (const row of rows) {
    const normalizedStatus = normalizeDocumentStatus(row.status);
    if (normalizedStatus === "in_review") {
      inReviewDocs.push(toSummary(row, tagMap.get(row.id) ?? []));
    } else if (normalizedStatus === "outdated") {
      outdatedDocs.push(toSummary(row, tagMap.get(row.id) ?? []));
    }

    if (row.docType === "markdown" && row.extractedText) {
      const lines = row.extractedText.split(/\r?\n/);
      let inFence = false;
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i]!;
        if (line.trim().startsWith("```")) {
          inFence = !inFence;
          continue;
        }
        if (inFence) continue;
        const match = /^\s*[-*]\s+\[\s\]\s+(.+?)\s*$/.exec(line);
        if (match?.[1]) {
          openChecklists.push({
            documentId: row.id,
            documentTitle: row.title,
            projectId: row.projectId ?? null,
            projectName: row.projectId
              ? (projectNameMap.get(row.projectId) ?? null)
              : null,
            category: (row.category || "notes") as DocCategory,
            lineIndex: i,
            text: match[1],
            checked: false,
          });
        }
      }
    }
  }

  const payload: ProjectRadarResponse = {
    openChecklists: openChecklists.slice(0, 50),
    inReviewDocs,
    outdatedDocs,
  };
  return c.json(payload);
});

// Toggle a `- [ ]` <-> `- [x]` checklist line directly from the Project Hub
documentRoutes.post(
  "/:docId/checklists/toggle",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const docId = c.req.param("docId");
    const body = await c.req.json().catch(() => null);
    const parsed = toggleChecklistSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: { code: "VALIDATION_ERROR", message: "Invalid checklist toggle." } },
        400,
      );
    }

    const [doc] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, docId), eq(documents.workspaceId, wsId)))
      .limit(1);

    if (!doc || doc.docType !== "markdown") {
      return c.json(
        { error: { code: "DOCUMENT_NOT_FOUND", message: "Markdown document not found." } },
        404,
      );
    }

    const lines = (doc.extractedText ?? "").split(/\r?\n/);
    const targetLine = lines[parsed.data.lineIndex];
    if (targetLine === undefined) {
      return c.json(
        { error: { code: "LINE_OUT_OF_RANGE", message: "Checklist line not found." } },
        400,
      );
    }

    let checked = false;
    if (/^(\s*[-*]\s+)\[\s\](\s+.*)$/.test(targetLine)) {
      lines[parsed.data.lineIndex] = targetLine.replace(
        /^(\s*[-*]\s+)\[\s\](\s+.*)$/,
        "$1[x]$2",
      );
      checked = true;
    } else if (/^(\s*[-*]\s+)\[[xX]\](\s+.*)$/.test(targetLine)) {
      lines[parsed.data.lineIndex] = targetLine.replace(
        /^(\s*[-*]\s+)\[[xX]\](\s+.*)$/,
        "$1[ ]$2",
      );
      checked = false;
    } else {
      return c.json(
        { error: { code: "NOT_A_CHECKLIST_LINE", message: "Line is not a checklist item." } },
        400,
      );
    }

    const nextContent = lines.join("\n");
    const buffer = Buffer.from(nextContent, "utf8");
    const nextSha = sha256Hex(buffer);
    const nextKey = `originals/${wsId}/${nextSha.slice(0, 2)}/${docId}_${nextSha}`;
    await storage.put(nextKey, buffer);

    const oldKey = doc.storageKey;
    await db
      .update(documents)
      .set({
        extractedText: nextContent,
        sizeBytes: buffer.length,
        sha256: nextSha,
        storageKey: nextKey,
        updatedAt: Date.now(),
      })
      .where(eq(documents.id, docId));

    if (oldKey !== nextKey) {
      await enqueueJob("cleanup_blob", { storageKey: oldKey });
    }

    const properties = await loadPropertiesForDocument(docId);
    await indexDocumentInFts({
      id: doc.id,
      workspaceId: doc.workspaceId,
      title: doc.title,
      originalFilename: doc.originalFilename,
      extractedText: nextContent,
      propertiesText: propertiesToSearchText(properties),
    });

    return c.json({ ok: true, checked });
  },
);

// Create a native Markdown project document directly in Paperstate
documentRoutes.post(
  "/markdown",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => null);
    const parsed = createMarkdownDocumentSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              parsed.error.issues[0]?.message ?? "Invalid document payload.",
          },
        },
        400,
      );
    }

    const { title, content, category, projectId, folderId, status, tagIds } =
      parsed.data;
    const id = ulid();
    const now = Date.now();
    const buffer = Buffer.from(content, "utf8");
    const sha256 = sha256Hex(buffer);
    const originalFilename = `${slugify(title)}.md`;
    const storageKey = `originals/${wsId}/${sha256.slice(0, 2)}/${id}_${sha256}`;

    await storage.put(storageKey, buffer);

    await db.insert(documents).values({
      id,
      workspaceId: wsId,
      projectId: projectId ?? null,
      folderId: folderId ?? null,
      docType: "markdown",
      category,
      title,
      originalFilename,
      mimeType: "text/markdown",
      sizeBytes: buffer.length,
      sha256,
      storageKey,
      thumbnailKey: null,
      pageCount: null,
      extractedText: content,
      processingStatus: "ready",
      processingError: null,
      status,
      documentDate: now,
      uploadedBy: user.id,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    if (tagIds && tagIds.length > 0) {
      const validTags = await db
        .select({ id: tags.id })
        .from(tags)
        .where(
          and(
            eq(tags.workspaceId, wsId),
            inArray(tags.id, [...new Set(tagIds)]),
          ),
        );
      if (validTags.length > 0) {
        await db
          .insert(documentTags)
          .values(validTags.map((t) => ({ documentId: id, tagId: t.id })));
      }
    }

    await indexDocumentInFts({
      id,
      workspaceId: wsId,
      title,
      originalFilename,
      extractedText: content,
    });

    const [created] = await db
      .select()
      .from(documents)
      .where(eq(documents.id, id))
      .limit(1);

    const tagMap = await loadTagsForDocuments([id]);
    return c.json(
      {
        document: toDetail(created!, tagMap.get(id) ?? [], [], {
          outgoingLinks: [],
          incomingLinks: [],
          wikiBacklinks: [],
        }),
      },
      201,
    );
  },
);

// Upload a reference asset or external file (PDF, image, Markdown, etc.)
documentRoutes.post("/", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const user = c.get("user");
  const formData = await c.req.formData().catch(() => null);

  if (!formData) {
    return c.json(
      {
        error: {
          code: "INVALID_FORM_DATA",
          message: "Expected multipart/form-data with a file field.",
        },
      },
      400,
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return c.json(
      {
        error: {
          code: "FILE_REQUIRED",
          message: "A file is required.",
        },
      },
      400,
    );
  }

  const maxBytes = env.MAX_UPLOAD_SIZE_MB * 1024 * 1024;
  if (fileEntry.size > maxBytes) {
    return c.json(
      {
        error: {
          code: "FILE_TOO_LARGE",
          message: `File exceeds the maximum limit of ${env.MAX_UPLOAD_SIZE_MB} MB.`,
        },
      },
      413,
    );
  }

  const buffer = Buffer.from(await fileEntry.arrayBuffer());
  const sha256 = sha256Hex(buffer);
  const allowDuplicate = formData.get("allowDuplicate") === "true";
  const rawProjectId = formData.get("projectId");
  const projectId =
    typeof rawProjectId === "string" && rawProjectId.trim().length > 0
      ? rawProjectId.trim()
      : null;

  if (!allowDuplicate) {
    const existing = await db
      .select()
      .from(documents)
      .where(
        projectId
          ? and(
              eq(documents.workspaceId, wsId),
              eq(documents.projectId, projectId),
              eq(documents.sha256, sha256),
              isNull(documents.deletedAt),
            )
          : and(
              eq(documents.workspaceId, wsId),
              eq(documents.sha256, sha256),
              isNull(documents.deletedAt),
            ),
      )
      .limit(1);

    if (existing[0]) {
      return c.json(
        {
          error: {
            code: "DUPLICATE_DOCUMENT",
            message: `This exact file already exists in this project as "${existing[0].title}".`,
          },
          existingDocument: toSummary(existing[0]),
        },
        409,
      );
    }
  }

  const id = ulid();
  const now = Date.now();
  const originalFilename = fileEntry.name || "untitled";
  const rawTitle = formData.get("title");
  const title =
    typeof rawTitle === "string" && rawTitle.trim().length > 0
      ? rawTitle.trim()
      : originalFilename.replace(/\.[^.]+$/, "") || originalFilename;
  const rawFolderId = formData.get("folderId");
  const folderId =
    typeof rawFolderId === "string" && rawFolderId.trim().length > 0
      ? rawFolderId.trim()
      : null;

  const mimeType = inferMimeType(originalFilename, fileEntry.type);
  const isUploadedMarkdown = mimeType === "text/markdown";
  const storageKey = `originals/${wsId}/${sha256.slice(0, 2)}/${id}_${sha256}`;

  await storage.put(storageKey, buffer);

  const initialText = isUploadedMarkdown ? buffer.toString("utf8") : null;

  await db.insert(documents).values({
    id,
    workspaceId: wsId,
    projectId,
    folderId,
    docType: isUploadedMarkdown ? "markdown" : "file",
    category: isUploadedMarkdown ? "notes" : "asset",
    title,
    originalFilename,
    mimeType,
    sizeBytes: buffer.length,
    sha256,
    storageKey,
    thumbnailKey: null,
    pageCount: null,
    extractedText: initialText,
    processingStatus: isUploadedMarkdown ? "ready" : "pending",
    processingError: null,
    status: "draft",
    documentDate: null,
    uploadedBy: user.id,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  });

  await indexDocumentInFts({
    id,
    workspaceId: wsId,
    title,
    originalFilename,
    extractedText: initialText ?? "",
  });

  if (!isUploadedMarkdown) {
    await enqueueJob("process_document", { documentId: id });
  }

  const [created] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, id))
    .limit(1);

  return c.json({ document: toSummary(created!, []) }, 201);
});

documentRoutes.get("/:docId", requireWorkspaceRole("viewer"), async (c) => {
  const wsId = c.get("workspaceId");
  const docId = c.req.param("docId");

  const [doc] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, docId), eq(documents.workspaceId, wsId)))
    .limit(1);

  if (!doc) {
    return c.json(
      { error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." } },
      404,
    );
  }

  const [tagMap, properties, relations] = await Promise.all([
    loadTagsForDocuments([doc.id]),
    loadPropertiesForDocument(doc.id),
    loadLinksAndBacklinks({
      workspaceId: wsId,
      projectId: doc.projectId ?? null,
      documentId: doc.id,
      documentTitle: doc.title,
    }),
  ]);

  return c.json({
    document: toDetail(doc, tagMap.get(doc.id) ?? [], properties, relations),
  });
});

documentRoutes.patch("/:docId", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const docId = c.req.param("docId");
  const body = await c.req.json().catch(() => null);
  const parsed = updateDocumentSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid update data.",
        },
      },
      400,
    );
  }

  const [existing] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, docId), eq(documents.workspaceId, wsId)))
    .limit(1);

  if (!existing) {
    return c.json(
      { error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." } },
      404,
    );
  }

  const updates: Partial<typeof documents.$inferInsert> = {
    updatedAt: Date.now(),
  };
  if (parsed.data.title !== undefined) updates.title = parsed.data.title;
  if (parsed.data.category !== undefined)
    updates.category = parsed.data.category;
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.projectId !== undefined) {
    if (parsed.data.projectId !== null) {
      const [targetProj] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(
          and(
            eq(projects.id, parsed.data.projectId),
            eq(projects.workspaceId, wsId),
          ),
        )
        .limit(1);
      if (!targetProj) {
        return c.json(
          { error: { code: "PROJECT_NOT_FOUND", message: "Target project not found." } },
          404,
        );
      }
    }
    if (parsed.data.projectId !== existing.projectId) {
      updates.projectId = parsed.data.projectId;
      // Clear folder when moving across projects so folderId never dangles
      if (parsed.data.folderId === undefined) {
        updates.folderId = null;
      }
    }
  }
  if (parsed.data.folderId !== undefined)
    updates.folderId = parsed.data.folderId;
  if (parsed.data.documentDate !== undefined)
    updates.documentDate = parsed.data.documentDate;

  if (parsed.data.content !== undefined && existing.docType === "markdown") {
    const buffer = Buffer.from(parsed.data.content, "utf8");
    const nextSha = sha256Hex(buffer);
    const nextKey = `originals/${wsId}/${nextSha.slice(0, 2)}/${docId}_${nextSha}`;
    await storage.put(nextKey, buffer);

    const oldKey = existing.storageKey;
    updates.extractedText = parsed.data.content;
    updates.sizeBytes = buffer.length;
    updates.sha256 = nextSha;
    updates.storageKey = nextKey;
    updates.processingStatus = "ready";

    if (oldKey !== nextKey) {
      await enqueueJob("cleanup_blob", { storageKey: oldKey });
    }
  }

  await db.update(documents).set(updates).where(eq(documents.id, docId));

  if (parsed.data.tagIds !== undefined) {
    await db.delete(documentTags).where(eq(documentTags.documentId, docId));
    const uniqueTagIds = [...new Set(parsed.data.tagIds)];
    if (uniqueTagIds.length > 0) {
      const validTags = await db
        .select({ id: tags.id })
        .from(tags)
        .where(
          and(eq(tags.workspaceId, wsId), inArray(tags.id, uniqueTagIds)),
        );
      if (validTags.length > 0) {
        await db.insert(documentTags).values(
          validTags.map((t) => ({ documentId: docId, tagId: t.id })),
        );
      }
    }
  }

  if (parsed.data.properties !== undefined) {
    const propIds = parsed.data.properties.map((p) => p.propertyId);
    const validProps =
      propIds.length > 0
        ? await db
            .select({ id: customProperties.id })
            .from(customProperties)
            .where(
              and(
                eq(customProperties.workspaceId, wsId),
                inArray(customProperties.id, propIds),
              ),
            )
        : [];
    const validSet = new Set(validProps.map((p) => p.id));

    for (const item of parsed.data.properties) {
      if (!validSet.has(item.propertyId)) continue;
      const isEmpty =
        (item.valueText === null ||
          item.valueText === undefined ||
          item.valueText === "") &&
        (item.valueNumber === null || item.valueNumber === undefined) &&
        (item.valueDate === null || item.valueDate === undefined);

      await db
        .delete(documentPropertyValues)
        .where(
          and(
            eq(documentPropertyValues.documentId, docId),
            eq(documentPropertyValues.propertyId, item.propertyId),
          ),
        );

      if (!isEmpty) {
        await db.insert(documentPropertyValues).values({
          documentId: docId,
          propertyId: item.propertyId,
          valueText: item.valueText ?? null,
          valueNumber: item.valueNumber ?? null,
          valueDate: item.valueDate ?? null,
        });
      }
    }
  }

  const [updated] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, docId))
    .limit(1);

  const [tagMap, properties, relations] = await Promise.all([
    loadTagsForDocuments([docId]),
    loadPropertiesForDocument(docId),
    loadLinksAndBacklinks({
      workspaceId: wsId,
      projectId: updated!.projectId ?? null,
      documentId: docId,
      documentTitle: updated!.title,
    }),
  ]);

  if (updated && updated.deletedAt === null) {
    await indexDocumentInFts({
      id: updated.id,
      workspaceId: updated.workspaceId,
      title: updated.title,
      originalFilename: updated.originalFilename,
      extractedText: updated.extractedText,
      propertiesText: propertiesToSearchText(properties),
    });
  }

  return c.json({
    document: toDetail(updated!, tagMap.get(docId) ?? [], properties, relations),
  });
});

// Version Snapshots
documentRoutes.get(
  "/:docId/snapshots",
  requireWorkspaceRole("viewer"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const docId = c.req.param("docId");

    const rows = await db
      .select({
        id: documentSnapshots.id,
        documentId: documentSnapshots.documentId,
        versionNumber: documentSnapshots.versionNumber,
        label: documentSnapshots.label,
        title: documentSnapshots.title,
        status: documentSnapshots.status,
        sizeBytes: documentSnapshots.sizeBytes,
        createdBy: documentSnapshots.createdBy,
        createdByName: users.name,
        createdAt: documentSnapshots.createdAt,
      })
      .from(documentSnapshots)
      .innerJoin(users, eq(documentSnapshots.createdBy, users.id))
      .where(
        and(
          eq(documentSnapshots.workspaceId, wsId),
          eq(documentSnapshots.documentId, docId),
        ),
      )
      .orderBy(desc(documentSnapshots.versionNumber));

    const snapshots: DocumentSnapshotSummary[] = rows.map((r) => ({
      ...r,
      status: normalizeDocumentStatus(r.status),
    }));

    return c.json({ snapshots });
  },
);

documentRoutes.post(
  "/:docId/snapshots",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const user = c.get("user");
    const docId = c.req.param("docId");
    const body = await c.req.json().catch(() => null);
    const parsed = createSnapshotSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              parsed.error.issues[0]?.message ?? "Snapshot label is required.",
          },
        },
        400,
      );
    }

    const [doc] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, docId), eq(documents.workspaceId, wsId)))
      .limit(1);

    if (!doc) {
      return c.json(
        {
          error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." },
        },
        404,
      );
    }

    const snapshot = await createSnapshotRecord({
      workspaceId: wsId,
      documentId: docId,
      label: parsed.data.label,
      title: doc.title,
      status: doc.status,
      content: doc.extractedText ?? "",
      userId: user.id,
    });

    return c.json({ snapshot }, 201);
  },
);

documentRoutes.get(
  "/:docId/snapshots/:snapId",
  requireWorkspaceRole("viewer"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const docId = c.req.param("docId");
    const snapId = c.req.param("snapId");

    const rows = await db
      .select({
        id: documentSnapshots.id,
        documentId: documentSnapshots.documentId,
        versionNumber: documentSnapshots.versionNumber,
        label: documentSnapshots.label,
        title: documentSnapshots.title,
        status: documentSnapshots.status,
        content: documentSnapshots.content,
        sizeBytes: documentSnapshots.sizeBytes,
        createdBy: documentSnapshots.createdBy,
        createdByName: users.name,
        createdAt: documentSnapshots.createdAt,
      })
      .from(documentSnapshots)
      .innerJoin(users, eq(documentSnapshots.createdBy, users.id))
      .where(
        and(
          eq(documentSnapshots.id, snapId),
          eq(documentSnapshots.workspaceId, wsId),
          eq(documentSnapshots.documentId, docId),
        ),
      )
      .limit(1);

    const snap = rows[0];
    if (!snap) {
      return c.json(
        {
          error: { code: "SNAPSHOT_NOT_FOUND", message: "Snapshot not found." },
        },
        404,
      );
    }

    const detail: DocumentSnapshotDetail = {
      ...snap,
      status: normalizeDocumentStatus(snap.status),
    };
    return c.json({ snapshot: detail });
  },
);

documentRoutes.post(
  "/:docId/snapshots/:snapId/restore",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const user = c.get("user");
    const docId = c.req.param("docId");
    const snapId = c.req.param("snapId");

    const [doc] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, docId), eq(documents.workspaceId, wsId)))
      .limit(1);

    if (!doc) {
      return c.json(
        {
          error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." },
        },
        404,
      );
    }

    const [snap] = await db
      .select()
      .from(documentSnapshots)
      .where(
        and(
          eq(documentSnapshots.id, snapId),
          eq(documentSnapshots.workspaceId, wsId),
          eq(documentSnapshots.documentId, docId),
        ),
      )
      .limit(1);

    if (!snap) {
      return c.json(
        {
          error: { code: "SNAPSHOT_NOT_FOUND", message: "Snapshot not found." },
        },
        404,
      );
    }

    // Save automatic backup checkpoint before overwriting
    if ((doc.extractedText ?? "") !== snap.content) {
      await createSnapshotRecord({
        workspaceId: wsId,
        documentId: docId,
        label: `Auto-backup before restoring v${snap.versionNumber}`,
        title: doc.title,
        status: doc.status,
        content: doc.extractedText ?? "",
        userId: user.id,
      });
    }

    const buffer = Buffer.from(snap.content, "utf8");
    const nextSha = sha256Hex(buffer);
    const nextKey = `originals/${wsId}/${nextSha.slice(0, 2)}/${docId}_${nextSha}`;
    await storage.put(nextKey, buffer);

    const oldKey = doc.storageKey;
    await db
      .update(documents)
      .set({
        title: snap.title,
        extractedText: snap.content,
        sizeBytes: buffer.length,
        sha256: nextSha,
        storageKey: nextKey,
        updatedAt: Date.now(),
      })
      .where(eq(documents.id, docId));

    if (oldKey !== nextKey) {
      await enqueueJob("cleanup_blob", { storageKey: oldKey });
    }

    const [updated] = await db
      .select()
      .from(documents)
      .where(eq(documents.id, docId))
      .limit(1);

    const [tagMap, properties, relations] = await Promise.all([
      loadTagsForDocuments([docId]),
      loadPropertiesForDocument(docId),
      loadLinksAndBacklinks({
        workspaceId: wsId,
        projectId: updated!.projectId ?? null,
        documentId: docId,
        documentTitle: updated!.title,
      }),
    ]);

    await indexDocumentInFts({
      id: updated!.id,
      workspaceId: updated!.workspaceId,
      title: updated!.title,
      originalFilename: updated!.originalFilename,
      extractedText: updated!.extractedText,
      propertiesText: propertiesToSearchText(properties),
    });

    return c.json({
      document: toDetail(
        updated!,
        tagMap.get(docId) ?? [],
        properties,
        relations,
      ),
    });
  },
);

// Cross-Document Links
documentRoutes.post(
  "/:docId/links",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const user = c.get("user");
    const docId = c.req.param("docId");
    const body = await c.req.json().catch(() => null);
    const parsed = createDocumentLinkSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid link data.",
          },
        },
        400,
      );
    }

    const { targetDocumentId, relationType } = parsed.data;
    if (targetDocumentId === docId) {
      return c.json(
        {
          error: {
            code: "SELF_LINK",
            message: "Cannot link a document to itself.",
          },
        },
        400,
      );
    }

    const foundDocs = await db
      .select({ id: documents.id, projectId: documents.projectId })
      .from(documents)
      .where(
        and(
          eq(documents.workspaceId, wsId),
          inArray(documents.id, [docId, targetDocumentId]),
          isNull(documents.deletedAt),
        ),
      );

    if (foundDocs.length < 2) {
      return c.json(
        {
          error: {
            code: "DOCUMENT_NOT_FOUND",
            message: "Both source and target documents must exist in this project.",
          },
        },
        404,
      );
    }

    if (
      foundDocs[0]!.projectId &&
      foundDocs[1]!.projectId &&
      foundDocs[0]!.projectId !== foundDocs[1]!.projectId
    ) {
      return c.json(
        {
          error: {
            code: "CROSS_PROJECT_LINK",
            message: "Linked documents must belong to the same project.",
          },
        },
        400,
      );
    }

    await db
      .delete(documentLinks)
      .where(
        and(
          eq(documentLinks.sourceDocumentId, docId),
          eq(documentLinks.targetDocumentId, targetDocumentId),
        ),
      );

    const id = ulid();
    await db.insert(documentLinks).values({
      id,
      workspaceId: wsId,
      sourceDocumentId: docId,
      targetDocumentId,
      relationType,
      createdBy: user.id,
      createdAt: Date.now(),
    });

    return c.json({ ok: true, id }, 201);
  },
);

documentRoutes.delete(
  "/:docId/links/:linkId",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const linkId = c.req.param("linkId");

    await db
      .delete(documentLinks)
      .where(
        and(eq(documentLinks.id, linkId), eq(documentLinks.workspaceId, wsId)),
      );

    return c.json({ ok: true });
  },
);

documentRoutes.delete("/:docId", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const docId = c.req.param("docId");
  const permanent = c.req.query("permanent") === "true";

  const [existing] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, docId), eq(documents.workspaceId, wsId)))
    .limit(1);

  if (!existing) {
    return c.json(
      { error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." } },
      404,
    );
  }

  await removeDocumentFromFts(docId);

  if (permanent) {
    await db.delete(documents).where(eq(documents.id, docId));
    await enqueueJob("cleanup_blob", { storageKey: existing.storageKey });
    return c.json({ ok: true, deleted: true });
  }

  await db
    .update(documents)
    .set({ deletedAt: Date.now(), updatedAt: Date.now() })
    .where(eq(documents.id, docId));

  return c.json({ ok: true, trashed: true });
});

documentRoutes.post(
  "/:docId/restore",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const docId = c.req.param("docId");

    const [existing] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, docId), eq(documents.workspaceId, wsId)))
      .limit(1);

    if (!existing) {
      return c.json(
        {
          error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." },
        },
        404,
      );
    }

    await db
      .update(documents)
      .set({ deletedAt: null, updatedAt: Date.now() })
      .where(eq(documents.id, docId));

    const properties = await loadPropertiesForDocument(docId);
    await indexDocumentInFts({
      id: existing.id,
      workspaceId: existing.workspaceId,
      title: existing.title,
      originalFilename: existing.originalFilename,
      extractedText: existing.extractedText,
      propertiesText: propertiesToSearchText(properties),
    });

    return c.json({ ok: true, restored: true });
  },
);

documentRoutes.post(
  "/:docId/reprocess",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const docId = c.req.param("docId");

    const [existing] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, docId), eq(documents.workspaceId, wsId)))
      .limit(1);

    if (!existing) {
      return c.json(
        {
          error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." },
        },
        404,
      );
    }

    await db
      .update(documents)
      .set({
        processingStatus: "pending",
        processingError: null,
        updatedAt: Date.now(),
      })
      .where(eq(documents.id, docId));

    await enqueueJob("process_document", { documentId: docId });

    return c.json({ ok: true, queued: true });
  },
);

documentRoutes.get(
  "/:docId/content",
  requireWorkspaceRole("viewer"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const docId = c.req.param("docId");
    const download = c.req.query("download") === "true";

    const [doc] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, docId), eq(documents.workspaceId, wsId)))
      .limit(1);

    if (!doc) {
      return c.json(
        {
          error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." },
        },
        404,
      );
    }

    const exists = await storage.exists(doc.storageKey);
    if (!exists) {
      return c.json(
        { error: { code: "BLOB_MISSING", message: "Stored file not found." } },
        404,
      );
    }

    const safeName = sanitizeDownloadFilename(doc.originalFilename);
    const isHtml = doc.mimeType === "text/html";
    const isSvg = doc.mimeType === "image/svg+xml";
    const disposition =
      download || isHtml
        ? `attachment; filename="${safeName}"`
        : `inline; filename="${safeName}"`;

    const baseHeaders: Record<string, string> = {
      "Content-Type": doc.mimeType,
      "Content-Disposition": disposition,
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    };

    if (isHtml || isSvg) {
      // Allows SVG rendering inside <img> while blocking all scripts/navigation if opened directly
      baseHeaders["Content-Security-Policy"] =
        "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";
    }

    const rangeHeader = c.req.header("range");
    if (rangeHeader && !download && doc.sizeBytes > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2]
          ? Math.min(Number.parseInt(match[2], 10), doc.sizeBytes - 1)
          : doc.sizeBytes - 1;

        if (
          !Number.isNaN(start) &&
          !Number.isNaN(end) &&
          start >= 0 &&
          start <= end &&
          start < doc.sizeBytes
        ) {
          const chunkSize = end - start + 1;
          const rangeStream = await storage.getStreamRange(
            doc.storageKey,
            start,
            end,
          );
          const webRangeStream = Readable.toWeb(rangeStream) as ReadableStream;
          return new Response(webRangeStream, {
            status: 206,
            headers: {
              ...baseHeaders,
              "Content-Range": `bytes ${start}-${end}/${doc.sizeBytes}`,
              "Content-Length": String(chunkSize),
            },
          });
        }
      }
    }

    const nodeStream = await storage.getStream(doc.storageKey);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new Response(webStream, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(doc.sizeBytes),
      },
    });
  },
);
