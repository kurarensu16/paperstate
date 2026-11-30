import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import JSZip from "jszip";
import * as XLSX from "xlsx";

const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "paperstate-test-"));
process.env.NODE_ENV = "test";
process.env.APP_DATA_DIR = tempDataDir;
process.env.DATABASE_URL = `file:${path.join(tempDataDir, "db", "test.sqlite").replace(/\\/g, "/")}`;

const { initDatabase, libsqlClient } = await import("../db/client.js");
const { app } = await import("../index.js");
const { drainQueue } = await import("../worker/processor.js");

function extractSessionCookie(res: Response): string {
  return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

async function json<T = any>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe("Paperstate API integration suite", () => {
  let ownerCookie = "";
  let viewerCookie = "";
  let projectId = "";
  let archDocId = "";
  let snap1Id = "";

  before(async () => {
    await initDatabase();
  });

  after(() => {
    libsqlClient.close();
    try {
      fs.rmSync(tempDataDir, { recursive: true, force: true });
    } catch {
      // Windows libsql WAL handle may remain open until process exit
    }
  });

  it("completes first-run setup, auth, project metadata, and RBAC enforcement", async () => {
    const setupBefore = await json(await app.request("/api/v1/setup/status"));
    assert.equal(setupBefore.needsSetup, true);

    const regRes = await app.request("/api/v1/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "owner@paperstate.dev",
        name: "Owner",
        password: "password123",
        workspaceName: "Core Platform",
      }),
    });
    assert.equal(regRes.status, 201);
    ownerCookie = extractSessionCookie(regRes);
    const regBody = await json(regRes);
    assert.equal(regBody.user.isInstanceAdmin, true);

    const wsRes = await app.request("/api/v1/workspaces", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerCookie },
      body: JSON.stringify({
        name: "Billing API",
        repoUrl: "https://github.com/acme/billing",
        liveUrl: "https://billing.acme.dev",
        techStack: ["TypeScript", "Hono", "SQLite"],
      }),
    });
    assert.equal(wsRes.status, 201);
    const ws = (await json(wsRes)).workspace;
    projectId = ws.id;
    assert.equal(ws.repoUrl, "https://github.com/acme/billing");
    assert.deepEqual(ws.techStack, ["TypeScript", "Hono", "SQLite"]);

    const addViewer = await app.request(
      `/api/v1/workspaces/${projectId}/members`,
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({
          email: "viewer@paperstate.dev",
          name: "Viewer",
          password: "password123",
          role: "viewer",
        }),
      },
    );
    assert.equal(addViewer.status, 201);

    const loginViewer = await app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "viewer@paperstate.dev",
        password: "password123",
      }),
    });
    assert.equal(loginViewer.status, 200);
    viewerCookie = extractSessionCookie(loginViewer);

    const forbidden = await app.request(`/api/v1/workspaces/${projectId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: viewerCookie },
      body: JSON.stringify({ name: "Unauthorized" }),
    });
    assert.equal(forbidden.status, 403);
  });

  it("supports Markdown CRUD, snapshots with auto-backup restore, links, and wiki backlinks", async () => {
    const jh = { "content-type": "application/json", cookie: ownerCookie };

    const createArch = await app.request(
      `/api/v1/workspaces/${projectId}/documents/markdown`,
      {
        method: "POST",
        headers: jh,
        body: JSON.stringify({
          title: "System Architecture",
          category: "architecture",
          status: "in_review",
          content:
            "# System Architecture\n\n- [ ] Finalize auth middleware\n- [ ] Verify backup restore\n",
        }),
      },
    );
    assert.equal(createArch.status, 201);
    const arch = (await json(createArch)).document;
    archDocId = arch.id;

    const snapRes = await app.request(
      `/api/v1/workspaces/${projectId}/documents/${archDocId}/snapshots`,
      {
        method: "POST",
        headers: jh,
        body: JSON.stringify({ label: "v1.0 Initial" }),
      },
    );
    assert.equal(snapRes.status, 201);
    snap1Id = (await json(snapRes)).snapshot.id;

    const editRes = await app.request(
      `/api/v1/workspaces/${projectId}/documents/${archDocId}`,
      {
        method: "PATCH",
        headers: jh,
        body: JSON.stringify({
          content:
            "# System Architecture v2\n\nUses QuantumRouter.\n\n- [ ] Finalize auth middleware\n",
        }),
      },
    );
    assert.equal(editRes.status, 200);

    const searchRes = await json(
      await app.request("/api/v1/search?q=QuantumRouter", {
        headers: { cookie: ownerCookie },
      }),
    );
    assert.equal(searchRes.hits.length, 1);
    assert.equal(searchRes.hits[0].documentId, archDocId);

    const adrRes = await app.request(
      `/api/v1/workspaces/${projectId}/documents/markdown`,
      {
        method: "POST",
        headers: jh,
        body: JSON.stringify({
          title: "ADR-001 Routing",
          category: "adr",
          content: "See [[System Architecture]] for context.",
        }),
      },
    );
    assert.equal(adrRes.status, 201);
    const adr = (await json(adrRes)).document;

    const linkRes = await app.request(
      `/api/v1/workspaces/${projectId}/documents/${adr.id}/links`,
      {
        method: "POST",
        headers: jh,
        body: JSON.stringify({
          targetDocumentId: archDocId,
          relationType: "implements",
        }),
      },
    );
    assert.equal(linkRes.status, 201);

    const archDetail = (
      await json(
        await app.request(
          `/api/v1/workspaces/${projectId}/documents/${archDocId}`,
          { headers: { cookie: ownerCookie } },
        ),
      )
    ).document;
    assert.equal(archDetail.incomingLinks.length, 1);
    assert.equal(archDetail.incomingLinks[0].relationType, "implements");

    const restoreRes = await app.request(
      `/api/v1/workspaces/${projectId}/documents/${archDocId}/snapshots/${snap1Id}/restore`,
      { method: "POST", headers: { cookie: ownerCookie } },
    );
    assert.equal(restoreRes.status, 200);
    const restored = (await json(restoreRes)).document;
    assert.ok(restored.extractedText.includes("Verify backup restore"));

    const snaps = (
      await json(
        await app.request(
          `/api/v1/workspaces/${projectId}/documents/${archDocId}/snapshots`,
          { headers: { cookie: ownerCookie } },
        ),
      )
    ).snapshots;
    assert.equal(snaps.length, 2);
  });

  it("extracts Action Radar checklists and toggles items atomically", async () => {
    const radarBefore = await json(
      await app.request(`/api/v1/workspaces/${projectId}/documents/radar`, {
        headers: { cookie: ownerCookie },
      }),
    );
    assert.equal(radarBefore.inReviewDocs.length, 1);
    assert.equal(radarBefore.openChecklists.length, 2);

    const first = radarBefore.openChecklists[0];
    const toggleRes = await app.request(
      `/api/v1/workspaces/${projectId}/documents/${first.documentId}/checklists/toggle`,
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({ lineIndex: first.lineIndex }),
      },
    );
    assert.equal(toggleRes.status, 200);
    assert.equal((await json(toggleRes)).checked, true);

    const radarAfter = await json(
      await app.request(`/api/v1/workspaces/${projectId}/documents/radar`, {
        headers: { cookie: ownerCookie },
      }),
    );
    assert.equal(radarAfter.openChecklists.length, 1);
  });

  it("exports docs.zip, re-imports into a new project, indexes Office files, and serves HTTP Range", async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Metric", "Value"],
        ["LatencyBudgetMs", 120],
      ]),
      "SLO",
    );
    const xlsxBuf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    const fd = new FormData();
    fd.append("file", new File([xlsxBuf], "slo-targets.xlsx"));
    const uploadRes = await app.request(
      `/api/v1/workspaces/${projectId}/documents`,
      { method: "POST", headers: { cookie: ownerCookie }, body: fd },
    );
    assert.equal(uploadRes.status, 201);
    const xlsxDoc = (await json(uploadRes)).document;

    await drainQueue();

    const searchXlsx = await json(
      await app.request("/api/v1/search?q=LatencyBudgetMs", {
        headers: { cookie: ownerCookie },
      }),
    );
    assert.equal(searchXlsx.hits.length, 1);

    const rangeRes = await app.request(
      `/api/v1/workspaces/${projectId}/documents/${xlsxDoc.id}/content`,
      { headers: { cookie: ownerCookie, range: "bytes=0-15" } },
    );
    assert.equal(rangeRes.status, 206);
    assert.ok(rangeRes.headers.get("content-range")?.startsWith("bytes 0-15/"));

    const zipRes = await app.request(
      `/api/v1/workspaces/${projectId}/documents/export/zip`,
      { headers: { cookie: ownerCookie } },
    );
    assert.equal(zipRes.status, 200);
    const zipBytes = Buffer.from(await zipRes.arrayBuffer());
    const parsedZip = await JSZip.loadAsync(zipBytes);
    assert.ok(parsedZip.file("PROJECT_CONTEXT.md"));
    assert.ok(parsedZip.file("system-architecture.md"));

    // Import that exported ZIP into a brand-new project
    const ws2Res = await app.request("/api/v1/workspaces", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerCookie },
      body: JSON.stringify({ name: "Imported Project" }),
    });
    const ws2Id = (await json(ws2Res)).workspace.id;

    const importFd = new FormData();
    importFd.append(
      "file",
      new File([zipBytes], "billing-docs.zip", { type: "application/zip" }),
    );
    const importRes = await app.request(
      `/api/v1/workspaces/${ws2Id}/documents/import/zip`,
      { method: "POST", headers: { cookie: ownerCookie }, body: importFd },
    );
    assert.equal(importRes.status, 201);
    const summary = await json(importRes);
    assert.ok(summary.createdDocs >= 3);
  });

  it("supports 2-level Workspace → Projects hierarchy with isolated docs, folders, and search", async () => {
    const jh = { "content-type": "application/json", cookie: ownerCookie };

    const wsRes = await app.request("/api/v1/workspaces", {
      method: "POST",
      headers: jh,
      body: JSON.stringify({ name: "Work Org" }),
    });
    assert.equal(wsRes.status, 201);
    const workWsId = (await json(wsRes)).workspace.id;

    const p1Res = await app.request(`/api/v1/workspaces/${workWsId}/projects`, {
      method: "POST",
      headers: jh,
      body: JSON.stringify({
        name: "Payments Service",
        repoUrl: "https://github.com/work/payments",
        techStack: ["Go", "PostgreSQL"],
      }),
    });
    assert.equal(p1Res.status, 201);
    const p1 = (await json(p1Res)).project;
    assert.equal(p1.repoUrl, "https://github.com/work/payments");

    const p2Res = await app.request(`/api/v1/workspaces/${workWsId}/projects`, {
      method: "POST",
      headers: jh,
      body: JSON.stringify({ name: "Mobile App", techStack: ["Flutter"] }),
    });
    assert.equal(p2Res.status, 201);
    const p2 = (await json(p2Res)).project;

    // Create a doc in Payments Service only
    const docRes = await app.request(
      `/api/v1/workspaces/${workWsId}/documents/markdown`,
      {
        method: "POST",
        headers: jh,
        body: JSON.stringify({
          projectId: p1.id,
          title: "Stripe Webhook Spec",
          category: "api",
          content: "# Stripe Webhook Spec\n\nHandles IdempotencyKey42.\n",
        }),
      },
    );
    assert.equal(docRes.status, 201);

    const p1Docs = (
      await json(
        await app.request(
          `/api/v1/workspaces/${workWsId}/documents?projectId=${p1.id}`,
          { headers: { cookie: ownerCookie } },
        ),
      )
    ).documents;
    const p2Docs = (
      await json(
        await app.request(
          `/api/v1/workspaces/${workWsId}/documents?projectId=${p2.id}`,
          { headers: { cookie: ownerCookie } },
        ),
      )
    ).documents;
    assert.equal(p1Docs.length, 1);
    assert.equal(p2Docs.length, 0);

    const searchRes = await json(
      await app.request("/api/v1/search?q=IdempotencyKey42", {
        headers: { cookie: ownerCookie },
      }),
    );
    assert.equal(searchRes.hits.length, 1);
    assert.equal(searchRes.hits[0].projectId, p1.id);
    assert.equal(searchRes.hits[0].projectName, "Payments Service");
  });

  it("supports starter kits, cross-project doc move, org-wide radar, and 2-way local folder sync", async () => {
    const jh = { "content-type": "application/json", cookie: ownerCookie };

    const wsRes = await app.request("/api/v1/workspaces", {
      method: "POST",
      headers: jh,
      body: JSON.stringify({ name: "Sync Org" }),
    });
    assert.equal(wsRes.status, 201);
    const orgId = (await json(wsRes)).workspace.id;

    // 1. Starter Kit scaffolding
    const kitProjRes = await app.request(
      `/api/v1/workspaces/${orgId}/projects`,
      {
        method: "POST",
        headers: jh,
        body: JSON.stringify({ name: "Gateway API", starterKit: "api" }),
      },
    );
    assert.equal(kitProjRes.status, 201);
    const kitProj = (await json(kitProjRes)).project;
    assert.equal(kitProj.documentCount, 5);

    // 2. Org-Wide Radar includes projectId & projectName
    const orgRadar = await json(
      await app.request(`/api/v1/workspaces/${orgId}/documents/radar`, {
        headers: { cookie: ownerCookie },
      }),
    );
    assert.ok(orgRadar.openChecklists.length > 0);
    assert.equal(orgRadar.openChecklists[0].projectId, kitProj.id);
    assert.equal(orgRadar.openChecklists[0].projectName, "Gateway API");

    // 3. Cross-project link rejection & moving a doc across projects
    const projBRes = await app.request(`/api/v1/workspaces/${orgId}/projects`, {
      method: "POST",
      headers: jh,
      body: JSON.stringify({ name: "Worker Service" }),
    });
    const projB = (await json(projBRes)).project;

    const docBRes = await app.request(
      `/api/v1/workspaces/${orgId}/documents/markdown`,
      {
        method: "POST",
        headers: jh,
        body: JSON.stringify({
          projectId: projB.id,
          title: "Queue Spec",
          category: "notes",
          content: "# Queue Spec\n\nInitial draft.\n",
        }),
      },
    );
    const docB = (await json(docBRes)).document;
    const kitDocs = (
      await json(
        await app.request(
          `/api/v1/workspaces/${orgId}/documents?projectId=${kitProj.id}`,
          { headers: { cookie: ownerCookie } },
        ),
      )
    ).documents;

    const badLink = await app.request(
      `/api/v1/workspaces/${orgId}/documents/${docB.id}/links`,
      {
        method: "POST",
        headers: jh,
        body: JSON.stringify({
          targetDocumentId: kitDocs[0].id,
          relationType: "relates_to",
        }),
      },
    );
    assert.equal(badLink.status, 400);

    const moveRes = await app.request(
      `/api/v1/workspaces/${orgId}/documents/${docB.id}`,
      {
        method: "PATCH",
        headers: jh,
        body: JSON.stringify({ projectId: kitProj.id }),
      },
    );
    assert.equal(moveRes.status, 200);
    assert.equal((await json(moveRes)).document.projectId, kitProj.id);

    // 4. 2-way local docs/ folder sync
    const syncDir = fs.mkdtempSync(path.join(os.tmpdir(), "paperstate-sync-"));
    try {
      fs.mkdirSync(path.join(syncDir, "guides"), { recursive: true });
      fs.writeFileSync(
        path.join(syncDir, "guides", "local-note.md"),
        "# Local Note\n\nSyncedFromDisk99\n",
        "utf8",
      );

      await app.request(`/api/v1/workspaces/${orgId}/projects/${projB.id}`, {
        method: "PATCH",
        headers: jh,
        body: JSON.stringify({ localDocsPath: syncDir }),
      });

      const pullRes = await app.request(
        `/api/v1/workspaces/${orgId}/projects/${projB.id}/sync`,
        {
          method: "POST",
          headers: jh,
          body: JSON.stringify({ direction: "pull" }),
        },
      );
      assert.equal(pullRes.status, 200);
      const pullSummary = await json(pullRes);
      assert.equal(pullSummary.pulled, 1);
      assert.equal(pullSummary.createdFolders, 1);

      // Create a doc in Paperstate and push it back to disk
      await app.request(`/api/v1/workspaces/${orgId}/documents/markdown`, {
        method: "POST",
        headers: jh,
        body: JSON.stringify({
          projectId: projB.id,
          title: "Pushed Spec",
          category: "api",
          content: "# Pushed Spec\n\nFrom Paperstate.\n",
        }),
      });

      const pushRes = await app.request(
        `/api/v1/workspaces/${orgId}/projects/${projB.id}/sync`,
        {
          method: "POST",
          headers: jh,
          body: JSON.stringify({ direction: "push" }),
        },
      );
      assert.equal(pushRes.status, 200);
      assert.equal((await json(pushRes)).pushed, 1);
      assert.ok(fs.existsSync(path.join(syncDir, "pushed-spec.md")));
    } finally {
      fs.rmSync(syncDir, { recursive: true, force: true });
    }
  });

  it("reports local backup info and exports a full backup zip with SQLite DB and storage", async () => {
    const infoRes = await app.request("/api/v1/backup/info", {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(infoRes.status, 200);
    const info = await json(infoRes);
    assert.ok(typeof info.dataDir === "string" && info.dataDir.length > 0);
    assert.ok(info.dbSizeBytes > 0);
    assert.ok(info.organizationCount >= 1);

    const exportRes = await app.request("/api/v1/backup/export", {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(exportRes.status, 200);
    assert.equal(exportRes.headers.get("content-type"), "application/zip");
    const zipBuf = Buffer.from(await exportRes.arrayBuffer());
    const archive = await JSZip.loadAsync(zipBuf);
    assert.ok(archive.file("db/paperstate.sqlite"), "includes sqlite db");
    assert.ok(archive.file("manifest.json"), "includes manifest.json");
    assert.ok(archive.file("RESTORE.txt"), "includes RESTORE.txt");
  });
});
