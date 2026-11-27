import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  isInstanceAdmin: integer("is_instance_admin").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  icon: text("icon"),
  color: text("color"),
  repoUrl: text("repo_url"),
  liveUrl: text("live_url"),
  techStackJson: text("tech_stack_json"),
  status: text("status").notNull().default("active"),
  storageQuotaBytes: integer("storage_quota_bytes"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const workspaceMembers = sqliteTable(
  "workspace_members",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    joinedAt: integer("joined_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.userId] }),
    index("workspace_members_user_id_idx").on(table.userId),
  ],
);

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    icon: text("icon"),
    color: text("color"),
    repoUrl: text("repo_url"),
    liveUrl: text("live_url"),
    localDocsPath: text("local_docs_path"),
    lastSyncedAt: integer("last_synced_at"),
    techStackJson: text("tech_stack_json"),
    status: text("status").notNull().default("active"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("projects_workspace_slug_uniq").on(
      table.workspaceId,
      table.slug,
    ),
    index("projects_workspace_idx").on(table.workspaceId),
  ],
);

export const folders = sqliteTable(
  "folders",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: text("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    parentId: text("parent_id"),
    name: text("name").notNull(),
    color: text("color"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("folders_workspace_parent_idx").on(table.workspaceId, table.parentId),
    index("folders_project_parent_idx").on(table.projectId, table.parentId),
  ],
);

export const documents = sqliteTable(
  "documents",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: text("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    folderId: text("folder_id").references(() => folders.id, {
      onDelete: "set null",
    }),
    docType: text("doc_type").notNull().default("file"),
    category: text("category").notNull().default("asset"),
    title: text("title").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    storageKey: text("storage_key").notNull(),
    thumbnailKey: text("thumbnail_key"),
    pageCount: integer("page_count"),
    extractedText: text("extracted_text"),
    processingStatus: text("processing_status").notNull().default("pending"),
    processingError: text("processing_error"),
    status: text("status").notNull().default("inbox"),
    documentDate: integer("document_date"),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => users.id),
    deletedAt: integer("deleted_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("documents_workspace_deleted_created_idx").on(
      table.workspaceId,
      table.deletedAt,
      table.createdAt,
    ),
    index("documents_workspace_folder_idx").on(
      table.workspaceId,
      table.folderId,
    ),
    index("documents_workspace_sha256_idx").on(table.workspaceId, table.sha256),
    index("documents_workspace_status_idx").on(table.workspaceId, table.status),
  ],
);

export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("#64748B"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("tags_workspace_name_uniq").on(table.workspaceId, table.name),
  ],
);

export const documentTags = sqliteTable(
  "document_tags",
  {
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.documentId, table.tagId] })],
);

export const customProperties = sqliteTable(
  "custom_properties",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    key: text("key").notNull(),
    type: text("type").notNull(),
    optionsJson: text("options_json"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("custom_properties_workspace_key_uniq").on(
      table.workspaceId,
      table.key,
    ),
  ],
);

export const documentPropertyValues = sqliteTable(
  "document_property_values",
  {
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    propertyId: text("property_id")
      .notNull()
      .references(() => customProperties.id, { onDelete: "cascade" }),
    valueText: text("value_text"),
    valueNumber: real("value_number"),
    valueDate: integer("value_date"),
  },
  (table) => [primaryKey({ columns: [table.documentId, table.propertyId] })],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    payloadJson: text("payload_json").notNull(),
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    runAt: integer("run_at").notNull(),
    lockedUntil: integer("locked_until"),
    lastError: text("last_error"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [index("jobs_status_run_at_idx").on(table.status, table.runAt)],
);

export const documentSnapshots = sqliteTable(
  "document_snapshots",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    label: text("label").notNull(),
    title: text("title").notNull(),
    status: text("status").notNull(),
    content: text("content").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("document_snapshots_doc_version_idx").on(
      table.documentId,
      table.versionNumber,
    ),
  ],
);

export const documentLinks = sqliteTable(
  "document_links",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    sourceDocumentId: text("source_document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    targetDocumentId: text("target_document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    relationType: text("relation_type").notNull().default("relates_to"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("document_links_src_tgt_uniq").on(
      table.sourceDocumentId,
      table.targetDocumentId,
    ),
    index("document_links_target_idx").on(table.targetDocumentId),
  ],
);
