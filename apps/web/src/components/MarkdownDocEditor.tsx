import {
  type CustomPropertyDto,
  DOC_CATEGORIES,
  DOCUMENT_STATUSES,
  type DocCategory,
  type DocumentDetail,
  type DocumentStatus,
  type DocumentSummary,
  type FolderDto,
  type ProjectSummary,
  type TagDto,
  type WorkspaceRole,
  hasWorkspaceRole,
} from "@paperstate/shared";
import {
  ArrowLeft,
  Check,
  ClockCounterClockwise,
  Code,
  Columns,
  Copy,
  DownloadSimple,
  Eye,
  Graph,
  LinkSimple,
  ListChecks,
  PencilSimple,
  SlidersHorizontal,
  Table,
  TextHTwo,
  Trash,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import {
  DOC_CATEGORY_META,
  DOCUMENT_STATUS_META,
  formatBytes,
  formatShortDate,
} from "../lib/format";
import { DocReferencesFooter } from "./DocReferencesFooter";
import { MarkdownPreview, extractHeadings } from "./MarkdownPreview";
import { SnapshotHistoryDialog } from "./SnapshotHistoryDialog";
import { ViewerThemeToggle, useViewerTheme } from "./ViewerThemeToggle";

interface MarkdownDocEditorProps {
  workspaceId: string;
  workspaceName: string;
  workspaceRole: WorkspaceRole;
  doc: DocumentDetail;
  allDocuments: DocumentSummary[];
  projects?: ProjectSummary[];
  folders: FolderDto[];
  workspaceTags: TagDto[];
  workspaceProps: CustomPropertyDto[];
  initialMode?: "read" | "split" | "write";
  onOpenDocument: (docId: string) => void;
  onMovedToProject?: (projectId: string) => void;
  onBack: () => void;
  onMutated: () => void;
}

export function MarkdownDocEditor({
  workspaceId,
  workspaceName,
  workspaceRole,
  doc,
  allDocuments,
  projects = [],
  folders,
  workspaceTags,
  workspaceProps,
  initialMode,
  onOpenDocument,
  onMovedToProject,
  onBack,
  onMutated,
}: MarkdownDocEditorProps) {
  const queryClient = useQueryClient();
  const canEdit = hasWorkspaceRole(workspaceRole, "member");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [viewMode, setViewMode] = useState<"read" | "split" | "write">(
    initialMode ?? (canEdit ? "split" : "read"),
  );
  const { viewerTheme, setViewerTheme } = useViewerTheme();
  const [showInspector, setShowInspector] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.extractedText ?? "");
  const [pastingImage, setPastingImage] = useState(false);
  const [copied, setCopied] = useState(false);
  const [propDrafts, setPropDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setTitle(doc.title);
    setContent(doc.extractedText ?? "");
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
  }, [doc.id]);

  const isDirty =
    title.trim() !== doc.title || content !== (doc.extractedText ?? "");

  const saveMutation = useMutation({
    mutationFn: (payload: Parameters<typeof api.documents.update>[2]) =>
      api.documents.update(workspaceId, doc.id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["document-detail", workspaceId, doc.id],
      });
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["tags", workspaceId] });
      onMutated();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.documents.remove(workspaceId, doc.id, false),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["tags", workspaceId] });
      onMutated();
      onBack();
    },
  });

  const saveNow = useCallback(() => {
    if (!canEdit || !isDirty) return;
    saveMutation.mutate({
      title: title.trim() || doc.title,
      content,
    });
  }, [canEdit, isDirty, saveMutation, title, doc.title, content]);

  useEffect(() => {
    if (!canEdit || !isDirty) return;
    const timer = setTimeout(() => {
      saveNow();
    }, 1400);
    return () => clearTimeout(timer);
  }, [canEdit, isDirty, saveNow]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveNow();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveNow]);

  const headings = useMemo(() => extractHeadings(content), [content]);
  const assignedTagIds = new Set(doc.tags.map((t) => t.id));
  const sectionName =
    folders.find((f) => f.id === doc.folderId)?.name ?? "Project Root";

  function handleNavigateWikiTitle(targetTitle: string) {
    const normalized = targetTitle.trim().toLowerCase();
    const match = allDocuments.find(
      (d) => d.title.trim().toLowerCase() === normalized,
    );
    if (match) {
      onOpenDocument(match.id);
    }
  }

  function insertSnippet(snippet: string) {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}\n${snippet}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = `${content.slice(0, start)}${snippet}${content.slice(end)}`;
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + snippet.length;
      el.setSelectionRange(cursor, cursor);
    });
  }

  async function uploadInlineImage(file: File) {
    if (!canEdit) return;
    setPastingImage(true);
    const stamp = new Date()
      .toISOString()
      .replace(/[-:T.Z]/g, "")
      .slice(0, 14);
    const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
    const namedFile =
      file.name && file.name !== "image.png"
        ? file
        : new File([file], `screenshot-${stamp}.${ext}`, {
            type: file.type || "image/png",
          });

    const placeholder = `![Uploading ${namedFile.name}...](uploading)`;
    insertSnippet(`\n${placeholder}\n`);

    try {
      const { document: uploaded } = await api.documents.upload(
        workspaceId,
        namedFile,
        {
          folderId: doc.folderId ?? undefined,
          allowDuplicate: true,
        },
      );
      const imageUrl = api.documents.contentUrl(workspaceId, uploaded.id, false);
      setContent((prev) =>
        prev.replace(placeholder, `![${uploaded.title}](${imageUrl})`),
      );
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["auth-me"] });
    } catch {
      setContent((prev) =>
        prev.replace(placeholder, `<!-- Failed to upload ${namedFile.name} -->`),
      );
    } finally {
      setPastingImage(false);
    }
  }

  function toggleTag(tagId: string) {
    if (!canEdit) return;
    const next = new Set(assignedTagIds);
    if (next.has(tagId)) next.delete(tagId);
    else next.add(tagId);
    saveMutation.mutate({ tagIds: [...next] });
  }

  function saveProperty(prop: CustomPropertyDto, rawValue: string) {
    if (!canEdit) return;
    const trimmed = rawValue.trim();
    if (prop.type === "number" || prop.type === "currency") {
      const parsed = trimmed === "" ? null : Number(trimmed);
      if (parsed !== null && Number.isNaN(parsed)) return;
      saveMutation.mutate({
        properties: [{ propertyId: prop.id, valueNumber: parsed }],
      });
    } else if (prop.type === "date") {
      const ts = trimmed === "" ? null : Date.parse(`${trimmed}T00:00:00.000Z`);
      if (ts !== null && Number.isNaN(ts)) return;
      saveMutation.mutate({
        properties: [{ propertyId: prop.id, valueDate: ts }],
      });
    } else {
      saveMutation.mutate({
        properties: [
          { propertyId: prop.id, valueText: trimmed === "" ? null : trimmed },
        ],
      });
    }
  }

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Top Document Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-canvas text-muted hover:bg-subtle hover:text-primary"
            aria-label="Back"
          >
            <ArrowLeft size={14} />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
              <span>{workspaceName}</span>
              <span>/</span>
              <span>{sectionName}</span>
              <span>·</span>
              <span>{DOC_CATEGORY_META[doc.category].shortLabel}</span>
            </div>
            <input
              type="text"
              disabled={!canEdit}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={saveNow}
              className="w-full bg-transparent text-base font-semibold tracking-tight text-primary outline-none disabled:opacity-90"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[11px] text-muted">
            {saveMutation.isPending
              ? "Saving..."
              : isDirty
                ? "Unsaved"
                : "Saved"}
          </span>

          {/* Mode Toggle */}
          <div className="inline-flex rounded-md border border-border bg-canvas p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("read")}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 ${
                viewMode === "read"
                  ? "bg-surface font-medium text-primary shadow-2xs"
                  : "text-muted hover:text-primary"
              }`}
            >
              <Eye size={13} />
              <span>Read</span>
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode("split")}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 ${
                    viewMode === "split"
                      ? "bg-surface font-medium text-primary shadow-2xs"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  <Columns size={13} />
                  <span>Split</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("write")}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 ${
                    viewMode === "write"
                      ? "bg-surface font-medium text-primary shadow-2xs"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  <PencilSimple size={13} />
                  <span>Write</span>
                </button>
              </>
            )}
          </div>

          <ViewerThemeToggle value={viewerTheme} onChange={setViewerTheme} />

          <select
            aria-label="Document status"
            disabled={!canEdit}
            value={doc.status}
            onChange={(e) =>
              saveMutation.mutate({ status: e.target.value as DocumentStatus })
            }
            className="rounded-md border border-border bg-canvas px-2 py-1.5 text-xs text-primary"
          >
            {DOCUMENT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {DOCUMENT_STATUS_META[st].label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              saveNow();
              setHistoryOpen(true);
            }}
            title="Revision snapshots & diff history"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-canvas px-2 text-xs text-muted hover:bg-subtle hover:text-primary"
          >
            <ClockCounterClockwise size={13} />
            <span className="hidden sm:inline">Snapshots</span>
          </button>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(content);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            title="Copy Markdown"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-canvas px-2 text-xs text-muted hover:bg-subtle hover:text-primary"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>

          <a
            href={api.documents.contentUrl(workspaceId, doc.id, true)}
            title="Download .md"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-canvas text-muted hover:bg-subtle hover:text-primary"
          >
            <DownloadSimple size={14} />
          </a>

          <button
            type="button"
            onClick={() => setShowInspector((v) => !v)}
            title="Document metadata & tags"
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs ${
              showInspector
                ? "border-accent/50 bg-subtle text-primary"
                : "border-border bg-canvas text-muted hover:bg-subtle hover:text-primary"
            }`}
          >
            <SlidersHorizontal size={13} />
            <span className="hidden sm:inline">Details</span>
          </button>
        </div>
      </div>

      {/* Editor + Preview + Optional Right Rail */}
      <div className="flex min-h-0 flex-1 gap-4 overflow-hidden">
        <div
          className={`grid min-h-0 flex-1 gap-4 overflow-hidden rounded-lg ${
            viewMode === "split" ? "lg:grid-cols-2" : "grid-cols-1"
          } ${viewerTheme === "dark" ? "doc-theme-dark" : "doc-theme-light"}`}
        >
          {viewMode !== "read" && canEdit && (
            <div className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-canvas">
              <div className="flex flex-wrap items-center gap-1 border-b border-border bg-subtle/40 px-2.5 py-1.5 text-[11px] text-muted">
                <button
                  type="button"
                  onClick={() => insertSnippet("\n## Section Heading\n")}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-primary"
                >
                  <TextHTwo size={13} />
                  <span>Heading</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertSnippet(
                      "\n| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n",
                    )
                  }
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-primary"
                >
                  <Table size={13} />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertSnippet("\n```ts\n// code snippet\n```\n")
                  }
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-primary"
                >
                  <Code size={13} />
                  <span>Code</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertSnippet(
                      "\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n",
                    )
                  }
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-primary"
                >
                  <Graph size={13} />
                  <span>Mermaid</span>
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet("\n- [ ] Action item\n")}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-primary"
                >
                  <ListChecks size={13} />
                  <span>Checklist</span>
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet("[[System Architecture]]")}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-primary"
                  title="Insert internal [[Doc Title]] reference"
                >
                  <LinkSimple size={13} />
                  <span>[[Link]]</span>
                </button>
              </div>

              <textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onPaste={(e) => {
                  const items = e.clipboardData?.items;
                  if (!items) return;
                  for (const item of items) {
                    if (item.type.startsWith("image/")) {
                      const file = item.getAsFile();
                      if (file) {
                        e.preventDefault();
                        void uploadInlineImage(file);
                        return;
                      }
                    }
                  }
                }}
                onDrop={(e) => {
                  const dropped = Array.from(e.dataTransfer.files).find((f) =>
                    f.type.startsWith("image/"),
                  );
                  if (dropped) {
                    e.preventDefault();
                    e.stopPropagation();
                    void uploadInlineImage(dropped);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Tab") {
                    e.preventDefault();
                    insertSnippet("  ");
                  }
                }}
                placeholder="Write project documentation in Markdown... (Tip: Ctrl+V pastes screenshots inline)"
                className="min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-xs leading-6 text-primary outline-none placeholder:text-muted"
              />
              {pastingImage && (
                <div className="border-t border-border bg-subtle/40 px-3 py-1 font-mono text-[11px] text-muted">
                  Uploading pasted screenshot into project assets...
                </div>
              )}
            </div>
          )}

          {viewMode !== "write" && (
            <div className="min-h-0 overflow-y-auto rounded-lg border border-border bg-surface px-7 py-6">
              <div className="mx-auto max-w-3xl">
                <MarkdownPreview
                  content={content}
                  onNavigateWikiTitle={handleNavigateWikiTitle}
                />
                <DocReferencesFooter
                  workspaceId={workspaceId}
                  workspaceRole={workspaceRole}
                  doc={doc}
                  allDocuments={allDocuments}
                  onOpenDocument={onOpenDocument}
                />
              </div>
            </div>
          )}
        </div>

        {/* Right Rail: Table of Contents (Read mode) OR Details Inspector */}
        {showInspector ? (
          <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-canvas p-4">
            <div className="space-y-1.5">
              <label
                htmlFor="md-category"
                className="block text-[11px] font-medium tracking-wider text-muted uppercase"
              >
                Category
              </label>
              <select
                id="md-category"
                disabled={!canEdit}
                value={doc.category}
                onChange={(e) =>
                  saveMutation.mutate({
                    category: e.target.value as DocCategory,
                  })
                }
                className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-primary"
              >
                {DOC_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {DOC_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>

            {projects.length > 1 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="md-project"
                  className="block text-[11px] font-medium tracking-wider text-muted uppercase"
                >
                  Project
                </label>
                <select
                  id="md-project"
                  disabled={!canEdit}
                  value={doc.projectId ?? ""}
                  onChange={(e) => {
                    const nextProjectId = e.target.value;
                    if (!nextProjectId || nextProjectId === doc.projectId) return;
                    saveMutation.mutate(
                      { projectId: nextProjectId },
                      { onSuccess: () => onMovedToProject?.(nextProjectId) },
                    );
                  }}
                  className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-primary"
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
                htmlFor="md-section"
                className="block text-[11px] font-medium tracking-wider text-muted uppercase"
              >
                Section
              </label>
              <select
                id="md-section"
                disabled={!canEdit}
                value={doc.folderId ?? ""}
                onChange={(e) =>
                  saveMutation.mutate({
                    folderId: e.target.value === "" ? null : e.target.value,
                  })
                }
                className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-primary"
              >
                <option value="">Project Root</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 border-t border-border pt-3">
              <div className="text-[11px] font-medium tracking-wider text-muted uppercase">
                Tags
              </div>
              {workspaceTags.length === 0 ? (
                <p className="text-xs text-muted">No tags in project yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {workspaceTags.map((tag) => {
                    const active = assignedTagIds.has(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => toggleTag(tag.id)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs ${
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
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {workspaceProps.length > 0 && (
              <div className="space-y-2 border-t border-border pt-3">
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
                            : prop.type === "number" ||
                                prop.type === "currency"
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

            <div className="space-y-1.5 border-t border-border pt-3 font-mono text-[11px] text-muted">
              <div className="flex justify-between">
                <span>File</span>
                <span className="truncate text-primary">
                  {doc.originalFilename}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Size</span>
                <span className="text-primary">
                  {formatBytes(doc.sizeBytes)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Updated</span>
                <span className="text-primary">
                  {formatShortDate(doc.updatedAt)}
                </span>
              </div>
            </div>

            {canEdit && (
              <div className="mt-auto border-t border-border pt-3">
                <Button
                  type="button"
                  onClick={() => deleteMutation.mutate()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                >
                  <Trash size={13} />
                  <span>Move to Trash</span>
                </Button>
              </div>
            )}
          </aside>
        ) : (
          viewMode === "read" &&
          headings.length > 0 && (
            <aside className="hidden w-56 shrink-0 overflow-y-auto rounded-lg border border-border bg-canvas p-3.5 xl:block">
              <div className="mb-2 text-[11px] font-medium tracking-wider text-muted uppercase">
                On this page
              </div>
              <nav className="space-y-1">
                {headings.map((h, i) => (
                  <a
                    key={`${h.id}-${i}`}
                    href={`#${h.id}`}
                    style={{ paddingLeft: `${(h.level - 1) * 10}px` }}
                    className="block truncate text-xs text-muted hover:text-primary"
                  >
                    {h.text}
                  </a>
                ))}
              </nav>
            </aside>
          )
        )}
      </div>

      <SnapshotHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        workspaceId={workspaceId}
        workspaceRole={workspaceRole}
        documentId={doc.id}
        currentContent={content}
        onRestored={(restored) => {
          setTitle(restored.title);
          setContent(restored.extractedText ?? "");
          onMutated();
        }}
      />
    </div>
  );
}
