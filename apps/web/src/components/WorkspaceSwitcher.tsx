import type { WorkspaceSummary } from "@paperstate/shared";
import {
  Buildings,
  CaretUpDown,
  Check,
  Plus,
  SquaresFour,
} from "@phosphor-icons/react";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";

interface WorkspaceSwitcherProps {
  organizations: WorkspaceSummary[];
  activeOrganization: WorkspaceSummary;
  onSelect: (organizationId: string) => void;
  onViewAll: () => void;
  onCreateNew: () => void;
}

export function WorkspaceSwitcher({
  organizations,
  activeOrganization,
  onSelect,
  onViewAll,
  onCreateNew,
}: WorkspaceSwitcherProps) {
  return (
    <Menu>
      <MenuTrigger className="inline-flex max-w-64 items-center gap-2 rounded-md border border-border bg-surface px-2 py-1 text-left text-xs text-primary transition-colors hover:bg-subtle">
        <span
          className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-[10px] text-white"
          style={{ backgroundColor: activeOrganization.color ?? "#6366F1" }}
        >
          <Buildings size={11} weight="bold" />
        </span>
        <span className="truncate font-medium text-primary">
          {activeOrganization.name}
        </span>
        <span className="hidden rounded border border-border bg-canvas px-1.5 py-0.25 font-mono text-[10px] text-muted uppercase sm:inline">
          {activeOrganization.role}
        </span>
        <CaretUpDown size={13} className="shrink-0 text-muted" />
      </MenuTrigger>

      <MenuContent
        sideOffset={6}
        align="start"
        className="z-50 min-w-60 rounded-lg border border-border bg-surface p-1 shadow-lg"
      >
        <MenuGroup>
          <MenuGroupLabel className="px-2 py-1 text-[11px] font-medium tracking-wider text-muted uppercase">
            Organizations
          </MenuGroupLabel>
          {organizations.map((org) => {
            const isSelected = org.id === activeOrganization.id;
            return (
              <MenuItem
                key={org.id}
                value={org.id}
                label={org.name}
                onSelect={() => onSelect(org.id)}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm text-primary outline-none data-highlighted:bg-subtle"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: org.color ?? "#6366F1" }}
                  />
                  <span className="truncate">{org.name}</span>
                  {org.status === "archived" && (
                    <span className="rounded bg-subtle px-1 py-0.5 font-mono text-[10px] text-muted">
                      archived
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="font-mono text-[10px] text-muted">
                    {org.projectCount}
                  </span>
                  {isSelected && (
                    <Check size={14} weight="bold" className="text-accent" />
                  )}
                </span>
              </MenuItem>
            );
          })}
        </MenuGroup>

        <MenuSeparator className="my-1 h-px bg-border" />

        <MenuItem
          value="__all_orgs__"
          label="All organizations"
          onSelect={onViewAll}
          className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted outline-none data-highlighted:bg-subtle data-highlighted:text-primary"
        >
          <SquaresFour size={14} />
          <span>All organizations</span>
        </MenuItem>

        <MenuItem
          value="__create_org__"
          label="New organization"
          onSelect={onCreateNew}
          className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted outline-none data-highlighted:bg-subtle data-highlighted:text-primary"
        >
          <Plus size={14} weight="bold" />
          <span>New organization</span>
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
