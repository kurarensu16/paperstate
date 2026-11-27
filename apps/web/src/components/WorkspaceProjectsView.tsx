import {
  type ProjectSummary,
  type WorkspaceSummary,
  hasWorkspaceRole,
} from "@paperstate/shared";
import {
  ArrowRight,
  ArrowSquareOut,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  List,
  MagnifyingGlass,
  Plus,
  SquaresFour,
  WarningCircle,
} from "@phosphor-icons/react";
import { Button } from "@ui-sdk/react/button";
import { useState } from "react";
import { formatBytes, formatShortDate } from "../lib/format";

interface WorkspaceProjectsViewProps {
  organization: WorkspaceSummary;
  projects: ProjectSummary[];
  isLoading: boolean;
  onSelectProject: (projectId: string) => void;
  onCreateProject: () => void;
  onOpenOrgSettings: () => void;
}

export function WorkspaceProjectsView({
  organization,
  projects,
  isLoading,
  onSelectProject,
  onCreateProject,
  onOpenOrgSettings,
}: WorkspaceProjectsViewProps) {
  const canEdit = hasWorkspaceRole(organization.role, "member");
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "archived" | "all">(
    "active",
  );
  const [sortBy, setSortBy] = useState<"name" | "updated" | "docs">("name");
  const [layout, setLayout] = useState<"grid" | "list">("grid");

  const normalizedFilter = filter.trim().toLowerCase();
  const filtered = projects
    .filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!normalizedFilter) return true;
      return (
        p.name.toLowerCase().includes(normalizedFilter) ||
        p.slug.toLowerCase().includes(normalizedFilter) ||
        (p.description ?? "").toLowerCase().includes(normalizedFilter) ||
        p.techStack.some((t) => t.toLowerCase().includes(normalizedFilter))
      );
    })
    .sort((a, b) => {
      if (sortBy === "updated") return b.updatedAt - a.updatedAt;
      if (sortBy === "docs") return b.documentCount - a.documentCount;
      return a.name.localeCompare(b.name);
    });

  const activeCount = projects.filter((p) => p.status === "active").length;
  const totalMarkdown = projects.reduce((sum, p) => sum + p.markdownCount, 0);
  const totalInReview = projects.reduce((sum, p) => sum + p.inReviewCount, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-5 py-2">
      <h1 className="text-2xl font-semibold tracking-tight text-primary">
        Projects
      </h1>

      <div className="grid gap-6 xl:grid-cols-[1fr_270px]">
        {/* Main Projects Column */}
        <div className="min-w-0 space-y-4">
          {/* Toolbar (Supabase-style) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1">
              <MagnifyingGlass
                size={14}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
              />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search for a project"
                className="w-full rounded-md border border-border bg-canvas py-1.5 pr-3 pl-8 text-xs text-primary placeholder:text-muted"
              />
            </div>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as "active" | "archived" | "all",
                )
              }
              className="rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs text-primary"
            >
              <option value="active">Status: Active</option>
              <option value="archived">Status: Archived</option>
              <option value="all">Status: All</option>
            </select>

            <select
              aria-label="Sort projects"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as "name" | "updated" | "docs")
              }
              className="rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs text-primary"
            >
              <option value="name">Sorted by name</option>
              <option value="updated">Sorted by updated</option>
              <option value="docs">Sorted by docs</option>
            </select>

            <div className="inline-flex rounded-md border border-border bg-canvas p-0.5">
              <button
                type="button"
                aria-label="Grid view"
                onClick={() => setLayout("grid")}
                className={`flex h-6 w-6 items-center justify-center rounded-sm transition-colors ${
                  layout === "grid"
                    ? "bg-subtle text-primary"
                    : "text-muted hover:text-primary"
                }`}
              >
                <SquaresFour size={13} />
              </button>
              <button
                type="button"
                aria-label="List view"
                onClick={() => setLayout("list")}
                className={`flex h-6 w-6 items-center justify-center rounded-sm transition-colors ${
                  layout === "list"
                    ? "bg-subtle text-primary"
                    : "text-muted hover:text-primary"
                }`}
              >
                <List size={13} />
              </button>
            </div>

            {canEdit && (
              <Button
                type="button"
                onClick={onCreateProject}
                className="inline-flex items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg transition-opacity hover:opacity-90"
              >
                <Plus size={13} weight="bold" />
                <span>New project</span>
              </Button>
            )}
          </div>

          {isLoading ? (
            <div className="py-12 text-center text-xs text-muted">
              Loading projects...
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-canvas px-6 py-16 text-center">
              <FolderOpen
                size={28}
                weight="duotone"
                className="mx-auto text-muted"
              />
              <p className="mt-2 text-sm font-medium text-primary">
                {projects.length === 0
                  ? `No projects in ${organization.name} yet`
                  : "No projects match your filters"}
              </p>
              <p className="mt-1 text-xs text-muted">
                {projects.length === 0
                  ? "Create your first project to organize its SRS, architecture diagrams, ADRs, and reference files."
                  : "Try clearing your search or switching the status filter."}
              </p>
              {projects.length === 0 && canEdit && (
                <Button
                  type="button"
                  onClick={onCreateProject}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg"
                >
                  <Plus size={13} weight="bold" />
                  <span>New project</span>
                </Button>
              )}
            </div>
          ) : layout === "grid" ? (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((project) => (
                <div
                  key={project.id}
                  onClick={() => onSelectProject(project.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectProject(project.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className="group flex min-h-40 cursor-pointer flex-col justify-between rounded-lg border border-border bg-surface p-4 text-left shadow-2xs transition-colors hover:border-accent/60 hover:bg-subtle/25"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{
                              backgroundColor: project.color ?? "#6366F1",
                            }}
                          />
                          <h2 className="truncate text-sm font-semibold text-primary group-hover:text-accent">
                            {project.name}
                          </h2>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                          {project.slug}
                        </p>
                      </div>
                      <ArrowRight
                        size={14}
                        className="mt-0.5 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100"
                      />
                    </div>

                    {project.description && (
                      <p className="line-clamp-2 text-xs text-muted">
                        {project.description}
                      </p>
                    )}

                    {project.techStack.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {project.techStack.slice(0, 4).map((tech) => (
                          <span
                            key={tech}
                            className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted uppercase"
                          >
                            {tech}
                          </span>
                        ))}
                        {project.techStack.length > 4 && (
                          <span className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted">
                            +{project.techStack.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-2.5 font-mono text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText size={12} />
                      <span>
                        {project.documentCount}{" "}
                        {project.documentCount === 1 ? "doc" : "docs"}
                      </span>
                    </span>

                    <div
                      className="flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {project.repoUrl && (
                        <a
                          href={project.repoUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Open repository"
                          className="text-muted hover:text-accent"
                        >
                          <GitBranch size={12} />
                        </a>
                      )}
                      {project.liveUrl && (
                        <a
                          href={project.liveUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Open live app"
                          className="text-muted hover:text-accent"
                        >
                          <Globe size={12} />
                        </a>
                      )}
                      {project.status === "archived" ? (
                        <span className="rounded bg-subtle px-1.5 py-0.5 text-[10px]">
                          archived
                        </span>
                      ) : project.inReviewCount > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <WarningCircle size={12} />
                          <span>{project.inReviewCount}</span>
                        </span>
                      ) : (
                        <span>{formatShortDate(project.updatedAt)}</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-canvas">
              {filtered.map((project) => (
                <div
                  key={project.id}
                  onClick={() => onSelectProject(project.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectProject(project.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className="group flex cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-subtle/40"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: project.color ?? "#6366F1" }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-primary group-hover:text-accent">
                          {project.name}
                        </span>
                        <span className="font-mono text-[11px] text-muted">
                          {project.slug}
                        </span>
                      </div>
                      {project.description && (
                        <p className="truncate text-xs text-muted">
                          {project.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-4 font-mono text-[11px] text-muted">
                    <div className="hidden items-center gap-1 md:flex">
                      {project.techStack.slice(0, 3).map((tech) => (
                        <span
                          key={tech}
                          className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] uppercase"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                    <span>{project.documentCount} docs</span>
                    <span className="w-20 text-right">
                      {formatShortDate(project.updatedAt)}
                    </span>
                    {project.repoUrl && (
                      <a
                        href={project.repoUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="Repository"
                        className="text-muted hover:text-accent"
                      >
                        <ArrowSquareOut size={13} />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right-hand Organization Overview Panel (Supabase-style summary) */}
        <aside className="h-fit rounded-lg border border-border bg-surface p-4 shadow-2xs">
          <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
            <div className="min-w-0">
              <h2 className="truncate text-xs font-semibold text-primary">
                Organization overview
              </h2>
              <p className="truncate text-[11px] text-muted">
                {organization.name}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenOrgSettings}
              className="shrink-0 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium text-primary hover:bg-subtle"
            >
              Settings
            </button>
          </div>

          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-muted">Active projects</dt>
              <dd className="font-mono font-medium text-primary">
                {activeCount} / {projects.length}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Total docs &amp; files</dt>
              <dd className="font-mono font-medium text-primary">
                {organization.documentCount}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Markdown specs</dt>
              <dd className="font-mono font-medium text-primary">
                {totalMarkdown}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">In review</dt>
              <dd
                className={`font-mono font-medium ${
                  totalInReview > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-primary"
                }`}
              >
                {totalInReview}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Local storage</dt>
              <dd className="font-mono font-medium text-primary">
                {formatBytes(organization.storageBytes)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Team members</dt>
              <dd className="font-mono font-medium text-primary">
                {organization.memberCount}
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
