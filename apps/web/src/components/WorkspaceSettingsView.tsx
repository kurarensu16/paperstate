import {
  CUSTOM_PROPERTY_TYPES,
  type CustomPropertyType,
  SWATCH_COLORS,
  type WorkspaceRole,
  type WorkspaceSummary,
  hasWorkspaceRole,
} from "@paperstate/shared";
import { Plus, ShieldCheck, SlidersHorizontal, Trash, UserPlus } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldControl, FieldLabel } from "@ui-sdk/react/field";
import { useEffect, useState } from "react";
import { ApiError, api } from "../lib/api";

interface WorkspaceSettingsViewProps {
  workspace: WorkspaceSummary;
  currentUserId: string;
  section?: "all" | "team" | "settings";
  onUpdated: () => void;
  onDeleted: () => void;
}

export function WorkspaceSettingsView({
  workspace,
  currentUserId,
  section = "all",
  onUpdated,
  onDeleted,
}: WorkspaceSettingsViewProps) {
  const queryClient = useQueryClient();
  const canManage = hasWorkspaceRole(workspace.role, "admin");
  const isOwner = workspace.role === "owner";

  const [name, setName] = useState(workspace.name);
  const [description, setDescription] = useState(workspace.description ?? "");
  const [color, setColor] = useState(workspace.color ?? "#6366F1");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<"viewer" | "member" | "admin">(
    "member",
  );
  const [memberName, setMemberName] = useState("");
  const [memberPassword, setMemberPassword] = useState("");
  const [showNewUserFields, setShowNewUserFields] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);

  const [propName, setPropName] = useState("");
  const [propType, setPropType] = useState<CustomPropertyType>("text");
  const [propOptions, setPropOptions] = useState("");
  const [propError, setPropError] = useState<string | null>(null);

  useEffect(() => {
    setName(workspace.name);
    setDescription(workspace.description ?? "");
    setColor(workspace.color ?? "#6366F1");
    setSaveMessage(null);
    setSaveError(null);
  }, [workspace]);

  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspace.id],
    queryFn: () => api.workspaces.listMembers(workspace.id),
  });

  const propertiesQuery = useQuery({
    queryKey: ["properties", workspace.id],
    queryFn: () => api.properties.list(workspace.id),
  });

  const createPropertyMutation = useMutation({
    mutationFn: () =>
      api.properties.create(workspace.id, {
        name: propName.trim(),
        type: propType,
        options:
          propType === "select"
            ? propOptions
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
      }),
    onSuccess: () => {
      setPropName("");
      setPropOptions("");
      setPropError(null);
      queryClient.invalidateQueries({ queryKey: ["properties", workspace.id] });
    },
    onError: (err) => {
      setPropError(
        err instanceof ApiError ? err.message : "Failed to create property.",
      );
    },
  });

  const deletePropertyMutation = useMutation({
    mutationFn: (propId: string) => api.properties.remove(workspace.id, propId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["properties", workspace.id] });
    },
  });

  const updateWorkspaceMutation = useMutation({
    mutationFn: () =>
      api.workspaces.update(workspace.id, {
        name,
        description,
        color,
      }),
    onSuccess: () => {
      setSaveError(null);
      setSaveMessage("Organization settings saved.");
      onUpdated();
    },
    onError: (err) => {
      setSaveMessage(null);
      setSaveError(
        err instanceof ApiError ? err.message : "Failed to save settings.",
      );
    },
  });

  const addMemberMutation = useMutation({
    mutationFn: () =>
      api.workspaces.addMember(workspace.id, {
        email: memberEmail,
        role: memberRole,
        name: showNewUserFields ? memberName : undefined,
        password: showNewUserFields ? memberPassword : undefined,
      }),
    onSuccess: () => {
      setMemberEmail("");
      setMemberName("");
      setMemberPassword("");
      setShowNewUserFields(false);
      setMemberError(null);
      queryClient.invalidateQueries({
        queryKey: ["workspace-members", workspace.id],
      });
      onUpdated();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "USER_NOT_FOUND") {
        setShowNewUserFields(true);
      }
      setMemberError(
        err instanceof ApiError ? err.message : "Failed to add member.",
      );
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: WorkspaceRole }) =>
      api.workspaces.updateMemberRole(workspace.id, userId, role),
    onSuccess: () => {
      setMemberError(null);
      queryClient.invalidateQueries({
        queryKey: ["workspace-members", workspace.id],
      });
      onUpdated();
    },
    onError: (err) => {
      setMemberError(
        err instanceof ApiError ? err.message : "Failed to update role.",
      );
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) =>
      api.workspaces.removeMember(workspace.id, userId),
    onSuccess: () => {
      setMemberError(null);
      queryClient.invalidateQueries({
        queryKey: ["workspace-members", workspace.id],
      });
      onUpdated();
    },
    onError: (err) => {
      setMemberError(
        err instanceof ApiError ? err.message : "Failed to remove member.",
      );
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (permanent: boolean) =>
      api.workspaces.remove(workspace.id, permanent),
    onSuccess: () => {
      onDeleted();
    },
  });

  const showGeneral = section === "all" || section === "settings";
  const showTeam = section === "all" || section === "team";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">
          {section === "team" ? "Team & Access" : "Organization Settings"}
        </h1>
        <p className="mt-0.5 text-sm text-muted">
          Manage{" "}
          <span className="font-medium text-primary">{workspace.name}</span>{" "}
          {section === "team"
            ? "members and role-based access control."
            : "profile, custom properties, and danger zone."}
        </p>
      </div>

      {/* General Settings */}
      {showGeneral && (
      <section className="rounded-lg border border-border bg-canvas p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">General</h2>
          <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-muted">
            slug: {workspace.slug}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canManage) updateWorkspaceMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="ws-name" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Organization name
              </FieldLabel>
              <FieldControl
                type="text"
                required
                disabled={!canManage}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-primary disabled:opacity-60"
              />
            </Field>

            <Field name="ws-desc" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Description
              </FieldLabel>
              <FieldControl
                type="text"
                disabled={!canManage}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short organization description"
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-primary placeholder:text-muted disabled:opacity-60"
              />
            </Field>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-primary">
              Color marker
            </span>
            <div className="flex items-center gap-2">
              {SWATCH_COLORS.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  disabled={!canManage}
                  onClick={() => setColor(swatch.hex)}
                  aria-label={swatch.label}
                  className={`h-6 w-6 rounded-full transition-transform disabled:opacity-50 ${
                    color === swatch.hex
                      ? "scale-110 ring-2 ring-accent ring-offset-2 ring-offset-canvas"
                      : "hover:scale-105"
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              ))}
            </div>
          </div>

          {saveMessage && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">
              {saveMessage}
            </p>
          )}
          {saveError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {saveError}
            </p>
          )}

          {canManage && (
            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={updateWorkspaceMutation.isPending}
                className="rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90 disabled:opacity-50"
              >
                {updateWorkspaceMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          )}
        </form>
      </section>
      )}

      {/* Members & RBAC */}
      {showTeam && (
      <section className="rounded-lg border border-border bg-canvas p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} weight="duotone" className="text-accent" />
            <h2 className="text-sm font-semibold">Members &amp; Roles</h2>
          </div>
          <span className="font-mono text-xs text-muted">
            Your role: {workspace.role}
          </span>
        </div>

        <div className="divide-y divide-border rounded-md border border-border bg-surface">
          {membersQuery.isLoading ? (
            <div className="p-4 text-xs text-muted">Loading members...</div>
          ) : (
            membersQuery.data?.members.map((member) => (
              <div
                key={member.userId}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{member.name}</span>
                    {member.userId === currentUserId && (
                      <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted">
                        you
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-muted">
                    {member.email}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {canManage ? (
                    <select
                      aria-label={`Role for ${member.name}`}
                      value={member.role}
                      disabled={
                        roleMutation.isPending ||
                        (member.role === "owner" && !isOwner)
                      }
                      onChange={(e) =>
                        roleMutation.mutate({
                          userId: member.userId,
                          role: e.target.value as WorkspaceRole,
                        })
                      }
                      className="rounded-md border border-border bg-canvas px-2 py-1 font-mono text-xs text-primary"
                    >
                      <option value="viewer">viewer</option>
                      <option value="member">member</option>
                      <option value="admin">admin</option>
                      {isOwner && <option value="owner">owner</option>}
                    </select>
                  ) : (
                    <span className="rounded-md border border-border bg-canvas px-2 py-0.5 font-mono text-xs text-muted">
                      {member.role}
                    </span>
                  )}

                  {canManage && member.userId !== currentUserId && (
                    <button
                      type="button"
                      aria-label={`Remove ${member.name}`}
                      onClick={() => removeMemberMutation.mutate(member.userId)}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {canManage && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addMemberMutation.mutate();
            }}
            className="mt-4 space-y-3 border-t border-border pt-4"
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
              <UserPlus size={14} />
              <span>Add member to organization</span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-[1fr_140px_auto]">
              <input
                type="email"
                required
                placeholder="teammate@example.com"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-primary placeholder:text-muted"
              />
              <select
                value={memberRole}
                onChange={(e) =>
                  setMemberRole(e.target.value as "viewer" | "member" | "admin")
                }
                className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-primary"
              >
                <option value="viewer">viewer</option>
                <option value="member">member</option>
                <option value="admin">admin</option>
              </select>
              <Button
                type="submit"
                disabled={addMemberMutation.isPending}
                className="rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90 disabled:opacity-50"
              >
                {addMemberMutation.isPending ? "Adding..." : "Add Member"}
              </Button>
            </div>

            {showNewUserFields && (
              <div className="grid gap-2.5 rounded-md border border-border bg-surface p-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="New user's full name"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  className="rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Temporary password (min 8 chars)"
                  value={memberPassword}
                  onChange={(e) => setMemberPassword(e.target.value)}
                  className="rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted"
                />
              </div>
            )}

            {memberError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {memberError}
              </p>
            )}
          </form>
        )}
      </section>
      )}

      {/* Custom Properties */}
      {showGeneral && (
      <section className="rounded-lg border border-border bg-canvas p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={16} weight="duotone" className="text-accent" />
            <h2 className="text-sm font-semibold">Custom Properties</h2>
          </div>
          <span className="text-xs text-muted">
            Indexed for ⌘K search across this organization
          </span>
        </div>

        {(propertiesQuery.data?.properties.length ?? 0) === 0 ? (
          <p className="rounded-md border border-dashed border-border bg-surface px-4 py-4 text-xs text-muted">
            No custom properties defined yet (e.g. Vendor, Amount, Invoice #,
            Expiry Date).
          </p>
        ) : (
          <div className="divide-y divide-border rounded-md border border-border bg-surface">
            {propertiesQuery.data?.properties.map((prop) => (
              <div
                key={prop.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <span>{prop.name}</span>
                    <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted">
                      {prop.type}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-muted">
                    key: {prop.key}
                    {prop.options.length > 0
                      ? ` · options: ${prop.options.join(", ")}`
                      : ""}
                  </div>
                </div>
                {canManage && (
                  <button
                    type="button"
                    aria-label={`Delete ${prop.name}`}
                    onClick={() => deletePropertyMutation.mutate(prop.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-rose-500/10 hover:text-rose-500"
                  >
                    <Trash size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {canManage && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (propName.trim()) createPropertyMutation.mutate();
            }}
            className="mt-4 space-y-2.5 border-t border-border pt-4"
          >
            <div className="grid gap-2.5 sm:grid-cols-[1fr_140px_auto]">
              <input
                type="text"
                required
                placeholder="Property name (e.g. Vendor, Amount)"
                value={propName}
                onChange={(e) => setPropName(e.target.value)}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-primary placeholder:text-muted"
              />
              <select
                value={propType}
                onChange={(e) =>
                  setPropType(e.target.value as CustomPropertyType)
                }
                className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-primary"
              >
                {CUSTOM_PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <Button
                type="submit"
                disabled={createPropertyMutation.isPending}
                className="inline-flex items-center gap-1 rounded-md bg-cta px-3 py-1.5 text-xs font-medium text-cta-fg hover:opacity-90 disabled:opacity-50"
              >
                <Plus size={13} weight="bold" />
                <span>Add Field</span>
              </Button>
            </div>

            {propType === "select" && (
              <input
                type="text"
                placeholder="Comma-separated options (e.g. Paid, Pending, Disputed)"
                value={propOptions}
                onChange={(e) => setPropOptions(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-xs text-primary placeholder:text-muted"
              />
            )}

            {propError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {propError}
              </p>
            )}
          </form>
        )}
      </section>
      )}

      {/* Owner Danger Zone */}
      {showGeneral && isOwner && (
        <section className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-5">
          <h2 className="text-sm font-semibold text-rose-600 dark:text-rose-400">
            Danger Zone
          </h2>
          <p className="mt-1 text-xs text-muted">
            Archive this organization to hide it from active work, or permanently
            delete it and all its projects and documents.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {workspace.status !== "archived" && (
              <Button
                type="button"
                onClick={() => archiveMutation.mutate(false)}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-primary hover:bg-subtle"
              >
                Archive Organization
              </Button>
            )}
            <Button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    `Permanently delete organization "${workspace.name}" and all its projects and documents?`,
                  )
                ) {
                  archiveMutation.mutate(true);
                }
              }}
              className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
            >
              Delete Permanently
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
