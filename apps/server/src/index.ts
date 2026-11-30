import fs from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import type { HealthResponse, SetupStatusResponse } from "@paperstate/shared";
import { count } from "drizzle-orm";
import { Hono } from "hono";
import { env } from "./config/env.js";
import { db, initDatabase } from "./db/client.js";
import { users } from "./db/schema.js";
import { ensureLocalDesktopUser } from "./middleware/auth.js";
import { authRoutes } from "./modules/auth/routes.js";
import { backupRoutes } from "./modules/backup/routes.js";
import { documentRoutes } from "./modules/documents/routes.js";
import { folderRoutes } from "./modules/folders/routes.js";
import { projectRoutes } from "./modules/projects/routes.js";
import { propertyRoutes } from "./modules/properties/routes.js";
import { searchRoutes } from "./modules/search/routes.js";
import { tagRoutes } from "./modules/tags/routes.js";
import { workspaceRoutes } from "./modules/workspaces/routes.js";
import { startWorker } from "./worker/processor.js";

export const app = new Hono();

app.route("/api/v1/auth", authRoutes);
app.route("/api/v1/backup", backupRoutes);
app.route("/api/v1/workspaces", workspaceRoutes);
app.route("/api/v1/workspaces/:wsId/projects", projectRoutes);
app.route("/api/v1/workspaces/:wsId/documents", documentRoutes);
app.route("/api/v1/workspaces/:wsId/folders", folderRoutes);
app.route("/api/v1/workspaces/:wsId/tags", tagRoutes);
app.route("/api/v1/workspaces/:wsId/properties", propertyRoutes);
app.route("/api/v1/search", searchRoutes);

app.get("/api/v1/health", (c) => {
  const payload: HealthResponse = {
    status: "ok",
    service: "paperstate",
    version: "0.1.0",
    storageDriver: env.STORAGE_DRIVER,
    database: "connected",
    timestamp: new Date().toISOString(),
  };
  return c.json(payload);
});

app.get("/api/v1/setup/status", async (c) => {
  if (env.LOCAL_DESKTOP_MODE) {
    await ensureLocalDesktopUser();
    const payload: SetupStatusResponse = { needsSetup: false };
    return c.json(payload);
  }
  const [row] = await db.select({ value: count() }).from(users);
  const payload: SetupStatusResponse = {
    needsSetup: (row?.value ?? 0) === 0,
  };
  return c.json(payload);
});

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json(
      {
        error: {
          code: "NOT_FOUND",
          message: `Route ${c.req.method} ${c.req.path} not found`,
        },
      },
      404,
    );
  }

  const indexHtmlPath = path.join(env.WEB_DIST_DIR, "index.html");
  if (fs.existsSync(indexHtmlPath)) {
    const html = fs.readFileSync(indexHtmlPath, "utf8");
    return c.html(html);
  }

  return c.text(
    "Paperstate API server is running. Start the web dev server or build apps/web.",
    404,
  );
});

if (fs.existsSync(env.WEB_DIST_DIR)) {
  const relativeWebDist = path
    .relative(process.cwd(), env.WEB_DIST_DIR)
    .replace(/\\/g, "/");
  app.use("/*", serveStatic({ root: relativeWebDist }));
}

app.onError((err, c) => {
  console.error("[paperstate:error]", err);
  return c.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message:
          env.NODE_ENV === "development"
            ? err.message
            : "An unexpected internal error occurred.",
      },
    },
    500,
  );
});

export async function startServer(opts?: {
  port?: number;
  host?: string;
}): Promise<{ port: number; close: () => Promise<void> }> {
  await initDatabase();
  if (env.LOCAL_DESKTOP_MODE) {
    await ensureLocalDesktopUser();
  }
  startWorker();

  const hostname = opts?.host ?? env.HOST;
  const port = opts?.port ?? env.PORT;

  return await new Promise((resolve) => {
    const server = serve(
      {
        fetch: app.fetch,
        hostname,
        port,
      },
      (info) => {
        console.log(
          `\n  Paperstate server ready at http://${hostname}:${info.port}\n  Data dir: ${env.APP_DATA_DIR}\n`,
        );
        resolve({
          port: info.port,
          close: () =>
            new Promise<void>((res, rej) =>
              server.close((err) => (err ? rej(err) : res())),
            ),
        });
      },
    );
  });
}

if (env.NODE_ENV !== "test" && process.env.PAPERSTATE_EMBEDDED !== "1") {
  startServer().catch((error) => {
    console.error("Failed to start Paperstate server:", error);
    process.exit(1);
  });
}
