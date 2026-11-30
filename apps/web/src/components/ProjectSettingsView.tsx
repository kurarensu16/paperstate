import {
  type ProjectSummary,
  type ProjectSyncResponse,
  SWATCH_COLORS,
  type WorkspaceRole,
  hasWorkspaceRole,
} from "@paperstate/shared";
import { ArrowsClockwise, FolderOpen } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldControl, FieldLabel } from "@ui-sdk/react/field";
import { useEffect, useState } from "react";
import { ApiError, api } from "../lib/api";
import { formatShortDate } from "../lib/format";

interface ProjectSettingsViewProps {
  workspaceId: string;
  workspaceRole: WorkspaceRole;
  project: ProjectSummary;
  onUpdated: () => void;
  onDeleted: () => void;
}

export function ProjectSettingsView({
  workspaceId,
  workspaceRole,
  project,
  onUpdated,
  onDeleted,
}: ProjectSettingsViewProps) {
  const queryClient = useQueryClient();
  const canEdit = hasWorkspaceRole(workspaceRole, "member");
  const canDelete = hasWorkspaceRole(workspaceRole, "admin");

  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const [repoUrl, setRepoUrl] = useState(project.repoUrl ?? "");
  const [liveUrl, setLiveUrl] = useState(project.liveUrl ?? "");
  const [localDocsPath, setLocalDocsPath] = useState(
    project.localDocsPath ?? "",
  );
  const [techStackInput, setTechStackInput] = useState(
    project.techStack.join(", "),
  );
  const [color, setColor] = useState(project.color ?? "#6366F1");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    setName(project.name);
    setDescription(project.description ?? "");
    setRepoUrl(project.repoUrl ?? "");
    setLiveUrl(project.liveUrl ?? "");
    setLocalDocsPath(project.localDocsPath ?? "");
    setTechStackInput(project.techStack.join(", "));
    setColor(project.color ?? "#6366F1");
    setSaveMessage(null);
    setSaveError(null);
    setSyncMessage(null);
    setSyncError(null);
  }, [project]);

  const updateMutation = useMutation({
    mutationFn: () =>
      api.projects.update(workspaceId, project.id, {
        name,
        description,
        repoUrl: repoUrl.trim() || null,
        liveUrl: liveUrl.trim() || null,
        localDocsPath: localDocsPath.trim() || null,
        techStack: techStackInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        color,
      }),
    onSuccess: () => {
      setSaveError(null);
      setSaveMessage("Project settings saved.");
      onUpdated();
    },
    onError: (err) => {
      setSaveMessage(null);
      setSaveError(
        err instanceof ApiError ? err.message : "Failed to save project.",
      );
    },
  });

  const syncMutation = useMutation({
    mutationFn: async (direction: "pull" | "push" | "both") => {
      if ((localDocsPath.trim() || null) !== (project.localDocsPath ?? null)) {
        await api.projects.update(workspaceId, project.id, {
          localDocsPath: localDocsPath.trim() || null,
        });
      }
      return api.projects.sync(workspaceId, project.id, direction);
    },
    onSuccess: (res: ProjectSyncResponse) => {
      setSyncError(null);
      setSyncMessage(
        `Synced: ${res.pulled} pulled from disk, ${res.pushed} pushed to disk${res.createdFolders > 0 ? `, ${res.createdFolders} folders created` : ""}.`,
      );
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["projects", workspaceId] });
      onUpdated();
    },
    onError: (err) => {
      setSyncMessage(null);
      setSyncError(
        err instanceof ApiError ? err.message : "Failed to sync local folder.",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (permanent: boolean) =>
      api.projects.remove(workspaceId, project.id, permanent),
    onSuccess: () => {
      onDeleted();
    },
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">
          Project Settings
        </h1>
        <p className="mt-0.5 text-sm text-muted">
          Manage{" "}
          <span className="font-medium text-primary">{project.name}</span>{" "}
          metadata, repository links, and tech stack.
        </p>
      </div>

      <section className="rounded-lg border border-border bg-canvas p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Project Profile</h2>
          <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-muted">
            slug: {project.slug}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canEdit) updateMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="proj-name" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Project name
              </FieldLabel>
              <FieldControl
                type="text"
                required
                disabled={!canEdit}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-primary disabled:opacity-60"
              />
            </Field>

            <Field name="proj-desc" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Summary
              </FieldLabel>
              <FieldControl
                type="text"
                disabled={!canEdit}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="One-line project summary"
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-primary placeholder:text-muted disabled:opacity-60"
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="proj-repo" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Repository URL
              </FieldLabel>
              <FieldControl
                type="url"
                disabled={!canEdit}
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/org/repo"
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-xs text-primary placeholder:text-muted disabled:opacity-60"
              />
            </Field>

            <Field name="proj-live" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Live / Staging URL
              </FieldLabel>
              <FieldControl
                type="url"
                disabled={!canEdit}
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
                placeholder="https://app.example.com"
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-xs text-primary placeholder:text-muted disabled:opacity-60"
              />
            </Field>
          </div>

          <Field name="proj-stack" className="space-y-1">
            <FieldLabel className="block text-xs font-medium text-primary">
              Tech Stack <span className="text-muted">(comma-separated)</span>
            </FieldLabel>
            <FieldControl
              type="text"
              disabled={!canEdit}
              value={techStackInput}
              onChange={(e) => setTechStackInput(e.target.value)}
              placeholder="TypeScript, React, Node.js, SQLite"
              className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-primary placeholder:text-muted disabled:opacity-60"
            />
          </Field>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-primary">
              Color marker
            </span>
            <div className="flex items-center gap-2">
              {SWATCH_COLORS.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setColor(swatch.hex)}
                  aria-label={swatch.label}
                  className={`h-6 w-6 rounded-full transition-transform disabled:opacity-50 ${
                    color === swatch.hex
                      ? "scale-110 ring-2 ring-accent ring-offset-2 ring-offset-canvas"
                      : "hover:scale-105"
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              ))}
            </div>
          </div>

          {saveMessage && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">
              {saveMessage}
            </p>
          )}
          {saveError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {saveError}
            </p>
          )}

          {canEdit && (
            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={updateMutation.isPending}
                className="rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90 disabled:opacity-50"
              >
                {updateMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          )}
        </form>
      </section>

      {/* Local Folder Sync (2-way docs/ sync) */}
      <section className="rounded-lg border border-border bg-surface p-5 shadow-2xs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderOpen size={16} weight="duotone" className="text-accent" />
            <h2 className="text-sm font-semibold">
              Local Folder Sync (<span className="font-mono">docs/</span>)
            </h2>
          </div>
          {project.lastSyncedAt && (
            <span className="font-mono text-[11px] text-muted">
              Last synced {formatShortDate(project.lastSyncedAt)}
            </span>
          )}
        </div>
        <p className="mb-3 text-xs text-muted">
          Link this project to a local repository&apos;s{" "}
          <code className="font-mono text-primary">docs/</code> folder on your
          machine to pull or push Markdown docs in both directions.
        </p>

        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              type="text"
              disabled={!canEdit}
              value={localDocsPath}
              onChange={(e) => setLocalDocsPath(e.target.value)}
              placeholder="C:\Users\you\my-app\docs"
              className="flex-1 rounded-md border border-border bg-canvas px-3 py-1.5 font-mono text-xs text-primary placeholder:text-muted disabled:opacity-60"
            />
            {canEdit && window.paperstateDesktop?.pickFolder && (
              <Button
                type="button"
                onClick={async () => {
                  const picked = await window.paperstateDesktop?.pickFolder();
                  if (picked) setLocalDocsPath(picked);
                }}
                className="shrink-0 rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-primary hover:bg-subtle"
              >
                Browse...
              </Button>
            )}
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                disabled={syncMutation.isPending || !localDocsPath.trim()}
                onClick={() => syncMutation.mutate("both")}
                className="inline-flex items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90 disabled:opacity-50"
              >
                <ArrowsClockwise
                  size={13}
                  className={syncMutation.isPending ? "animate-spin" : ""}
                />
                <span>
                  {syncMutation.isPending ? "Syncing..." : "Sync Both"}
                </span>
              </Button>
              <Button
                type="button"
                disabled={syncMutation.isPending || !localDocsPath.trim()}
                onClick={() => syncMutation.mutate("pull")}
                className="rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-primary hover:bg-subtle disabled:opacity-50"
              >
                Pull from Disk
              </Button>
              <Button
                type="button"
                disabled={syncMutation.isPending || !localDocsPath.trim()}
                onClick={() => syncMutation.mutate("push")}
                className="rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-primary hover:bg-subtle disabled:opacity-50"
              >
                Push to Disk
              </Button>
            </div>
          )}

          {syncMessage && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">
              {syncMessage}
            </p>
          )}
          {syncError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {syncError}
            </p>
          )}
        </div>
      </section>

      {canDelete && (
        <section className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-5">
          <h2 className="text-sm font-semibold text-rose-600 dark:text-rose-400">
            Danger Zone
          </h2>
          <p className="mt-1 text-xs text-muted">
            Archive this project to hide it from the active list, or permanently
            delete it and all its folders and documents.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {project.status !== "archived" && (
              <Button
                type="button"
                onClick={() => deleteMutation.mutate(false)}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-primary hover:bg-subtle"
              >
                Archive Project
              </Button>
            )}
            <Button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    `Permanently delete project "${project.name}" and all its documents?`,
                  )
                ) {
                  deleteMutation.mutate(true);
                }
              }}
              className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
            >
              Delete Project Permanently
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
