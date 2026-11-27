import {
  DOC_TEMPLATES,
  type DocCategory,
  type DocumentDetail,
  type FolderDto,
} from "@paperstate/shared";
import {
  BookOpenText,
  ClipboardText,
  Code,
  Database,
  FileText,
  GitBranch,
  Graph,
  NotePencil,
  RocketLaunch,
  X,
} from "@phosphor-icons/react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { useEffect, useState } from "react";
import { ApiError, api } from "../lib/api";

interface NewDocDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  projectId: string;
  folders: FolderDto[];
  defaultFolderId?: string | null;
  defaultCategory?: Exclude<DocCategory, "asset">;
  onCreated: (doc: DocumentDetail) => void;
}

const TEMPLATE_ICONS: Record<Exclude<DocCategory, "asset">, typeof FileText> = {
  overview: BookOpenText,
  srs: ClipboardText,
  architecture: Graph,
  database: Database,
  api: Code,
  adr: GitBranch,
  guide: RocketLaunch,
  notes: NotePencil,
};

export function NewDocDialog({
  open,
  onOpenChange,
  workspaceId,
  projectId,
  folders,
  defaultFolderId,
  defaultCategory,
  onCreated,
}: NewDocDialogProps) {
  const [selectedCategory, setSelectedCategory] = useState<
    Exclude<DocCategory, "asset"> | "blank"
  >(defaultCategory ?? "overview");
  const [title, setTitle] = useState("");
  const [folderId, setFolderId] = useState<string>(defaultFolderId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      const nextCat = defaultCategory ?? "overview";
      setSelectedCategory(nextCat);
      const tpl = DOC_TEMPLATES.find((t) => t.category === nextCat);
      setTitle(tpl?.defaultTitle ?? "Untitled Document");
      setFolderId(defaultFolderId ?? "");
      setError(null);
    }
  }, [open, defaultCategory, defaultFolderId]);

  function selectTemplate(cat: Exclude<DocCategory, "asset"> | "blank") {
    setSelectedCategory(cat);
    if (cat === "blank") {
      setTitle("Untitled Document");
    } else {
      const tpl = DOC_TEMPLATES.find((t) => t.category === cat);
      if (tpl) setTitle(tpl.defaultTitle);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    setSubmitting(true);

    const tpl =
      selectedCategory === "blank"
        ? null
        : DOC_TEMPLATES.find((t) => t.category === selectedCategory);

    try {
      const { document } = await api.documents.createMarkdown(workspaceId, {
        projectId,
        title: title.trim(),
        category: tpl ? tpl.category : "notes",
        folderId: folderId || null,
        status: "draft",
        content: tpl ? tpl.content : `# ${title.trim()}\n\n`,
      });
      onCreated(document);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to create document.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]" />
      <DialogContent className="fixed top-1/2 left-1/2 z-50 w-full max-w-2xl -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <DialogTitle className="text-sm font-semibold text-primary">
              New Project Document
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-xs text-muted">
              Start from a structured engineering template (with Mermaid
              diagrams &amp; tables) or a blank Markdown page.
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-primary"
          >
            <X size={15} />
          </DialogClose>
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid max-h-64 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {DOC_TEMPLATES.map((tpl) => {
              const Icon = TEMPLATE_ICONS[tpl.category];
              const active = selectedCategory === tpl.category;
              return (
                <button
                  key={tpl.category}
                  type="button"
                  onClick={() => selectTemplate(tpl.category)}
                  className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                    active
                      ? "border-accent bg-subtle/80"
                      : "border-border bg-canvas hover:bg-subtle/40"
                  }`}
                >
                  <Icon
                    size={17}
                    weight={active ? "fill" : "duotone"}
                    className={`mt-0.5 shrink-0 ${active ? "text-accent" : "text-muted"}`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-primary">
                      {tpl.label}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[11px] text-muted">
                      {tpl.description}
                    </div>
                  </div>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => selectTemplate("blank")}
              className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                selectedCategory === "blank"
                  ? "border-accent bg-subtle/80"
                  : "border-border bg-canvas hover:bg-subtle/40"
              }`}
            >
              <FileText
                size={17}
                weight={selectedCategory === "blank" ? "fill" : "duotone"}
                className={`mt-0.5 shrink-0 ${selectedCategory === "blank" ? "text-accent" : "text-muted"}`}
              />
              <div>
                <div className="text-xs font-medium text-primary">
                  Blank Markdown Doc
                </div>
                <div className="mt-0.5 text-[11px] text-muted">
                  Start from an empty page.
                </div>
              </div>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
            <div className="space-y-1">
              <label
                htmlFor="new-doc-title"
                className="block text-xs font-medium text-primary"
              >
                Document Title
              </label>
              <input
                id="new-doc-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="new-doc-section"
                className="block text-xs font-medium text-primary"
              >
                Section
              </label>
              <select
                id="new-doc-section"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="w-full rounded-md border border-border bg-canvas px-2.5 py-1.5 text-sm text-primary"
              >
                <option value="">Project Root</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <DialogClose className="rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-primary hover:bg-subtle">
              Cancel
            </DialogClose>
            <Button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-cta px-3.5 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Create & Open Editor"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
