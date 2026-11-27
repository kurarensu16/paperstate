import type {
  ProjectSummary,
  SearchHit,
  WorkspaceSummary,
} from "@paperstate/shared";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from "@ui-sdk/react/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { formatBytes } from "../lib/format";
import { FileTypeIcon } from "./DocumentExplorer";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaces: WorkspaceSummary[];
  projects: ProjectSummary[];
  onSelectHit: (hit: SearchHit) => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onSelectProject: (projectId: string) => void;
}

function HighlightedSnippet({ text }: { text: string }) {
  const parts = text.split(/(\[\[.*?\]\])/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("[[") && part.endsWith("]]")) {
          return (
            <mark
              key={idx}
              className="rounded-xs bg-accent/20 px-0.5 text-primary"
            >
              {part.slice(2, -2)}
            </mark>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </>
  );
}

export function CommandPalette({
  open,
  onOpenChange,
  workspaces,
  projects,
  onSelectHit,
  onSelectWorkspace,
  onSelectProject,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    if (!open) {
      setQuery("");
      setDebouncedQuery("");
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 150);
    return () => clearTimeout(timer);
  }, [query, open]);

  const searchQuery = useQuery({
    queryKey: ["global-search", debouncedQuery],
    queryFn: () => api.search(debouncedQuery),
    enabled: open && debouncedQuery.length > 0,
  });

  const hits = searchQuery.data?.hits ?? [];

  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]" />
      <DialogContent className="fixed top-[18%] left-1/2 z-50 w-full max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-2xl">
        <DialogTitle className="sr-only">Search Paperstate</DialogTitle>

        <Command
          query={query}
          onQueryChange={(next) => setQuery(next)}
          filter={false}
          className="flex flex-col"
        >
          <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5">
            <MagnifyingGlass size={16} className="shrink-0 text-muted" />
            <CommandInput
              aria-label="Search documents, projects, and organizations"
              autoFocus
              placeholder="Search specs, ADRs, PDFs, and extracted text..."
              className="w-full bg-transparent text-sm text-primary outline-none placeholder:text-muted"
            />
            <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-muted">
              ESC
            </kbd>
          </div>

          <CommandList className="max-h-96 overflow-y-auto p-1.5">
            {debouncedQuery.length === 0 ? (
              <>
                {projects.length > 0 && (
                  <CommandGroup>
                    <CommandGroupLabel className="px-2 py-1 text-[11px] font-medium tracking-wider text-muted uppercase">
                      Jump to Project
                    </CommandGroupLabel>
                    {projects.map((proj) => (
                      <CommandItem
                        key={proj.id}
                        value={`proj:${proj.id}`}
                        label={proj.name}
                        onSelect={() => {
                          onSelectProject(proj.id);
                          onOpenChange(false);
                        }}
                        className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-sm text-primary outline-none data-highlighted:bg-subtle"
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: proj.color ?? "#6366F1" }}
                          />
                          <span>{proj.name}</span>
                        </span>
                        <span className="font-mono text-[11px] text-muted">
                          {proj.documentCount} docs
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                <CommandGroup>
                  <CommandGroupLabel className="px-2 py-1 text-[11px] font-medium tracking-wider text-muted uppercase">
                    Switch Organization
                  </CommandGroupLabel>
                  {workspaces.map((ws) => (
                    <CommandItem
                      key={ws.id}
                      value={`ws:${ws.id}`}
                      label={ws.name}
                      onSelect={() => {
                        onSelectWorkspace(ws.id);
                        onOpenChange(false);
                      }}
                      className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-sm text-primary outline-none data-highlighted:bg-subtle"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: ws.color ?? "#6366F1" }}
                        />
                        <span>{ws.name}</span>
                      </span>
                      <span className="font-mono text-[11px] text-muted">
                        {ws.projectCount} projects
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            ) : hits.length > 0 ? (
              <CommandGroup>
                <CommandGroupLabel className="px-2 py-1 text-[11px] font-medium tracking-wider text-muted uppercase">
                  Documents ({hits.length})
                </CommandGroupLabel>
                {hits.map((hit) => (
                  <CommandItem
                    key={hit.documentId}
                    value={`doc:${hit.documentId}`}
                    label={hit.title}
                    onSelect={() => {
                      onSelectHit(hit);
                      onOpenChange(false);
                    }}
                    className="flex cursor-pointer items-start gap-2.5 rounded-md px-2.5 py-2 text-sm outline-none data-highlighted:bg-subtle"
                  >
                    <span className="mt-0.5 shrink-0">
                      <FileTypeIcon mimeType={hit.mimeType} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-primary">
                          {hit.title}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-muted">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor:
                                hit.projectColor ?? hit.workspaceColor ?? "#6366F1",
                            }}
                          />
                          {hit.projectName
                            ? `${hit.workspaceName} / ${hit.projectName}`
                            : hit.workspaceName}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 font-mono text-[11px] text-muted">
                        <HighlightedSnippet text={hit.snippet} />
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-muted">
                      {formatBytes(hit.sizeBytes)}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>

          {debouncedQuery.length > 0 &&
            !searchQuery.isLoading &&
            hits.length === 0 && (
              <CommandEmpty className="px-4 py-8 text-center text-xs text-muted">
                No documents matched &ldquo;{debouncedQuery}&rdquo;.
              </CommandEmpty>
            )}

          {searchQuery.isLoading && debouncedQuery.length > 0 && (
            <div className="px-4 py-4 text-center text-xs text-muted">
              Searching full-text index...
            </div>
          )}
        </Command>
      </DialogContent>
    </Dialog>
  );
}
