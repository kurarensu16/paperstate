import type { AuthUser, WorkspaceRole } from "@paperstate/shared";
import { hasWorkspaceRole } from "@paperstate/shared";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { ulid } from "ulid";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { sessions, users, workspaceMembers, workspaces } from "../db/schema.js";
import { generateSessionToken, hashPassword, sha256Hex } from "../lib/crypto.js";
import { createWorkspaceForUser } from "../modules/workspaces/service.js";

export const SESSION_COOKIE_NAME = "paperstate_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AppVariables {
  user: AuthUser;
  sessionId: string;
  workspaceRole: WorkspaceRole;
  workspaceId: string;
}

export interface AppEnv {
  Variables: AppVariables;
}

export async function createUserSession(
  c: Context,
  userId: string,
): Promise<void> {
  const token = generateSessionToken();
  const tokenHash = sha256Hex(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  await db.insert(sessions).values({
    id: ulid(),
    userId,
    tokenHash,
    expiresAt,
    createdAt: now,
  });

  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: env.APP_BASE_URL.startsWith("https://"),
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function clearUserSession(c: Context): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (token) {
    await db
      .delete(sessions)
      .where(eq(sessions.tokenHash, sha256Hex(token)));
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
}

let cachedLocalUser: AuthUser | null = null;

export async function ensureLocalDesktopUser(): Promise<AuthUser> {
  if (cachedLocalUser) return cachedLocalUser;

  const existing = await db
    .select()
    .from(users)
    .orderBy(desc(users.isInstanceAdmin), asc(users.createdAt))
    .limit(1);

  if (existing[0]) {
    cachedLocalUser = {
      id: existing[0].id,
      email: existing[0].email,
      name: existing[0].name,
      isInstanceAdmin: existing[0].isInstanceAdmin === 1,
      createdAt: existing[0].createdAt,
    };
    return cachedLocalUser;
  }

  const userId = ulid();
  const now = Date.now();
  const passwordHash = await hashPassword(generateSessionToken());

  await db.insert(users).values({
    id: userId,
    email: "local@paperstate.app",
    name: "Local Owner",
    passwordHash,
    isInstanceAdmin: 1,
    createdAt: now,
    updatedAt: now,
  });

  await createWorkspaceForUser({
    userId,
    name: "Personal",
    description: "Default organization",
    color: "#6366F1",
  });

  cachedLocalUser = {
    id: userId,
    email: "local@paperstate.app",
    name: "Local Owner",
    isInstanceAdmin: true,
    createdAt: now,
  };
  return cachedLocalUser;
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) {
    if (env.LOCAL_DESKTOP_MODE) {
      const localUser = await ensureLocalDesktopUser();
      c.set("sessionId", "local-desktop");
      c.set("user", localUser);
      await next();
      return;
    }
    return c.json(
      {
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required.",
        },
      },
      401,
    );
  }

  const tokenHash = sha256Hex(token);
  const now = Date.now();

  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      email: users.email,
      name: users.name,
      isInstanceAdmin: users.isInstanceAdmin,
      createdAt: users.createdAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row) {
    deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
    return c.json(
      {
        error: {
          code: "UNAUTHORIZED",
          message: "Session expired or invalid.",
        },
      },
      401,
    );
  }

  c.set("sessionId", row.sessionId);
  c.set("user", {
    id: row.userId,
    email: row.email,
    name: row.name,
    isInstanceAdmin: row.isInstanceAdmin === 1,
    createdAt: row.createdAt,
  });

  await next();
};

export function requireWorkspaceRole(
  minRole: WorkspaceRole,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get("user");
    const wsId = c.req.param("wsId");
    if (!wsId) {
      return c.json(
        {
          error: {
            code: "INVALID_WORKSPACE_ID",
            message: "Workspace ID is required.",
          },
        },
        400,
      );
    }

    const rows = await db
      .select({
        workspaceId: workspaces.id,
        role: workspaceMembers.role,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(
        and(
          eq(workspaceMembers.workspaceId, wsId),
          eq(workspaceMembers.userId, user.id),
        ),
      )
      .limit(1);

    const membership = rows[0];
    if (!membership) {
      return c.json(
        {
          error: {
            code: "WORKSPACE_NOT_FOUND",
            message: "Workspace not found or you do not have access.",
          },
        },
        404,
      );
    }

    const role = membership.role as WorkspaceRole;
    if (!hasWorkspaceRole(role, minRole)) {
      return c.json(
        {
          error: {
            code: "WORKSPACE_FORBIDDEN",
            message: `This action requires at least the '${minRole}' role.`,
          },
        },
        403,
      );
    }

    c.set("workspaceId", membership.workspaceId);
    c.set("workspaceRole", role);

    await next();
  };
}
