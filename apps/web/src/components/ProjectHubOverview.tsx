import {
  DOC_TEMPLATES,
  type DocCategory,
  type DocumentSummary,
  type ProjectSummary,
  type WorkspaceSummary,
  type ZipImportResponse,
  hasWorkspaceRole,
} from "@paperstate/shared";
import {
  ArrowSquareOut,
  BookOpenText,
  CaretDown,
  CheckCircle,
  ClipboardText,
  Code,
  Database,
  Export,
  FileText,
  FileZip,
  GitBranch,
  Globe,
  Graph,
  ListChecks,
  Plus,
  RocketLaunch,
  UploadSimple,
  WarningCircle,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { useRef, useState } from "react";
import { ApiError, api } from "../lib/api";
import {
  DOC_CATEGORY_META,
  DOCUMENT_STATUS_META,
  formatShortDate,
} from "../lib/format";
import { FileTypeIcon } from "./DocumentExplorer";

interface ProjectHubOverviewProps {
  workspace: WorkspaceSummary;
  project: ProjectSummary;
  documents: DocumentSummary[];
  onOpenDocument: (docId: string) => void;
  onCreateFromTemplate: (category: Exclude<DocCategory, "asset">) => void;
  onOpenNewDoc: () => void;
  onUploadAsset: () => void;
  onViewAllDocs: () => void;
}

const CORE_PILLARS: Array<{
  category: Exclude<DocCategory, "asset">;
  icon: typeof BookOpenText;
}> = [
  { category: "overview", icon: BookOpenText },
  { category: "srs", icon: ClipboardText },
  { category: "architecture", icon: Graph },
  { category: "database", icon: Database },
  { category: "api", icon: Code },
  { category: "guide", icon: RocketLaunch },
];

export function ProjectHubOverview({
  workspace,
  project,
  documents,
  onOpenDocument,
  onCreateFromTemplate,
  onViewAllDocs,
}: ProjectHubOverviewProps) {
  const queryClient = useQueryClient();
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const canEdit = hasWorkspaceRole(workspace.role, "member");

  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const radarQuery = useQuery({
    queryKey: ["project-radar", workspace.id, project.id],
    queryFn: () => api.documents.radar(workspace.id, project.id),
  });

  const toggleChecklistMutation = useMutation({
    mutationFn: ({ docId, lineIndex }: { docId: string; lineIndex: number }) =>
      api.documents.toggleChecklist(workspace.id, docId, lineIndex),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({
        queryKey: ["project-radar", workspace.id, project.id],
      });
      queryClient.invalidateQueries({
        queryKey: ["document-detail", workspace.id, vars.docId],
      });
      queryClient.invalidateQueries({ queryKey: ["documents", workspace.id] });
    },
  });

  const importZipMutation = useMutation({
    mutationFn: (file: File) =>
      api.documents.importZip(workspace.id, file, project.id),
    onSuccess: (res: ZipImportResponse) => {
      setImportError(null);
      setImportMessage(
        `Imported ${res.createdDocs} docs and ${res.createdFolders} sections${res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicates skipped)` : ""}.`,
      );
      queryClient.invalidateQueries({ queryKey: ["documents", workspace.id] });
      queryClient.invalidateQueries({ queryKey: ["folders", workspace.id] });
      queryClient.invalidateQueries({ queryKey: ["projects", workspace.id] });
      queryClient.invalidateQueries({
        queryKey: ["project-radar", workspace.id, project.id],
      });
      queryClient.invalidateQueries({ queryKey: ["auth-me"] });
    },
    onError: (err) => {
      setImportMessage(null);
      setImportError(
        err instanceof ApiError ? err.message : "Failed to import ZIP archive.",
      );
    },
  });

  const coveredCount = CORE_PILLARS.filter(({ category }) =>
    documents.some((d) => d.category === category),
  ).length;

  const approvedCount = documents.filter((d) => d.status === "approved").length;
  const draftCount = documents.filter(
    (d) => d.status === "draft" || d.status === "in_review",
  ).length;

  const openChecklists = radarQuery.data?.openChecklists ?? [];
  const attentionDocs = [
    ...(radarQuery.data?.inReviewDocs ?? []),
    ...(radarQuery.data?.outdatedDocs ?? []),
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            importZipMutation.mutate(file);
            e.target.value = "";
          }
        }}
      />

      {/* Project Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <span
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: project.color ?? "#6366F1" }}
            />
            <h1 className="text-xl font-semibold tracking-tight">
              {project.name}
            </h1>
            <span className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-muted">
              {workspace.name}
            </span>
          </div>

          <p className="text-sm text-muted">
            {project.description ||
              "Project documentation hub — specs, architecture diagrams, ADRs, and reference assets."}
          </p>

          {(project.repoUrl ||
            project.liveUrl ||
            project.techStack.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {project.repoUrl && (
                <a
                  href={project.repoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-2 py-0.5 font-mono text-[11px] text-primary hover:border-accent/50 hover:text-accent"
                >
                  <GitBranch size={12} />
                  <span>Repository</span>
                  <ArrowSquareOut size={11} className="text-muted" />
                </a>
              )}
              {project.liveUrl && (
                <a
                  href={project.liveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-2 py-0.5 font-mono text-[11px] text-primary hover:border-accent/50 hover:text-accent"
                >
                  <Globe size={12} />
                  <span>Live App</span>
                  <ArrowSquareOut size={11} className="text-muted" />
                </a>
              )}
              {project.techStack.map((tech) => (
                <span
                  key={tech}
                  className="rounded-md bg-subtle px-2 py-0.5 font-mono text-[11px] text-muted"
                >
                  {tech}
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-1 font-mono text-xs text-muted">
            <span>
              Coverage:{" "}
              <strong className="text-primary">
                {coveredCount}/{CORE_PILLARS.length}
              </strong>{" "}
              core specs
            </span>
            <span>
              Approved:{" "}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {approvedCount}
              </strong>
            </span>
            <span>
              Draft / Review:{" "}
              <strong className="text-primary">{draftCount}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Menu>
            <MenuTrigger className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-primary shadow-2xs transition-colors hover:bg-subtle">
              <Export size={14} />
              <span>
                {importZipMutation.isPending
                  ? "Importing..."
                  : "Export / Import"}
              </span>
              <CaretDown size={12} className="text-muted" />
            </MenuTrigger>
            <MenuContent
              sideOffset={6}
              align="end"
              className="z-50 min-w-52 rounded-lg border border-border bg-surface p-1 shadow-lg"
            >
              <MenuItem
                value="export-context"
                label="Export Context .md"
                onSelect={() => {
                  window.location.href = api.documents.exportContextUrl(
                    workspace.id,
                    project.id,
                  );
                }}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-xs text-primary outline-none data-highlighted:bg-subtle"
              >
                <Export size={14} className="text-muted" />
                <div>
                  <div className="font-medium">Context .md</div>
                  <div className="text-[11px] text-muted">
                    Merged Markdown for AI agents
                  </div>
                </div>
              </MenuItem>
              <MenuItem
                value="export-zip"
                label="Export docs.zip"
                onSelect={() => {
                  window.location.href = api.documents.exportZipUrl(
                    workspace.id,
                    project.id,
                  );
                }}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-xs text-primary outline-none data-highlighted:bg-subtle"
              >
                <FileZip size={14} className="text-muted" />
                <div>
                  <div className="font-medium">Export .zip</div>
                  <div className="text-[11px] text-muted">
                    Full folder tree + assets
                  </div>
                </div>
              </MenuItem>
              {canEdit && (
                <>
                  <MenuSeparator className="my-1 h-px bg-border" />
                  <MenuItem
                    value="import-zip"
                    label="Import .zip"
                    onSelect={() => zipInputRef.current?.click()}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-xs text-primary outline-none data-highlighted:bg-subtle"
                  >
                    <UploadSimple size={14} className="text-muted" />
                    <div>
                      <div className="font-medium">Import .zip</div>
                      <div className="text-[11px] text-muted">
                        Bulk-import folders &amp; docs
                      </div>
                    </div>
                  </MenuItem>
                </>
              )}
            </MenuContent>
          </Menu>
        </div>
      </div>

      {importMessage && (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {importMessage}
        </div>
      )}
      {importError && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-600 dark:text-rose-400">
          {importError}
        </div>
      )}

      {/* Documentation Coverage Matrix */}
      <section className="space-y-3">
        <div>
          <h2 className="text-xs font-semibold tracking-wider text-primary uppercase">
            Documentation Blueprint
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">
            Track which core specs exist for this project—create missing ones
            from a template in one click.
          </p>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {CORE_PILLARS.map(({ category, icon: Icon }) => {
            const tpl = DOC_TEMPLATES.find((t) => t.category === category)!;
            const existing = documents.find((d) => d.category === category);

            if (existing) {
              const stMeta = DOCUMENT_STATUS_META[existing.status];
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => onOpenDocument(existing.id)}
                  className="flex flex-col justify-between rounded-lg border border-border bg-surface p-4 text-left shadow-2xs transition-colors hover:border-accent/60 hover:bg-subtle/25"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon
                        size={18}
                        weight="duotone"
                        className="text-accent"
                      />
                      <span className="text-xs font-medium text-muted">
                        {tpl.shortLabel}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2 py-0.5 text-[11px] font-medium text-primary">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${stMeta.dotClass}`}
                      />
                      {stMeta.label}
                    </span>
                  </div>

                  <div className="mt-3">
                    <div className="truncate text-[15px] font-semibold text-primary">
                      {existing.title}
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-xs text-muted">
                      <span>Updated {formatShortDate(existing.updatedAt)}</span>
                      {existing.status === "approved" && (
                        <CheckCircle
                          size={14}
                          weight="fill"
                          className="text-emerald-500"
                        />
                      )}
                    </div>
                  </div>
                </button>
              );
            }

            return (
              <button
                key={category}
                type="button"
                disabled={!canEdit}
                onClick={() => onCreateFromTemplate(category)}
                className="flex flex-col justify-between rounded-lg border border-dashed border-border bg-surface/75 p-4 text-left transition-colors hover:border-accent/60 hover:bg-surface disabled:cursor-default disabled:opacity-60"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-primary">
                    <Icon size={17} weight="regular" className="text-muted" />
                    <span className="text-[13px] font-semibold">
                      {tpl.label}
                    </span>
                  </div>
                  <span className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-muted">
                    missing
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-muted">
                  {tpl.description}
                </p>
                {canEdit && (
                  <div className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-accent">
                    <Plus size={13} weight="bold" />
                    <span>Create from template</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Action Radar: Open Spec Checklists + Review/Outdated Queue */}
      {(openChecklists.length > 0 || attentionDocs.length > 0) && (
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-border bg-surface p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
                <ListChecks size={15} weight="duotone" className="text-accent" />
                <span>Open Spec Checklists ({openChecklists.length})</span>
              </div>
            </div>

            {openChecklists.length === 0 ? (
              <p className="text-xs text-muted">
                All Markdown checklists across this project are complete.
              </p>
            ) : (
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {openChecklists.slice(0, 12).map((item) => (
                  <div
                    key={`${item.documentId}:${item.lineIndex}`}
                    className="flex items-start justify-between gap-2 rounded-md border border-border bg-canvas/60 px-3 py-2 text-[13px]"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                      <input
                        type="checkbox"
                        disabled={!canEdit || toggleChecklistMutation.isPending}
                        checked={item.checked}
                        onChange={() =>
                          toggleChecklistMutation.mutate({
                            docId: item.documentId,
                            lineIndex: item.lineIndex,
                          })
                        }
                        className="mt-1 rounded border-border accent-accent"
                      />
                      <span className="leading-snug text-primary">
                        {item.text}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => onOpenDocument(item.documentId)}
                      className="shrink-0 rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-muted hover:text-primary"
                    >
                      {item.documentTitle}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-border bg-surface p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary uppercase">
                <WarningCircle
                  size={15}
                  weight="duotone"
                  className="text-amber-500"
                />
                <span>Needs Attention ({attentionDocs.length})</span>
              </div>
            </div>

            {attentionDocs.length === 0 ? (
              <p className="text-xs text-muted">
                No specs currently marked In Review or Outdated.
              </p>
            ) : (
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {attentionDocs.map((doc) => {
                  const st = DOCUMENT_STATUS_META[doc.status];
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => onOpenDocument(doc.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2 text-left text-xs hover:border-accent/50"
                    >
                      <span className="truncate font-medium text-primary">
                        {doc.title}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded border border-border bg-canvas px-1.5 py-0.5 text-[10px] text-muted">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`}
                        />
                        {st.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Recently Updated Docs & Assets */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-medium tracking-wider text-muted uppercase">
            Recently Updated Docs &amp; Assets
          </h2>
          <button
            type="button"
            onClick={onViewAllDocs}
            className="text-xs text-muted hover:text-primary"
          >
            View full index →
          </button>
        </div>

        {documents.length === 0 ? (
          <div className="rounded-lg border border-border bg-canvas px-6 py-8 text-center text-xs text-muted">
            Start by clicking any card in the Documentation Blueprint above,
            import an existing `.zip`, or drop PDFs &amp; Markdown specs
            anywhere in this window.
          </div>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border bg-canvas">
            {documents.slice(0, 8).map((doc) => {
              const meta = DOCUMENT_STATUS_META[doc.status];
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onOpenDocument(doc.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-subtle/60"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    {doc.docType === "markdown" ? (
                      <FileText
                        size={16}
                        weight="duotone"
                        className="shrink-0 text-accent"
                      />
                    ) : (
                      <FileTypeIcon mimeType={doc.mimeType} />
                    )}
                    <span className="truncate text-sm font-medium text-primary">
                      {doc.title}
                    </span>
                    <span className="hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted sm:inline">
                      {DOC_CATEGORY_META[doc.category].shortLabel}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
                      />
                      {meta.label}
                    </span>
                    <span className="font-mono text-xs text-muted">
                      {formatShortDate(doc.updatedAt)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
