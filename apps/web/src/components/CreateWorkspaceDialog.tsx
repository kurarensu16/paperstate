import { SWATCH_COLORS, type WorkspaceSummary } from "@paperstate/shared";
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

interface CreateWorkspaceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (workspace: WorkspaceSummary) => void;
}

export function CreateWorkspaceDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateWorkspaceDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<string>(SWATCH_COLORS[6].hex);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { workspace } = await api.workspaces.create({
        name,
        description: description.trim() || undefined,
        color,
      });
      setName("");
      setDescription("");
      onCreated(workspace);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to create organization.",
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
              Create a new organization
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-xs text-muted">
              Group related projects by team, client, or personal context (e.g.
              Personal, Work, Acme Corp).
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
          <Field name="workspace-name" className="space-y-1">
            <FieldLabel className="block text-xs font-medium text-primary">
              Organization Name
            </FieldLabel>
            <FieldControl
              type="text"
              required
              autoFocus
              placeholder="Personal Org, Acme Corp, Freelance..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted"
            />
          </Field>

          <Field name="workspace-description" className="space-y-1">
            <FieldLabel className="block text-xs font-medium text-primary">
              Description <span className="text-muted">(optional)</span>
            </FieldLabel>
            <FieldControl
              type="text"
              placeholder="Short description of this organization"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted"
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
              {submitting ? "Creating..." : "Create organization"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
