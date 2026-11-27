import {
  type DocumentDetail,
  type WorkspaceRole,
  hasWorkspaceRole,
} from "@paperstate/shared";
import {
  ArrowCounterClockwise,
  ClockCounterClockwise,
  Plus,
  X,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { formatBytes, formatDateTime } from "../lib/format";

interface SnapshotHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  workspaceRole: WorkspaceRole;
  documentId: string;
  currentContent: string;
  onRestored: (doc: DocumentDetail) => void;
}

interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
}

function computeLineDiff(older: string, newer: string): DiffLine[] {
  const a = older.split(/\r?\n/);
  const b = newer.split(/\r?\n/);

  // Cap LCS matrix size for huge files
  if (a.length * b.length > 250_000) {
    return [
      ...a.map((text): DiffLine => ({ kind: "del", text })),
      ...b.map((text): DiffLine => ({ kind: "add", text })),
    ];
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i]![j] = (dp[i + 1]?.[j + 1] ?? 0) + 1;
      } else {
        dp[i]![j] = Math.max(dp[i + 1]?.[j] ?? 0, dp[i]?.[j + 1] ?? 0);
      }
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! });
      i += 1;
      j += 1;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      out.push({ kind: "del", text: a[i]! });
      i += 1;
    } else {
      out.push({ kind: "add", text: b[j]! });
      j += 1;
    }
  }
  while (i < m) {
    out.push({ kind: "del", text: a[i]! });
    i += 1;
  }
  while (j < n) {
    out.push({ kind: "add", text: b[j]! });
    j += 1;
  }
  return out;
}

export function SnapshotHistoryDialog({
  open,
  onOpenChange,
  workspaceId,
  workspaceRole,
  documentId,
  currentContent,
  onRestored,
}: SnapshotHistoryDialogProps) {
  const queryClient = useQueryClient();
  const canEdit = hasWorkspaceRole(workspaceRole, "member");

  const [label, setLabel] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<"diff" | "source">("diff");

  const listQuery = useQuery({
    queryKey: ["snapshots", workspaceId, documentId],
    queryFn: () => api.documents.listSnapshots(workspaceId, documentId),
    enabled: open,
  });

  const snapshots = listQuery.data?.snapshots ?? [];

  useEffect(() => {
    if (open && snapshots.length > 0 && !selectedId) {
      setSelectedId(snapshots[0]!.id);
    }
  }, [open, snapshots, selectedId]);

  const detailQuery = useQuery({
    queryKey: ["snapshot-detail", workspaceId, documentId, selectedId],
    queryFn: () =>
      api.documents.getSnapshot(workspaceId, documentId, selectedId!),
    enabled: open && Boolean(selectedId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.documents.createSnapshot(workspaceId, documentId, label.trim()),
    onSuccess: (res) => {
      setLabel("");
      setSelectedId(res.snapshot.id);
      queryClient.invalidateQueries({
        queryKey: ["snapshots", workspaceId, documentId],
      });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (snapId: string) =>
      api.documents.restoreSnapshot(workspaceId, documentId, snapId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({
        queryKey: ["snapshots", workspaceId, documentId],
      });
      queryClient.invalidateQueries({
        queryKey: ["document-detail", workspaceId, documentId],
      });
      queryClient.invalidateQueries({ queryKey: ["documents", workspaceId] });
      onRestored(res.document);
      onOpenChange(false);
    },
  });

  const selectedSnapshot = detailQuery.data?.snapshot;
  const diffLines = useMemo(() => {
    if (!selectedSnapshot) return [];
    return computeLineDiff(selectedSnapshot.content, currentContent);
  }, [selectedSnapshot, currentContent]);

  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]" />
      <DialogContent className="fixed top-1/2 left-1/2 z-50 flex h-[78vh] w-full max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-surface p-5 shadow-2xl">
        <div className="mb-3 flex items-start justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <ClockCounterClockwise
              size={18}
              weight="duotone"
              className="text-accent"
            />
            <div>
              <DialogTitle className="text-sm font-semibold text-primary">
                Revision Snapshots
              </DialogTitle>
              <DialogDescription className="text-xs text-muted">
                Save named checkpoints, inspect line diffs against your current
                draft, or restore safely.
              </DialogDescription>
            </div>
          </div>
          <DialogClose
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-primary"
          >
            <X size={15} />
          </DialogClose>
        </div>

        {canEdit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (label.trim()) createMutation.mutate();
            }}
            className="mb-3 flex items-center gap-2"
          >
            <input
              type="text"
              required
              placeholder="Checkpoint label (e.g. v1.0 Initial Spec, Post-Architecture Review)..."
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="flex-1 rounded-md border border-border bg-canvas px-3 py-1.5 text-xs text-primary placeholder:text-muted"
            />
            <Button
              type="submit"
              disabled={createMutation.isPending || !label.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90 disabled:opacity-50"
            >
              <Plus size={13} weight="bold" />
              <span>
                {createMutation.isPending ? "Saving..." : "Save Snapshot"}
              </span>
            </Button>
          </form>
        )}

        <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[240px_1fr]">
          {/* Snapshot Timeline */}
          <div className="overflow-y-auto rounded-lg border border-border bg-canvas p-1.5">
            {listQuery.isLoading ? (
              <p className="p-3 text-xs text-muted">Loading snapshots...</p>
            ) : snapshots.length === 0 ? (
              <p className="p-3 text-xs text-muted">
                No snapshots saved yet. Create a checkpoint above before major
                spec revisions.
              </p>
            ) : (
              <div className="space-y-1">
                {snapshots.map((snap) => {
                  const active = snap.id === selectedId;
                  return (
                    <button
                      key={snap.id}
                      type="button"
                      onClick={() => setSelectedId(snap.id)}
                      className={`w-full rounded-md p-2.5 text-left transition-colors ${
                        active
                          ? "bg-surface shadow-2xs ring-1 ring-border"
                          : "hover:bg-subtle/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[11px] font-semibold text-accent">
                          v{snap.versionNumber}
                        </span>
                        <span className="font-mono text-[10px] text-muted">
                          {formatBytes(snap.sizeBytes)}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-xs font-medium text-primary">
                        {snap.label}
                      </div>
                      <div className="mt-1 truncate font-mono text-[10px] text-muted">
                        {snap.createdByName} · {formatDateTime(snap.createdAt)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Diff / Source Pane */}
          <div className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-canvas">
            {!selectedSnapshot ? (
              <div className="flex flex-1 items-center justify-center p-6 text-xs text-muted">
                Select a snapshot on the left to inspect changes.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-subtle/40 px-3 py-2">
                  <div className="inline-flex rounded-md border border-border bg-surface p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setTab("diff")}
                      className={`rounded px-2 py-0.5 ${
                        tab === "diff"
                          ? "bg-subtle font-medium text-primary"
                          : "text-muted hover:text-primary"
                      }`}
                    >
                      Diff → Current
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab("source")}
                      className={`rounded px-2 py-0.5 ${
                        tab === "source"
                          ? "bg-subtle font-medium text-primary"
                          : "text-muted hover:text-primary"
                      }`}
                    >
                      v{selectedSnapshot.versionNumber} Source
                    </button>
                  </div>

                  {canEdit && (
                    <Button
                      type="button"
                      disabled={restoreMutation.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Restore v${selectedSnapshot.versionNumber} ("${selectedSnapshot.label}")? Your current content will be saved automatically as a backup snapshot first.`,
                          )
                        ) {
                          restoreMutation.mutate(selectedSnapshot.id);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-primary hover:bg-subtle"
                    >
                      <ArrowCounterClockwise size={13} />
                      <span>
                        {restoreMutation.isPending
                          ? "Restoring..."
                          : `Restore v${selectedSnapshot.versionNumber}`}
                      </span>
                    </Button>
                  )}
                </div>

                <div className="min-h-0 flex-1 overflow-auto p-3 font-mono text-xs leading-5">
                  {tab === "source" ? (
                    <pre className="whitespace-pre-wrap break-words text-primary">
                      {selectedSnapshot.content}
                    </pre>
                  ) : (
                    <div className="space-y-0.5">
                      {diffLines.map((line, idx) => (
                        <div
                          key={idx}
                          className={`whitespace-pre-wrap break-words rounded-xs px-2 py-0.5 ${
                            line.kind === "add"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : line.kind === "del"
                                ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                : "text-muted"
                          }`}
                        >
                          <span className="mr-2 select-none opacity-60">
                            {line.kind === "add"
                              ? "+"
                              : line.kind === "del"
                                ? "-"
                                : " "}
                          </span>
                          {line.text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
