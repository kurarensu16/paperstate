import type { WorkspaceSummary } from "@paperstate/shared";
import { Buildings, MagnifyingGlass, Plus } from "@phosphor-icons/react";
import { Button } from "@ui-sdk/react/button";
import { useState } from "react";

interface OrganizationsViewProps {
  organizations: WorkspaceSummary[];
  onSelectOrganization: (organizationId: string) => void;
  onCreateOrganization: () => void;
}

export function OrganizationsView({
  organizations,
  onSelectOrganization,
  onCreateOrganization,
}: OrganizationsViewProps) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();

  const filtered = organizations.filter((org) => {
    if (!query) return true;
    return (
      org.name.toLowerCase().includes(query) ||
      (org.description ?? "").toLowerCase().includes(query)
    );
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-4">
      <h1 className="text-2xl font-semibold tracking-tight text-primary">
        Your organizations
      </h1>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <MagnifyingGlass
            size={14}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search for an organization"
            className="w-full rounded-md border border-border bg-surface py-1.5 pr-3 pl-8 text-xs text-primary placeholder:text-muted"
          />
        </div>

        <Button
          type="button"
          onClick={onCreateOrganization}
          className="inline-flex items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg transition-opacity hover:opacity-90"
        >
          <Plus size={13} weight="bold" />
          <span>New organization</span>
        </Button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-canvas px-6 py-16 text-center">
          <Buildings size={28} weight="duotone" className="mx-auto text-muted" />
          <p className="mt-2 text-sm font-medium text-primary">
            {organizations.length === 0
              ? "No organizations yet"
              : "No matching organizations"}
          </p>
          <p className="mt-1 text-xs text-muted">
            {organizations.length === 0
              ? "Create your first organization to group your software projects and documentation."
              : "Try a different search term."}
          </p>
          {organizations.length === 0 && (
            <Button
              type="button"
              onClick={onCreateOrganization}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg"
            >
              <Plus size={13} weight="bold" />
              <span>New organization</span>
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((org) => (
            <button
              key={org.id}
              type="button"
              onClick={() => onSelectOrganization(org.id)}
              className="group flex items-center gap-3.5 rounded-lg border border-border bg-surface p-4 text-left shadow-2xs transition-colors hover:border-accent/60 hover:bg-subtle/30"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-canvas"
                style={{ color: org.color ?? "#6366F1" }}
              >
                <Buildings size={18} weight="duotone" />
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-primary group-hover:text-accent">
                    {org.name}
                  </span>
                  {org.status === "archived" && (
                    <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted">
                      archived
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs text-muted">
                  <span className="capitalize">{org.role}</span>
                  {" · "}
                  {org.projectCount}{" "}
                  {org.projectCount === 1 ? "project" : "projects"}
                  {" · "}
                  {org.documentCount}{" "}
                  {org.documentCount === 1 ? "doc" : "docs"}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
