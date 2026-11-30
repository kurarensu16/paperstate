import { z } from "zod";

export const WORKSPACE_ROLES = ["viewer", "member", "admin", "owner"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

const ROLE_WEIGHT: Record<WorkspaceRole, number> = {
  viewer: 1,
  member: 2,
  admin: 3,
  owner: 4,
};

export function hasWorkspaceRole(
  actual: WorkspaceRole,
  required: WorkspaceRole,
): boolean {
  return ROLE_WEIGHT[actual] >= ROLE_WEIGHT[required];
}

export const WORKSPACE_STATUSES = ["active", "archived"] as const;
export type WorkspaceStatus = (typeof WORKSPACE_STATUSES)[number];

export const PROJECT_STATUSES = ["active", "archived"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STARTER_KITS = [
  "blank",
  "fullstack",
  "api",
  "research",
] as const;
export type ProjectStarterKit = (typeof PROJECT_STARTER_KITS)[number];

export const DOCUMENT_STATUSES = [
  "draft",
  "in_review",
  "approved",
  "outdated",
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export function normalizeDocumentStatus(raw: string): DocumentStatus {
  switch (raw) {
    case "draft":
    case "inbox":
      return "draft";
    case "in_review":
    case "needs_review":
      return "in_review";
    case "approved":
    case "active":
      return "approved";
    case "outdated":
    case "archived":
      return "outdated";
    default:
      return "draft";
  }
}

export const DOC_TYPES = ["markdown", "file"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const DOC_CATEGORIES = [
  "overview",
  "srs",
  "architecture",
  "database",
  "api",
  "adr",
  "guide",
  "notes",
  "asset",
] as const;
export type DocCategory = (typeof DOC_CATEGORIES)[number];

export interface DocTemplate {
  category: Exclude<DocCategory, "asset">;
  label: string;
  shortLabel: string;
  description: string;
  defaultTitle: string;
  content: string;
}

export const DOC_TEMPLATES: readonly DocTemplate[] = [
  {
    category: "overview",
    label: "Project Overview",
    shortLabel: "Overview",
    description: "Problem statement, goals, scope, stack, and key links.",
    defaultTitle: "Project Overview",
    content: `# Project Overview

## Summary
Brief explanation of what this project does and why it exists.

## Goals
- Primary goal 1
- Primary goal 2

## Non-Goals
- Explicitly out of scope for now

## Tech Stack
| Layer | Choice | Notes |
| --- | --- | --- |
| Frontend | | |
| Backend | | |
| Database | | |
| Hosting | | |

## Key Links
- Repository: \`https://github.com/org/repo\`
- Staging: \`https://staging.example.com\`
`,
  },
  {
    category: "srs",
    label: "SRS / Requirements",
    shortLabel: "Requirements",
    description: "Functional requirements, user flows, and acceptance criteria.",
    defaultTitle: "Software Requirements Specification",
    content: `# Software Requirements Specification (SRS)

## 1. Purpose & Users
Who uses this system and what problem does it solve?

## 2. Functional Requirements
### FR-1: Core Feature
- **Description:** Describe the expected capability.
- **Acceptance Criteria:**
  - [ ] Criterion 1
  - [ ] Criterion 2

### FR-2: Secondary Feature
- **Description:** Describe the expected capability.
- **Acceptance Criteria:**
  - [ ] Criterion 1

## 3. Non-Functional Requirements
- **Performance:** Target response latency and throughput.
- **Security:** Auth, permissions, and data protection expectations.
- **Reliability:** Backup, offline, or uptime targets.
`,
  },
  {
    category: "architecture",
    label: "System Architecture",
    shortLabel: "Architecture",
    description: "High-level components, data flow, and Mermaid system diagram.",
    defaultTitle: "System Architecture",
    content: `# System Architecture

## High-Level Diagram

\`\`\`mermaid
flowchart LR
  Client[Web / Mobile Client] --> API[API Server]
  API --> DB[(Primary Database)]
  API --> Storage[(Object / File Storage)]
  API --> Worker[Background Worker]
\`\`\`

## Components
### Client
Responsibilities and state management approach.

### API Server
Auth, validation, business logic, and rate limiting.

### Data & Storage
Database choices, caching, and file persistence.

## Security & Trust Boundaries
- Authentication & session handling
- Authorization / RBAC rules
`,
  },
  {
    category: "database",
    label: "Database Schema",
    shortLabel: "Database",
    description: "Entities, relationships, indexes, and Mermaid ERD.",
    defaultTitle: "Database Schema",
    content: `# Database Schema

## Entity Relationship Diagram

\`\`\`mermaid
erDiagram
  USERS ||--o{ PROJECTS : owns
  PROJECTS ||--o{ DOCUMENTS : contains
  USERS {
    string id PK
    string email UK
    string name
  }
  PROJECTS {
    string id PK
    string name
    string owner_id FK
  }
  DOCUMENTS {
    string id PK
    string project_id FK
    string title
    string status
  }
\`\`\`

## Key Tables & Indexes
| Table | Primary Key | Critical Indexes | Notes |
| --- | --- | --- | --- |
| \`users\` | \`id\` (ULID) | \`email\` (unique) | |
| \`projects\` | \`id\` (ULID) | \`slug\` (unique) | |

## Migration Strategy
Document how schema changes are versioned and rolled out safely.
`,
  },
  {
    category: "api",
    label: "API Specification",
    shortLabel: "API Spec",
    description: "Endpoints, auth headers, request/response contracts, and errors.",
    defaultTitle: "API Specification",
    content: `# API Specification

## Conventions
- **Base URL:** \`/api/v1\`
- **Authentication:** Bearer token or HTTP-only session cookie
- **Content-Type:** \`application/json\`

## Endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| \`GET\` | \`/health\` | Public | Liveness check |
| \`GET\` | \`/items\` | User | List items |
| \`POST\` | \`/items\` | User | Create item |

## Example Request & Response

\`\`\`json
{
  "id": "01JEXAMPLE",
  "name": "Example Resource",
  "status": "approved"
}
\`\`\`

## Error Codes
| HTTP | Code | Meaning |
| --- | --- | --- |
| \`400\` | \`VALIDATION_ERROR\` | Invalid input payload |
| \`401\` | \`UNAUTHORIZED\` | Missing or expired session |
| \`403\` | \`FORBIDDEN\` | Insufficient role |
`,
  },
  {
    category: "adr",
    label: "ADR (Decision Record)",
    shortLabel: "ADR",
    description: "Capture why an architectural or technical choice was made.",
    defaultTitle: "ADR-001: Architecture Decision",
    content: `# ADR-001: Title of Decision

- **Status:** Proposed
- **Date:** ${new Date().toISOString().slice(0, 10)}

## Context
What problem, constraint, or trade-off forced this decision?

## Decision
State the decision clearly in one or two sentences.

## Alternatives Considered
1. **Option A** — Pros & cons.
2. **Option B** — Pros & cons.

## Consequences
- **Positive:** What becomes easier or faster.
- **Trade-offs:** What new complexity or limitations we accept.
`,
  },
  {
    category: "guide",
    label: "Setup & Deployment",
    shortLabel: "Setup Guide",
    description: "Local development setup, env vars, and deployment runbook.",
    defaultTitle: "Development Setup & Deployment",
    content: `# Development Setup & Deployment

## Prerequisites
- Node.js 22+
- Git

## Local Setup

\`\`\`bash
git clone <repo-url>
cd <project>
cp .env.example .env
npm install
npm run dev
\`\`\`

## Environment Variables
| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| \`PORT\` | No | \`3000\` | HTTP server port |
| \`DATABASE_URL\` | Yes | — | Database connection string |

## Deployment Checklist
- [ ] Run typecheck & build
- [ ] Verify environment secrets
- [ ] Confirm database migrations
`,
  },
  {
    category: "notes",
    label: "Meeting / Handoff Note",
    shortLabel: "Notes",
    description: "Sprint notes, client review decisions, or session handoff.",
    defaultTitle: "Project Notes",
    content: `# Project Notes — ${new Date().toISOString().slice(0, 10)}

## Discussion / Context
Key updates, blockers, or client feedback.

## Decisions Made
- Decision 1

## Action Items
- [ ] Follow-up item 1
- [ ] Follow-up item 2
`,
  },
] as const;

export const PROCESSING_STATUSES = [
  "pending",
  "processing",
  "ready",
  "failed",
] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export const CUSTOM_PROPERTY_TYPES = [
  "text",
  "number",
  "currency",
  "date",
  "select",
  "boolean",
] as const;
export type CustomPropertyType = (typeof CUSTOM_PROPERTY_TYPES)[number];

export const SWATCH_COLORS = [
  { id: "slate", label: "Slate", hex: "#64748B" },
  { id: "red", label: "Rose", hex: "#EF4444" },
  { id: "amber", label: "Amber", hex: "#F59E0B" },
  { id: "emerald", label: "Emerald", hex: "#10B981" },
  { id: "teal", label: "Teal", hex: "#14B8A6" },
  { id: "blue", label: "Blue", hex: "#3B82F6" },
  { id: "indigo", label: "Indigo", hex: "#6366F1" },
  { id: "purple", label: "Purple", hex: "#8B5CF6" },
] as const;

export const registerSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(8).max(128),
  workspaceName: z.string().trim().min(1).max(80).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1).max(128),
});

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).optional(),
  icon: z.string().trim().max(32).optional(),
  color: z.string().trim().max(24).optional(),
  repoUrl: z.string().trim().max(300).nullable().optional(),
  liveUrl: z.string().trim().max(300).nullable().optional(),
  techStack: z.array(z.string().trim().min(1).max(40)).max(25).optional(),
});

export const updateWorkspaceSchema = createWorkspaceSchema.partial().extend({
  status: z.enum(WORKSPACE_STATUSES).optional(),
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).optional(),
  icon: z.string().trim().max(32).optional(),
  color: z.string().trim().max(24).optional(),
  repoUrl: z.string().trim().max(300).nullable().optional(),
  liveUrl: z.string().trim().max(300).nullable().optional(),
  localDocsPath: z.string().trim().max(500).nullable().optional(),
  techStack: z.array(z.string().trim().min(1).max(40)).max(25).optional(),
  starterKit: z.enum(PROJECT_STARTER_KITS).optional(),
});

export const updateProjectSchema = createProjectSchema
  .omit({ starterKit: true })
  .partial()
  .extend({
    status: z.enum(PROJECT_STATUSES).optional(),
  });

export const syncProjectSchema = z.object({
  direction: z.enum(["pull", "push", "both"]).default("both"),
});

export const addWorkspaceMemberSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  role: z.enum(["viewer", "member", "admin"]).default("member"),
  name: z.string().trim().min(1).max(80).optional(),
  password: z.string().min(8).max(128).optional(),
});

export const updateWorkspaceMemberSchema = z.object({
  role: z.enum(WORKSPACE_ROLES),
});

export const createFolderSchema = z.object({
  name: z.string().trim().min(1).max(100),
  projectId: z.string().min(1).nullable().optional(),
  parentId: z.string().min(1).nullable().optional(),
  color: z.string().trim().max(24).nullable().optional(),
});

export const updateFolderSchema = createFolderSchema.partial();

export const createTagSchema = z.object({
  name: z.string().trim().min(1).max(48),
  color: z.string().trim().max(24).default("#64748B"),
});

export const updateTagSchema = createTagSchema.partial();

export const createCustomPropertySchema = z.object({
  name: z.string().trim().min(1).max(64),
  type: z.enum(CUSTOM_PROPERTY_TYPES),
  options: z.array(z.string().trim().min(1).max(64)).max(50).optional(),
});

export const updateCustomPropertySchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  options: z.array(z.string().trim().min(1).max(64)).max(50).optional(),
});

export const documentPropertyInputSchema = z.object({
  propertyId: z.string().min(1),
  valueText: z.string().max(500).nullable().optional(),
  valueNumber: z.number().nullable().optional(),
  valueDate: z.number().int().nullable().optional(),
});

export const createMarkdownDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(500_000).default(""),
  category: z.enum(DOC_CATEGORIES).default("notes"),
  projectId: z.string().min(1).nullable().optional(),
  folderId: z.string().min(1).nullable().optional(),
  status: z.enum(DOCUMENT_STATUSES).default("draft"),
  tagIds: z.array(z.string().min(1)).optional(),
});

export const updateDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().max(500_000).optional(),
  category: z.enum(DOC_CATEGORIES).optional(),
  projectId: z.string().min(1).nullable().optional(),
  folderId: z.string().min(1).nullable().optional(),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  documentDate: z.number().int().nullable().optional(),
  tagIds: z.array(z.string().min(1)).optional(),
  properties: z.array(documentPropertyInputSchema).optional(),
});

export const DOC_LINK_RELATIONS = [
  "relates_to",
  "implements",
  "supersedes",
  "depends_on",
] as const;
export type DocLinkRelation = (typeof DOC_LINK_RELATIONS)[number];

export const createSnapshotSchema = z.object({
  label: z.string().trim().min(1).max(120),
});

export const createDocumentLinkSchema = z.object({
  targetDocumentId: z.string().min(1),
  relationType: z.enum(DOC_LINK_RELATIONS).default("relates_to"),
});

export const toggleChecklistSchema = z.object({
  lineIndex: z.number().int().min(0),
  expectedText: z.string().optional(),
});

export interface HealthResponse {
  status: "ok";
  service: "paperstate";
  version: string;
  storageDriver: string;
  database: "connected";
  timestamp: string;
}

export interface SetupStatusResponse {
  needsSetup: boolean;
}

export interface BackupInfoResponse {
  dataDir: string;
  dbSizeBytes: number;
  storageSizeBytes: number;
  totalSizeBytes: number;
  fileCount: number;
  organizationCount: number;
  projectCount: number;
  documentCount: number;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isInstanceAdmin: boolean;
  createdAt: number;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  repoUrl: string | null;
  liveUrl: string | null;
  techStack: string[];
  status: WorkspaceStatus;
  role: WorkspaceRole;
  projectCount: number;
  documentCount: number;
  inboxCount: number;
  memberCount: number;
  storageBytes: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectSummary {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  repoUrl: string | null;
  liveUrl: string | null;
  localDocsPath: string | null;
  lastSyncedAt: number | null;
  techStack: string[];
  status: ProjectStatus;
  documentCount: number;
  markdownCount: number;
  inReviewCount: number;
  storageBytes: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectSyncResponse {
  pulled: number;
  pushed: number;
  createdFolders: number;
  unchanged: number;
  syncedAt: number;
}

export interface WorkspaceMemberDto {
  userId: string;
  email: string;
  name: string;
  role: WorkspaceRole;
  joinedAt: number;
}

export interface MeResponse {
  user: AuthUser;
  workspaces: WorkspaceSummary[];
}

export interface FolderDto {
  id: string;
  workspaceId: string;
  projectId: string | null;
  parentId: string | null;
  name: string;
  color: string | null;
  documentCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface TagDto {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  documentCount: number;
  createdAt: number;
}

export interface CustomPropertyDto {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  type: CustomPropertyType;
  options: string[];
  createdAt: number;
}

export interface DocumentPropertyValueDto {
  propertyId: string;
  key: string;
  name: string;
  type: CustomPropertyType;
  valueText: string | null;
  valueNumber: number | null;
  valueDate: number | null;
}

export interface DocumentSummary {
  id: string;
  workspaceId: string;
  projectId: string | null;
  folderId: string | null;
  docType: DocType;
  category: DocCategory;
  title: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  pageCount: number | null;
  processingStatus: ProcessingStatus;
  processingError: string | null;
  status: DocumentStatus;
  documentDate: number | null;
  uploadedBy: string;
  deletedAt: number | null;
  createdAt: number;
  updatedAt: number;
  tags: TagDto[];
}

export interface DocumentSnapshotSummary {
  id: string;
  documentId: string;
  versionNumber: number;
  label: string;
  title: string;
  status: DocumentStatus;
  sizeBytes: number;
  createdBy: string;
  createdByName: string;
  createdAt: number;
}

export interface DocumentSnapshotDetail extends DocumentSnapshotSummary {
  content: string;
}

export interface DocumentLinkDto {
  id: string;
  sourceDocumentId: string;
  sourceTitle: string;
  sourceCategory: DocCategory;
  sourceStatus: DocumentStatus;
  targetDocumentId: string;
  targetTitle: string;
  targetCategory: DocCategory;
  targetStatus: DocumentStatus;
  relationType: DocLinkRelation;
  createdAt: number;
}

export interface WikiBacklinkDto {
  documentId: string;
  title: string;
  category: DocCategory;
  status: DocumentStatus;
}

export interface DocumentDetail extends DocumentSummary {
  extractedText: string | null;
  properties: DocumentPropertyValueDto[];
  outgoingLinks: DocumentLinkDto[];
  incomingLinks: DocumentLinkDto[];
  wikiBacklinks: WikiBacklinkDto[];
}

export interface SearchHit {
  documentId: string;
  workspaceId: string;
  workspaceName: string;
  workspaceColor: string | null;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  docType: DocType;
  category: DocCategory;
  title: string;
  originalFilename: string;
  mimeType: string;
  status: DocumentStatus;
  sizeBytes: number;
  snippet: string;
  createdAt: number;
}

export interface SearchResponse {
  query: string;
  hits: SearchHit[];
}

export interface ChecklistItemDto {
  documentId: string;
  documentTitle: string;
  projectId: string | null;
  projectName: string | null;
  category: DocCategory;
  lineIndex: number;
  text: string;
  checked: boolean;
}

export interface ProjectRadarResponse {
  openChecklists: ChecklistItemDto[];
  inReviewDocs: DocumentSummary[];
  outdatedDocs: DocumentSummary[];
}

export interface ZipImportResponse {
  createdFolders: number;
  createdDocs: number;
  skippedDuplicates: number;
}

