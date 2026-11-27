import {
  type AuthUser,
  type MeResponse,
  loginSchema,
  registerSchema,
} from "@paperstate/shared";
import { count, eq } from "drizzle-orm";
import { Hono } from "hono";
import { ulid } from "ulid";
import { db } from "../../db/client.js";
import { users } from "../../db/schema.js";
import { hashPassword, verifyPassword } from "../../lib/crypto.js";
import {
  type AppEnv,
  clearUserSession,
  createUserSession,
  requireAuth,
} from "../../middleware/auth.js";
import {
  createWorkspaceForUser,
  listUserWorkspaces,
} from "../workspaces/service.js";

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/register", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid registration data.",
        },
      },
      400,
    );
  }

  const { email, name, password, workspaceName } = parsed.data;

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing.length > 0) {
    return c.json(
      {
        error: {
          code: "EMAIL_TAKEN",
          message: "An account with this email already exists.",
        },
      },
      409,
    );
  }

  const [userCount] = await db.select({ value: count() }).from(users);
  const isFirstUser = (userCount?.value ?? 0) === 0;

  const userId = ulid();
  const now = Date.now();
  const passwordHash = await hashPassword(password);

  await db.insert(users).values({
    id: userId,
    email,
    name,
    passwordHash,
    isInstanceAdmin: isFirstUser ? 1 : 0,
    createdAt: now,
    updatedAt: now,
  });

  const workspace = await createWorkspaceForUser({
    userId,
    name: workspaceName ?? "Personal",
    description: "Default workspace",
    color: "#6366F1",
  });

  await createUserSession(c, userId);

  const authUser: AuthUser = {
    id: userId,
    email,
    name,
    isInstanceAdmin: isFirstUser,
    createdAt: now,
  };

  const response: MeResponse = {
    user: authUser,
    workspaces: [workspace],
  };

  return c.json(response, 201);
});

authRoutes.post("/login", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Please enter a valid email and password.",
        },
      },
      400,
    );
  }

  const { email, password } = parsed.data;
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const user = rows[0];
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return c.json(
      {
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Invalid email or password.",
        },
      },
      401,
    );
  }

  await createUserSession(c, user.id);

  const workspaces = await listUserWorkspaces(user.id);
  const response: MeResponse = {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      isInstanceAdmin: user.isInstanceAdmin === 1,
      createdAt: user.createdAt,
    },
    workspaces,
  };

  return c.json(response);
});

authRoutes.post("/logout", async (c) => {
  await clearUserSession(c);
  return c.json({ ok: true });
});

authRoutes.get("/me", requireAuth, async (c) => {
  const user = c.get("user");
  const workspaces = await listUserWorkspaces(user.id);
  const response: MeResponse = { user, workspaces };
  return c.json(response);
});
