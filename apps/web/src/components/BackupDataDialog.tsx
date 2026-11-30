import {
  Check,
  Copy,
  Database,
  DownloadSimple,
  FolderOpen,
  HardDrive,
  X,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { useState } from "react";
import { api } from "../lib/api";
import { formatBytes } from "../lib/format";

interface BackupDataDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BackupDataDialog({
  open,
  onOpenChange,
}: BackupDataDialogProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const infoQuery = useQuery({
    queryKey: ["backup-info"],
    queryFn: api.backup.info,
    enabled: open,
  });

  async function handleDownloadBackup() {
    setError(null);
    setDownloading(true);
    try {
      const response = await fetch(api.backup.exportUrl(), {
        credentials: "include",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.error?.message ?? `Backup export failed (${response.status})`,
        );
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename =
        match?.[1] ??
        `paperstate-backup-${new Date().toISOString().slice(0, 10)}.zip`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to export backup archive.",
      );
    } finally {
      setDownloading(false);
    }
  }

  async function handleCopyPath() {
    if (!infoQuery.data?.dataDir) return;
    await navigator.clipboard.writeText(infoQuery.data.dataDir);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const info = infoQuery.data;

  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]" />
      <DialogContent className="fixed top-1/2 left-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-accent">
              <HardDrive size={17} weight="duotone" />
            </div>
            <div>
              <DialogTitle className="text-sm font-semibold text-primary">
                Local Data &amp; Full Backup
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs text-muted">
                All your organizations, projects, specs, snapshots, and uploaded
                files live locally on this device.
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

        <div className="space-y-4">
          {/* Storage summary */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-border bg-canvas px-3 py-2.5">
              <div className="text-[11px] text-muted">Total local data</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-primary">
                {info ? formatBytes(info.totalSizeBytes) : "—"}
              </div>
              <div className="mt-0.5 text-[10px] text-muted">
                DB {info ? formatBytes(info.dbSizeBytes) : "—"} · Files{" "}
                {info ? formatBytes(info.storageSizeBytes) : "—"}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-canvas px-3 py-2.5">
              <div className="text-[11px] text-muted">Scope</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-primary">
                {info ? `${info.organizationCount} orgs` : "—"}
              </div>
              <div className="mt-0.5 text-[10px] text-muted">
                {info ? `${info.projectCount} projects` : "—"}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-canvas px-3 py-2.5">
              <div className="text-[11px] text-muted">Documents</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-primary">
                {info ? info.documentCount : "—"}
              </div>
              <div className="mt-0.5 text-[10px] text-muted">
                {info ? `${info.fileCount} stored files` : "—"}
              </div>
            </div>
          </div>

          {/* Local data directory */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-primary">
                Local data folder
              </span>
              {window.paperstateDesktop?.openDataFolder && (
                <button
                  type="button"
                  onClick={() => void window.paperstateDesktop?.openDataFolder?.()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                >
                  <FolderOpen size={13} />
                  <span>Open in Explorer</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 rounded-md border border-border bg-canvas px-2.5 py-1.5">
              <Database size={14} className="shrink-0 text-muted" />
              <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-primary">
                {info?.dataDir ?? "Loading..."}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyPath()}
                disabled={!info?.dataDir}
                aria-label="Copy data folder path"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-subtle hover:text-primary disabled:opacity-40"
              >
                {copied ? (
                  <Check size={13} className="text-emerald-500" />
                ) : (
                  <Copy size={13} />
                )}
              </button>
            </div>
          </div>

          {/* Restore note */}
          <div className="rounded-lg border border-border bg-canvas/70 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
            <span className="font-medium text-primary">What&apos;s inside the backup:</span>{" "}
            a consistent SQLite snapshot (<code className="font-mono">db/paperstate.sqlite</code>),
            every uploaded asset (<code className="font-mono">storage/</code>), a{" "}
            <code className="font-mono">manifest.json</code>, and{" "}
            <code className="font-mono">RESTORE.txt</code> instructions to move your data to a new machine.
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <DialogClose className="rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-primary hover:bg-subtle">
              Close
            </DialogClose>
            <Button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center gap-1.5 rounded-md bg-cta px-3.5 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90 disabled:opacity-50"
            >
              <DownloadSimple size={14} weight="bold" />
              <span>
                {downloading
                  ? "Creating Backup..."
                  : "Download Full Backup (.zip)"}
              </span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
