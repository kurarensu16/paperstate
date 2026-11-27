import {
  type WorkspaceMemberDto,
  type WorkspaceRole,
  addWorkspaceMemberSchema,
  createWorkspaceSchema,
  updateWorkspaceMemberSchema,
  updateWorkspaceSchema,
} from "@paperstate/shared";
import { and, count, eq } from "drizzle-orm";
import { Hono } from "hono";
import { ulid } from "ulid";
import { db } from "../../db/client.js";
import { users, workspaceMembers, workspaces } from "../../db/schema.js";
import { hashPassword } from "../../lib/crypto.js";
import {
  type AppEnv,
  requireAuth,
  requireWorkspaceRole,
} from "../../middleware/auth.js";
import {
  createWorkspaceForUser,
  listUserWorkspaces,
} from "./service.js";

export const workspaceRoutes = new Hono<AppEnv>();

workspaceRoutes.use("*", requireAuth);

workspaceRoutes.get("/", async (c) => {
  const user = c.get("user");
  const list = await listUserWorkspaces(user.id);
  return c.json({ workspaces: list });
});

workspaceRoutes.post("/", async (c) => {
  const user = c.get("user");
  const body = await c.req.json().catch(() => null);
  const parsed = createWorkspaceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid workspace payload.",
        },
      },
      400,
    );
  }

  const created = await createWorkspaceForUser({
    userId: user.id,
    ...parsed.data,
  });

  return c.json({ workspace: created }, 201);
});

workspaceRoutes.get("/:wsId", requireWorkspaceRole("viewer"), async (c) => {
  const user = c.get("user");
  const wsId = c.get("workspaceId");
  const all = await listUserWorkspaces(user.id);
  const workspace = all.find((w) => w.id === wsId);
  if (!workspace) {
    return c.json(
      { error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace not found." } },
      404,
    );
  }
  return c.json({ workspace });
});

workspaceRoutes.patch("/:wsId", requireWorkspaceRole("admin"), async (c) => {
  const user = c.get("user");
  const wsId = c.get("workspaceId");
  const body = await c.req.json().catch(() => null);
  const parsed = updateWorkspaceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid update payload.",
        },
      },
      400,
    );
  }

  const updates: Record<string, unknown> = {
    updatedAt: Date.now(),
  };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.description !== undefined)
    updates.description = parsed.data.description;
  if (parsed.data.icon !== undefined) updates.icon = parsed.data.icon;
  if (parsed.data.color !== undefined) updates.color = parsed.data.color;
  if (parsed.data.repoUrl !== undefined)
    updates.repoUrl = parsed.data.repoUrl || null;
  if (parsed.data.liveUrl !== undefined)
    updates.liveUrl = parsed.data.liveUrl || null;
  if (parsed.data.techStack !== undefined) {
    updates.techStackJson =
      parsed.data.techStack.length > 0
        ? JSON.stringify(parsed.data.techStack)
        : null;
  }
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;

  await db.update(workspaces).set(updates).where(eq(workspaces.id, wsId));

  const all = await listUserWorkspaces(user.id);
  const workspace = all.find((w) => w.id === wsId);
  return c.json({ workspace });
});

workspaceRoutes.delete("/:wsId", requireWorkspaceRole("owner"), async (c) => {
  const wsId = c.get("workspaceId");
  const permanent = c.req.query("permanent") === "true";

  if (permanent) {
    await db.delete(workspaces).where(eq(workspaces.id, wsId));
    return c.json({ ok: true, deleted: true });
  }

  await db
    .update(workspaces)
    .set({ status: "archived", updatedAt: Date.now() })
    .where(eq(workspaces.id, wsId));

  return c.json({ ok: true, archived: true });
});

workspaceRoutes.get(
  "/:wsId/members",
  requireWorkspaceRole("viewer"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const rows = await db
      .select({
        userId: users.id,
        email: users.email,
        name: users.name,
        role: workspaceMembers.role,
        joinedAt: workspaceMembers.joinedAt,
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(workspaceMembers.userId, users.id))
      .where(eq(workspaceMembers.workspaceId, wsId));

    const members: WorkspaceMemberDto[] = rows
      .map((r) => ({
        userId: r.userId,
        email: r.email,
        name: r.name,
        role: r.role as WorkspaceRole,
        joinedAt: r.joinedAt,
      }))
      .sort((a, b) => a.joinedAt - b.joinedAt);

    return c.json({ members });
  },
);

workspaceRoutes.post(
  "/:wsId/members",
  requireWorkspaceRole("admin"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const body = await c.req.json().catch(() => null);
    const parsed = addWorkspaceMemberSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid member data.",
          },
        },
        400,
      );
    }

    const { email, role, name, password } = parsed.data;
    const now = Date.now();

    const existingUsers = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    let targetUser = existingUsers[0];

    if (!targetUser) {
      if (!name || !password) {
        return c.json(
          {
            error: {
              code: "USER_NOT_FOUND",
              message:
                "No user exists with that email. Provide a name and temporary password to create their local account.",
            },
          },
          404,
        );
      }

      const newUserId = ulid();
      const passwordHash = await hashPassword(password);
      await db.insert(users).values({
        id: newUserId,
        email,
        name,
        passwordHash,
        isInstanceAdmin: 0,
        createdAt: now,
        updatedAt: now,
      });

      targetUser = {
        id: newUserId,
        email,
        name,
        passwordHash,
        isInstanceAdmin: 0,
        createdAt: now,
        updatedAt: now,
      };
    }

    const existingMembership = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, wsId),
          eq(workspaceMembers.userId, targetUser.id),
        ),
      )
      .limit(1);

    if (existingMembership.length > 0) {
      return c.json(
        {
          error: {
            code: "ALREADY_MEMBER",
            message: "This user is already a member of the workspace.",
          },
        },
        409,
      );
    }

    await db.insert(workspaceMembers).values({
      workspaceId: wsId,
      userId: targetUser.id,
      role,
      joinedAt: now,
    });

    const member: WorkspaceMemberDto = {
      userId: targetUser.id,
      email: targetUser.email,
      name: targetUser.name,
      role,
      joinedAt: now,
    };

    return c.json({ member }, 201);
  },
);

workspaceRoutes.patch(
  "/:wsId/members/:userId",
  requireWorkspaceRole("admin"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const actorRole = c.get("workspaceRole");
    const targetUserId = c.req.param("userId");

    const body = await c.req.json().catch(() => null);
    const parsed = updateWorkspaceMemberSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: { code: "VALIDATION_ERROR", message: "Invalid role." } },
        400,
      );
    }

    const newRole = parsed.data.role;
    if (newRole === "owner" && actorRole !== "owner") {
      return c.json(
        {
          error: {
            code: "WORKSPACE_FORBIDDEN",
            message: "Only an owner can grant the owner role.",
          },
        },
        403,
      );
    }

    const [current] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, wsId),
          eq(workspaceMembers.userId, targetUserId),
        ),
      )
      .limit(1);

    if (!current) {
      return c.json(
        { error: { code: "MEMBER_NOT_FOUND", message: "Member not found." } },
        404,
      );
    }

    if (current.role === "owner" && newRole !== "owner") {
      if (actorRole !== "owner") {
        return c.json(
          {
            error: {
              code: "WORKSPACE_FORBIDDEN",
              message: "Only an owner can modify another owner.",
            },
          },
          403,
        );
      }

      const [ownerCount] = await db
        .select({ value: count() })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, wsId),
            eq(workspaceMembers.role, "owner"),
          ),
        );

      if ((ownerCount?.value ?? 0) <= 1) {
        return c.json(
          {
            error: {
              code: "LAST_OWNER",
              message: "A workspace must have at least one owner.",
            },
          },
          400,
        );
      }
    }

    await db
      .update(workspaceMembers)
      .set({ role: newRole })
      .where(
        and(
          eq(workspaceMembers.workspaceId, wsId),
          eq(workspaceMembers.userId, targetUserId),
        ),
      );

    return c.json({ ok: true, userId: targetUserId, role: newRole });
  },
);

workspaceRoutes.delete(
  "/:wsId/members/:userId",
  requireWorkspaceRole("admin"),
  async (c) => {
    const wsId = c.get("workspaceId");
    const actorRole = c.get("workspaceRole");
    const targetUserId = c.req.param("userId");

    const [current] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, wsId),
          eq(workspaceMembers.userId, targetUserId),
        ),
      )
      .limit(1);

    if (!current) {
      return c.json(
        { error: { code: "MEMBER_NOT_FOUND", message: "Member not found." } },
        404,
      );
    }

    if (current.role === "owner") {
      if (actorRole !== "owner") {
        return c.json(
          {
            error: {
              code: "WORKSPACE_FORBIDDEN",
              message: "Only an owner can remove an owner.",
            },
          },
          403,
        );
      }
      const [ownerCount] = await db
        .select({ value: count() })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, wsId),
            eq(workspaceMembers.role, "owner"),
          ),
        );
      if ((ownerCount?.value ?? 0) <= 1) {
        return c.json(
          {
            error: {
              code: "LAST_OWNER",
              message: "Cannot remove the last owner of a workspace.",
            },
          },
          400,
        );
      }
    }

    await db
      .delete(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, wsId),
          eq(workspaceMembers.userId, targetUserId),
        ),
      );

    return c.json({ ok: true });
  },
);
