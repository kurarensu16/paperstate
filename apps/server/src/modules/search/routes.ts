import type { SearchResponse } from "@paperstate/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../../db/client.js";
import { workspaceMembers } from "../../db/schema.js";
import { type AppEnv, requireAuth } from "../../middleware/auth.js";
import { searchDocumentsFts } from "./fts.js";

export const searchRoutes = new Hono<AppEnv>();

searchRoutes.use("*", requireAuth);

searchRoutes.get("/", async (c) => {
  const user = c.get("user");
  const query = (c.req.query("q") ?? "").trim();
  const requestedWorkspaceId = c.req.query("workspaceId");
  const requestedProjectId = c.req.query("projectId");

  if (!query) {
    const empty: SearchResponse = { query: "", hits: [] };
    return c.json(empty);
  }

  const memberships = await db
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.userId, user.id));

  const allowedIds = memberships.map((m) => m.workspaceId);
  const scopedIds = requestedWorkspaceId
    ? allowedIds.filter((id) => id === requestedWorkspaceId)
    : allowedIds;

  const hits = await searchDocumentsFts({
    query,
    workspaceIds: scopedIds,
    projectId: requestedProjectId || undefined,
    limit: 30,
  });

  const payload: SearchResponse = { query, hits };
  return c.json(payload);
});
