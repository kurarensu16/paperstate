import {
  type CustomPropertyDto,
  type CustomPropertyType,
  createCustomPropertySchema,
  updateCustomPropertySchema,
} from "@paperstate/shared";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { ulid } from "ulid";
import { db } from "../../db/client.js";
import { customProperties } from "../../db/schema.js";
import { slugify } from "../../lib/crypto.js";
import {
  type AppEnv,
  requireAuth,
  requireWorkspaceRole,
} from "../../middleware/auth.js";

export const propertyRoutes = new Hono<AppEnv>();

propertyRoutes.use("*", requireAuth);

function toDto(row: typeof customProperties.$inferSelect): CustomPropertyDto {
  let options: string[] = [];
  if (row.optionsJson) {
    try {
      const parsed = JSON.parse(row.optionsJson);
      if (Array.isArray(parsed)) options = parsed.map(String);
    } catch {
      options = [];
    }
  }
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    key: row.key,
    type: row.type as CustomPropertyType,
    options,
    createdAt: row.createdAt,
  };
}

propertyRoutes.get("/", requireWorkspaceRole("viewer"), async (c) => {
  const wsId = c.get("workspaceId");
  const rows = await db
    .select()
    .from(customProperties)
    .where(eq(customProperties.workspaceId, wsId))
    .orderBy(asc(customProperties.createdAt));

  return c.json({ properties: rows.map(toDto) });
});

propertyRoutes.post("/", requireWorkspaceRole("admin"), async (c) => {
  const wsId = c.get("workspaceId");
  const body = await c.req.json().catch(() => null);
  const parsed = createCustomPropertySchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ?? "Invalid custom property data.",
        },
      },
      400,
    );
  }

  const key = slugify(parsed.data.name).replace(/-/g, "_");
  const existing = await db
    .select({ id: customProperties.id })
    .from(customProperties)
    .where(
      and(eq(customProperties.workspaceId, wsId), eq(customProperties.key, key)),
    )
    .limit(1);

  if (existing.length > 0) {
    return c.json(
      {
        error: {
          code: "PROPERTY_EXISTS",
          message: `A property with key "${key}" already exists in this workspace.`,
        },
      },
      409,
    );
  }

  const id = ulid();
  const now = Date.now();
  const options = parsed.data.options ?? [];

  await db.insert(customProperties).values({
    id,
    workspaceId: wsId,
    name: parsed.data.name,
    key,
    type: parsed.data.type,
    optionsJson: options.length > 0 ? JSON.stringify(options) : null,
    createdAt: now,
  });

  const [created] = await db
    .select()
    .from(customProperties)
    .where(eq(customProperties.id, id))
    .limit(1);

  return c.json({ property: toDto(created!) }, 201);
});

propertyRoutes.patch("/:propId", requireWorkspaceRole("admin"), async (c) => {
  const wsId = c.get("workspaceId");
  const propId = c.req.param("propId");
  const body = await c.req.json().catch(() => null);
  const parsed = updateCustomPropertySchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid property update.",
        },
      },
      400,
    );
  }

  const [existing] = await db
    .select()
    .from(customProperties)
    .where(
      and(eq(customProperties.id, propId), eq(customProperties.workspaceId, wsId)),
    )
    .limit(1);

  if (!existing) {
    return c.json(
      { error: { code: "PROPERTY_NOT_FOUND", message: "Property not found." } },
      404,
    );
  }

  const updates: Partial<typeof customProperties.$inferInsert> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.options !== undefined) {
    updates.optionsJson =
      parsed.data.options.length > 0
        ? JSON.stringify(parsed.data.options)
        : null;
  }

  if (Object.keys(updates).length > 0) {
    await db
      .update(customProperties)
      .set(updates)
      .where(eq(customProperties.id, propId));
  }

  const [updated] = await db
    .select()
    .from(customProperties)
    .where(eq(customProperties.id, propId))
    .limit(1);

  return c.json({ property: toDto(updated!) });
});

propertyRoutes.delete("/:propId", requireWorkspaceRole("admin"), async (c) => {
  const wsId = c.get("workspaceId");
  const propId = c.req.param("propId");

  const [existing] = await db
    .select({ id: customProperties.id })
    .from(customProperties)
    .where(
      and(eq(customProperties.id, propId), eq(customProperties.workspaceId, wsId)),
    )
    .limit(1);

  if (!existing) {
    return c.json(
      { error: { code: "PROPERTY_NOT_FOUND", message: "Property not found." } },
      404,
    );
  }

  await db.delete(customProperties).where(eq(customProperties.id, propId));
  return c.json({ ok: true });
});
