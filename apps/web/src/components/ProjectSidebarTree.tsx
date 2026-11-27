import {
  type DocumentSummary,
  type FolderDto,
  SWATCH_COLORS,
  type TagDto,
  type WorkspaceRole,
  hasWorkspaceRole,
} from "@paperstate/shared";
import {
  CaretDown,
  CaretRight,
  FileText,
  FolderOpen,
  FolderSimple,
  Plus,
  Tag,
  Trash,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import { FileTypeIcon } from "./DocumentExplorer";

interface ProjectSidebarTreeProps {
  workspaceId: string;
  projectId: string;
  workspaceRole: WorkspaceRole;
  folders: FolderDto[];
  documents: DocumentSummary[];
  tags: TagDto[];
  openDocumentId: string | null;
  selectedFolderId: string | null;
  selectedTagId: string | null;
  onOpenDocument: (docId: string) => void;
  onSelectFolder: (folderId: string | null) => void;
  onSelectTag: (tagId: string | null) => void;
  onNewDocInFolder: (folderId: string | null) => void;
}

export function ProjectSidebarTree({
  workspaceId,
  projectId,
  workspaceRole,
  folders,
  documents,
  tags,
  openDocumentId,
  selectedFolderId,
  selectedTagId,
  onOpenDocument,
  onSelectFolder,
  onSelectTag,
  onNewDocInFolder,
}: ProjectSidebarTreeProps) {
  const queryClient = useQueryClient();
  const canEdit = hasWorkspaceRole(workspaceRole, "member");

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [creatingFolderParent, setCreatingFolderParent] = useState<
    string | null | undefined
  >(undefined);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingTag, setCreatingTag] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState<string>(SWATCH_COLORS[5].hex);
  const [dragItem, setDragItem] = useState<{
    kind: "doc" | "folder";
    id: string;
    currentParentId: string | null;
  } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | "root" | null>(null);

  const createFolderMutation = useMutation({
    mutationFn: () =>
      api.folders.create(workspaceId, {
        projectId,
        name: newFolderName.trim(),
        parentId: creatingFolderParent ?? null,
      }),
    onSuccess: (res) => {
      if (creatingFolderParent) {
        setExpanded((prev) => ({ ...prev, [creatingFolderParent]: true }));
      }
      setExpanded((prev) => ({ ...prev, [res.folder.id]: true }));
      setNewFolderName("");
      setCreatingFolderParent(undefined);
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
    },
  });

  const moveDocMutation = useMutation({
    mutationFn: ({
      docId,
      folderId,
    }: {
      docId: string;
      folderId: string | null;
    }) => api.documents.update(workspaceId, docId, { folderId }),
    onSuccess: (_res, vars) => {
      if (vars.folderId) {
        setExpanded((prev) => ({ ...prev, [vars.folderId!]: true }));
      }
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
      queryClient.invalidateQueries({
        queryKey: ["document-detail", workspaceId, vars.docId],
      });
    },
  });

  const moveFolderMutation = useMutation({
    mutationFn: ({
      folderId,
      parentId,
    }: {
      folderId: string;
      parentId: string | null;
    }) => api.folders.update(workspaceId, folderId, { parentId }),
    onSuccess: (_res, vars) => {
      if (vars.parentId) {
        setExpanded((prev) => ({ ...prev, [vars.parentId!]: true }));
      }
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
    },
  });

  const folderParentMap = new Map(folders.map((f) => [f.id, f.parentId]));
  function isDescendantFolder(folderId: string, candidateParentId: string) {
    let cursor: string | null | undefined = candidateParentId;
    while (cursor) {
      if (cursor === folderId) return true;
      cursor = folderParentMap.get(cursor);
    }
    return false;
  }

  function handleDropInto(targetFolderId: string | null) {
    if (!canEdit || !dragItem) return;
    const item = dragItem;
    setDragItem(null);
    setDropTarget(null);

    if (item.currentParentId === targetFolderId) return;

    if (item.kind === "doc") {
      moveDocMutation.mutate({ docId: item.id, folderId: targetFolderId });
    } else if (item.kind === "folder") {
      if (
        targetFolderId === item.id ||
        (targetFolderId && isDescendantFolder(item.id, targetFolderId))
      ) {
        return;
      }
      moveFolderMutation.mutate({ folderId: item.id, parentId: targetFolderId });
    }
  }

  const deleteFolderMutation = useMutation({
    mutationFn: (folderId: string) => api.folders.remove(workspaceId, folderId),
    onSuccess: (_res, folderId) => {
      if (selectedFolderId === folderId) onSelectFolder(null);
      queryClient.invalidateQueries({ queryKey: ["folders", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
    },
  });

  const createTagMutation = useMutation({
    mutationFn: () =>
      api.tags.create(workspaceId, {
        name: newTagName.trim(),
        color: newTagColor,
      }),
    onSuccess: () => {
      setNewTagName("");
      setCreatingTag(false);
      queryClient.invalidateQueries({ queryKey: ["tags", workspaceId] });
    },
  });

  const deleteTagMutation = useMutation({
    mutationFn: (tagId: string) => api.tags.remove(workspaceId, tagId),
    onSuccess: (_res, tagId) => {
      if (selectedTagId === tagId) onSelectTag(null);
      queryClient.invalidateQueries({ queryKey: ["tags", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
    },
  });

  const folderChildren = new Map<string | null, FolderDto[]>();
  for (const f of folders) {
    const list = folderChildren.get(f.parentId) ?? [];
    list.push(f);
    folderChildren.set(f.parentId, list);
  }

  const docsByFolder = new Map<string | null, DocumentSummary[]>();
  for (const doc of documents) {
    const list = docsByFolder.get(doc.folderId) ?? [];
    list.push(doc);
    docsByFolder.set(doc.folderId, list);
  }

  function renderDocItem(doc: DocumentSummary, depth: number) {
    const isActive = openDocumentId === doc.id;
    const isMarkdown = doc.docType === "markdown";
    const isDraggingThis = dragItem?.kind === "doc" && dragItem.id === doc.id;
    return (
      <button
        key={doc.id}
        type="button"
        draggable={canEdit}
        onDragStart={(e) => {
          if (!canEdit) return;
          e.stopPropagation();
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("application/x-paperstate-doc", doc.id);
          setDragItem({
            kind: "doc",
            id: doc.id,
            currentParentId: doc.folderId ?? null,
          });
        }}
        onDragEnd={() => {
          setDragItem(null);
          setDropTarget(null);
        }}
        onClick={() => onOpenDocument(doc.id)}
        style={{ paddingLeft: `${18 + depth * 12}px` }}
        className={`flex w-full items-center gap-2 rounded-md py-1 pr-2 text-left text-[13px] transition-colors ${
          isDraggingThis ? "opacity-45" : ""
        } ${
          isActive
            ? "bg-subtle font-medium text-primary"
            : "text-muted hover:bg-subtle/60 hover:text-primary"
        }`}
      >
        {isMarkdown ? (
          <FileText
            size={14}
            weight={isActive ? "fill" : "regular"}
            className="shrink-0"
          />
        ) : (
          <FileTypeIcon
            mimeType={doc.mimeType}
            filename={doc.originalFilename}
            size={14}
          />
        )}
        <span className="truncate">{doc.title}</span>
      </button>
    );
  }

  function renderSections(parentId: string | null, depth: number) {
    const nodes = folderChildren.get(parentId) ?? [];
    return nodes.map((folder) => {
      const subFolders = folderChildren.get(folder.id) ?? [];
      const folderDocs = docsByFolder.get(folder.id) ?? [];
      const isExpanded = expanded[folder.id] ?? true;
      const isSelected = selectedFolderId === folder.id && !openDocumentId;
      const isDropOver = dropTarget === folder.id;
      const isDraggingThis =
        dragItem?.kind === "folder" && dragItem.id === folder.id;

      return (
        <div key={folder.id}>
          <div
            draggable={canEdit}
            onDragStart={(e) => {
              if (!canEdit) return;
              e.stopPropagation();
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("application/x-paperstate-folder", folder.id);
              setDragItem({
                kind: "folder",
                id: folder.id,
                currentParentId: folder.parentId ?? null,
              });
            }}
            onDragEnd={() => {
              setDragItem(null);
              setDropTarget(null);
            }}
            onDragOver={(e) => {
              if (!canEdit || !dragItem) return;
              if (
                dragItem.kind === "folder" &&
                (dragItem.id === folder.id ||
                  isDescendantFolder(dragItem.id, folder.id))
              ) {
                return;
              }
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "move";
              if (dropTarget !== folder.id) setDropTarget(folder.id);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null))
                return;
              if (dropTarget === folder.id) setDropTarget(null);
            }}
            onDrop={(e) => {
              if (!dragItem) return;
              e.preventDefault();
              e.stopPropagation();
              handleDropInto(folder.id);
            }}
            style={{ paddingLeft: `${6 + depth * 12}px` }}
            className={`group flex items-center gap-1 rounded-md py-1 pr-1 text-[13px] transition-colors ${
              isDraggingThis ? "opacity-45" : ""
            } ${
              isDropOver
                ? "bg-accent/15 text-primary ring-1 ring-accent"
                : isSelected
                  ? "bg-subtle font-medium text-primary"
                  : "text-muted hover:bg-subtle/60 hover:text-primary"
            }`}
          >
            <button
              type="button"
              onClick={() =>
                setExpanded((prev) => ({
                  ...prev,
                  [folder.id]: !isExpanded,
                }))
              }
              aria-label="Toggle section"
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded hover:bg-surface"
            >
              {isExpanded ? <CaretDown size={11} /> : <CaretRight size={11} />}
            </button>

            <button
              type="button"
              onClick={() => onSelectFolder(folder.id)}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium"
            >
              {isExpanded ? (
                <FolderOpen size={14} weight="duotone" className="shrink-0" />
              ) : (
                <FolderSimple size={14} weight="duotone" className="shrink-0" />
              )}
              <span className="truncate">{folder.name}</span>
            </button>

            {canEdit && (
              <span className="hidden items-center gap-0.5 group-hover:flex">
                <button
                  type="button"
                  title="New doc in section"
                  onClick={() => onNewDocInFolder(folder.id)}
                  className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-surface hover:text-primary"
                >
                  <Plus size={11} weight="bold" />
                </button>
                <button
                  type="button"
                  title="Delete section"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Delete section "${folder.name}"? Docs inside move to Project Root.`,
                      )
                    ) {
                      deleteFolderMutation.mutate(folder.id);
                    }
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash size={11} />
                </button>
              </span>
            )}
          </div>

          {isExpanded && (
            <div className="space-y-0.5">
              {subFolders.length > 0 && renderSections(folder.id, depth + 1)}
              {folderDocs.map((doc) => renderDocItem(doc, depth + 1))}
            </div>
          )}
        </div>
      );
    });
  }

  const rootDocs = docsByFolder.get(null) ?? [];

  return (
    <div className="mt-4 flex-1 space-y-5 overflow-y-auto pr-0.5">
      {/* Unified Sections & Docs Tree */}
      <div
        onDragOver={(e) => {
          if (!canEdit || !dragItem || dragItem.currentParentId === null) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (dropTarget !== "root") setDropTarget("root");
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          if (dropTarget === "root") setDropTarget(null);
        }}
        onDrop={(e) => {
          if (!dragItem || dragItem.currentParentId === null) return;
          e.preventDefault();
          handleDropInto(null);
        }}
        className={`rounded-md transition-colors ${
          dropTarget === "root" ? "bg-accent/10 ring-1 ring-accent/60" : ""
        }`}
      >
        <div className="mb-1 flex items-center justify-between px-2">
          <span className="text-[11px] font-medium tracking-wider text-muted uppercase">
            {dragItem && dragItem.currentParentId !== null
              ? "Drop to move to Root"
              : "Docs & Sections"}
          </span>
          {canEdit && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setCreatingFolderParent(null)}
                title="New section"
                className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-subtle hover:text-primary"
              >
                <FolderSimple size={12} weight="bold" />
              </button>
              <button
                type="button"
                onClick={() => onNewDocInFolder(null)}
                title="New document"
                className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-subtle hover:text-primary"
              >
                <Plus size={12} weight="bold" />
              </button>
            </div>
          )}
        </div>

        {creatingFolderParent === null && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newFolderName.trim()) createFolderMutation.mutate();
            }}
            className="mb-1.5 px-2"
          >
            <input
              type="text"
              autoFocus
              placeholder="Section name (e.g. Specs, ADRs)..."
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setCreatingFolderParent(undefined);
                  setNewFolderName("");
                }
              }}
              onBlur={() => {
                if (!newFolderName.trim()) setCreatingFolderParent(undefined);
              }}
              className="w-full rounded border border-accent bg-surface px-2 py-1 text-xs text-primary outline-none"
            />
          </form>
        )}

        <div className="space-y-0.5">
          {renderSections(null, 0)}
          {rootDocs.map((doc) => renderDocItem(doc, 0))}
          {folders.length === 0 && rootDocs.length === 0 && (
            <p className="px-2 py-1 text-xs text-muted">
              No docs yet — click + to draft from a template.
            </p>
          )}
        </div>
      </div>

      {/* Tags Filter */}
      <div>
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span
            className="text-[11px] font-medium tracking-wider text-muted uppercase"
            title="Tags label docs across folders (e.g. auth, mvp, v1.0). Assign them inside any doc's Details panel."
          >
            Tags
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={() => setCreatingTag((v) => !v)}
              title="New tag (e.g. auth, mvp, v1.0)"
              className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-subtle hover:text-primary"
            >
              <Plus size={12} weight="bold" />
            </button>
          )}
        </div>

        {creatingTag && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newTagName.trim()) createTagMutation.mutate();
            }}
            className="mb-2 space-y-2 rounded-md border border-border bg-surface p-2"
          >
            <input
              type="text"
              autoFocus
              placeholder="e.g. auth, mvp, v1.0"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setCreatingTag(false);
                  setNewTagName("");
                }
              }}
              className="w-full rounded border border-border bg-canvas px-2 py-1 text-xs text-primary outline-none focus:border-accent"
            />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                {SWATCH_COLORS.map((swatch) => (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-label={swatch.label}
                    onClick={() => setNewTagColor(swatch.hex)}
                    className={`h-3.5 w-3.5 rounded-full ${
                      newTagColor === swatch.hex
                        ? "ring-2 ring-accent ring-offset-1 ring-offset-surface"
                        : ""
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="rounded bg-cta px-2 py-0.5 text-[11px] font-medium text-cta-fg"
              >
                Add
              </button>
            </div>
          </form>
        )}

        {tags.length === 0 && !creatingTag && (
          <p className="px-2 text-[11px] leading-snug text-muted/80">
            Group related docs across folders (e.g.{" "}
            <span className="font-mono">auth</span>,{" "}
            <span className="font-mono">v1.0</span>). Click{" "}
            <span className="font-medium text-primary">+</span> to add, then
            assign inside a doc&apos;s Details panel.
          </p>
        )}

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1 px-1.5">
            {tags.map((tag) => {
              const active = selectedTagId === tag.id && !openDocumentId;
              return (
                <div
                  key={tag.id}
                  className={`group inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition-colors ${
                    active
                      ? "border-accent/50 bg-subtle font-medium text-primary"
                      : "border-border bg-surface text-muted hover:text-primary"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTag(tag.id)}
                    className="inline-flex items-center gap-1"
                  >
                    <Tag
                      size={11}
                      weight="fill"
                      style={{ color: tag.color }}
                    />
                    <span>{tag.name}</span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => deleteTagMutation.mutate(tag.id)}
                      aria-label={`Delete ${tag.name}`}
                      className="hidden text-muted group-hover:inline hover:text-rose-500"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
