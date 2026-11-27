import type { ProjectSummary } from "@paperstate/shared";
import { CaretUpDown, Check, Plus, SquaresFour } from "@phosphor-icons/react";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";

interface ProjectSwitcherProps {
  projects: ProjectSummary[];
  activeProject: ProjectSummary;
  canCreate: boolean;
  onSelect: (projectId: string) => void;
  onViewAll: () => void;
  onCreateNew: () => void;
}

export function ProjectSwitcher({
  projects,
  activeProject,
  canCreate,
  onSelect,
  onViewAll,
  onCreateNew,
}: ProjectSwitcherProps) {
  return (
    <Menu>
      <MenuTrigger className="inline-flex max-w-56 items-center gap-2 rounded-md border border-border bg-surface px-2 py-1 text-left text-xs text-primary transition-colors hover:bg-subtle">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: activeProject.color ?? "#6366F1" }}
        />
        <span className="truncate font-medium text-primary">
          {activeProject.name}
        </span>
        <CaretUpDown size={13} className="shrink-0 text-muted" />
      </MenuTrigger>

      <MenuContent
        sideOffset={6}
        align="start"
        className="z-50 min-w-56 rounded-lg border border-border bg-surface p-1 shadow-lg"
      >
        <MenuGroup>
          <MenuGroupLabel className="px-2 py-1 text-[11px] font-medium tracking-wider text-muted uppercase">
            Projects
          </MenuGroupLabel>
          {projects.map((proj) => {
            const isSelected = proj.id === activeProject.id;
            return (
              <MenuItem
                key={proj.id}
                value={proj.id}
                label={proj.name}
                onSelect={() => onSelect(proj.id)}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm text-primary outline-none data-highlighted:bg-subtle"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: proj.color ?? "#6366F1" }}
                  />
                  <span className="truncate">{proj.name}</span>
                </span>
                {isSelected && (
                  <Check size={14} weight="bold" className="text-accent" />
                )}
              </MenuItem>
            );
          })}
        </MenuGroup>

        <MenuSeparator className="my-1 h-px bg-border" />

        <MenuItem
          value="__all_projects__"
          label="All projects"
          onSelect={onViewAll}
          className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted outline-none data-highlighted:bg-subtle data-highlighted:text-primary"
        >
          <SquaresFour size={14} />
          <span>All projects</span>
        </MenuItem>

        {canCreate && (
          <MenuItem
            value="__create_project__"
            label="New project"
            onSelect={onCreateNew}
            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted outline-none data-highlighted:bg-subtle data-highlighted:text-primary"
          >
            <Plus size={14} weight="bold" />
            <span>New project</span>
          </MenuItem>
        )}
      </MenuContent>
    </Menu>
  );
}
