import {
  type TagDto,
  createTagSchema,
  updateTagSchema,
} from "@paperstate/shared";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { ulid } from "ulid";
import { db } from "../../db/client.js";
import { documentTags, documents, tags } from "../../db/schema.js";
import {
  type AppEnv,
  requireAuth,
  requireWorkspaceRole,
} from "../../middleware/auth.js";

export const tagRoutes = new Hono<AppEnv>();

tagRoutes.use("*", requireAuth);

tagRoutes.get("/", requireWorkspaceRole("viewer"), async (c) => {
  const wsId = c.get("workspaceId");

  const rows = await db
    .select()
    .from(tags)
    .where(eq(tags.workspaceId, wsId))
    .orderBy(asc(tags.name));

  const counts = await db
    .select({
      tagId: documentTags.tagId,
      total: count(),
    })
    .from(documentTags)
    .innerJoin(documents, eq(documentTags.documentId, documents.id))
    .where(and(eq(documents.workspaceId, wsId), isNull(documents.deletedAt)))
    .groupBy(documentTags.tagId);

  const countMap = new Map(counts.map((r) => [r.tagId, Number(r.total)]));

  const list: TagDto[] = rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    color: row.color,
    documentCount: countMap.get(row.id) ?? 0,
    createdAt: row.createdAt,
  }));

  return c.json({ tags: list });
});

tagRoutes.post("/", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const body = await c.req.json().catch(() => null);
  const parsed = createTagSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid tag data.",
        },
      },
      400,
    );
  }

  const existing = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.workspaceId, wsId), eq(tags.name, parsed.data.name)))
    .limit(1);

  if (existing.length > 0) {
    return c.json(
      {
        error: {
          code: "TAG_EXISTS",
          message: `Tag "${parsed.data.name}" already exists in this workspace.`,
        },
      },
      409,
    );
  }

  const id = ulid();
  const now = Date.now();

  await db.insert(tags).values({
    id,
    workspaceId: wsId,
    name: parsed.data.name,
    color: parsed.data.color,
    createdAt: now,
  });

  const tag: TagDto = {
    id,
    workspaceId: wsId,
    name: parsed.data.name,
    color: parsed.data.color,
    documentCount: 0,
    createdAt: now,
  };

  return c.json({ tag }, 201);
});

tagRoutes.patch("/:tagId", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const tagId = c.req.param("tagId");
  const body = await c.req.json().catch(() => null);
  const parsed = updateTagSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid tag update.",
        },
      },
      400,
    );
  }

  const [existing] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, tagId), eq(tags.workspaceId, wsId)))
    .limit(1);

  if (!existing) {
    return c.json(
      { error: { code: "TAG_NOT_FOUND", message: "Tag not found." } },
      404,
    );
  }

  const updates: Partial<typeof tags.$inferInsert> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.color !== undefined) updates.color = parsed.data.color;

  if (Object.keys(updates).length > 0) {
    await db.update(tags).set(updates).where(eq(tags.id, tagId));
  }

  const [updated] = await db
    .select()
    .from(tags)
    .where(eq(tags.id, tagId))
    .limit(1);

  return c.json({
    tag: {
      id: updated!.id,
      workspaceId: updated!.workspaceId,
      name: updated!.name,
      color: updated!.color,
      documentCount: 0,
      createdAt: updated!.createdAt,
    } satisfies TagDto,
  });
});

tagRoutes.delete("/:tagId", requireWorkspaceRole("member"), async (c) => {
  const wsId = c.get("workspaceId");
  const tagId = c.req.param("tagId");

  const [existing] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.id, tagId), eq(tags.workspaceId, wsId)))
    .limit(1);

  if (!existing) {
    return c.json(
      { error: { code: "TAG_NOT_FOUND", message: "Tag not found." } },
      404,
    );
  }

  await db.delete(tags).where(eq(tags.id, tagId));
  return c.json({ ok: true });
});
