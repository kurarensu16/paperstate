import {
  type FolderDto,
  createFolderSchema,
  updateFolderSchema,
} from "@paperstate/shared";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { ulid } from "ulid";
import { db } from "../../db/client.js";
import { documents, folders } from "../../db/schema.js";
import {
  type AppEnv,
  requireAuth,
  requireWorkspaceRole,
} from "../../middleware/auth.js";

export const folderRoutes = new Hono<AppEnv>();

folderRoutes.use("*", requireAuth);

folderRoutes.get("/", requireWorkspaceRole("viewer"), async (c) => {
  const wsId = c.get("workspaceId");
  const projectId = c.req.query("projectId");

  const folderWhere = projectId
    ? and(eq(folders.workspaceId, wsId), eq(folders.projectId, projectId))
    : eq(folders.workspaceId, wsId);

  const rows = await db
    .select()
    .from(folders)
    .where(folderWhere)
    .orderBy(asc(folders.name));

  const docCountWhere = projectId
    ? and(
        eq(documents.workspaceId, wsId),
        eq(documents.projectId, projectId),
        isNull(documents.deletedAt),
      )
    : and(eq(documents.workspaceId, wsId), isNull(documents.deletedAt));

  const counts = await db
    .select({
      folderId: documents.folderId,
      total: count(),
    })
    .from(documents)
    .where(docCountWhere)
    .groupBy(documents.folderId);

  const countMap = new Map<string, number>();
  for (const row of counts) {
    if (row.folderId) {
      countMap.set(row.folderId, Number(row.total));
    }
  }

  const list: FolderDto[] = rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    projectId: row.projectId ?? null,
    parentId: row.parentId,
    name: row.name,
    color: row.color,
    documentCount: countMap.get(row.id) ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));

  return c.json({ folders: list });
});

folderRoutes.post("/", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const user = c.get("user");
  const body = await c.req.json().catch(() => null);
  const parsed = createFolderSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid folder data.",
        },
      },
      400,
    );
  }

  const parentId = parsed.data.parentId ?? null;
  if (parentId) {
    const [parent] = await db
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.id, parentId), eq(folders.workspaceId, wsId)))
      .limit(1);
    if (!parent) {
      return c.json(
        {
          error: {
            code: "PARENT_NOT_FOUND",
            message: "Parent folder not found in this workspace.",
          },
        },
        404,
      );
    }
  }

  const id = ulid();
  const now = Date.now();
  const projectId = parsed.data.projectId ?? null;

  await db.insert(folders).values({
    id,
    workspaceId: wsId,
    projectId,
    parentId,
    name: parsed.data.name,
    color: parsed.data.color ?? null,
    createdBy: user.id,
    createdAt: now,
    updatedAt: now,
  });

  const folder: FolderDto = {
    id,
    workspaceId: wsId,
    projectId,
    parentId,
    name: parsed.data.name,
    color: parsed.data.color ?? null,
    documentCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  return c.json({ folder }, 201);
});

folderRoutes.patch("/:folderId", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const folderId = c.req.param("folderId");
  const body = await c.req.json().catch(() => null);
  const parsed = updateFolderSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid folder update.",
        },
      },
      400,
    );
  }

  const [existing] = await db
    .select()
    .from(folders)
    .where(and(eq(folders.id, folderId), eq(folders.workspaceId, wsId)))
    .limit(1);

  if (!existing) {
    return c.json(
      { error: { code: "FOLDER_NOT_FOUND", message: "Folder not found." } },
      404,
    );
  }

  if (parsed.data.parentId !== undefined && parsed.data.parentId !== null) {
    if (parsed.data.parentId === folderId) {
      return c.json(
        {
          error: {
            code: "INVALID_FOLDER_MOVE",
            message: "A folder cannot be moved into itself.",
          },
        },
        400,
      );
    }

    const allFolders = await db
      .select({ id: folders.id, parentId: folders.parentId })
      .from(folders)
      .where(eq(folders.workspaceId, wsId));

    const parentMap = new Map(allFolders.map((f) => [f.id, f.parentId]));
    if (!parentMap.has(parsed.data.parentId)) {
      return c.json(
        {
          error: {
            code: "PARENT_NOT_FOUND",
            message: "Target parent folder not found.",
          },
        },
        404,
      );
    }

    // Prevent cycles (moving a folder into one of its descendants)
    let cursor: string | null | undefined = parsed.data.parentId;
    while (cursor) {
      if (cursor === folderId) {
        return c.json(
          {
            error: {
              code: "INVALID_FOLDER_MOVE",
              message: "Cannot move a folder inside its own subfolder.",
            },
          },
          400,
        );
      }
      cursor = parentMap.get(cursor);
    }
  }

  const now = Date.now();
  const updates: Partial<typeof folders.$inferInsert> = { updatedAt: now };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.parentId !== undefined) updates.parentId = parsed.data.parentId;
  if (parsed.data.color !== undefined) updates.color = parsed.data.color;

  await db.update(folders).set(updates).where(eq(folders.id, folderId));

  const [updated] = await db
    .select()
    .from(folders)
    .where(eq(folders.id, folderId))
    .limit(1);

  return c.json({
    folder: {
      id: updated!.id,
      workspaceId: updated!.workspaceId,
      projectId: updated!.projectId ?? null,
      parentId: updated!.parentId,
      name: updated!.name,
      color: updated!.color,
      documentCount: 0,
      createdAt: updated!.createdAt,
      updatedAt: updated!.updatedAt,
    } satisfies FolderDto,
  });
});

folderRoutes.delete("/:folderId", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const folderId = c.req.param("folderId");

  const [existing] = await db
    .select({ id: folders.id })
    .from(folders)
    .where(and(eq(folders.id, folderId), eq(folders.workspaceId, wsId)))
    .limit(1);

  if (!existing) {
    return c.json(
      { error: { code: "FOLDER_NOT_FOUND", message: "Folder not found." } },
      404,
    );
  }

  await db.delete(folders).where(eq(folders.id, folderId));
  return c.json({ ok: true });
});
