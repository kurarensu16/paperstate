import fs from "node:fs";
import path from "node:path";
import {
  DOC_TEMPLATES,
  type DocCategory,
  type ProjectStarterKit,
  type ProjectStatus,
  type ProjectSummary,
  type ProjectSyncResponse,
  createProjectSchema,
  syncProjectSchema,
  updateProjectSchema,
} from "@paperstate/shared";
import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { ulid } from "ulid";
import { db } from "../../db/client.js";
import { documents, folders, projects } from "../../db/schema.js";
import { sha256Hex, slugify } from "../../lib/crypto.js";
import {
  type AppEnv,
  requireAuth,
  requireWorkspaceRole,
} from "../../middleware/auth.js";
import { storage } from "../../storage/adapter.js";
import { indexDocumentInFts } from "../search/fts.js";

export const projectRoutes = new Hono<AppEnv>();

projectRoutes.use("*", requireAuth);

function parseTechStack(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

async function generateUniqueProjectSlug(
  workspaceId: string,
  name: string,
): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const existing = await db
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(eq(projects.workspaceId, workspaceId), eq(projects.slug, candidate)),
      )
      .limit(1);
    if (existing.length === 0) return candidate;
    candidate = `${base}-${ulid().slice(-4).toLowerCase()}`;
  }
  return `${base}-${ulid().toLowerCase()}`;
}

async function buildProjectSummary(
  row: typeof projects.$inferSelect,
): Promise<ProjectSummary> {
  const [stats] = await db
    .select({
      totalDocs: count(),
      markdownDocs: sql<number>`coalesce(sum(case when ${documents.docType} = 'markdown' then 1 else 0 end), 0)`,
      inReviewDocs: sql<number>`coalesce(sum(case when ${documents.status} = 'in_review' then 1 else 0 end), 0)`,
      totalBytes: sql<number>`coalesce(sum(${documents.sizeBytes}), 0)`,
    })
    .from(documents)
    .where(and(eq(documents.projectId, row.id), isNull(documents.deletedAt)));

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    slug: row.slug,
    description: row.description,
    icon: row.icon,
    color: row.color,
    repoUrl: row.repoUrl ?? null,
    liveUrl: row.liveUrl ?? null,
    localDocsPath: row.localDocsPath ?? null,
    lastSyncedAt: row.lastSyncedAt ?? null,
    techStack: parseTechStack(row.techStackJson),
    status: row.status as ProjectStatus,
    documentCount: Number(stats?.totalDocs ?? 0),
    markdownCount: Number(stats?.markdownDocs ?? 0),
    inReviewCount: Number(stats?.inReviewDocs ?? 0),
    storageBytes: Number(stats?.totalBytes ?? 0),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const STARTER_KIT_SPECS: Record<
  Exclude<ProjectStarterKit, "blank">,
  {
    folders: string[];
    docs: Array<{
      category: Exclude<DocCategory, "asset">;
      folderName?: string;
    }>;
  }
> = {
  fullstack: {
    folders: ["Specs", "Architecture", "ADRs"],
    docs: [
      { category: "overview" },
      { category: "srs", folderName: "Specs" },
      { category: "architecture", folderName: "Architecture" },
      { category: "database", folderName: "Architecture" },
      { category: "api", folderName: "Specs" },
      { category: "guide" },
    ],
  },
  api: {
    folders: ["Architecture", "ADRs"],
    docs: [
      { category: "overview" },
      { category: "architecture", folderName: "Architecture" },
      { category: "api" },
      { category: "adr", folderName: "ADRs" },
      { category: "guide" },
    ],
  },
  research: {
    folders: ["Notes", "References"],
    docs: [
      { category: "overview" },
      { category: "notes", folderName: "Notes" },
    ],
  },
};

async function applyStarterKit(params: {
  workspaceId: string;
  projectId: string;
  userId: string;
  kit: Exclude<ProjectStarterKit, "blank">;
}): Promise<void> {
  const spec = STARTER_KIT_SPECS[params.kit];
  const now = Date.now();
  const folderNameToId = new Map<string, string>();

  for (const folderName of spec.folders) {
    const fId = ulid();
    await db.insert(folders).values({
      id: fId,
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      parentId: null,
      name: folderName,
      color: null,
      createdBy: params.userId,
      createdAt: now,
      updatedAt: now,
    });
    folderNameToId.set(folderName, fId);
  }

  for (const item of spec.docs) {
    const tpl = DOC_TEMPLATES.find((t) => t.category === item.category);
    if (!tpl) continue;
    const docId = ulid();
    const content = tpl.content;
    const buffer = Buffer.from(content, "utf8");
    const sha256 = sha256Hex(buffer);
    const originalFilename = `${slugify(tpl.defaultTitle)}.md`;
    const storageKey = `originals/${params.workspaceId}/${sha256.slice(0, 2)}/${docId}_${sha256}`;

    await storage.put(storageKey, buffer);

    await db.insert(documents).values({
      id: docId,
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      folderId: item.folderName
        ? (folderNameToId.get(item.folderName) ?? null)
        : null,
      docType: "markdown",
      category: tpl.category,
      title: tpl.defaultTitle,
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
      status: "draft",
      documentDate: now,
      uploadedBy: params.userId,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    await indexDocumentInFts({
      id: docId,
      workspaceId: params.workspaceId,
      title: tpl.defaultTitle,
      originalFilename,
      extractedText: content,
    });
  }
}

projectRoutes.get("/", requireWorkspaceRole("viewer"), async (c) => {
  const wsId = c.get("workspaceId");
  const rows = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, wsId))
    .orderBy(asc(projects.createdAt));

  const list = await Promise.all(rows.map((row) => buildProjectSummary(row)));
  return c.json({ projects: list });
});

projectRoutes.post("/", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const user = c.get("user");
  const body = await c.req.json().catch(() => null);
  const parsed = createProjectSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ?? "Invalid project payload.",
        },
      },
      400,
    );
  }

  const id = ulid();
  const slug = await generateUniqueProjectSlug(wsId, parsed.data.name);
  const now = Date.now();
  const techStack = parsed.data.techStack ?? [];

  await db.insert(projects).values({
    id,
    workspaceId: wsId,
    name: parsed.data.name,
    slug,
    description: parsed.data.description ?? null,
    icon: parsed.data.icon ?? null,
    color: parsed.data.color ?? "#6366F1",
    repoUrl: parsed.data.repoUrl || null,
    liveUrl: parsed.data.liveUrl || null,
    localDocsPath: parsed.data.localDocsPath || null,
    lastSyncedAt: null,
    techStackJson: techStack.length > 0 ? JSON.stringify(techStack) : null,
    status: "active",
    createdBy: user.id,
    createdAt: now,
    updatedAt: now,
  });

  if (parsed.data.starterKit && parsed.data.starterKit !== "blank") {
    await applyStarterKit({
      workspaceId: wsId,
      projectId: id,
      userId: user.id,
      kit: parsed.data.starterKit,
    });
  }

  const [created] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, id))
    .limit(1);

  return c.json({ project: await buildProjectSummary(created!) }, 201);
});

projectRoutes.get("/:projectId", requireWorkspaceRole("viewer"), async (c) => {
  const wsId = c.get("workspaceId");
  const projectId = c.req.param("projectId");
  const [row] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, wsId)))
    .limit(1);

  if (!row) {
    return c.json(
      { error: { code: "PROJECT_NOT_FOUND", message: "Project not found." } },
      404,
    );
  }

  return c.json({ project: await buildProjectSummary(row) });
});

projectRoutes.patch("/:projectId", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const projectId = c.req.param("projectId");
  const body = await c.req.json().catch(() => null);
  const parsed = updateProjectSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid project update.",
        },
      },
      400,
    );
  }

  const [existing] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, wsId)))
    .limit(1);

  if (!existing) {
    return c.json(
      { error: { code: "PROJECT_NOT_FOUND", message: "Project not found." } },
      404,
    );
  }

  const updates: Record<string, unknown> = { updatedAt: Date.now() };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.description !== undefined)
    updates.description = parsed.data.description;
  if (parsed.data.icon !== undefined) updates.icon = parsed.data.icon;
  if (parsed.data.color !== undefined) updates.color = parsed.data.color;
  if (parsed.data.repoUrl !== undefined)
    updates.repoUrl = parsed.data.repoUrl || null;
  if (parsed.data.liveUrl !== undefined)
    updates.liveUrl = parsed.data.liveUrl || null;
  if (parsed.data.localDocsPath !== undefined)
    updates.localDocsPath = parsed.data.localDocsPath || null;
  if (parsed.data.techStack !== undefined) {
    updates.techStackJson =
      parsed.data.techStack.length > 0
        ? JSON.stringify(parsed.data.techStack)
        : null;
  }
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;

  await db.update(projects).set(updates).where(eq(projects.id, projectId));

  const [updated] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  return c.json({ project: await buildProjectSummary(updated!) });
});

function walkMarkdownFiles(
  rootDir: string,
  relPrefix = "",
): Array<{ relPath: string; fullPath: string; mtimeMs: number }> {
  const results: Array<{ relPath: string; fullPath: string; mtimeMs: number }> =
    [];
  const currentDir = relPrefix ? path.join(rootDir, relPrefix) : rootDir;
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });

  for (const entry of entries) {
    if (
      entry.name.startsWith(".") ||
      entry.name === "node_modules" ||
      entry.isSymbolicLink()
    ) {
      continue;
    }
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkMarkdownFiles(rootDir, relPath));
    } else if (
      entry.isFile() &&
      /\.(md|markdown)$/i.test(entry.name) &&
      entry.name !== "PROJECT_CONTEXT.md"
    ) {
      const stat = fs.statSync(fullPath);
      results.push({ relPath, fullPath, mtimeMs: stat.mtimeMs });
    }
  }
  return results;
}

projectRoutes.post(
  "/:projectId/sync",
  requireWorkspaceRole("member"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const user = c.get("user");
    const projectId = c.req.param("projectId");
    const body = await c.req.json().catch(() => ({}));
    const parsed = syncProjectSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: { code: "VALIDATION_ERROR", message: "Invalid sync request." } },
        400,
      );
    }

    const [proj] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.workspaceId, wsId)))
      .limit(1);

    if (!proj) {
      return c.json(
        { error: { code: "PROJECT_NOT_FOUND", message: "Project not found." } },
        404,
      );
    }

    if (!proj.localDocsPath || !path.isAbsolute(proj.localDocsPath)) {
      return c.json(
        {
          error: {
            code: "INVALID_LOCAL_PATH",
            message:
              "Configure an absolute local folder path in Project Settings first.",
          },
        },
        400,
      );
    }

    const rootDir = path.resolve(proj.localDocsPath);
    if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
      return c.json(
        {
          error: {
            code: "LOCAL_DIR_NOT_FOUND",
            message: `Local directory does not exist: ${rootDir}`,
          },
        },
        400,
      );
    }

    const direction = parsed.data.direction;
    const [folderRows, docRows] = await Promise.all([
      db
        .select()
        .from(folders)
        .where(
          and(eq(folders.workspaceId, wsId), eq(folders.projectId, projectId)),
        ),
      db
        .select()
        .from(documents)
        .where(
          and(
            eq(documents.workspaceId, wsId),
            eq(documents.projectId, projectId),
            eq(documents.docType, "markdown"),
            isNull(documents.deletedAt),
          ),
        ),
    ]);

    const folderById = new Map(folderRows.map((f) => [f.id, f]));
    const folderKeyToId = new Map<string, string>();

    const resolveFolderSegments = (folderId: string | null): string[] => {
      const segs: string[] = [];
      let cur = folderId;
      let guard = 0;
      while (cur && guard < 20) {
        const f = folderById.get(cur);
        if (!f) break;
        segs.unshift(f.name);
        cur = f.parentId;
        guard += 1;
      }
      return segs;
    };

    for (const f of folderRows) {
      const segs = resolveFolderSegments(f.id).map((s) => s.toLowerCase());
      folderKeyToId.set(segs.join("/"), f.id);
    }

    const docByRelKey = new Map<string, (typeof docRows)[number]>();
    for (const d of docRows) {
      const folderSegs = resolveFolderSegments(d.folderId).map((s) =>
        s.toLowerCase(),
      );
      const fname = d.originalFilename.toLowerCase();
      const key = [...folderSegs, fname].join("/");
      docByRelKey.set(key, d);
    }

    let pulled = 0;
    let pushed = 0;
    let createdFolders = 0;
    let unchanged = 0;

    const ensureFolderChain = async (
      segments: string[],
    ): Promise<string | null> => {
      if (segments.length === 0) return null;
      let parentId: string | null = null;
      const prefix: string[] = [];
      for (const seg of segments) {
        prefix.push(seg.toLowerCase());
        const key = prefix.join("/");
        let fId = folderKeyToId.get(key);
        if (!fId) {
          fId = ulid();
          const now = Date.now();
          const newRow = {
            id: fId,
            workspaceId: wsId,
            projectId,
            parentId,
            name: seg.slice(0, 100),
            color: null,
            createdBy: user.id,
            createdAt: now,
            updatedAt: now,
          };
          await db.insert(folders).values(newRow);
          folderById.set(fId, newRow);
          folderKeyToId.set(key, fId);
          createdFolders += 1;
        }
        parentId = fId;
      }
      return parentId;
    };

    const diskFiles = walkMarkdownFiles(rootDir);
    const diskByRelKey = new Map(
      diskFiles.map((f) => [f.relPath.toLowerCase(), f]),
    );

    if (direction === "pull" || direction === "both") {
      for (const file of diskFiles) {
        const relKey = file.relPath.toLowerCase();
        const rawContent = fs.readFileSync(file.fullPath, "utf8");
        const buffer = Buffer.from(rawContent, "utf8");
        const diskSha = sha256Hex(buffer);
        const existing = docByRelKey.get(relKey);

        if (existing) {
          if (existing.sha256 === diskSha) {
            unchanged += 1;
            continue;
          }
          if (direction === "both" && existing.updatedAt > file.mtimeMs) {
            continue;
          }
          const nextKey = `originals/${wsId}/${diskSha.slice(0, 2)}/${existing.id}_${diskSha}`;
          await storage.put(nextKey, buffer);
          const now = Date.now();
          await db
            .update(documents)
            .set({
              extractedText: rawContent,
              sizeBytes: buffer.length,
              sha256: diskSha,
              storageKey: nextKey,
              updatedAt: now,
            })
            .where(eq(documents.id, existing.id));

          await indexDocumentInFts({
            id: existing.id,
            workspaceId: wsId,
            title: existing.title,
            originalFilename: existing.originalFilename,
            extractedText: rawContent,
          });
          existing.sha256 = diskSha;
          existing.extractedText = rawContent;
          existing.updatedAt = now;
          pulled += 1;
        } else {
          const parts = file.relPath.split("/").filter(Boolean);
          const filename = parts.pop()!;
          const folderId = await ensureFolderChain(parts);
          const docId = ulid();
          const now = Date.now();
          const title = filename.replace(/\.(md|markdown)$/i, "") || filename;
          const storageKey = `originals/${wsId}/${diskSha.slice(0, 2)}/${docId}_${diskSha}`;
          await storage.put(storageKey, buffer);

          const inserted = {
            id: docId,
            workspaceId: wsId,
            projectId,
            folderId,
            docType: "markdown",
            category: "notes",
            title,
            originalFilename: filename,
            mimeType: "text/markdown",
            sizeBytes: buffer.length,
            sha256: diskSha,
            storageKey,
            thumbnailKey: null,
            pageCount: null,
            extractedText: rawContent,
            processingStatus: "ready",
            processingError: null,
            status: "draft",
            documentDate: now,
            uploadedBy: user.id,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          await db.insert(documents).values(inserted);
          await indexDocumentInFts({
            id: docId,
            workspaceId: wsId,
            title,
            originalFilename: filename,
            extractedText: rawContent,
          });
          docByRelKey.set(relKey, inserted);
          pulled += 1;
        }
      }
    }

    if (direction === "push" || direction === "both") {
      for (const [relKey, doc] of docByRelKey.entries()) {
        const folderSegs = resolveFolderSegments(doc.folderId);
        const targetDir =
          folderSegs.length > 0 ? path.join(rootDir, ...folderSegs) : rootDir;
        const safeFilename = doc.originalFilename.endsWith(".md")
          ? doc.originalFilename
          : `${slugify(doc.title)}.md`;
        const targetPath = path.join(targetDir, safeFilename);
        const content = doc.extractedText ?? "";
        const diskEntry = diskByRelKey.get(relKey);

        if (diskEntry) {
          const diskText = fs.readFileSync(diskEntry.fullPath, "utf8");
          if (diskText === content) {
            if (direction === "push") unchanged += 1;
            continue;
          }
          if (direction === "both" && diskEntry.mtimeMs >= doc.updatedAt) {
            continue;
          }
          fs.writeFileSync(diskEntry.fullPath, content, "utf8");
          pushed += 1;
        } else {
          fs.mkdirSync(targetDir, { recursive: true });
          fs.writeFileSync(targetPath, content, "utf8");
          pushed += 1;
        }
      }
    }

    const syncedAt = Date.now();
    await db
      .update(projects)
      .set({ lastSyncedAt: syncedAt, updatedAt: syncedAt })
      .where(eq(projects.id, projectId));

    const payload: ProjectSyncResponse = {
      pulled,
      pushed,
      createdFolders,
      unchanged,
      syncedAt,
    };
    return c.json(payload);
  },
);

projectRoutes.delete(
  "/:projectId",
  requireWorkspaceRole("admin"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const projectId = c.req.param("projectId");
    const permanent = c.req.query("permanent") === "true";

    const [existing] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.workspaceId, wsId)))
      .limit(1);

    if (!existing) {
      return c.json(
        { error: { code: "PROJECT_NOT_FOUND", message: "Project not found." } },
        404,
      );
    }

    if (permanent) {
      await db.delete(projects).where(eq(projects.id, projectId));
      return c.json({ ok: true, deleted: true });
    }

    await db
      .update(projects)
      .set({ status: "archived", updatedAt: Date.now() })
      .where(eq(projects.id, projectId));
    return c.json({ ok: true, archived: true });
  },
);
