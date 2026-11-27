import {
  type ProjectSummary,
  type WorkspaceSummary,
  hasWorkspaceRole,
} from "@paperstate/shared";
import {
  CheckCircle,
  ListChecks,
  WarningCircle,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { DOCUMENT_STATUS_META, formatShortDate } from "../lib/format";

interface OrgRadarViewProps {
  organization: WorkspaceSummary;
  projects: ProjectSummary[];
  onOpenProjectDoc: (projectId: string | null, documentId: string) => void;
}

export function OrgRadarView({
  organization,
  projects,
  onOpenProjectDoc,
}: OrgRadarViewProps) {
  const queryClient = useQueryClient();
  const canEdit = hasWorkspaceRole(organization.role, "member");
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  const radarQuery = useQuery({
    queryKey: ["org-radar", organization.id],
    queryFn: () => api.documents.radar(organization.id),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ docId, lineIndex }: { docId: string; lineIndex: number }) =>
      api.documents.toggleChecklist(organization.id, docId, lineIndex),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({
        queryKey: ["org-radar", organization.id],
      });
      queryClient.invalidateQueries({
        queryKey: ["project-radar", organization.id],
      });
      queryClient.invalidateQueries({
        queryKey: ["document-detail", organization.id, vars.docId],
      });
    },
  });

  const openChecklists = radarQuery.data?.openChecklists ?? [];
  const attentionDocs = [
    ...(radarQuery.data?.inReviewDocs ?? []),
    ...(radarQuery.data?.outdatedDocs ?? []),
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-2">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-primary">
          Action Radar
        </h1>
        <p className="mt-1 text-sm text-muted">
          Open Markdown checklists and review items across all projects in{" "}
          <span className="font-medium text-primary">{organization.name}</span>.
        </p>
      </div>

      {radarQuery.isLoading ? (
        <div className="rounded-lg border border-border bg-surface p-10 text-center text-xs text-muted">
          Scanning projects for open tasks and reviews...
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Open Checklists Across All Projects */}
          <section className="rounded-lg border border-border bg-surface p-5 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-primary uppercase">
                <ListChecks size={16} weight="duotone" className="text-accent" />
                <span>Open Spec Checklists ({openChecklists.length})</span>
              </div>
            </div>

            {openChecklists.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border bg-canvas py-10 text-center">
                <CheckCircle
                  size={24}
                  weight="duotone"
                  className="text-emerald-500"
                />
                <p className="mt-2 text-xs font-medium text-primary">
                  All caught up
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  No unchecked Markdown tasks across your projects.
                </p>
              </div>
            ) : (
              <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
                {openChecklists.map((item) => {
                  const proj = item.projectId
                    ? projectMap.get(item.projectId)
                    : undefined;
                  return (
                    <div
                      key={`${item.documentId}:${item.lineIndex}`}
                      className="flex items-start justify-between gap-2.5 rounded-md border border-border bg-canvas/60 px-3 py-2.5 text-[13px]"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          disabled={!canEdit || toggleMutation.isPending}
                          checked={item.checked}
                          onChange={() =>
                            toggleMutation.mutate({
                              docId: item.documentId,
                              lineIndex: item.lineIndex,
                            })
                          }
                          className="mt-1 rounded border-border accent-accent"
                        />
                        <div className="min-w-0">
                          <div className="leading-snug text-primary">
                            {item.text}
                          </div>
                          {item.projectName && (
                            <div className="mt-1 inline-flex items-center gap-1.5 font-mono text-[11px] text-muted">
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{
                                  backgroundColor: proj?.color ?? "#6366F1",
                                }}
                              />
                              <span>{item.projectName}</span>
                            </div>
                          )}
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={() =>
                          onOpenProjectDoc(item.projectId, item.documentId)
                        }
                        className="shrink-0 rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-muted hover:border-accent/50 hover:text-primary"
                      >
                        {item.documentTitle}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* In Review & Outdated Across All Projects */}
          <section className="rounded-lg border border-border bg-surface p-5 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-primary uppercase">
                <WarningCircle
                  size={16}
                  weight="duotone"
                  className="text-amber-500"
                />
                <span>Needs Attention ({attentionDocs.length})</span>
              </div>
            </div>

            {attentionDocs.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border bg-canvas py-10 text-center">
                <CheckCircle
                  size={24}
                  weight="duotone"
                  className="text-emerald-500"
                />
                <p className="mt-2 text-xs font-medium text-primary">
                  Nothing awaiting review
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  No docs are currently marked In Review or Outdated.
                </p>
              </div>
            ) : (
              <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
                {attentionDocs.map((doc) => {
                  const st = DOCUMENT_STATUS_META[doc.status];
                  const proj = doc.projectId
                    ? projectMap.get(doc.projectId)
                    : undefined;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => onOpenProjectDoc(doc.projectId, doc.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-md border border-border bg-canvas/60 px-3 py-2.5 text-left transition-colors hover:border-accent/50 hover:bg-subtle/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium text-primary">
                          {doc.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-muted">
                          {proj && (
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{
                                  backgroundColor: proj.color ?? "#6366F1",
                                }}
                              />
                              <span>{proj.name}</span>
                            </span>
                          )}
                          <span>· Updated {formatShortDate(doc.updatedAt)}</span>
                        </div>
                      </div>

                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-primary">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`}
                        />
                        {st.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
