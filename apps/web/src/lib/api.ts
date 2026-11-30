import type {
  BackupInfoResponse,
  CustomPropertyDto,
  CustomPropertyType,
  DocCategory,
  DocLinkRelation,
  DocType,
  DocumentDetail,
  DocumentSnapshotDetail,
  DocumentSnapshotSummary,
  DocumentStatus,
  DocumentSummary,
  FolderDto,
  HealthResponse,
  MeResponse,
  ProjectRadarResponse,
  ProjectStarterKit,
  ProjectStatus,
  ProjectSummary,
  ProjectSyncResponse,
  SearchResponse,
  SetupStatusResponse,
  TagDto,
  WorkspaceMemberDto,
  WorkspaceRole,
  WorkspaceStatus,
  WorkspaceSummary,
  ZipImportResponse,
} from "@paperstate/shared";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly data?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const headers: HeadersInit = isFormData
    ? { ...init?.headers }
    : { "Content-Type": "application/json", ...init?.headers };

  const response = await fetch(path, {
    credentials: "include",
    ...init,
    headers,
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(
      body?.error?.message ?? `Request failed (${response.status})`,
      response.status,
      body?.error?.code ?? "REQUEST_FAILED",
      body ?? undefined,
    );
  }

  return (await response.json()) as T;
}

export const api = {
  health: () => request<HealthResponse>("/api/v1/health"),
  setupStatus: () => request<SetupStatusResponse>("/api/v1/setup/status"),

  auth: {
    me: () => request<MeResponse>("/api/v1/auth/me"),
    register: (payload: {
      email: string;
      name: string;
      password: string;
      workspaceName?: string;
    }) =>
      request<MeResponse>("/api/v1/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    login: (payload: { email: string; password: string }) =>
      request<MeResponse>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    logout: () =>
      request<{ ok: boolean }>("/api/v1/auth/logout", {
        method: "POST",
      }),
  },

  workspaces: {
    list: () =>
      request<{ workspaces: WorkspaceSummary[] }>("/api/v1/workspaces"),
    create: (payload: {
      name: string;
      description?: string;
      color?: string;
      repoUrl?: string | null;
      liveUrl?: string | null;
      techStack?: string[];
    }) =>
      request<{ workspace: WorkspaceSummary }>("/api/v1/workspaces", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (
      wsId: string,
      payload: {
        name?: string;
        description?: string;
        color?: string;
        repoUrl?: string | null;
        liveUrl?: string | null;
        techStack?: string[];
        status?: WorkspaceStatus;
      },
    ) =>
      request<{ workspace: WorkspaceSummary }>(`/api/v1/workspaces/${wsId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    remove: (wsId: string, permanent = false) =>
      request<{ ok: boolean }>(
        `/api/v1/workspaces/${wsId}${permanent ? "?permanent=true" : ""}`,
        { method: "DELETE" },
      ),
    listMembers: (wsId: string) =>
      request<{ members: WorkspaceMemberDto[] }>(
        `/api/v1/workspaces/${wsId}/members`,
      ),
    addMember: (
      wsId: string,
      payload: {
        email: string;
        role: "viewer" | "member" | "admin";
        name?: string;
        password?: string;
      },
    ) =>
      request<{ member: WorkspaceMemberDto }>(
        `/api/v1/workspaces/${wsId}/members`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      ),
    updateMemberRole: (wsId: string, userId: string, role: WorkspaceRole) =>
      request<{ ok: boolean; userId: string; role: WorkspaceRole }>(
        `/api/v1/workspaces/${wsId}/members/${userId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ role }),
        },
      ),
    removeMember: (wsId: string, userId: string) =>
      request<{ ok: boolean }>(`/api/v1/workspaces/${wsId}/members/${userId}`, {
        method: "DELETE",
      }),
  },

  projects: {
    list: (wsId: string) =>
      request<{ projects: ProjectSummary[] }>(
        `/api/v1/workspaces/${wsId}/projects`,
      ),
    create: (
      wsId: string,
      payload: {
        name: string;
        description?: string;
        color?: string;
        repoUrl?: string | null;
        liveUrl?: string | null;
        localDocsPath?: string | null;
        techStack?: string[];
        starterKit?: ProjectStarterKit;
      },
    ) =>
      request<{ project: ProjectSummary }>(
        `/api/v1/workspaces/${wsId}/projects`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      ),
    update: (
      wsId: string,
      projectId: string,
      payload: {
        name?: string;
        description?: string;
        color?: string;
        repoUrl?: string | null;
        liveUrl?: string | null;
        localDocsPath?: string | null;
        techStack?: string[];
        status?: ProjectStatus;
      },
    ) =>
      request<{ project: ProjectSummary }>(
        `/api/v1/workspaces/${wsId}/projects/${projectId}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
      ),
    sync: (
      wsId: string,
      projectId: string,
      direction: "pull" | "push" | "both" = "both",
    ) =>
      request<ProjectSyncResponse>(
        `/api/v1/workspaces/${wsId}/projects/${projectId}/sync`,
        {
          method: "POST",
          body: JSON.stringify({ direction }),
        },
      ),
    remove: (wsId: string, projectId: string, permanent = false) =>
      request<{ ok: boolean }>(
        `/api/v1/workspaces/${wsId}/projects/${projectId}${permanent ? "?permanent=true" : ""}`,
        { method: "DELETE" },
      ),
  },

  folders: {
    list: (wsId: string, projectId?: string) => {
      const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : "";
      return request<{ folders: FolderDto[] }>(
        `/api/v1/workspaces/${wsId}/folders${qs}`,
      );
    },
    create: (
      wsId: string,
      payload: {
        name: string;
        projectId?: string | null;
        parentId?: string | null;
        color?: string;
      },
    ) =>
      request<{ folder: FolderDto }>(`/api/v1/workspaces/${wsId}/folders`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (
      wsId: string,
      folderId: string,
      payload: { name?: string; parentId?: string | null; color?: string | null },
    ) =>
      request<{ folder: FolderDto }>(
        `/api/v1/workspaces/${wsId}/folders/${folderId}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
      ),
    remove: (wsId: string, folderId: string) =>
      request<{ ok: boolean }>(
        `/api/v1/workspaces/${wsId}/folders/${folderId}`,
        { method: "DELETE" },
      ),
  },

  tags: {
    list: (wsId: string) =>
      request<{ tags: TagDto[] }>(`/api/v1/workspaces/${wsId}/tags`),
    create: (wsId: string, payload: { name: string; color?: string }) =>
      request<{ tag: TagDto }>(`/api/v1/workspaces/${wsId}/tags`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    remove: (wsId: string, tagId: string) =>
      request<{ ok: boolean }>(`/api/v1/workspaces/${wsId}/tags/${tagId}`, {
        method: "DELETE",
      }),
  },

  properties: {
    list: (wsId: string) =>
      request<{ properties: CustomPropertyDto[] }>(
        `/api/v1/workspaces/${wsId}/properties`,
      ),
    create: (
      wsId: string,
      payload: {
        name: string;
        type: CustomPropertyType;
        options?: string[];
      },
    ) =>
      request<{ property: CustomPropertyDto }>(
        `/api/v1/workspaces/${wsId}/properties`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      ),
    remove: (wsId: string, propId: string) =>
      request<{ ok: boolean }>(
        `/api/v1/workspaces/${wsId}/properties/${propId}`,
        { method: "DELETE" },
      ),
  },

  documents: {
    list: (
      wsId: string,
      params?: {
        projectId?: string;
        status?: DocumentStatus;
        category?: DocCategory;
        docType?: DocType;
        folderId?: string;
        tagId?: string;
        trashed?: boolean;
        sort?: "updated" | "newest" | "oldest" | "title" | "size";
      },
    ) => {
      const qs = new URLSearchParams();
      if (params?.projectId) qs.set("projectId", params.projectId);
      if (params?.status) qs.set("status", params.status);
      if (params?.category) qs.set("category", params.category);
      if (params?.docType) qs.set("docType", params.docType);
      if (params?.folderId) qs.set("folderId", params.folderId);
      if (params?.tagId) qs.set("tagId", params.tagId);
      if (params?.trashed) qs.set("trashed", "true");
      if (params?.sort) qs.set("sort", params.sort);
      const query = qs.toString();
      return request<{ documents: DocumentSummary[] }>(
        `/api/v1/workspaces/${wsId}/documents${query ? `?${query}` : ""}`,
      );
    },
    createMarkdown: (
      wsId: string,
      payload: {
        title: string;
        content: string;
        category: DocCategory;
        projectId?: string | null;
        folderId?: string | null;
        status?: DocumentStatus;
        tagIds?: string[];
      },
    ) =>
      request<{ document: DocumentDetail }>(
        `/api/v1/workspaces/${wsId}/documents/markdown`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      ),
    upload: (
      wsId: string,
      file: File,
      options?: {
        projectId?: string;
        folderId?: string;
        allowDuplicate?: boolean;
      },
    ) => {
      const formData = new FormData();
      formData.append("file", file);
      if (options?.projectId) formData.append("projectId", options.projectId);
      if (options?.folderId) formData.append("folderId", options.folderId);
      if (options?.allowDuplicate) formData.append("allowDuplicate", "true");
      return request<{ document: DocumentSummary }>(
        `/api/v1/workspaces/${wsId}/documents`,
        {
          method: "POST",
          body: formData,
        },
      );
    },
    get: (wsId: string, docId: string) =>
      request<{ document: DocumentDetail }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}`,
      ),
    update: (
      wsId: string,
      docId: string,
      payload: {
        title?: string;
        content?: string;
        category?: DocCategory;
        status?: DocumentStatus;
        projectId?: string | null;
        folderId?: string | null;
        documentDate?: number | null;
        tagIds?: string[];
        properties?: Array<{
          propertyId: string;
          valueText?: string | null;
          valueNumber?: number | null;
          valueDate?: number | null;
        }>;
      },
    ) =>
      request<{ document: DocumentDetail }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
      ),
    remove: (wsId: string, docId: string, permanent = false) =>
      request<{ ok: boolean }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}${permanent ? "?permanent=true" : ""}`,
        { method: "DELETE" },
      ),
    restore: (wsId: string, docId: string) =>
      request<{ ok: boolean }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}/restore`,
        { method: "POST" },
      ),
    reprocess: (wsId: string, docId: string) =>
      request<{ ok: boolean }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}/reprocess`,
        { method: "POST" },
      ),
    listSnapshots: (wsId: string, docId: string) =>
      request<{ snapshots: DocumentSnapshotSummary[] }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}/snapshots`,
      ),
    createSnapshot: (wsId: string, docId: string, label: string) =>
      request<{ snapshot: DocumentSnapshotSummary }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}/snapshots`,
        {
          method: "POST",
          body: JSON.stringify({ label }),
        },
      ),
    getSnapshot: (wsId: string, docId: string, snapId: string) =>
      request<{ snapshot: DocumentSnapshotDetail }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}/snapshots/${snapId}`,
      ),
    restoreSnapshot: (wsId: string, docId: string, snapId: string) =>
      request<{ document: DocumentDetail }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}/snapshots/${snapId}/restore`,
        { method: "POST" },
      ),
    createLink: (
      wsId: string,
      docId: string,
      payload: { targetDocumentId: string; relationType: DocLinkRelation },
    ) =>
      request<{ ok: boolean; id: string }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}/links`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      ),
    removeLink: (wsId: string, docId: string, linkId: string) =>
      request<{ ok: boolean }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}/links/${linkId}`,
        { method: "DELETE" },
      ),
    contentUrl: (wsId: string, docId: string, download = false) =>
      `/api/v1/workspaces/${wsId}/documents/${docId}/content${download ? "?download=true" : ""}`,
    exportContextUrl: (wsId: string, projectId?: string) =>
      `/api/v1/workspaces/${wsId}/documents/export/context${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ""}`,
    exportZipUrl: (wsId: string, projectId?: string) =>
      `/api/v1/workspaces/${wsId}/documents/export/zip${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ""}`,
    importZip: (wsId: string, file: File, projectId?: string) => {
      const formData = new FormData();
      formData.append("file", file);
      if (projectId) formData.append("projectId", projectId);
      return request<ZipImportResponse>(
        `/api/v1/workspaces/${wsId}/documents/import/zip`,
        {
          method: "POST",
          body: formData,
        },
      );
    },
    radar: (wsId: string, projectId?: string) =>
      request<ProjectRadarResponse>(
        `/api/v1/workspaces/${wsId}/documents/radar${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ""}`,
      ),
    toggleChecklist: (wsId: string, docId: string, lineIndex: number) =>
      request<{ ok: boolean; checked: boolean }>(
        `/api/v1/workspaces/${wsId}/documents/${docId}/checklists/toggle`,
        {
          method: "POST",
          body: JSON.stringify({ lineIndex }),
        },
      ),
  },

  search: (query: string, workspaceId?: string, projectId?: string) => {
    const qs = new URLSearchParams({ q: query });
    if (workspaceId) qs.set("workspaceId", workspaceId);
    if (projectId) qs.set("projectId", projectId);
    return request<SearchResponse>(`/api/v1/search?${qs.toString()}`);
  },

  backup: {
    info: () => request<BackupInfoResponse>("/api/v1/backup/info"),
    exportUrl: () => "/api/v1/backup/export",
  },
};
