import {
  ArrowRight,
  BookOpenText,
  Buildings,
  CheckCircle,
  Export,
  FileText,
  FolderSimple,
  Keyboard,
  LinkSimple,
  RocketLaunch,
  Tag,
  X,
} from "@phosphor-icons/react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { useState } from "react";

interface HelpGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type GuideTab = "basics" | "organizing" | "workflow" | "shortcuts";

const TABS: Array<{
  id: GuideTab;
  label: string;
  description: string;
  icon: typeof RocketLaunch;
}> = [
  {
    id: "basics",
    label: "Getting Started",
    description: "Hierarchy & Project Hub",
    icon: RocketLaunch,
  },
  {
    id: "organizing",
    label: "Folders & Tags",
    description: "Sections, labels & links",
    icon: Tag,
  },
  {
    id: "workflow",
    label: "Docs & Exports",
    description: "Files, ZIPs & snapshots",
    icon: Export,
  },
  {
    id: "shortcuts",
    label: "Shortcuts",
    description: "Keyboard navigation",
    icon: Keyboard,
  },
];

export function HelpGuideDialog({ open, onOpenChange }: HelpGuideDialogProps) {
  const [tab, setTab] = useState<GuideTab>("basics");

  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px]" />
      <DialogContent
        style={{ transform: "none", translate: "none" }}
        className="fixed inset-0 z-50 m-auto flex h-[560px] max-h-[85vh] w-[calc(100vw-2rem)] max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-surface text-primary shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-canvas px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-accent shadow-2xs">
              <BookOpenText size={18} weight="duotone" />
            </span>
            <div>
              <DialogTitle className="text-sm font-semibold text-primary">
                Paperstate Quick Guide
              </DialogTitle>
              <DialogDescription className="text-xs text-muted">
                Learn how to organize projects, specs, tags, and reference files
              </DialogDescription>
            </div>
          </div>

          <DialogClose
            aria-label="Close guide"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface text-muted transition-colors hover:bg-subtle hover:text-primary"
          >
            <X size={14} />
          </DialogClose>
        </div>

        {/* Body: 2-pane layout */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left Navigation */}
          <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-canvas/70 p-2.5 sm:w-52 sm:flex-col sm:border-r sm:border-b-0">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${
                    active
                      ? "bg-surface text-primary shadow-2xs ring-1 ring-border"
                      : "text-muted hover:bg-subtle/60 hover:text-primary"
                  }`}
                >
                  <Icon
                    size={16}
                    weight={active ? "duotone" : "regular"}
                    className={active ? "text-accent" : "text-muted"}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-tight">
                      {t.label}
                    </div>
                    <div className="hidden truncate text-[11px] text-muted sm:block">
                      {t.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Right Content Pane */}
          <div className="flex-1 space-y-4 overflow-y-auto bg-surface p-5 text-[13px] leading-relaxed text-primary">
            {tab === "basics" && (
              <>
                {/* Visual Hierarchy Banner */}
                <div className="rounded-lg border border-border bg-canvas p-4">
                  <div className="mb-2.5 text-[11px] font-semibold tracking-wider text-muted uppercase">
                    How Paperstate is structured
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 shadow-2xs">
                      <Buildings size={14} className="text-accent" />
                      <span>Organization</span>
                    </span>
                    <ArrowRight size={13} className="text-muted" />
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 shadow-2xs">
                      <FolderSimple size={14} className="text-accent" />
                      <span>Project</span>
                    </span>
                    <ArrowRight size={13} className="text-muted" />
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 shadow-2xs">
                      <FileText size={14} className="text-accent" />
                      <span>Specs &amp; Files</span>
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs text-muted">
                    Use <strong className="text-primary">Organizations</strong>{" "}
                    for contexts (e.g. <em>Personal</em>, <em>Work</em>,{" "}
                    <em>Client A</em>) and create one{" "}
                    <strong className="text-primary">Project</strong> per
                    codebase. Click the{" "}
                    <strong className="text-primary">paper icon</strong> logo
                    top-left anytime to return to{" "}
                    <strong className="text-primary">Your organizations</strong>
                    .
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="flex gap-3 rounded-lg border border-border bg-canvas/60 p-3.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-subtle font-mono text-xs font-semibold text-accent">
                      1
                    </span>
                    <div>
                      <div className="font-semibold text-primary">
                        Fill out the Documentation Blueprint
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        Each Project Hub tracks 6 core specs (Overview, SRS,
                        Architecture, Database Schema, API Spec, Setup Guide).
                        Click any <span className="font-mono">missing</span>{" "}
                        card to scaffold a template with Mermaid diagrams.
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-3 rounded-lg border border-border bg-canvas/60 p-3.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-subtle font-mono text-xs font-semibold text-accent">
                      2
                    </span>
                    <div>
                      <div className="font-semibold text-primary">
                        Check off spec tasks from the Project Hub
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        Any Markdown task (
                        <code className="rounded bg-surface px-1 py-0.25 font-mono text-[11px] text-primary">
                          - [ ] Task
                        </code>
                        ) automatically rolls up into{" "}
                        <strong className="text-primary">
                          Open Spec Checklists
                        </strong>
                        . Docs marked{" "}
                        <strong className="text-primary">In Review</strong> or{" "}
                        <strong className="text-primary">Outdated</strong>{" "}
                        appear in{" "}
                        <strong className="text-primary">
                          Needs Attention
                        </strong>
                        .
                      </p>
                    </div>
                  </div>
                </div>
              </>
            )}

            {tab === "organizing" && (
              <>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div className="rounded-lg border border-border bg-canvas p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <FolderSimple size={14} className="text-accent" />
                      <span>Folders</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Where a doc <strong>lives</strong>. One folder per doc
                      (e.g. <code className="font-mono">backend/</code>).
                    </p>
                  </div>

                  <div className="rounded-lg border border-border bg-canvas p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <FileText size={14} className="text-accent" />
                      <span>Categories</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      What <strong>type</strong> of doc it is (Overview, SRS,
                      Architecture, API, ADR).
                    </p>
                  </div>

                  <div className="rounded-lg border border-border bg-canvas p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <Tag size={14} className="text-accent" />
                      <span>Tags</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Cross-cutting <strong>labels</strong> across folders. One
                      doc can carry many tags.
                    </p>
                  </div>
                </div>

                {/* Tags Walkthrough */}
                <div className="rounded-lg border border-border bg-canvas p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                      <Tag size={15} weight="duotone" className="text-accent" />
                      <span>How to use Tags</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {[
                        { name: "auth", color: "#3B82F6" },
                        { name: "mvp", color: "#10B981" },
                        { name: "v1.0", color: "#8B5CF6" },
                      ].map((t) => (
                        <span
                          key={t.name}
                          className="inline-flex items-center gap-1 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-primary"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: t.color }}
                          />
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  <ol className="mt-3 space-y-2 text-xs text-muted">
                    <li className="flex items-start gap-2">
                      <CheckCircle
                        size={14}
                        weight="fill"
                        className="mt-0.5 shrink-0 text-accent"
                      />
                      <span>
                        <strong className="text-primary">Create:</strong> Click{" "}
                        <strong className="text-primary">+</strong> next to{" "}
                        <span className="font-mono text-primary">TAGS</span> in
                        the project sidebar, name it, and pick a color.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle
                        size={14}
                        weight="fill"
                        className="mt-0.5 shrink-0 text-accent"
                      />
                      <span>
                        <strong className="text-primary">Assign:</strong> Open
                        any doc or file, open{" "}
                        <strong className="text-primary">Details</strong> on the
                        right, and click tag pills to toggle them.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle
                        size={14}
                        weight="fill"
                        className="mt-0.5 shrink-0 text-accent"
                      />
                      <span>
                        <strong className="text-primary">Filter:</strong> Click
                        any tag in the sidebar, in the{" "}
                        <strong className="text-primary">
                          All Docs &amp; Assets
                        </strong>{" "}
                        tag dropdown, or directly on a row&apos;s tag pill.
                      </span>
                    </li>
                  </ol>
                </div>

                <div className="rounded-lg border border-border bg-canvas p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                    <LinkSimple size={15} className="text-accent" />
                    <span>Cross-Doc Links &amp; [[Wiki Backlinks]]</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Type{" "}
                    <code className="rounded bg-surface px-1 py-0.25 font-mono text-[11px] text-primary">
                      [[System Architecture]]
                    </code>{" "}
                    in any Markdown doc to create an automatic backlink, or add
                    typed relations (<em>implements</em>, <em>supersedes</em>,{" "}
                    <em>depends on</em>) in the Details panel.
                  </p>
                </div>
              </>
            )}

            {tab === "workflow" && (
              <div className="space-y-3">
                <div className="rounded-lg border border-border bg-canvas p-4">
                  <div className="text-xs font-semibold text-primary">
                    Inline Screenshots &amp; Universal File Viewer
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Press{" "}
                    <kbd className="rounded border border-border bg-surface px-1.5 py-0.25 font-mono text-[10px] text-primary">
                      Ctrl+V
                    </kbd>{" "}
                    (or drag-drop an image) inside the Markdown editor to upload
                    screenshots inline. Drop PDFs, Word, Excel/CSV, PowerPoint,
                    ZIPs, code, audio, or video—every file is viewable inline
                    with its own <strong className="text-primary">Light / Dark</strong>{" "}
                    viewer toggle.
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-canvas p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                    <Export size={15} className="text-accent" />
                    <span>Export &amp; Bulk Import</span>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-muted">
                    <li>
                      <strong className="text-primary">Context .md:</strong>{" "}
                      Single merged Markdown file of your project for AI coding
                      agents.
                    </li>
                    <li>
                      <strong className="text-primary">Export .zip:</strong>{" "}
                      Full folder tree, Markdown specs, binary assets,{" "}
                      <code className="font-mono">README.md</code>, and{" "}
                      <code className="font-mono">PROJECT_CONTEXT.md</code>.
                    </li>
                    <li>
                      <strong className="text-primary">Import .zip:</strong>{" "}
                      Upload any zipped <code className="font-mono">docs/</code>{" "}
                      folder to recreate nested sections in bulk.
                    </li>
                  </ul>
                </div>

                <div className="rounded-lg border border-border bg-canvas p-4">
                  <div className="text-xs font-semibold text-primary">
                    Revision Snapshots &amp; Diff
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Save named milestones (e.g. <em>v1.0 Approved</em>) from{" "}
                    <strong className="text-primary">Snapshots</strong> in the
                    Markdown toolbar, inspect line diffs, and restore any prior
                    version safely (your current draft is backed up
                    automatically).
                  </p>
                </div>
              </div>
            )}

            {tab === "shortcuts" && (
              <div className="rounded-lg border border-border bg-canvas p-4">
                <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-primary">
                  <Keyboard size={15} className="text-accent" />
                  <span>Keyboard Shortcuts</span>
                </div>
                <div className="divide-y divide-border text-xs">
                  {[
                    [
                      "Ctrl + K",
                      "Search docs & jump to any organization or project",
                    ],
                    ["N", "Create a new document (inside a project)"],
                    ["U", "Upload a file or asset (inside a project)"],
                    ["J / K", "Move down / up in the document list"],
                    ["Enter", "Open the selected document"],
                    ["Esc", "Close active document or dialog"],
                    ["?", "Open this Quick Guide"],
                  ].map(([key, desc]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-4 py-2"
                    >
                      <span className="text-muted">{desc}</span>
                      <kbd className="shrink-0 rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-primary shadow-2xs">
                        {key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-border bg-canvas px-5 py-2.5 text-xs text-muted">
          <span>
            Tip: Press{" "}
            <kbd className="rounded border border-border bg-surface px-1.5 py-0.25 font-mono text-[10px] text-primary">
              ?
            </kbd>{" "}
            anytime to reopen this guide.
          </span>
          <DialogClose className="rounded-md bg-cta px-3 py-1 text-xs font-medium text-cta-fg transition-opacity hover:opacity-90">
            Got it
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
