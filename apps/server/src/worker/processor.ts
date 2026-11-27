import path from "node:path";
import { and, asc, count, eq, isNull, lte, or } from "drizzle-orm";
import JSZip from "jszip";
import mammoth from "mammoth";
import { ulid } from "ulid";
import { extractText, getDocumentProxy } from "unpdf";
import * as XLSX from "xlsx";
import { db } from "../db/client.js";
import { documents, jobs } from "../db/schema.js";
import { indexDocumentInFts } from "../modules/search/fts.js";
import { storage } from "../storage/adapter.js";

const TEXT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".tsv",
  ".json",
  ".xml",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".conf",
  ".env",
  ".log",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".css",
  ".scss",
  ".html",
  ".htm",
  ".svg",
  ".sql",
  ".graphql",
  ".gql",
  ".prisma",
  ".proto",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".kt",
  ".swift",
  ".c",
  ".cpp",
  ".h",
  ".cs",
  ".php",
  ".rb",
  ".sh",
  ".ps1",
  ".bat",
  ".dockerfile",
]);

const SPREADSHEET_EXTENSIONS = new Set([".xlsx", ".xls", ".ods"]);

const MAX_EXTRACTED_CHARS = 500_000;

async function readStreamToBuffer(
  stream: NodeJS.ReadableStream,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function isLikelyUtf8Text(buffer: Buffer): boolean {
  if (buffer.length === 0) return true;
  const sampleLen = Math.min(buffer.length, 8192);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buffer[i] === 0) return false;
  }
  return true;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function extractPptxSlides(
  buffer: Buffer,
): Promise<{ text: string; slideCount: number }> {
  const zip = await JSZip.loadAsync(buffer);
  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(/slide(\d+)\.xml/i.exec(a)?.[1] ?? 0);
      const nb = Number(/slide(\d+)\.xml/i.exec(b)?.[1] ?? 0);
      return na - nb;
    });

  const slideTexts: string[] = [];
  for (let i = 0; i < slidePaths.length; i += 1) {
    const xml = await zip.file(slidePaths[i]!)!.async("string");
    const runs = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) =>
      decodeXmlEntities(m[1] ?? ""),
    );
    if (runs.length > 0) {
      slideTexts.push(`Slide ${i + 1}:\n${runs.join(" ")}`);
    }
  }

  return {
    text: slideTexts.join("\n\n").slice(0, MAX_EXTRACTED_CHARS),
    slideCount: slidePaths.length,
  };
}

async function extractDocumentContent(params: {
  storageKey: string;
  mimeType: string;
  originalFilename: string;
}): Promise<{ text: string; pageCount: number | null }> {
  const ext = path.extname(params.originalFilename).toLowerCase();
  const stream = await storage.getStream(params.storageKey);
  const buffer = await readStreamToBuffer(stream);

  const isPdf = params.mimeType === "application/pdf" || ext === ".pdf";
  if (isPdf) {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    const normalized = (typeof text === "string" ? text : "")
      .replace(/\s+\n/g, "\n")
      .trim()
      .slice(0, MAX_EXTRACTED_CHARS);
    return { text: normalized, pageCount: totalPages };
  }

  if (
    ext === ".docx" ||
    params.mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const res = await mammoth.extractRawText({ buffer });
    return {
      text: res.value.trim().slice(0, MAX_EXTRACTED_CHARS),
      pageCount: null,
    };
  }

  if (
    SPREADSHEET_EXTENSIONS.has(ext) ||
    params.mimeType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    params.mimeType === "application/vnd.ms-excel"
  ) {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const parts: string[] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
      if (csv.trim()) {
        parts.push(`[Sheet: ${sheetName}]\n${csv}`);
      }
    }
    return {
      text: parts.join("\n\n").slice(0, MAX_EXTRACTED_CHARS),
      pageCount: workbook.SheetNames.length,
    };
  }

  if (
    ext === ".pptx" ||
    params.mimeType ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ) {
    const { text, slideCount } = await extractPptxSlides(buffer);
    return { text, pageCount: slideCount };
  }

  if (ext === ".zip" || params.mimeType === "application/zip") {
    const zip = await JSZip.loadAsync(buffer);
    const entries = Object.keys(zip.files).filter((k) => !zip.files[k]?.dir);
    return {
      text: entries.join("\n").slice(0, MAX_EXTRACTED_CHARS),
      pageCount: entries.length,
    };
  }

  const isKnownText =
    params.mimeType.startsWith("text/") ||
    params.mimeType === "application/json" ||
    params.mimeType === "application/xml" ||
    TEXT_EXTENSIONS.has(ext);

  if (
    isKnownText ||
    (!params.mimeType.startsWith("image/") &&
      !params.mimeType.startsWith("video/") &&
      !params.mimeType.startsWith("audio/") &&
      isLikelyUtf8Text(buffer))
  ) {
    const text = buffer.toString("utf8").slice(0, MAX_EXTRACTED_CHARS);
    return { text, pageCount: null };
  }

  return { text: "", pageCount: null };
}

export async function enqueueJob(
  type: "process_document" | "cleanup_blob",
  payload: Record<string, unknown>,
): Promise<string> {
  const id = ulid();
  const now = Date.now();
  await db.insert(jobs).values({
    id,
    type,
    payloadJson: JSON.stringify(payload),
    status: "queued",
    attempts: 0,
    maxAttempts: 3,
    runAt: now,
    lockedUntil: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  });
  triggerWorker();
  return id;
}

async function handleProcessDocument(documentId: string): Promise<void> {
  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);

  if (!doc || doc.deletedAt !== null) return;

  await db
    .update(documents)
    .set({
      processingStatus: "processing",
      processingError: null,
      updatedAt: Date.now(),
    })
    .where(eq(documents.id, documentId));

  try {
    const { text, pageCount } = await extractDocumentContent({
      storageKey: doc.storageKey,
      mimeType: doc.mimeType,
      originalFilename: doc.originalFilename,
    });

    await db
      .update(documents)
      .set({
        extractedText: text,
        pageCount,
        processingStatus: "ready",
        processingError: null,
        updatedAt: Date.now(),
      })
      .where(eq(documents.id, documentId));

    await indexDocumentInFts({
      id: doc.id,
      workspaceId: doc.workspaceId,
      title: doc.title,
      originalFilename: doc.originalFilename,
      extractedText: text,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to extract document text.";
    await db
      .update(documents)
      .set({
        processingStatus: "failed",
        processingError: message,
        updatedAt: Date.now(),
      })
      .where(eq(documents.id, documentId));
    throw err;
  }
}

async function handleCleanupBlob(storageKey: string): Promise<void> {
  const [ref] = await db
    .select({ value: count() })
    .from(documents)
    .where(eq(documents.storageKey, storageKey));

  if ((ref?.value ?? 0) === 0) {
    await storage.delete(storageKey);
  }
}

export async function processNextJob(): Promise<boolean> {
  const now = Date.now();
  const candidates = await db
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.status, "queued"),
        lte(jobs.runAt, now),
        or(isNull(jobs.lockedUntil), lte(jobs.lockedUntil, now)),
      ),
    )
    .orderBy(asc(jobs.runAt))
    .limit(1);

  const job = candidates[0];
  if (!job) return false;

  const nextAttempts = job.attempts + 1;
  const leaseUntil = now + 60_000;

  await db
    .update(jobs)
    .set({
      status: "running",
      attempts: nextAttempts,
      lockedUntil: leaseUntil,
      updatedAt: now,
    })
    .where(eq(jobs.id, job.id));

  try {
    const payload = JSON.parse(job.payloadJson) as Record<string, unknown>;
    if (job.type === "process_document" && typeof payload.documentId === "string") {
      await handleProcessDocument(payload.documentId);
    } else if (
      job.type === "cleanup_blob" &&
      typeof payload.storageKey === "string"
    ) {
      await handleCleanupBlob(payload.storageKey);
    }

    await db
      .update(jobs)
      .set({
        status: "completed",
        lockedUntil: null,
        lastError: null,
        updatedAt: Date.now(),
      })
      .where(eq(jobs.id, job.id));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const shouldRetry = nextAttempts < job.maxAttempts;
    const backoffMs = 5_000 * 2 ** (nextAttempts - 1);

    await db
      .update(jobs)
      .set({
        status: shouldRetry ? "queued" : "failed",
        runAt: shouldRetry ? Date.now() + backoffMs : job.runAt,
        lockedUntil: null,
        lastError: message,
        updatedAt: Date.now(),
      })
      .where(eq(jobs.id, job.id));
  }

  return true;
}

let activeDrain: Promise<void> | null = null;
let pendingDrain = false;
let pollTimer: NodeJS.Timeout | null = null;

export function drainQueue(): Promise<void> {
  if (activeDrain) {
    pendingDrain = true;
    return activeDrain;
  }
  activeDrain = (async () => {
    try {
      do {
        pendingDrain = false;
        while (await processNextJob()) {
          // keep draining queued jobs
        }
      } while (pendingDrain);
    } finally {
      activeDrain = null;
    }
  })();
  return activeDrain;
}

export function triggerWorker(): void {
  queueMicrotask(() => {
    void drainQueue();
  });
}

export function startWorker(intervalMs = 3000): void {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    void drainQueue();
  }, intervalMs);
  pollTimer.unref();
  triggerWorker();
}
