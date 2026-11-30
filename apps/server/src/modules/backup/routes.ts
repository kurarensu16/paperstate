import fs from "node:fs";
import path from "node:path";
import type { BackupInfoResponse } from "@paperstate/shared";
import { count, isNull } from "drizzle-orm";
import { Hono } from "hono";
import JSZip from "jszip";
import { env } from "../../config/env.js";
import { db, libsqlClient } from "../../db/client.js";
import { documents, projects, workspaces } from "../../db/schema.js";
import { type AppEnv, requireAuth } from "../../middleware/auth.js";

export const backupRoutes = new Hono<AppEnv>();

backupRoutes.use("*", requireAuth);

function getDbFilePath(): string {
  if (env.DATABASE_URL.startsWith("file:")) {
    const raw = env.DATABASE_URL.slice("file:".length);
    return path.resolve(raw);
  }
  return path.join(env.APP_DATA_DIR, "db", "paperstate.sqlite");
}

function getDbSizeBytes(dbFilePath: string): number {
  let total = 0;
  for (const suffix of ["", "-wal", "-shm"]) {
    const candidate = `${dbFilePath}${suffix}`;
    if (fs.existsSync(candidate)) {
      total += fs.statSync(candidate).size;
    }
  }
  return total;
}

function walkStorageFiles(
  rootDir: string,
  relPrefix = "",
): Array<{ relPath: string; fullPath: string; size: number }> {
  const results: Array<{ relPath: string; fullPath: string; size: number }> = [];
  const currentDir = relPrefix ? path.join(rootDir, relPrefix) : rootDir;
  if (!fs.existsSync(currentDir)) return results;

  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkStorageFiles(rootDir, relPath));
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      results.push({ relPath, fullPath, size: stat.size });
    }
  }
  return results;
}

backupRoutes.get("/info", async (c) => {
  const dbFilePath = getDbFilePath();
  const storageRoot = path.join(env.APP_DATA_DIR, "storage");
  const files = walkStorageFiles(storageRoot);
  const storageSizeBytes = files.reduce((sum, f) => sum + f.size, 0);
  const dbSizeBytes = getDbSizeBytes(dbFilePath);

  const [[orgRow], [projRow], [docRow]] = await Promise.all([
    db.select({ value: count() }).from(workspaces),
    db.select({ value: count() }).from(projects),
    db.select({ value: count() }).from(documents).where(isNull(documents.deletedAt)),
  ]);

  const payload: BackupInfoResponse = {
    dataDir: env.APP_DATA_DIR,
    dbSizeBytes,
    storageSizeBytes,
    totalSizeBytes: dbSizeBytes + storageSizeBytes,
    fileCount: files.length,
    organizationCount: Number(orgRow?.value ?? 0),
    projectCount: Number(projRow?.value ?? 0),
    documentCount: Number(docRow?.value ?? 0),
  };

  return c.json(payload);
});

backupRoutes.get("/export", async (c) => {
  const dbFilePath = getDbFilePath();
  if (!fs.existsSync(dbFilePath)) {
    return c.json(
      {
        error: {
          code: "DB_NOT_FOUND",
          message: "Local SQLite database file could not be found for backup.",
        },
      },
      404,
    );
  }

  // Flush WAL into the main SQLite file so the exported snapshot is consistent.
  try {
    await libsqlClient.execute("PRAGMA wal_checkpoint(TRUNCATE)");
  } catch {
    // Non-fatal if database is not in WAL mode
  }

  const zip = new JSZip();
  const dbBuffer = fs.readFileSync(dbFilePath);
  zip.file("db/paperstate.sqlite", dbBuffer);

  const storageRoot = path.join(env.APP_DATA_DIR, "storage");
  const files = walkStorageFiles(storageRoot);
  let storageSizeBytes = 0;

  for (const file of files) {
    storageSizeBytes += file.size;
    zip.file(`storage/${file.relPath}`, fs.readFileSync(file.fullPath));
  }

  const exportedAt = new Date().toISOString();
  zip.file(
    "manifest.json",
    JSON.stringify(
      {
        format: "paperstate-full-backup",
        version: 1,
        appVersion: "0.1.0",
        exportedAt,
        dbSizeBytes: dbBuffer.length,
        storageSizeBytes,
        fileCount: files.length,
      },
      null,
      2,
    ),
  );

  zip.file(
    "RESTORE.txt",
    [
      "Paperstate Full Backup",
      "======================",
      `Exported at: ${exportedAt}`,
      "",
      "How to restore this backup on any machine:",
      "1. Close Paperstate completely.",
      "2. Locate your Paperstate local data folder:",
      "   - Windows Desktop app: %APPDATA%\\Paperstate\\data",
      "   - Running from source: ./app-data",
      "3. Replace the `db/` and `storage/` folders inside that data directory",
      "   with the `db/` and `storage/` folders from this ZIP archive",
      "   (remove any old paperstate.sqlite-wal / -shm files if present).",
      "4. Reopen Paperstate — all organizations, projects, docs, snapshots,",
      "   tags, and uploaded files will be restored.",
      "",
    ].join("\n"),
  );

  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const dateStamp = exportedAt.slice(0, 10);
  const filename = `paperstate-backup-${dateStamp}.zip`;

  return new Response(new Uint8Array(zipBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(zipBuffer.length),
      "Cache-Control": "no-store",
    },
  });
});
