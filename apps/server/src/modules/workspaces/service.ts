import type {
  WorkspaceRole,
  WorkspaceStatus,
  WorkspaceSummary,
} from "@paperstate/shared";
import { and, count, eq, isNull, sql } from "drizzle-orm";
import { ulid } from "ulid";
import { db } from "../../db/client.js";
import { documents, projects, workspaceMembers, workspaces } from "../../db/schema.js";
import { slugify } from "../../lib/crypto.js";

function parseTechStack(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function generateUniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const existing = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.slug, candidate))
      .limit(1);
    if (existing.length === 0) {
      return candidate;
    }
    candidate = `${base}-${ulid().slice(-4).toLowerCase()}`;
  }
  return `${base}-${ulid().toLowerCase()}`;
}

export async function listUserWorkspaces(
  userId: string,
): Promise<WorkspaceSummary[]> {
  const rows = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      description: workspaces.description,
      icon: workspaces.icon,
      color: workspaces.color,
      repoUrl: workspaces.repoUrl,
      liveUrl: workspaces.liveUrl,
      techStackJson: workspaces.techStackJson,
      status: workspaces.status,
      role: workspaceMembers.role,
      createdAt: workspaces.createdAt,
      updatedAt: workspaces.updatedAt,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, userId));

  const summaries: WorkspaceSummary[] = [];

  for (const row of rows) {
    const [docStats] = await db
      .select({
        totalDocs: count(),
        inboxDocs: sql<number>`coalesce(sum(case when ${documents.status} in ('draft', 'in_review') then 1 else 0 end), 0)`,
        totalBytes: sql<number>`coalesce(sum(${documents.sizeBytes}), 0)`,
      })
      .from(documents)
      .where(
        and(eq(documents.workspaceId, row.id), isNull(documents.deletedAt)),
      );

    const [memberStats] = await db
      .select({ totalMembers: count() })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, row.id));

    const [projectStats] = await db
      .select({ totalProjects: count() })
      .from(projects)
      .where(eq(projects.workspaceId, row.id));

    summaries.push({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      icon: row.icon,
      color: row.color,
      repoUrl: row.repoUrl ?? null,
      liveUrl: row.liveUrl ?? null,
      techStack: parseTechStack(row.techStackJson),
      status: row.status as WorkspaceStatus,
      role: row.role as WorkspaceRole,
      projectCount: Number(projectStats?.totalProjects ?? 0),
      documentCount: Number(docStats?.totalDocs ?? 0),
      inboxCount: Number(docStats?.inboxDocs ?? 0),
      memberCount: Number(memberStats?.totalMembers ?? 0),
      storageBytes: Number(docStats?.totalBytes ?? 0),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  return summaries.sort((a, b) => a.createdAt - b.createdAt);
}

export async function createWorkspaceForUser(params: {
  userId: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  repoUrl?: string | null;
  liveUrl?: string | null;
  techStack?: string[];
}): Promise<WorkspaceSummary> {
  const id = ulid();
  const slug = await generateUniqueSlug(params.name);
  const now = Date.now();
  const techStack = params.techStack ?? [];

  await db.insert(workspaces).values({
    id,
    name: params.name,
    slug,
    description: params.description ?? null,
    icon: params.icon ?? null,
    color: params.color ?? "#6366F1",
    repoUrl: params.repoUrl || null,
    liveUrl: params.liveUrl || null,
    techStackJson: techStack.length > 0 ? JSON.stringify(techStack) : null,
    status: "active",
    createdBy: params.userId,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(workspaceMembers).values({
    workspaceId: id,
    userId: params.userId,
    role: "owner",
    joinedAt: now,
  });

  return {
    id,
    name: params.name,
    slug,
    description: params.description ?? null,
    icon: params.icon ?? null,
    color: params.color ?? "#6366F1",
    repoUrl: params.repoUrl || null,
    liveUrl: params.liveUrl || null,
    techStack,
    status: "active",
    role: "owner",
    projectCount: 0,
    documentCount: 0,
    inboxCount: 0,
    memberCount: 1,
    storageBytes: 0,
    createdAt: now,
    updatedAt: now,
  };
}
