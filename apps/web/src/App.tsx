import {
  type DocCategory,
  type MeResponse,
  type ProjectSummary,
  type WorkspaceSummary,
  hasWorkspaceRole,
} from "@paperstate/shared";
import {
  ArrowLeft,
  BookOpenText,
  Buildings,
  FileText,
  GearSix,
  ListChecks,
  MagnifyingGlass,
  Moon,
  Plus,
  Question,
  SignOut,
  SlidersHorizontal,
  SquaresFour,
  Sun,
  Trash,
  UploadSimple,
  Users,
  X,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuthScreen } from "./components/AuthScreen";
import { CommandPalette } from "./components/CommandPalette";
import { CreateProjectDialog } from "./components/CreateProjectDialog";
import { CreateWorkspaceDialog } from "./components/CreateWorkspaceDialog";
import { DocumentDetailView } from "./components/DocumentDetailView";
import { DocumentExplorer } from "./components/DocumentExplorer";
import { HelpGuideDialog } from "./components/HelpGuideDialog";
import { NewDocDialog } from "./components/NewDocDialog";
import { OrgRadarView } from "./components/OrgRadarView";
import { OrganizationsView } from "./components/OrganizationsView";
import { PaperstateLogo } from "./components/PaperstateLogo";
import { ProjectHubOverview } from "./components/ProjectHubOverview";
import { ProjectSettingsView } from "./components/ProjectSettingsView";
import { ProjectSidebarTree } from "./components/ProjectSidebarTree";
import { ProjectSwitcher } from "./components/ProjectSwitcher";
import { WorkspaceProjectsView } from "./components/WorkspaceProjectsView";
import { WorkspaceSettingsView } from "./components/WorkspaceSettingsView";
import { WorkspaceSwitcher } from "./components/WorkspaceSwitcher";
import { ApiError, api } from "./lib/api";
import { useTheme } from "./lib/theme";

type NavKey =
  | "organizations"
  | "projects"
  | "org_radar"
  | "org_team"
  | "org_settings"
  | "overview"
  | "documents"
  | "trash"
  | "project_settings";

const ACTIVE_ORG_KEY = "paperstate-active-workspace";
const ACTIVE_PROJECT_KEY = "paperstate-active-project";

interface UploadNotice {
  kind: "info" | "error" | "duplicate";
  message: string;
  duplicateFile?: File;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return (name.slice(0, 2) || "U").toUpperCase();
}

export function App() {
  const { theme, toggle } = useTheme();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeOrgId, setActiveOrgId] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_ORG_KEY),
  );
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_PROJECT_KEY),
  );
  const [activeNav, setActiveNav] = useState<NavKey>(() => {
    if (localStorage.getItem(ACTIVE_PROJECT_KEY)) return "overview";
    if (localStorage.getItem(ACTIVE_ORG_KEY)) return "projects";
    return "organizations";
  });

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const [initialEditorMode, setInitialEditorMode] = useState<
    "read" | "split" | "write" | undefined
  >(undefined);

  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [newDocDialogOpen, setNewDocDialogOpen] = useState(false);
  const [newDocFolderId, setNewDocFolderId] = useState<string | null>(null);
  const [newDocCategory, setNewDocCategory] = useState<
    Exclude<DocCategory, "asset"> | undefined
  >(undefined);
  const [commandOpen, setCommandOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<UploadNotice | null>(null);

  const setupQuery = useQuery({
    queryKey: ["setup-status"],
    queryFn: api.setupStatus,
  });

  const meQuery = useQuery({
    queryKey: ["auth-me"],
    queryFn: api.auth.me,
    enabled: setupQuery.isSuccess && !setupQuery.data.needsSetup,
    retry: false,
  });

  const organizations = meQuery.data?.workspaces ?? [];
  const activeOrg: WorkspaceSummary | undefined =
    organizations.find((o) => o.id === activeOrgId) ?? organizations[0];
  const canEdit = activeOrg ? hasWorkspaceRole(activeOrg.role, "member") : false;

  const projectsQuery = useQuery({
    queryKey: ["projects", activeOrg?.id],
    queryFn: () => api.projects.list(activeOrg!.id),
    enabled: Boolean(activeOrg && activeNav !== "organizations"),
  });

  const projects: ProjectSummary[] = projectsQuery.data?.projects ?? [];
  const activeProject: ProjectSummary | undefined = projects.find(
    (p) => p.id === activeProjectId,
  );

  const isInProjectView =
    activeNav !== "organizations" &&
    activeNav !== "projects" &&
    activeNav !== "org_radar" &&
    activeNav !== "org_team" &&
    activeNav !== "org_settings" &&
    Boolean(activeProject);

  const foldersQuery = useQuery({
    queryKey: ["folders", activeOrg?.id, activeProject?.id],
    queryFn: () => api.folders.list(activeOrg!.id, activeProject!.id),
    enabled: Boolean(activeOrg && activeProject && isInProjectView),
  });

  const tagsQuery = useQuery({
    queryKey: ["tags", activeOrg?.id],
    queryFn: () => api.tags.list(activeOrg!.id),
    enabled: Boolean(activeOrg && isInProjectView),
  });

  const projectDocsQuery = useQuery({
    queryKey: ["documents", activeOrg?.id, activeProject?.id, "tree"],
    queryFn: () =>
      api.documents.list(activeOrg!.id, {
        projectId: activeProject!.id,
        sort: "updated",
      }),
    enabled: Boolean(activeOrg && activeProject && isInProjectView),
  });

  const folders = foldersQuery.data?.folders ?? [];
  const tags = tagsQuery.data?.tags ?? [];
  const projectDocs = projectDocsQuery.data?.documents ?? [];

  const activeFolder = folders.find((f) => f.id === selectedFolderId) ?? null;
  const activeTag = tags.find((t) => t.id === selectedTagId) ?? null;

  useEffect(() => {
    if (activeOrg && activeNav !== "organizations") {
      localStorage.setItem(ACTIVE_ORG_KEY, activeOrg.id);
    }
  }, [activeOrg, activeNav]);

  useEffect(() => {
    if (activeProject && isInProjectView) {
      localStorage.setItem(ACTIVE_PROJECT_KEY, activeProject.id);
    } else if (projectsQuery.isSuccess && !activeProject) {
      localStorage.removeItem(ACTIVE_PROJECT_KEY);
    }
  }, [activeProject, isInProjectView, projectsQuery.isSuccess]);

  const goToOrganizations = useCallback(() => {
    setOpenDocumentId(null);
    setSelectedFolderId(null);
    setSelectedTagId(null);
    setActiveProjectId(null);
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
    setActiveNav("organizations");
  }, []);

  const openOrganization = useCallback((orgId: string) => {
    setActiveOrgId(orgId);
    setActiveProjectId(null);
    localStorage.setItem(ACTIVE_ORG_KEY, orgId);
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
    setSelectedFolderId(null);
    setSelectedTagId(null);
    setOpenDocumentId(null);
    setActiveNav("projects");
  }, []);

  const openProject = useCallback((projectId: string) => {
    setActiveProjectId(projectId);
    localStorage.setItem(ACTIVE_PROJECT_KEY, projectId);
    setSelectedFolderId(null);
    setSelectedTagId(null);
    setOpenDocumentId(null);
    setActiveNav("overview");
  }, []);

  const triggerFilePicker = useCallback(() => {
    if (!canEdit || !activeProject) return;
    fileInputRef.current?.click();
  }, [canEdit, activeProject]);

  const openNewDocModal = useCallback(
    (opts?: {
      folderId?: string | null;
      category?: Exclude<DocCategory, "asset">;
    }) => {
      if (!canEdit || !activeProject) return;
      setNewDocFolderId(opts?.folderId ?? selectedFolderId ?? null);
      setNewDocCategory(opts?.category);
      setNewDocDialogOpen(true);
    },
    [canEdit, activeProject, selectedFolderId],
  );

  const handleUploadFiles = useCallback(
    async (files: FileList | File[], allowDuplicate = false) => {
      if (!activeOrg || !activeProject || !canEdit) return;
      const list = Array.from(files);
      if (list.length === 0) return;

      setUploading(true);
      setUploadNotice(null);
      let uploadedCount = 0;

      for (const file of list) {
        try {
          await api.documents.upload(activeOrg.id, file, {
            projectId: activeProject.id,
            folderId: selectedFolderId ?? undefined,
            allowDuplicate,
          });
          uploadedCount += 1;
        } catch (err) {
          if (err instanceof ApiError && err.code === "DUPLICATE_DOCUMENT") {
            setUploadNotice({
              kind: "duplicate",
              message: err.message,
              duplicateFile: file,
            });
          } else {
            setUploadNotice({
              kind: "error",
              message:
                err instanceof ApiError
                  ? err.message
                  : `Failed to upload ${file.name}.`,
            });
          }
        }
      }

      setUploading(false);
      if (uploadedCount > 0) {
        queryClient.invalidateQueries({ queryKey: ["documents", activeOrg.id] });
        queryClient.invalidateQueries({ queryKey: ["folders", activeOrg.id] });
        queryClient.invalidateQueries({ queryKey: ["projects", activeOrg.id] });
        queryClient.invalidateQueries({ queryKey: ["auth-me"] });
        setUploadNotice((prev) =>
          prev?.kind === "duplicate" || prev?.kind === "error"
            ? prev
            : {
                kind: "info",
                message: `Added ${uploadedCount} ${uploadedCount === 1 ? "file" : "files"} to ${activeFolder ? `${activeProject.name} / ${activeFolder.name}` : activeProject.name}.`,
              },
        );
      }
    },
    [
      activeOrg,
      activeProject,
      activeFolder,
      selectedFolderId,
      canEdit,
      queryClient,
    ],
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (
        isTyping ||
        commandOpen ||
        helpOpen ||
        createOrgOpen ||
        createProjectOpen ||
        newDocDialogOpen
      )
        return;

      if (e.key === "?") {
        e.preventDefault();
        setHelpOpen(true);
      } else if (e.key.toLowerCase() === "n" && canEdit && isInProjectView) {
        e.preventDefault();
        openNewDocModal();
      } else if (e.key.toLowerCase() === "u" && canEdit && isInProjectView) {
        e.preventDefault();
        triggerFilePicker();
      } else if (e.key === "Escape" && openDocumentId) {
        setOpenDocumentId(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    canEdit,
    isInProjectView,
    commandOpen,
    helpOpen,
    createOrgOpen,
    createProjectOpen,
    newDocDialogOpen,
    openDocumentId,
    openNewDocModal,
    triggerFilePicker,
  ]);

  function handleAuthenticated(data: MeResponse) {
    queryClient.setQueryData(["setup-status"], { needsSetup: false });
    queryClient.setQueryData(["auth-me"], data);
    setActiveOrgId(data.workspaces[0]?.id ?? null);
    setActiveProjectId(null);
    setActiveNav("organizations");
  }

  async function handleLogout() {
    await api.auth.logout();
    setOpenDocumentId(null);
    setSelectedFolderId(null);
    setSelectedTagId(null);
    setActiveProjectId(null);
    localStorage.removeItem(ACTIVE_ORG_KEY);
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
    queryClient.removeQueries({ queryKey: ["auth-me"] });
    queryClient.invalidateQueries({ queryKey: ["setup-status"] });
  }

  if (setupQuery.isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas text-sm text-muted">
        Starting Paperstate...
      </div>
    );
  }

  if (setupQuery.isError) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-2 bg-canvas px-4 text-center">
        <p className="text-sm font-medium text-primary">
          Cannot reach Paperstate server
        </p>
        <p className="font-mono text-xs text-muted">
          Run `npm run dev` to start the local API and web server.
        </p>
      </div>
    );
  }

  if (setupQuery.data?.needsSetup) {
    return (
      <AuthScreen needsSetup={true} onAuthenticated={handleAuthenticated} />
    );
  }

  if (meQuery.isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas text-sm text-muted">
        Loading organizations...
      </div>
    );
  }

  if (!meQuery.data) {
    return (
      <AuthScreen needsSetup={false} onAuthenticated={handleAuthenticated} />
    );
  }

  const { user } = meQuery.data;

  return (
    <div
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-canvas text-primary"
      onDragOver={(e) => {
        if (!canEdit || !isInProjectView) return;
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setIsDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setIsDragging(false);
        if (isInProjectView && e.dataTransfer.files.length > 0) {
          void handleUploadFiles(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleUploadFiles(e.target.files);
            e.target.value = "";
          }
        }}
      />

      {isDragging && activeProject && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-canvas/85 backdrop-blur-xs">
          <div className="rounded-xl border-2 border-dashed border-accent bg-surface px-10 py-8 text-center shadow-xl">
            <UploadSimple
              size={28}
              weight="duotone"
              className="mx-auto text-accent"
            />
            <p className="mt-2 text-sm font-semibold text-primary">
              Drop specs, PDFs, or diagrams into{" "}
              {activeFolder
                ? `${activeProject.name} / ${activeFolder.name}`
                : activeProject.name}
            </p>
            <p className="mt-1 text-xs text-muted">
              Markdown files open directly in the editor; PDFs &amp; assets are
              indexed for ⌘K search.
            </p>
          </div>
        </div>
      )}

      {/* Global Top Breadcrumb Bar (Supabase Studio Style) */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-3.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={goToOrganizations}
            title="Paperstate — All organizations"
            aria-label="Paperstate — All organizations"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-cta text-cta-fg transition-opacity hover:opacity-90"
          >
            <PaperstateLogo size={15} />
          </button>

          <span className="px-0.5 text-sm text-border">/</span>

          {activeNav === "organizations" || !activeOrg ? (
            <span className="px-1.5 text-xs font-medium text-primary">
              Organizations
            </span>
          ) : (
            <>
              <WorkspaceSwitcher
                organizations={organizations}
                activeOrganization={activeOrg}
                onSelect={openOrganization}
                onViewAll={goToOrganizations}
                onCreateNew={() => setCreateOrgOpen(true)}
              />

              {isInProjectView && activeProject && (
                <>
                  <span className="px-0.5 text-sm text-border">/</span>
                  <ProjectSwitcher
                    projects={projects}
                    activeProject={activeProject}
                    canCreate={canEdit}
                    onSelect={openProject}
                    onViewAll={() => openOrganization(activeOrg.id)}
                    onCreateNew={() => setCreateProjectOpen(true)}
                  />
                </>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isInProjectView && activeProject && (
            <>
              <Button
                type="button"
                disabled={!canEdit || uploading}
                onClick={triggerFilePicker}
                className="hidden items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-primary hover:bg-subtle disabled:opacity-50 sm:inline-flex"
              >
                <UploadSimple size={13} />
                <span>{uploading ? "Uploading..." : "Upload"}</span>
              </Button>

              <Button
                type="button"
                disabled={!canEdit}
                onClick={() => openNewDocModal()}
                className="inline-flex items-center gap-1.5 rounded-md bg-cta px-2.5 py-1 text-xs font-medium text-cta-fg transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Plus size={13} weight="bold" />
                <span>New Doc</span>
              </Button>
            </>
          )}

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="flex items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1 text-left text-xs text-muted transition-colors hover:border-accent/50 hover:text-primary"
          >
            <MagnifyingGlass size={13} />
            <span className="hidden sm:inline">Search...</span>
            <kbd className="rounded border border-border bg-canvas px-1 py-0.25 font-mono text-[10px]">
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="Quick guide"
            title="Quick guide (?)"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-subtle hover:text-primary"
          >
            <Question size={16} />
          </button>

          <button
            type="button"
            onClick={toggle}
            aria-label="Toggle theme"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-subtle hover:text-primary"
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <Menu>
            <MenuTrigger
              aria-label="Account menu"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface font-mono text-[11px] font-semibold text-primary transition-colors hover:border-accent/60"
            >
              {getInitials(user.name)}
            </MenuTrigger>
            <MenuContent
              sideOffset={6}
              align="end"
              className="z-50 min-w-52 rounded-lg border border-border bg-surface p-1 shadow-lg"
            >
              <div className="px-2.5 py-1.5">
                <div className="truncate text-xs font-medium text-primary">
                  {user.name}
                </div>
                <div className="truncate font-mono text-[11px] text-muted">
                  {user.email}
                </div>
              </div>
              <MenuSeparator className="my-1 h-px bg-border" />
              <MenuItem
                value="orgs"
                label="Your organizations"
                onSelect={goToOrganizations}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-primary outline-none data-highlighted:bg-subtle"
              >
                <Buildings size={14} className="text-muted" />
                <span>Your organizations</span>
              </MenuItem>
              <MenuItem
                value="logout"
                label="Sign out"
                onSelect={() => void handleLogout()}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-rose-600 outline-none data-highlighted:bg-rose-500/10 dark:text-rose-400"
              >
                <SignOut size={14} />
                <span>Sign out</span>
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </header>

      {uploadNotice && (
        <div
          className={`flex shrink-0 items-center justify-between gap-3 border-b px-5 py-2 text-xs ${
            uploadNotice.kind === "error"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
              : uploadNotice.kind === "duplicate"
                ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <span>{uploadNotice.message}</span>
          <div className="flex items-center gap-2">
            {uploadNotice.kind === "duplicate" &&
              uploadNotice.duplicateFile && (
                <button
                  type="button"
                  onClick={() =>
                    void handleUploadFiles([uploadNotice.duplicateFile!], true)
                  }
                  className="rounded border border-current px-2 py-0.5 font-medium hover:opacity-80"
                >
                  Upload Copy Anyway
                </button>
              )}
            <button
              type="button"
              onClick={() => setUploadNotice(null)}
              aria-label="Dismiss notice"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Body Area: adapts cleanly across Organizations → Organization → Project */}
      <div className="flex flex-1 overflow-hidden">
        {/* Level 2: Slim Supabase-style Org Icon Rail */}
        {activeOrg &&
          (activeNav === "projects" ||
            activeNav === "org_radar" ||
            activeNav === "org_team" ||
            activeNav === "org_settings") && (
            <aside className="flex w-12 shrink-0 flex-col items-center justify-between border-r border-border bg-surface py-3">
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  title="Projects"
                  aria-label="Projects"
                  onClick={() => {
                    setOpenDocumentId(null);
                    setActiveNav("projects");
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                    activeNav === "projects"
                      ? "bg-subtle text-primary"
                      : "text-muted hover:bg-subtle/60 hover:text-primary"
                  }`}
                >
                  <SquaresFour
                    size={17}
                    weight={activeNav === "projects" ? "fill" : "regular"}
                  />
                </button>

                <button
                  type="button"
                  title="Organization Action Radar"
                  aria-label="Organization Action Radar"
                  onClick={() => {
                    setOpenDocumentId(null);
                    setActiveNav("org_radar");
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                    activeNav === "org_radar"
                      ? "bg-subtle text-primary"
                      : "text-muted hover:bg-subtle/60 hover:text-primary"
                  }`}
                >
                  <ListChecks
                    size={17}
                    weight={activeNav === "org_radar" ? "fill" : "regular"}
                  />
                </button>

                <button
                  type="button"
                  title="Team & Access"
                  aria-label="Team & Access"
                  onClick={() => {
                    setOpenDocumentId(null);
                    setActiveNav("org_team");
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                    activeNav === "org_team"
                      ? "bg-subtle text-primary"
                      : "text-muted hover:bg-subtle/60 hover:text-primary"
                  }`}
                >
                  <Users
                    size={17}
                    weight={activeNav === "org_team" ? "fill" : "regular"}
                  />
                </button>

                <button
                  type="button"
                  title="Organization Settings"
                  aria-label="Organization Settings"
                  onClick={() => {
                    setOpenDocumentId(null);
                    setActiveNav("org_settings");
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                    activeNav === "org_settings"
                      ? "bg-subtle text-primary"
                      : "text-muted hover:bg-subtle/60 hover:text-primary"
                  }`}
                >
                  <GearSix
                    size={17}
                    weight={activeNav === "org_settings" ? "fill" : "regular"}
                  />
                </button>
              </div>

              <button
                type="button"
                title="All organizations"
                aria-label="All organizations"
                onClick={goToOrganizations}
                className="flex h-8 w-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-subtle hover:text-primary"
              >
                <Buildings size={17} />
              </button>
            </aside>
          )}

        {/* Level 3: Project Documentation Sidebar */}
        {activeOrg && isInProjectView && activeProject && (
          <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-surface px-3 py-3">
            <button
              type="button"
              onClick={() => openOrganization(activeOrg.id)}
              className="mb-2 flex items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-muted transition-colors hover:bg-subtle/60 hover:text-primary"
            >
              <ArrowLeft size={12} />
              <span className="truncate">Back to {activeOrg.name}</span>
            </button>

            <nav className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setOpenDocumentId(null);
                  setSelectedFolderId(null);
                  setSelectedTagId(null);
                  setActiveNav("overview");
                }}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${
                  activeNav === "overview" && !openDocumentId
                    ? "bg-subtle font-medium text-primary"
                    : "text-muted hover:bg-subtle/60 hover:text-primary"
                }`}
              >
                <BookOpenText
                  size={16}
                  weight={
                    activeNav === "overview" && !openDocumentId
                      ? "fill"
                      : "regular"
                  }
                />
                <span>Project Hub</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenDocumentId(null);
                  setSelectedFolderId(null);
                  setSelectedTagId(null);
                  setActiveNav("documents");
                }}
                className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${
                  activeNav === "documents" &&
                  !openDocumentId &&
                  !selectedFolderId &&
                  !selectedTagId
                    ? "bg-subtle font-medium text-primary"
                    : "text-muted hover:bg-subtle/60 hover:text-primary"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <FileText
                    size={16}
                    weight={
                      activeNav === "documents" &&
                      !openDocumentId &&
                      !selectedFolderId &&
                      !selectedTagId
                        ? "fill"
                        : "regular"
                    }
                  />
                  <span>All Docs &amp; Assets</span>
                </span>
                {projectDocs.length > 0 && (
                  <span className="font-mono text-[10px] text-muted">
                    {projectDocs.length}
                  </span>
                )}
              </button>
            </nav>

            <ProjectSidebarTree
              workspaceId={activeOrg.id}
              projectId={activeProject.id}
              workspaceRole={activeOrg.role}
              folders={folders}
              documents={projectDocs}
              tags={tags}
              openDocumentId={openDocumentId}
              selectedFolderId={selectedFolderId}
              selectedTagId={selectedTagId}
              onOpenDocument={(docId) => {
                setInitialEditorMode("read");
                setOpenDocumentId(docId);
              }}
              onSelectFolder={(folderId) => {
                setSelectedFolderId(folderId);
                setSelectedTagId(null);
                setOpenDocumentId(null);
                setActiveNav("documents");
              }}
              onSelectTag={(tagId) => {
                setSelectedTagId(tagId);
                setSelectedFolderId(null);
                setOpenDocumentId(null);
                setActiveNav("documents");
              }}
              onNewDocInFolder={(folderId) => openNewDocModal({ folderId })}
            />

            <div className="mt-2 space-y-0.5 border-t border-border pt-2">
              <button
                type="button"
                onClick={() => {
                  setOpenDocumentId(null);
                  setSelectedFolderId(null);
                  setSelectedTagId(null);
                  setActiveNav("trash");
                }}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                  activeNav === "trash" && !openDocumentId
                    ? "bg-subtle font-medium text-primary"
                    : "text-muted hover:bg-subtle/60 hover:text-primary"
                }`}
              >
                <Trash size={14} />
                <span>Trash</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenDocumentId(null);
                  setSelectedFolderId(null);
                  setSelectedTagId(null);
                  setActiveNav("project_settings");
                }}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                  activeNav === "project_settings" && !openDocumentId
                    ? "bg-subtle font-medium text-primary"
                    : "text-muted hover:bg-subtle/60 hover:text-primary"
                }`}
              >
                <SlidersHorizontal size={14} />
                <span>Project Settings</span>
              </button>
            </div>
          </aside>
        )}

        {/* Main Content Canvas */}
        <main className="flex-1 overflow-y-auto bg-canvas p-6">
          {activeNav === "organizations" || !activeOrg ? (
            <OrganizationsView
              organizations={organizations}
              onSelectOrganization={openOrganization}
              onCreateOrganization={() => setCreateOrgOpen(true)}
            />
          ) : openDocumentId ? (
            <DocumentDetailView
              workspaceId={activeOrg.id}
              workspaceName={
                activeProject
                  ? `${activeOrg.name} / ${activeProject.name}`
                  : activeOrg.name
              }
              workspaceRole={activeOrg.role}
              documentId={openDocumentId}
              allDocuments={projectDocs}
              projects={projects}
              initialEditorMode={initialEditorMode}
              onOpenDocument={(docId) => {
                setInitialEditorMode("read");
                setOpenDocumentId(docId);
              }}
              onMovedToProject={(nextProjectId) => {
                setActiveProjectId(nextProjectId);
                localStorage.setItem(ACTIVE_PROJECT_KEY, nextProjectId);
                setSelectedFolderId(null);
                queryClient.invalidateQueries({
                  queryKey: ["projects", activeOrg.id],
                });
                queryClient.invalidateQueries({
                  queryKey: ["documents", activeOrg.id],
                });
              }}
              onBack={() => setOpenDocumentId(null)}
              onMutated={() => {
                queryClient.invalidateQueries({
                  queryKey: ["projects", activeOrg.id],
                });
                queryClient.invalidateQueries({ queryKey: ["auth-me"] });
              }}
            />
          ) : activeNav === "org_radar" ? (
            <OrgRadarView
              organization={activeOrg}
              projects={projects}
              onOpenProjectDoc={(projectId, docId) => {
                if (projectId) {
                  setActiveProjectId(projectId);
                  localStorage.setItem(ACTIVE_PROJECT_KEY, projectId);
                }
                setSelectedFolderId(null);
                setSelectedTagId(null);
                setInitialEditorMode("read");
                setActiveNav("overview");
                setOpenDocumentId(docId);
              }}
            />
          ) : activeNav === "org_team" || activeNav === "org_settings" ? (
            <WorkspaceSettingsView
              workspace={activeOrg}
              currentUserId={user.id}
              section={activeNav === "org_team" ? "team" : "settings"}
              onUpdated={() =>
                queryClient.invalidateQueries({ queryKey: ["auth-me"] })
              }
              onDeleted={() => {
                setActiveOrgId(null);
                setActiveProjectId(null);
                localStorage.removeItem(ACTIVE_ORG_KEY);
                localStorage.removeItem(ACTIVE_PROJECT_KEY);
                setActiveNav("organizations");
                queryClient.invalidateQueries({ queryKey: ["auth-me"] });
              }}
            />
          ) : activeNav === "projects" || !activeProject ? (
            <WorkspaceProjectsView
              organization={activeOrg}
              projects={projects}
              isLoading={projectsQuery.isLoading}
              onSelectProject={openProject}
              onCreateProject={() => setCreateProjectOpen(true)}
              onOpenOrgSettings={() => setActiveNav("org_settings")}
            />
          ) : activeNav === "project_settings" ? (
            <ProjectSettingsView
              workspaceId={activeOrg.id}
              workspaceRole={activeOrg.role}
              project={activeProject}
              onUpdated={() => {
                queryClient.invalidateQueries({
                  queryKey: ["projects", activeOrg.id],
                });
                queryClient.invalidateQueries({ queryKey: ["auth-me"] });
              }}
              onDeleted={() => {
                setActiveProjectId(null);
                localStorage.removeItem(ACTIVE_PROJECT_KEY);
                setSelectedFolderId(null);
                setSelectedTagId(null);
                setActiveNav("projects");
                queryClient.invalidateQueries({
                  queryKey: ["projects", activeOrg.id],
                });
                queryClient.invalidateQueries({ queryKey: ["auth-me"] });
              }}
            />
          ) : activeNav === "documents" || activeNav === "trash" ? (
            <DocumentExplorer
              workspaceId={activeOrg.id}
              projectId={activeProject.id}
              workspaceRole={activeOrg.role}
              mode={activeNav === "trash" ? "trash" : "all"}
              folderId={selectedFolderId}
              tagId={selectedTagId}
              tags={tags}
              activeFolder={activeFolder}
              activeTag={activeTag}
              onSelectTag={(nextTagId) => {
                setSelectedTagId(nextTagId);
                if (nextTagId) setSelectedFolderId(null);
              }}
              onClearFilter={() => {
                setSelectedFolderId(null);
                setSelectedTagId(null);
              }}
              onOpenDocument={(docId) => {
                setInitialEditorMode("read");
                setOpenDocumentId(docId);
              }}
              onRequestNewDoc={() => openNewDocModal()}
              onRequestUpload={triggerFilePicker}
              onDocumentsMutated={() => {
                queryClient.invalidateQueries({
                  queryKey: ["projects", activeOrg.id],
                });
                queryClient.invalidateQueries({ queryKey: ["auth-me"] });
              }}
            />
          ) : (
            <ProjectHubOverview
              workspace={activeOrg}
              project={activeProject}
              documents={projectDocs}
              onOpenDocument={(docId) => {
                setInitialEditorMode("read");
                setOpenDocumentId(docId);
              }}
              onCreateFromTemplate={(category) => openNewDocModal({ category })}
              onOpenNewDoc={() => openNewDocModal()}
              onUploadAsset={triggerFilePicker}
              onViewAllDocs={() => {
                setSelectedFolderId(null);
                setSelectedTagId(null);
                setActiveNav("documents");
              }}
            />
          )}
        </main>
      </div>

      <CreateWorkspaceDialog
        open={createOrgOpen}
        onOpenChange={setCreateOrgOpen}
        onCreated={(created) => {
          queryClient.invalidateQueries({ queryKey: ["auth-me"] });
          openOrganization(created.id);
        }}
      />

      {activeOrg && (
        <CreateProjectDialog
          open={createProjectOpen}
          onOpenChange={setCreateProjectOpen}
          workspaceId={activeOrg.id}
          workspaceName={activeOrg.name}
          onCreated={(created) => {
            queryClient.invalidateQueries({
              queryKey: ["projects", activeOrg.id],
            });
            queryClient.invalidateQueries({ queryKey: ["auth-me"] });
            openProject(created.id);
          }}
        />
      )}

      {activeOrg && activeProject && (
        <NewDocDialog
          open={newDocDialogOpen}
          onOpenChange={setNewDocDialogOpen}
          workspaceId={activeOrg.id}
          projectId={activeProject.id}
          folders={folders}
          defaultFolderId={newDocFolderId}
          defaultCategory={newDocCategory}
          onCreated={(created) => {
            queryClient.invalidateQueries({
              queryKey: ["documents", activeOrg.id],
            });
            queryClient.invalidateQueries({
              queryKey: ["folders", activeOrg.id],
            });
            queryClient.invalidateQueries({
              queryKey: ["projects", activeOrg.id],
            });
            queryClient.invalidateQueries({ queryKey: ["auth-me"] });
            setInitialEditorMode("split");
            setOpenDocumentId(created.id);
          }}
        />
      )}

      <HelpGuideDialog open={helpOpen} onOpenChange={setHelpOpen} />

      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        workspaces={organizations}
        projects={projects}
        onSelectWorkspace={openOrganization}
        onSelectProject={(projectId) => {
          openProject(projectId);
        }}
        onSelectHit={(hit) => {
          setActiveOrgId(hit.workspaceId);
          setActiveProjectId(hit.projectId);
          localStorage.setItem(ACTIVE_ORG_KEY, hit.workspaceId);
          if (hit.projectId) {
            localStorage.setItem(ACTIVE_PROJECT_KEY, hit.projectId);
          }
          setSelectedFolderId(null);
          setSelectedTagId(null);
          setInitialEditorMode("read");
          setActiveNav("overview");
          setOpenDocumentId(hit.documentId);
        }}
      />
    </div>
  );
}
