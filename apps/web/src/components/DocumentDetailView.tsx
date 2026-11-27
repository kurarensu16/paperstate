import {
  type CustomPropertyDto,
  DOC_CATEGORIES,
  DOCUMENT_STATUSES,
  type DocCategory,
  type DocumentStatus,
  type DocumentSummary,
  type FolderDto,
  type ProjectSummary,
  type WorkspaceRole,
  hasWorkspaceRole,
} from "@paperstate/shared";
import {
  ArrowLeft,
  ArrowsClockwise,
  Check,
  CircleNotch,
  DownloadSimple,
  Trash,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Suspense, lazy, useEffect, useState } from "react";
import { api } from "../lib/api";
import {
  DOC_CATEGORY_META,
  DOCUMENT_STATUS_META,
  formatBytes,
  formatShortDate,
} from "../lib/format";
import { FileTypeIcon } from "./DocumentExplorer";
import { DocReferencesFooter } from "./DocReferencesFooter";
import { MarkdownDocEditor } from "./MarkdownDocEditor";
import { ViewerThemeToggle, useViewerTheme } from "./ViewerThemeToggle";

const UniversalFileViewer = lazy(() =>
  import("./UniversalFileViewer").then((m) => ({
    default: m.UniversalFileViewer,
  })),
);

interface DocumentDetailViewProps {
  workspaceId: string;
  workspaceName: string;
  workspaceRole: WorkspaceRole;
  documentId: string;
  allDocuments: DocumentSummary[];
  projects?: ProjectSummary[];
  initialEditorMode?: "read" | "split" | "write";
  onOpenDocument: (docId: string) => void;
  onMovedToProject?: (projectId: string) => void;
  onBack: () => void;
  onMutated: () => void;
}

function flattenFolders(
  folders: FolderDto[],
  parentId: string | null = null,
  depth = 0,
): Array<{ folder: FolderDto; depth: number }> {
  const result: Array<{ folder: FolderDto; depth: number }> = [];
  for (const folder of folders.filter((f) => f.parentId === parentId)) {
    result.push({ folder, depth });
    result.push(...flattenFolders(folders, folder.id, depth + 1));
  }
  return result;
}

export function DocumentDetailView({
  workspaceId,
  workspaceName,
  workspaceRole,
  documentId,
  allDocuments,
  projects = [],
  initialEditorMode,
  onOpenDocument,
  onMovedToProject,
  onBack,
  onMutated,
}: DocumentDetailViewProps) {
  const queryClient = useQueryClient();
  const canEdit = hasWorkspaceRole(workspaceRole, "member");

  const docQuery = useQuery({
    queryKey: ["document-detail", workspaceId, documentId],
    queryFn: () => api.documents.get(workspaceId, documentId),
    refetchInterval: (query) => {
      const st = query.state.data?.document.processingStatus;
      return st === "pending" || st === "processing" ? 1200 : false;
    },
  });

  const doc = docQuery.data?.document;

  const foldersQuery = useQuery({
    queryKey: ["folders", workspaceId, doc?.projectId ?? "all"],
    queryFn: () => api.folders.list(workspaceId, doc?.projectId ?? undefined),
    enabled: docQuery.isSuccess,
  });

  const tagsQuery = useQuery({
    queryKey: ["tags", workspaceId],
    queryFn: () => api.tags.list(workspaceId),
  });

  const propsQuery = useQuery({
    queryKey: ["properties", workspaceId],
    queryFn: () => api.properties.list(workspaceId),
  });

  const [title, setTitle] = useState("");
  const [showExtracted, setShowExtracted] = useState(true);
  const [propDrafts, setPropDrafts] = useState<Record<string, string>>({});
  const { viewerTheme, setViewerTheme } = useViewerTheme();

  useEffect(() => {
    if (doc) {
      setTitle(doc.title);
      const nextDrafts: Record<string, string> = {};
      for (const p of doc.properties) {
        if (p.type === "number" || p.type === "currency") {
          nextDrafts[p.propertyId] =
            p.valueNumber !== null ? String(p.valueNumber) : "";
        } else if (p.type === "date") {
          nextDrafts[p.propertyId] =
            p.valueDate !== null
              ? new Date(p.valueDate).toISOString().slice(0, 10)
              : "";
        } else {
          nextDrafts[p.propertyId] = p.valueText ?? "";
        }
      }
      setPropDrafts(nextDrafts);
    }
  }, [doc]);

  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof api.documents.update>[2]) =>
      api.documents.update(workspaceId, documentId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["document-detail", workspaceId, documentId],
      });
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["tags", workspaceId] });
      onMutated();
    },
  });

  const reprocessMutation = useMutation({
    mutationFn: () => api.documents.reprocess(workspaceId, documentId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["document-detail", workspaceId, documentId],
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.documents.remove(workspaceId, documentId, false),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["tags", workspaceId] });
      onMutated();
      onBack();
    },
  });

  if (docQuery.isLoading) {
    return (
      <div className="p-8 text-center text-xs text-muted">
        Loading document...
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm font-medium">Document not found</p>
        <Button
          type="button"
          onClick={onBack}
          className="mt-3 rounded-md border border-border bg-canvas px-3 py-1.5 text-xs"
        >
          Back
        </Button>
      </div>
    );
  }

  const isMarkdownDoc =
    doc.docType === "markdown" ||
    doc.mimeType === "text/markdown" ||
    /\.(md|markdown)$/i.test(doc.originalFilename);

  if (isMarkdownDoc) {
    return (
      <MarkdownDocEditor
        workspaceId={workspaceId}
        workspaceName={workspaceName}
        workspaceRole={workspaceRole}
        doc={doc}
        allDocuments={allDocuments}
        projects={projects}
        folders={foldersQuery.data?.folders ?? []}
        workspaceTags={tagsQuery.data?.tags ?? []}
        workspaceProps={propsQuery.data?.properties ?? []}
        initialMode={initialEditorMode}
        onOpenDocument={onOpenDocument}
        onMovedToProject={onMovedToProject}
        onBack={onBack}
        onMutated={onMutated}
      />
    );
  }

  const inlineUrl = api.documents.contentUrl(workspaceId, doc.id, false);
  const downloadUrl = api.documents.contentUrl(workspaceId, doc.id, true);

  const flatFolders = flattenFolders(foldersQuery.data?.folders ?? []);
  const workspaceTags = tagsQuery.data?.tags ?? [];
  const workspaceProps = propsQuery.data?.properties ?? [];
  const assignedTagIds = new Set(doc.tags.map((t) => t.id));

  function toggleTag(tagId: string) {
    if (!canEdit) return;
    const next = new Set(assignedTagIds);
    if (next.has(tagId)) next.delete(tagId);
    else next.add(tagId);
    updateMutation.mutate({ tagIds: [...next] });
  }

  function saveProperty(prop: CustomPropertyDto, rawValue: string) {
    if (!canEdit) return;
    const trimmed = rawValue.trim();
    if (prop.type === "number" || prop.type === "currency") {
      const parsed = trimmed === "" ? null : Number(trimmed);
      if (parsed !== null && Number.isNaN(parsed)) return;
      updateMutation.mutate({
        properties: [{ propertyId: prop.id, valueNumber: parsed }],
      });
    } else if (prop.type === "date") {
      const ts = trimmed === "" ? null : Date.parse(`${trimmed}T00:00:00.000Z`);
      if (ts !== null && Number.isNaN(ts)) return;
      updateMutation.mutate({
        properties: [{ propertyId: prop.id, valueDate: ts }],
      });
    } else {
      updateMutation.mutate({
        properties: [
          { propertyId: prop.id, valueText: trimmed === "" ? null : trimmed },
        ],
      });
    }
  }

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-canvas text-muted hover:bg-subtle hover:text-primary"
            aria-label="Back to list"
          >
            <ArrowLeft size={14} />
          </button>
          <FileTypeIcon mimeType={doc.mimeType} />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-primary">
              {doc.title}
            </h1>
            <p className="truncate font-mono text-[11px] text-muted">
              {doc.originalFilename} · {formatBytes(doc.sizeBytes)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ViewerThemeToggle value={viewerTheme} onChange={setViewerTheme} />
          <a
            href={downloadUrl}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-subtle"
          >
            <DownloadSimple size={14} />
            <span>Download</span>
          </a>
          {canEdit && (
            <>
              <Button
                type="button"
                onClick={() => reprocessMutation.mutate()}
                disabled={reprocessMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-subtle"
              >
                <ArrowsClockwise size={14} />
                <span>Re-index</span>
              </Button>
              <Button
                type="button"
                onClick={() => deleteMutation.mutate()}
                className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
              >
                <Trash size={14} />
                <span>Trash</span>
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[1fr_340px]">
        <div
          className={`flex min-h-[420px] flex-col overflow-hidden rounded-lg border border-border shadow-2xs ${
            viewerTheme === "dark" ? "doc-theme-dark" : "doc-theme-light"
          }`}
        >
          <Suspense
            fallback={
              <div className="p-8 text-center text-xs text-muted">
                Loading file viewer...
              </div>
            }
          >
            <UniversalFileViewer
              doc={doc}
              inlineUrl={inlineUrl}
              downloadUrl={downloadUrl}
            />
          </Suspense>
        </div>

        <aside className="flex flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-canvas p-4">
          <div className="space-y-1.5">
            <label
              htmlFor="doc-title-input"
              className="block text-[11px] font-medium tracking-wider text-muted uppercase"
            >
              Title
            </label>
            <input
              id="doc-title-input"
              type="text"
              disabled={!canEdit}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => {
                if (canEdit && title.trim() && title.trim() !== doc.title) {
                  updateMutation.mutate({ title: title.trim() });
                }
              }}
              className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm text-primary disabled:opacity-70"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <label
                htmlFor="doc-status-select"
                className="block text-[11px] font-medium tracking-wider text-muted uppercase"
              >
                Status
              </label>
              <select
                id="doc-status-select"
                disabled={!canEdit}
                value={doc.status}
                onChange={(e) =>
                  updateMutation.mutate({
                    status: e.target.value as DocumentStatus,
                  })
                }
                className="w-full rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-primary"
              >
                {DOCUMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {DOCUMENT_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="doc-category-select"
                className="block text-[11px] font-medium tracking-wider text-muted uppercase"
              >
                Category
              </label>
              <select
                id="doc-category-select"
                disabled={!canEdit}
                value={doc.category}
                onChange={(e) =>
                  updateMutation.mutate({
                    category: e.target.value as DocCategory,
                  })
                }
                className="w-full rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-primary"
              >
                {DOC_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {DOC_CATEGORY_META[cat].shortLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {projects.length > 1 && (
            <div className="space-y-1.5">
              <label
                htmlFor="doc-project-select"
                className="block text-[11px] font-medium tracking-wider text-muted uppercase"
              >
                Project
              </label>
              <select
                id="doc-project-select"
                disabled={!canEdit}
                value={doc.projectId ?? ""}
                onChange={(e) => {
                  const nextProjectId = e.target.value;
                  if (!nextProjectId || nextProjectId === doc.projectId) return;
                  updateMutation.mutate(
                    { projectId: nextProjectId },
                    { onSuccess: () => onMovedToProject?.(nextProjectId) },
                  );
                }}
                className="w-full rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-primary"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="doc-folder-select"
              className="block text-[11px] font-medium tracking-wider text-muted uppercase"
            >
              Section
            </label>
            <select
              id="doc-folder-select"
              disabled={!canEdit}
              value={doc.folderId ?? ""}
              onChange={(e) =>
                updateMutation.mutate({
                  folderId: e.target.value === "" ? null : e.target.value,
                })
              }
              className="w-full rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-primary"
            >
              <option value="">Project Root</option>
              {flatFolders.map(({ folder, depth }) => (
                <option key={folder.id} value={folder.id}>
                  {"\u00A0\u00A0".repeat(depth)}
                  {depth > 0 ? "↳ " : ""}
                  {folder.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 border-t border-border pt-3">
            <div className="text-[11px] font-medium tracking-wider text-muted uppercase">
              Tags
            </div>
            {workspaceTags.length === 0 ? (
              <p className="text-xs leading-snug text-muted">
                No tags yet. Create one in the left sidebar (e.g.{" "}
                <span className="font-mono">auth</span>,{" "}
                <span className="font-mono">mvp</span>), then click it here to
                label this doc.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {workspaceTags.map((tag) => {
                    const active = assignedTagIds.has(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => toggleTag(tag.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs ${
                          active
                            ? "border-accent/50 bg-subtle font-medium text-primary"
                            : "border-border bg-surface text-muted hover:text-primary"
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: tag.color }}
                        />
                        <span>{tag.name}</span>
                        {active && <Check size={11} weight="bold" />}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-muted/80">
                  Click a tag to toggle it on this document.
                </p>
              </>
            )}
          </div>

          {workspaceProps.length > 0 && (
            <div className="space-y-2.5 border-t border-border pt-3">
              <div className="text-[11px] font-medium tracking-wider text-muted uppercase">
                Custom Properties
              </div>
              {workspaceProps.map((prop) => {
                const val = propDrafts[prop.id] ?? "";
                return (
                  <div key={prop.id} className="space-y-1">
                    <label className="block text-xs text-muted">
                      {prop.name}
                    </label>
                    <input
                      type={
                        prop.type === "date"
                          ? "date"
                          : prop.type === "number" || prop.type === "currency"
                            ? "number"
                            : "text"
                      }
                      disabled={!canEdit}
                      value={val}
                      onChange={(e) =>
                        setPropDrafts((prev) => ({
                          ...prev,
                          [prop.id]: e.target.value,
                        }))
                      }
                      onBlur={() => saveProperty(prop, val)}
                      className="w-full rounded-md border border-border bg-surface px-2.5 py-1 text-xs text-primary"
                    />
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2 border-t border-border pt-3 text-xs">
            <div className="text-[11px] font-medium tracking-wider text-muted uppercase">
              Asset Details
            </div>
            <dl className="space-y-1.5 font-mono text-[11px]">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">MIME</dt>
                <dd className="truncate text-primary">{doc.mimeType}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Size</dt>
                <dd className="text-primary">{formatBytes(doc.sizeBytes)}</dd>
              </div>
              {doc.pageCount !== null && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Pages</dt>
                  <dd className="text-primary">{doc.pageCount}</dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Added</dt>
                <dd className="text-primary">
                  {formatShortDate(doc.createdAt)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Index</dt>
                <dd className="inline-flex items-center gap-1 text-primary">
                  {(doc.processingStatus === "pending" ||
                    doc.processingStatus === "processing") && (
                    <CircleNotch size={11} className="animate-spin" />
                  )}
                  {doc.processingStatus}
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setShowExtracted((v) => !v)}
              className="flex w-full items-center justify-between text-[11px] font-medium tracking-wider text-muted uppercase hover:text-primary"
            >
              <span>Extracted Text (FTS5)</span>
              <span>{showExtracted ? "Hide" : "Show"}</span>
            </button>
            {showExtracted && (
              <div className="max-h-56 overflow-y-auto rounded-md border border-border bg-surface p-2.5 font-mono text-[11px] leading-relaxed text-muted whitespace-pre-wrap break-words">
                {doc.extractedText && doc.extractedText.trim().length > 0
                  ? doc.extractedText
                  : doc.processingStatus === "ready"
                    ? "No extractable text found in this file."
                    : doc.processingError ?? "Processing in background..."}
              </div>
            )}
          </div>
          <DocReferencesFooter
            workspaceId={workspaceId}
            workspaceRole={workspaceRole}
            doc={doc}
            allDocuments={allDocuments}
            onOpenDocument={onOpenDocument}
          />
        </aside>
      </div>
    </div>
  );
}
