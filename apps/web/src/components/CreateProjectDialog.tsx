import {
  type ProjectStarterKit,
  type ProjectSummary,
  SWATCH_COLORS,
} from "@paperstate/shared";
import { X } from "@phosphor-icons/react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Field, FieldControl, FieldLabel } from "@ui-sdk/react/field";
import { useState } from "react";
import { ApiError, api } from "../lib/api";

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  workspaceName: string;
  onCreated: (project: ProjectSummary) => void;
}

export function CreateProjectDialog({
  open,
  onOpenChange,
  workspaceId,
  workspaceName,
  onCreated,
}: CreateProjectDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [liveUrl, setLiveUrl] = useState("");
  const [techStackInput, setTechStackInput] = useState("");
  const [starterKit, setStarterKit] = useState<ProjectStarterKit>("blank");
  const [color, setColor] = useState<string>(SWATCH_COLORS[5].hex);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const techStack = techStackInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const { project } = await api.projects.create(workspaceId, {
        name,
        description: description.trim() || undefined,
        repoUrl: repoUrl.trim() || null,
        liveUrl: liveUrl.trim() || null,
        techStack: techStack.length > 0 ? techStack : undefined,
        starterKit,
        color,
      });
      setName("");
      setDescription("");
      setRepoUrl("");
      setLiveUrl("");
      setTechStackInput("");
      setStarterKit("blank");
      onCreated(project);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to create project.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]" />
      <DialogContent className="fixed top-1/2 left-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <DialogTitle className="text-sm font-semibold text-primary">
              New Project in {workspaceName}
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-xs text-muted">
              Create a dedicated documentation hub for a software project,
              service, or repository.
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-primary"
          >
            <X size={15} />
          </DialogClose>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <Field name="project-name" className="space-y-1">
            <FieldLabel className="block text-xs font-medium text-primary">
              Project Name
            </FieldLabel>
            <FieldControl
              type="text"
              required
              autoFocus
              placeholder="Billing API, Mobile App, Design System..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted"
            />
          </Field>

          <Field name="project-description" className="space-y-1">
            <FieldLabel className="block text-xs font-medium text-primary">
              Summary <span className="text-muted">(optional)</span>
            </FieldLabel>
            <FieldControl
              type="text"
              placeholder="One-line purpose of this project"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted"
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field name="project-repo" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Repo URL <span className="text-muted">(optional)</span>
              </FieldLabel>
              <FieldControl
                type="url"
                placeholder="https://github.com/org/repo"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                className="w-full rounded-md border border-border bg-canvas px-2.5 py-1.5 font-mono text-xs text-primary placeholder:text-muted"
              />
            </Field>

            <Field name="project-live" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Live URL <span className="text-muted">(optional)</span>
              </FieldLabel>
              <FieldControl
                type="url"
                placeholder="https://app.example.com"
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
                className="w-full rounded-md border border-border bg-canvas px-2.5 py-1.5 font-mono text-xs text-primary placeholder:text-muted"
              />
            </Field>
          </div>

          <Field name="project-stack" className="space-y-1">
            <FieldLabel className="block text-xs font-medium text-primary">
              Tech Stack <span className="text-muted">(comma-separated)</span>
            </FieldLabel>
            <FieldControl
              type="text"
              placeholder="TypeScript, React, PostgreSQL, Docker"
              value={techStackInput}
              onChange={(e) => setTechStackInput(e.target.value)}
              className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-xs text-primary placeholder:text-muted"
            />
          </Field>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-primary">
              Starter Kit
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: "blank", label: "Blank", sub: "Empty project" },
                  {
                    id: "fullstack",
                    label: "Full-Stack App",
                    sub: "6 core specs + folders",
                  },
                  {
                    id: "api",
                    label: "API / Service",
                    sub: "Arch, API, ADR, Setup",
                  },
                  {
                    id: "research",
                    label: "Research / Notes",
                    sub: "Overview + Notes",
                  },
                ] as const
              ).map((kit) => (
                <button
                  key={kit.id}
                  type="button"
                  onClick={() => setStarterKit(kit.id)}
                  className={`rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                    starterKit === kit.id
                      ? "border-accent bg-subtle text-primary"
                      : "border-border bg-canvas text-muted hover:text-primary"
                  }`}
                >
                  <div className="text-xs font-medium">{kit.label}</div>
                  <div className="text-[10px] text-muted">{kit.sub}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-primary">
              Color marker
            </span>
            <div className="flex items-center gap-2">
              {SWATCH_COLORS.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  onClick={() => setColor(swatch.hex)}
                  aria-label={swatch.label}
                  className={`h-6 w-6 rounded-full transition-transform ${
                    color === swatch.hex
                      ? "scale-110 ring-2 ring-accent ring-offset-2 ring-offset-surface"
                      : "hover:scale-105"
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              ))}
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
              className="rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Create Project"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
