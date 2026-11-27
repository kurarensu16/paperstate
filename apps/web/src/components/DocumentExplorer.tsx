import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
  type DocumentSummary,
  type FolderDto,
  type TagDto,
  type WorkspaceRole,
  hasWorkspaceRole,
} from "@paperstate/shared";
import {
  ArrowCounterClockwise,
  CircleNotch,
  File,
  FileAudio,
  FileCode,
  FileCsv,
  FileDoc,
  FileImage,
  FilePdf,
  FileText,
  FileVideo,
  FileXls,
  FileZip,
  FolderSimple,
  Plus,
  PresentationChart,
  Tag,
  Trash,
  UploadSimple,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import {
  DOC_CATEGORY_META,
  DOCUMENT_STATUS_META,
  formatShortDate,
} from "../lib/format";

interface DocumentExplorerProps {
  workspaceId: string;
  projectId: string;
  workspaceRole: WorkspaceRole;
  mode: "all" | "trash";
  folderId?: string | null;
  tagId?: string | null;
  tags?: TagDto[];
  activeFolder?: FolderDto | null;
  activeTag?: TagDto | null;
  onSelectTag?: (tagId: string | null) => void;
  onClearFilter?: () => void;
  onOpenDocument: (docId: string) => void;
  onRequestNewDoc: () => void;
  onRequestUpload: () => void;
  onDocumentsMutated: () => void;
}

export function FileTypeIcon({
  mimeType,
  filename,
  size = 17,
}: {
  mimeType: string;
  filename?: string;
  size?: number;
}) {
  const ext = filename?.split(".").pop()?.toLowerCase() ?? "";

  if (mimeType === "application/pdf" || ext === "pdf") {
    return (
      <FilePdf size={size} weight="duotone" className="shrink-0 text-rose-500" />
    );
  }
  if (
    mimeType.includes("wordprocessingml") ||
    mimeType === "application/msword" ||
    ext === "docx" ||
    ext === "doc"
  ) {
    return (
      <FileDoc size={size} weight="duotone" className="shrink-0 text-blue-500" />
    );
  }
  if (
    mimeType.includes("spreadsheet") ||
    mimeType === "application/vnd.ms-excel" ||
    ext === "xlsx" ||
    ext === "xls" ||
    ext === "ods"
  ) {
    return (
      <FileXls
        size={size}
        weight="duotone"
        className="shrink-0 text-emerald-500"
      />
    );
  }
  if (
    mimeType === "text/csv" ||
    mimeType === "text/tab-separated-values" ||
    ext === "csv" ||
    ext === "tsv"
  ) {
    return (
      <FileCsv
        size={size}
        weight="duotone"
        className="shrink-0 text-emerald-500"
      />
    );
  }
  if (
    mimeType.includes("presentationml") ||
    mimeType === "application/vnd.ms-powerpoint" ||
    ext === "pptx" ||
    ext === "ppt"
  ) {
    return (
      <PresentationChart
        size={size}
        weight="duotone"
        className="shrink-0 text-amber-500"
      />
    );
  }
  if (mimeType === "application/zip" || ext === "zip") {
    return (
      <FileZip
        size={size}
        weight="duotone"
        className="shrink-0 text-amber-600"
      />
    );
  }
  if (mimeType.startsWith("image/")) {
    return (
      <FileImage
        size={size}
        weight="duotone"
        className="shrink-0 text-sky-500"
      />
    );
  }
  if (mimeType.startsWith("video/")) {
    return (
      <FileVideo
        size={size}
        weight="duotone"
        className="shrink-0 text-purple-500"
      />
    );
  }
  if (mimeType.startsWith("audio/")) {
    return (
      <FileAudio
        size={size}
        weight="duotone"
        className="shrink-0 text-pink-500"
      />
    );
  }
  if (
    mimeType === "text/markdown" ||
    mimeType === "application/json" ||
    mimeType === "application/xml" ||
    mimeType === "text/html" ||
    ext === "md" ||
    ext === "markdown" ||
    ext === "json" ||
    ext === "xml" ||
    ext === "yaml" ||
    ext === "yml" ||
    ext === "html"
  ) {
    return (
      <FileCode
        size={size}
        weight="duotone"
        className="shrink-0 text-indigo-500"
      />
    );
  }
  if (mimeType.startsWith("text/")) {
    return (
      <FileText size={size} weight="duotone" className="shrink-0 text-muted" />
    );
  }
  return <File size={size} weight="duotone" className="shrink-0 text-muted" />;
}

export function DocumentExplorer({
  workspaceId,
  projectId,
  workspaceRole,
  mode,
  folderId,
  tagId,
  tags = [],
  activeFolder,
  activeTag,
  onSelectTag,
  onClearFilter,
  onOpenDocument,
  onRequestNewDoc,
  onRequestUpload,
  onDocumentsMutated,
}: DocumentExplorerProps) {
  const queryClient = useQueryClient();
  const canEdit = hasWorkspaceRole(workspaceRole, "member");
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | "all">(
    "all",
  );
  const [sort, setSort] = useState<"updated" | "newest" | "title">("updated");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const effectiveStatus =
    mode === "all" && statusFilter !== "all" ? statusFilter : undefined;

  const docsQuery = useQuery({
    queryKey: [
      "documents",
      workspaceId,
      projectId,
      mode,
      effectiveStatus ?? "all",
      folderId ?? "any",
      tagId ?? "any",
      sort,
    ],
    queryFn: () =>
      api.documents.list(workspaceId, {
        projectId,
        status: effectiveStatus,
        folderId: mode === "all" && folderId ? folderId : undefined,
        tagId: mode === "all" && tagId ? tagId : undefined,
        trashed: mode === "trash",
        sort,
      }),
    refetchInterval: (query) => {
      const list = query.state.data?.documents ?? [];
      const hasPending = list.some(
        (d) =>
          d.processingStatus === "pending" ||
          d.processingStatus === "processing",
      );
      return hasPending ? 1500 : false;
    },
  });

  const docs: DocumentSummary[] = docsQuery.data?.documents ?? [];

  useEffect(() => {
    setSelectedIndex(0);
  }, [workspaceId, mode, statusFilter, folderId, tagId]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (docs.length === 0) return;
      if (e.key === "j") {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, docs.length - 1));
      } else if (e.key === "k") {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" && mode !== "trash") {
        const doc = docs[selectedIndex];
        if (doc) {
          e.preventDefault();
          onOpenDocument(doc.id);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [docs, selectedIndex, mode, onOpenDocument]);

  const trashMutation = useMutation({
    mutationFn: ({ docId, permanent }: { docId: string; permanent: boolean }) =>
      api.documents.remove(workspaceId, docId, permanent),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["tags", workspaceId] });
      onDocumentsMutated();
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (docId: string) => api.documents.restore(workspaceId, docId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["tags", workspaceId] });
      onDocumentsMutated();
    },
  });

  const heading = activeFolder ? (
    <span className="inline-flex items-center gap-2">
      <FolderSimple size={18} weight="duotone" />
      <span>{activeFolder.name}</span>
    </span>
  ) : activeTag ? (
    <span className="inline-flex items-center gap-2">
      <Tag size={17} weight="fill" style={{ color: activeTag.color }} />
      <span>{activeTag.name}</span>
    </span>
  ) : mode === "trash" ? (
    "Trash"
  ) : (
    "All Docs & Assets"
  );

  const subtitle = activeFolder
    ? "New docs or uploads created here are placed into this section."
    : activeTag
      ? `Docs and assets tagged "${activeTag.name}".`
      : mode === "trash"
        ? "Soft-deleted docs. Restore them or permanently purge."
        : "Every Markdown spec, ADR, guide, and uploaded reference asset in this project.";

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">{heading}</h1>
            {(activeFolder || activeTag) && onClearFilter && (
              <button
                type="button"
                onClick={onClearFilter}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-2 py-0.5 text-[11px] text-muted hover:text-primary"
              >
                <X size={11} />
                <span>Clear filter</span>
              </button>
            )}
          </div>
          <p className="text-xs text-muted">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Sort documents"
            value={sort}
            onChange={(e) =>
              setSort(e.target.value as "updated" | "newest" | "title")
            }
            className="rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs text-primary"
          >
            <option value="updated">Recently updated</option>
            <option value="newest">Recently created</option>
            <option value="title">Title (A–Z)</option>
          </select>

          {canEdit && mode !== "trash" && (
            <>
              <Button
                type="button"
                onClick={onRequestUpload}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-subtle"
              >
                <UploadSimple size={13} />
                <span>Upload</span>
              </Button>
              <Button
                type="button"
                onClick={onRequestNewDoc}
                className="inline-flex items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90"
              >
                <Plus size={13} weight="bold" />
                <span>New Doc</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {mode === "all" && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["all", ...DOCUMENT_STATUSES] as const).map((status) => {
              const active = statusFilter === status;
              const meta =
                status === "all" ? null : DOCUMENT_STATUS_META[status];
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                    active
                      ? "border-accent/40 bg-subtle font-medium text-primary"
                      : "border-border bg-canvas text-muted hover:bg-subtle/60 hover:text-primary"
                  }`}
                >
                  {meta && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
                    />
                  )}
                  <span>{meta ? meta.label : "All"}</span>
                </button>
              );
            })}
          </div>

          {tags.length > 0 && onSelectTag && (
            <div className="flex items-center gap-1.5">
              <Tag size={13} className="text-muted" />
              <select
                aria-label="Filter by tag"
                value={tagId ?? ""}
                onChange={(e) => onSelectTag(e.target.value || null)}
                className="rounded-md border border-border bg-canvas px-2 py-1 text-xs text-primary"
              >
                <option value="">All tags</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {docsQuery.isLoading ? (
        <div className="rounded-lg border border-border bg-canvas p-8 text-center text-xs text-muted">
          Loading docs...
        </div>
      ) : docs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-canvas/60 px-6 py-14 text-center">
          <p className="text-sm font-medium text-primary">
            {mode === "trash"
              ? "Trash is empty"
              : activeFolder
                ? `No docs in "${activeFolder.name}" yet`
                : activeTag
                  ? `No docs tagged "${activeTag.name}"`
                  : "No project docs yet"}
          </p>
          <p className="mt-1 text-xs text-muted">
            {mode === "trash"
              ? "Deleted docs appear here before permanent removal."
              : "Create a structured Markdown spec from a template, or drop PDFs and diagrams anywhere."}
          </p>
          {canEdit && mode !== "trash" && (
            <div className="mt-4 flex justify-center gap-2">
              <Button
                type="button"
                onClick={onRequestNewDoc}
                className="inline-flex items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg"
              >
                <Plus size={14} weight="bold" />
                <span>New Doc</span>
              </Button>
              <Button
                type="button"
                onClick={onRequestUpload}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-primary"
              >
                <UploadSimple size={14} />
                <span>Upload Asset</span>
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-canvas">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-subtle/40 text-[11px] font-medium tracking-wider text-muted uppercase">
                <th className="px-3.5 py-2">Document</th>
                <th className="hidden px-3 py-2 sm:table-cell">Category</th>
                <th className="hidden px-3 py-2 lg:table-cell">Tags</th>
                <th className="px-3 py-2">State</th>
                <th className="hidden px-3 py-2 md:table-cell">Updated</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {docs.map((doc, idx) => {
                const statusMeta = DOCUMENT_STATUS_META[doc.status];
                const isSelected = idx === selectedIndex;
                return (
                  <tr
                    key={doc.id}
                    onClick={() => {
                      setSelectedIndex(idx);
                      if (mode !== "trash") onOpenDocument(doc.id);
                    }}
                    className={`group transition-colors ${
                      mode !== "trash" ? "cursor-pointer" : ""
                    } ${isSelected ? "bg-subtle/70" : "hover:bg-subtle/40"}`}
                  >
                    <td className="px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {doc.docType === "markdown" ? (
                          <FileText
                            size={17}
                            weight="duotone"
                            className="shrink-0 text-accent"
                          />
                        ) : (
                          <FileTypeIcon mimeType={doc.mimeType} />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium text-primary">
                              {doc.title}
                            </span>
                            {(doc.processingStatus === "pending" ||
                              doc.processingStatus === "processing") && (
                              <span className="inline-flex items-center gap-1 rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted">
                                <CircleNotch
                                  size={10}
                                  className="animate-spin"
                                />
                                indexing
                              </span>
                            )}
                            {doc.processingStatus === "failed" && (
                              <span
                                title={doc.processingError ?? "Extraction failed"}
                                className="inline-flex items-center gap-1 rounded bg-rose-500/10 px-1.5 py-0.5 font-mono text-[10px] text-rose-500"
                              >
                                <WarningCircle size={10} />
                                index failed
                              </span>
                            )}
                          </div>
                          <div className="truncate font-mono text-[11px] text-muted">
                            {doc.originalFilename}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="hidden px-3 py-2.5 sm:table-cell">
                      <span className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-muted">
                        {DOC_CATEGORY_META[doc.category].shortLabel}
                      </span>
                    </td>

                    <td className="hidden px-3 py-2.5 lg:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {doc.tags.map((t) => {
                          const isFiltered = tagId === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              title={
                                isFiltered
                                  ? `Clear "${t.name}" filter`
                                  : `Filter by "${t.name}"`
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTag?.(isFiltered ? null : t.id);
                              }}
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] transition-colors ${
                                isFiltered
                                  ? "border-accent/50 bg-subtle font-medium text-primary"
                                  : "border-border bg-canvas text-muted hover:border-accent/40 hover:text-primary"
                              }`}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: t.color }}
                              />
                              {t.name}
                            </button>
                          );
                        })}
                      </div>
                    </td>

                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2 py-0.5 text-xs text-muted">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                        />
                        {statusMeta.label}
                      </span>
                    </td>

                    <td className="hidden px-3 py-2.5 font-mono text-xs text-muted md:table-cell">
                      {formatShortDate(doc.updatedAt)}
                    </td>

                    <td
                      className="px-3 py-2.5 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canEdit && mode === "trash" ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => restoreMutation.mutate(doc.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-2 py-1 text-xs text-primary hover:bg-subtle"
                          >
                            <ArrowCounterClockwise size={13} />
                            <span>Restore</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Permanently delete "${doc.title}"?`,
                                )
                              ) {
                                trashMutation.mutate({
                                  docId: doc.id,
                                  permanent: true,
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-1 text-xs text-white hover:bg-rose-700"
                          >
                            <Trash size={13} />
                            <span>Purge</span>
                          </button>
                        </div>
                      ) : canEdit ? (
                        <button
                          type="button"
                          onClick={() =>
                            trashMutation.mutate({
                              docId: doc.id,
                              permanent: false,
                            })
                          }
                          title="Move to trash"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted opacity-0 transition-opacity group-hover:opacity-100 hover:bg-rose-500/10 hover:text-rose-500"
                        >
                          <Trash size={14} />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
