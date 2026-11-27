import {
  DOC_LINK_RELATIONS,
  type DocLinkRelation,
  type DocumentDetail,
  type DocumentSummary,
  type WorkspaceRole,
  hasWorkspaceRole,
} from "@paperstate/shared";
import { ArrowUpRight, LinkSimple, Plus, X } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import {
  DOC_CATEGORY_META,
  DOC_RELATION_META,
  DOCUMENT_STATUS_META,
} from "../lib/format";

interface DocReferencesFooterProps {
  workspaceId: string;
  workspaceRole: WorkspaceRole;
  doc: DocumentDetail;
  allDocuments: DocumentSummary[];
  onOpenDocument: (docId: string) => void;
}

export function DocReferencesFooter({
  workspaceId,
  workspaceRole,
  doc,
  allDocuments,
  onOpenDocument,
}: DocReferencesFooterProps) {
  const queryClient = useQueryClient();
  const canEdit = hasWorkspaceRole(workspaceRole, "member");

  const [adding, setAdding] = useState(false);
  const [relationType, setRelationType] =
    useState<DocLinkRelation>("relates_to");
  const [targetId, setTargetId] = useState("");

  const createLinkMutation = useMutation({
    mutationFn: () =>
      api.documents.createLink(workspaceId, doc.id, {
        targetDocumentId: targetId,
        relationType,
      }),
    onSuccess: () => {
      setTargetId("");
      setAdding(false);
      queryClient.invalidateQueries({
        queryKey: ["document-detail", workspaceId, doc.id],
      });
    },
  });

  const removeLinkMutation = useMutation({
    mutationFn: (linkId: string) =>
      api.documents.removeLink(workspaceId, doc.id, linkId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["document-detail", workspaceId, doc.id],
      });
    },
  });

  const candidates = allDocuments.filter((d) => d.id !== doc.id);
  const hasAny =
    doc.outgoingLinks.length > 0 ||
    doc.incomingLinks.length > 0 ||
    doc.wikiBacklinks.length > 0;

  if (!hasAny && !canEdit) return null;

  return (
    <section className="mt-8 space-y-3 border-t border-border pt-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-muted uppercase">
          <LinkSimple size={13} />
          <span>Connected Docs &amp; Backlinks</span>
        </div>

        {canEdit && candidates.length > 0 && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-2 py-0.5 text-xs text-muted hover:bg-subtle hover:text-primary"
          >
            <Plus size={11} weight="bold" />
            <span>Link Doc</span>
          </button>
        )}
      </div>

      {adding && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (targetId) createLinkMutation.mutate();
          }}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-canvas p-2.5"
        >
          <select
            value={relationType}
            onChange={(e) => setRelationType(e.target.value as DocLinkRelation)}
            className="rounded-md border border-border bg-surface px-2 py-1 text-xs text-primary"
          >
            {DOC_LINK_RELATIONS.map((rel) => (
              <option key={rel} value={rel}>
                {DOC_RELATION_META[rel].label}
              </option>
            ))}
          </select>

          <select
            required
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="min-w-48 flex-1 rounded-md border border-border bg-surface px-2.5 py-1 text-xs text-primary"
          >
            <option value="">Select target spec, ADR, or asset...</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({DOC_CATEGORY_META[c.category].shortLabel})
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={!targetId || createLinkMutation.isPending}
            className="rounded-md bg-cta px-2.5 py-1 text-xs font-medium text-cta-fg disabled:opacity-50"
          >
            Add Link
          </button>
        </form>
      )}

      {!hasAny ? (
        <p className="text-xs text-muted">
          Tip: Reference another doc inline using{" "}
          <code className="rounded bg-subtle px-1 py-0.5 font-mono text-[11px]">
            [[Doc Title]]
          </code>{" "}
          or link related ADRs &amp; specs above.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {doc.outgoingLinks.map((link) => {
            const st = DOCUMENT_STATUS_META[link.targetStatus];
            return (
              <div
                key={link.id}
                className="group flex items-center justify-between gap-2 rounded-md border border-border bg-canvas px-3 py-2 text-xs"
              >
                <button
                  type="button"
                  onClick={() => onOpenDocument(link.targetDocumentId)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span className="shrink-0 font-mono text-[10px] text-muted">
                    {DOC_RELATION_META[link.relationType].label} →
                  </span>
                  <span className="truncate font-medium text-primary hover:underline">
                    {link.targetTitle}
                  </span>
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${st.dotClass}`}
                    title={st.label}
                  />
                </button>
                {canEdit && (
                  <button
                    type="button"
                    aria-label="Remove link"
                    onClick={() => removeLinkMutation.mutate(link.id)}
                    className="hidden text-muted group-hover:inline hover:text-rose-500"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}

          {doc.incomingLinks.map((link) => {
            const st = DOCUMENT_STATUS_META[link.sourceStatus];
            return (
              <div
                key={link.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-canvas/70 px-3 py-2 text-xs"
              >
                <button
                  type="button"
                  onClick={() => onOpenDocument(link.sourceDocumentId)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span className="shrink-0 font-mono text-[10px] text-muted">
                    {DOC_RELATION_META[link.relationType].incomingLabel}:
                  </span>
                  <span className="truncate font-medium text-primary hover:underline">
                    {link.sourceTitle}
                  </span>
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${st.dotClass}`}
                    title={st.label}
                  />
                </button>
              </div>
            );
          })}

          {doc.wikiBacklinks.map((wb) => {
            const st = DOCUMENT_STATUS_META[wb.status];
            return (
              <button
                key={`wiki-${wb.documentId}`}
                type="button"
                onClick={() => onOpenDocument(wb.documentId)}
                className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border bg-canvas/50 px-3 py-2 text-left text-xs hover:border-accent/50"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 font-mono text-[10px] text-muted">
                    Mentioned in:
                  </span>
                  <span className="truncate font-medium text-primary">
                    {wb.title}
                  </span>
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${st.dotClass}`}
                  />
                </span>
                <ArrowUpRight size={12} className="shrink-0 text-muted" />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
