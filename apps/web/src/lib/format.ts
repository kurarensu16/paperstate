import type {
  DocCategory,
  DocLinkRelation,
  DocumentStatus,
} from "@paperstate/shared";

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** idx;
  return `${value < 10 && idx > 0 ? value.toFixed(1) : Math.round(value)} ${units[idx]}`;
}

export function formatShortDate(epochMs: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(epochMs));
}

export function formatDateTime(epochMs: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(epochMs));
}

export const DOCUMENT_STATUS_META: Record<
  DocumentStatus,
  { label: string; dotClass: string }
> = {
  draft: { label: "Draft", dotClass: "bg-blue-500" },
  in_review: { label: "In Review", dotClass: "bg-amber-500" },
  approved: { label: "Approved", dotClass: "bg-emerald-500" },
  outdated: { label: "Outdated", dotClass: "bg-zinc-500" },
};

export const DOC_CATEGORY_META: Record<
  DocCategory,
  { label: string; shortLabel: string }
> = {
  overview: { label: "Project Overview", shortLabel: "Overview" },
  srs: { label: "SRS / Requirements", shortLabel: "SRS" },
  architecture: { label: "System Architecture", shortLabel: "Architecture" },
  database: { label: "Database Schema", shortLabel: "Database" },
  api: { label: "API Specification", shortLabel: "API" },
  adr: { label: "Decision Record (ADR)", shortLabel: "ADR" },
  guide: { label: "Setup & Deployment", shortLabel: "Guide" },
  notes: { label: "Notes & Handoff", shortLabel: "Notes" },
  asset: { label: "Reference Asset", shortLabel: "Asset" },
};

export const DOC_RELATION_META: Record<
  DocLinkRelation,
  { label: string; incomingLabel: string }
> = {
  relates_to: { label: "Relates to", incomingLabel: "Related from" },
  implements: { label: "Implements", incomingLabel: "Implemented by" },
  supersedes: { label: "Supersedes", incomingLabel: "Superseded by" },
  depends_on: { label: "Depends on", incomingLabel: "Depended on by" },
};
