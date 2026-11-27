import type { DocumentDetail } from "@paperstate/shared";
import {
  Check,
  Code,
  Copy,
  DownloadSimple,
  Eye,
  FileAudio,
  FileZip,
  FolderSimple,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
} from "@phosphor-icons/react";
import JSZip from "jszip";
import { useEffect, useMemo, useState } from "react";
import { formatBytes } from "../lib/format";
import { MarkdownPreview } from "./MarkdownPreview";

interface UniversalFileViewerProps {
  doc: DocumentDetail;
  inlineUrl: string;
  downloadUrl: string;
}

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

function sanitizeHtmlFragment(rawHtml: string): string {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawHtml, "text/html");
  parsed
    .querySelectorAll("script, iframe, object, embed, form, meta, link, style")
    .forEach((el) => el.remove());

  parsed.body.querySelectorAll("*").forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (
        name.startsWith("on") ||
        (name === "href" &&
          attr.value.trim().toLowerCase().startsWith("javascript:")) ||
        (name === "src" &&
          attr.value.trim().toLowerCase().startsWith("javascript:"))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return parsed.body.innerHTML;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function isPrintableUtf8(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true;
  const sample = Math.min(bytes.length, 8192);
  for (let i = 0; i < sample; i += 1) {
    if (bytes[i] === 0) return false;
  }
  return true;
}

function formatHexDump(bytes: Uint8Array, maxBytes = 8192): string {
  const slice = bytes.subarray(0, maxBytes);
  const lines: string[] = [];
  for (let offset = 0; offset < slice.length; offset += 16) {
    const chunk = slice.subarray(offset, offset + 16);
    const hexCols: string[] = [];
    let ascii = "";
    for (let i = 0; i < 16; i += 1) {
      if (i < chunk.length) {
        const b = chunk[i]!;
        hexCols.push(b.toString(16).padStart(2, "0"));
        ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : ".";
      } else {
        hexCols.push("  ");
        ascii += " ";
      }
    }
    const left = hexCols.slice(0, 8).join(" ");
    const right = hexCols.slice(8).join(" ");
    lines.push(
      `${offset.toString(16).padStart(8, "0")}  ${left}  ${right}  |${ascii}|`,
    );
  }
  return lines.join("\n");
}

function LineNumberedText({
  text,
  title,
}: {
  text: string;
  title?: string;
}) {
  const [copied, setCopied] = useState(false);
  const lines = useMemo(() => text.split(/\r?\n/), [text]);

  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-border bg-subtle/40 px-3.5 py-1.5 font-mono text-[11px] text-muted">
        <span>
          {title ? `${title} · ` : ""}
          {lines.length} lines
        </span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="inline-flex items-center gap-1 hover:text-primary"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <div className="flex-1 overflow-auto bg-surface p-3 font-mono text-xs leading-5">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, i) => (
              <tr key={i} className="hover:bg-subtle/40">
                <td className="w-12 select-none pr-4 text-right text-[11px] text-muted/60 align-top">
                  {i + 1}
                </td>
                <td className="whitespace-pre-wrap break-words text-primary">
                  {line || " "}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DocxViewer({ url }: { url: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(url, { credentials: "include" }).then((r) => r.arrayBuffer()),
      import("mammoth"),
    ])
      .then(([arrayBuffer, mammothMod]) =>
        mammothMod.default.convertToHtml({ arrayBuffer }),
      )
      .then((res) => {
        if (!cancelled) {
          setHtml(sanitizeHtmlFragment(res.value));
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to render .docx file.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (error) {
    return (
      <div className="p-6 text-xs text-rose-500">
        Unable to render Word document: {error}
      </div>
    );
  }
  if (html === null) {
    return (
      <div className="p-8 text-center text-xs text-muted">
        Rendering Word document...
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-surface p-8">
      <div
        className="mx-auto max-w-3xl space-y-3 text-sm leading-7 text-primary [&_h1]:mt-4 [&_h1]:border-b [&_h1]:border-border [&_h1]:pb-2 [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:text-base [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_table]:my-4 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-border [&_th]:bg-subtle [&_th]:px-2.5 [&_th]:py-1.5 [&_ul]:list-disc [&_ul]:pl-6"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}

function SpreadsheetViewer({ url }: { url: string }) {
  const [sheets, setSheets] = useState<
    Array<{ name: string; rows: string[][] }>
  >([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(url, { credentials: "include" }).then((r) => r.arrayBuffer()),
      import("xlsx"),
    ])
      .then(([buf, XLSX]) => {
        if (cancelled) return;
        const wb = XLSX.read(buf, { type: "array" });
        const parsed = wb.SheetNames.map((name) => {
          const ws = wb.Sheets[name];
          const rows = ws
            ? (XLSX.utils.sheet_to_json(ws, {
                header: 1,
                defval: "",
                raw: false,
              }) as string[][])
            : [];
          return { name, rows };
        });
        setSheets(parsed);
        setActiveSheet(0);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to parse spreadsheet.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (error) {
    return <div className="p-6 text-xs text-rose-500">{error}</div>;
  }
  if (sheets.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-muted">
        Loading spreadsheet...
      </div>
    );
  }

  const current = sheets[activeSheet] ?? sheets[0]!;
  const headerRow = current.rows[0] ?? [];
  const bodyRows = current.rows.slice(1);
  const q = filter.trim().toLowerCase();
  const visibleRows = q
    ? bodyRows.filter((r) =>
        r.some((cell) => String(cell).toLowerCase().includes(q)),
      )
    : bodyRows;

  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-subtle/40 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {sheets.map((s, idx) => (
            <button
              key={s.name}
              type="button"
              onClick={() => setActiveSheet(idx)}
              className={`rounded px-2.5 py-1 text-xs transition-colors ${
                idx === activeSheet
                  ? "bg-surface font-medium text-primary shadow-2xs"
                  : "text-muted hover:text-primary"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>

        <input
          type="search"
          placeholder="Filter rows..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-48 rounded border border-border bg-surface px-2.5 py-1 text-xs text-primary outline-none placeholder:text-muted"
        />
      </div>

      <div className="flex-1 overflow-auto bg-surface">
        {current.rows.length === 0 ? (
          <p className="p-6 text-xs text-muted">This sheet is empty.</p>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-subtle text-muted">
              <tr>
                <th className="w-10 border-b border-r border-border px-2 py-1.5 text-center font-mono text-[10px]">
                  #
                </th>
                {headerRow.map((cell, colIdx) => (
                  <th
                    key={colIdx}
                    className="border-b border-r border-border px-3 py-1.5 font-semibold text-primary whitespace-nowrap"
                  >
                    {String(cell) || `Col ${colIdx + 1}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleRows.slice(0, 1000).map((row, rowIdx) => (
                <tr key={rowIdx} className="hover:bg-subtle/40">
                  <td className="border-r border-border bg-canvas/60 px-2 py-1 text-center font-mono text-[10px] text-muted">
                    {rowIdx + 1}
                  </td>
                  {headerRow.map((_, colIdx) => (
                    <td
                      key={colIdx}
                      className="border-r border-border px-3 py-1.5 font-mono text-[11px] text-primary whitespace-nowrap"
                    >
                      {String(row[colIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function PptxViewer({ url }: { url: string }) {
  const [slides, setSlides] = useState<
    Array<{ number: number; paragraphs: string[] }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(url, { credentials: "include" })
      .then((r) => r.arrayBuffer())
      .then((buf) => JSZip.loadAsync(buf))
      .then(async (zip) => {
        const slidePaths = Object.keys(zip.files)
          .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
          .sort((a, b) => {
            const na = Number(/slide(\d+)\.xml/i.exec(a)?.[1] ?? 0);
            const nb = Number(/slide(\d+)\.xml/i.exec(b)?.[1] ?? 0);
            return na - nb;
          });

        const out: Array<{ number: number; paragraphs: string[] }> = [];
        for (let i = 0; i < slidePaths.length; i += 1) {
          const xml = await zip.file(slidePaths[i]!)!.async("string");
          const pBlocks = [...xml.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)]
            .map((p) =>
              [...p[0].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)]
                .map((t) => decodeXmlEntities(t[1] ?? ""))
                .join(""),
            )
            .map((line) => line.trim())
            .filter(Boolean);
          out.push({ number: i + 1, paragraphs: pBlocks });
        }

        if (!cancelled) {
          setSlides(out);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to parse presentation.",
          );
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  if (loading) {
    return (
      <div className="p-8 text-center text-xs text-muted">
        Extracting slides...
      </div>
    );
  }
  if (error) {
    return <div className="p-6 text-xs text-rose-500">{error}</div>;
  }

  return (
    <div className="flex-1 space-y-4 overflow-y-auto bg-canvas p-6">
      {slides.map((slide) => (
        <div
          key={slide.number}
          className="mx-auto max-w-2xl rounded-xl border border-border bg-surface p-6 shadow-2xs"
        >
          <div className="mb-3 flex items-center justify-between border-b border-border pb-2 font-mono text-[11px] text-muted">
            <span>Slide {slide.number}</span>
            <span>
              {slide.number} / {slides.length}
            </span>
          </div>
          {slide.paragraphs.length === 0 ? (
            <p className="text-xs italic text-muted">
              (Visual / graphic slide with no text blocks)
            </p>
          ) : (
            <div className="space-y-2">
              {slide.paragraphs.map((line, idx) => (
                <p
                  key={idx}
                  className={
                    idx === 0
                      ? "text-base font-semibold text-primary"
                      : "text-sm leading-relaxed text-primary/90"
                  }
                >
                  {line}
                </p>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function ZipArchiveViewer({ url }: { url: string }) {
  const [zipInstance, setZipInstance] = useState<JSZip | null>(null);
  const [entries, setEntries] = useState<
    Array<{ path: string; size: number }>
  >([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<
    | { kind: "text"; content: string }
    | { kind: "markdown"; content: string }
    | { kind: "image"; objectUrl: string }
    | { kind: "hex"; content: string }
    | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(url, { credentials: "include" })
      .then((r) => r.arrayBuffer())
      .then((buf) => JSZip.loadAsync(buf))
      .then((zip) => {
        if (cancelled) return;
        setZipInstance(zip);
        const files = Object.values(zip.files)
          .filter((f) => !f.dir)
          .map((f) => ({
            path: f.name,
            size:
              (f as unknown as { _data?: { uncompressedSize?: number } })._data
                ?.uncompressedSize ?? 0,
          }))
          .sort((a, b) => a.path.localeCompare(b.path));
        setEntries(files);
        if (files[0]) setSelectedPath(files[0].path);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to read archive.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => {
    if (!zipInstance || !selectedPath) return;
    let cancelled = false;
    let createdUrl: string | null = null;

    const entry = zipInstance.file(selectedPath);
    if (!entry) return;

    const ext = getExtension(selectedPath);
    const isImg = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"].includes(
      ext,
    );

    if (isImg) {
      entry.async("blob").then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setPreviewData({ kind: "image", objectUrl: createdUrl });
      });
    } else {
      entry.async("uint8array").then((bytes) => {
        if (cancelled) return;
        if (isPrintableUtf8(bytes)) {
          const text = new TextDecoder("utf-8").decode(bytes);
          if (ext === ".md" || ext === ".markdown") {
            setPreviewData({ kind: "markdown", content: text });
          } else {
            setPreviewData({ kind: "text", content: text });
          }
        } else {
          setPreviewData({ kind: "hex", content: formatHexDump(bytes) });
        }
      });
    }

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [zipInstance, selectedPath]);

  if (error) {
    return <div className="p-6 text-xs text-rose-500">{error}</div>;
  }

  return (
    <div className="grid h-full min-h-[420px] overflow-hidden md:grid-cols-[240px_1fr]">
      <div className="overflow-y-auto border-r border-border bg-canvas p-2">
        <div className="mb-2 flex items-center gap-1.5 px-2 font-mono text-[11px] text-muted">
          <FileZip size={14} />
          <span>{entries.length} files in archive</span>
        </div>
        <div className="space-y-0.5">
          {entries.map((entry) => {
            const active = entry.path === selectedPath;
            return (
              <button
                key={entry.path}
                type="button"
                onClick={() => setSelectedPath(entry.path)}
                className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left font-mono text-[11px] ${
                  active
                    ? "bg-surface font-medium text-primary shadow-2xs"
                    : "text-muted hover:bg-subtle/60 hover:text-primary"
                }`}
              >
                <span className="truncate">{entry.path}</span>
                {entry.size > 0 && (
                  <span className="shrink-0 text-[10px] opacity-70">
                    {formatBytes(entry.size)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-0 flex-col overflow-auto bg-surface">
        {!previewData ? (
          <div className="p-6 text-xs text-muted">
            Select a file in the archive to inspect it.
          </div>
        ) : previewData.kind === "image" ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <img
              src={previewData.objectUrl}
              alt={selectedPath ?? ""}
              className="max-h-[65vh] max-w-full rounded border border-border object-contain"
            />
          </div>
        ) : previewData.kind === "markdown" ? (
          <div className="p-6">
            <MarkdownPreview content={previewData.content} />
          </div>
        ) : (
          <LineNumberedText
            text={previewData.content}
            title={selectedPath ?? undefined}
          />
        )}
      </div>
    </div>
  );
}

function RawProbeViewer({
  url,
  filename,
  mimeType,
  downloadUrl,
}: {
  url: string;
  filename: string;
  mimeType: string;
  downloadUrl: string;
}) {
  const [probe, setProbe] = useState<
    | { kind: "text"; content: string }
    | { kind: "html"; content: string }
    | { kind: "json"; formatted: string; raw: string }
    | { kind: "hex"; dump: string; totalBytes: number }
    | null
  >(null);
  const [htmlMode, setHtmlMode] = useState<"preview" | "source">("preview");

  useEffect(() => {
    let cancelled = false;
    const ext = getExtension(filename);

    fetch(url, { credentials: "include" })
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        if (cancelled) return;
        const bytes = new Uint8Array(buf);
        if (isPrintableUtf8(bytes)) {
          const text = new TextDecoder("utf-8").decode(bytes);
          if (mimeType === "text/html" || ext === ".html" || ext === ".htm") {
            setProbe({ kind: "html", content: text });
            return;
          }
          if (mimeType === "application/json" || ext === ".json") {
            try {
              const pretty = JSON.stringify(JSON.parse(text), null, 2);
              setProbe({ kind: "json", formatted: pretty, raw: text });
              return;
            } catch {
              // fall through to plain text
            }
          }
          setProbe({ kind: "text", content: text });
        } else {
          setProbe({
            kind: "hex",
            dump: formatHexDump(bytes, 8192),
            totalBytes: bytes.length,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProbe({
            kind: "text",
            content: "Unable to load file stream.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [url, filename, mimeType]);

  if (!probe) {
    return (
      <div className="p-8 text-center text-xs text-muted">
        Inspecting file contents...
      </div>
    );
  }

  if (probe.kind === "html") {
    return (
      <div className="flex h-full min-h-[420px] flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-subtle/40 px-3 py-1.5 text-xs">
          <span className="font-mono text-[11px] text-muted">
            Sandboxed HTML Preview (scripts disabled)
          </span>
          <div className="inline-flex rounded border border-border bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setHtmlMode("preview")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                htmlMode === "preview"
                  ? "bg-subtle font-medium text-primary"
                  : "text-muted"
              }`}
            >
              <Eye size={12} />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setHtmlMode("source")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                htmlMode === "source"
                  ? "bg-subtle font-medium text-primary"
                  : "text-muted"
              }`}
            >
              <Code size={12} />
              <span>Source</span>
            </button>
          </div>
        </div>
        {htmlMode === "preview" ? (
          <iframe
            sandbox=""
            srcDoc={probe.content}
            title={filename}
            className="h-full min-h-[500px] w-full bg-white"
          />
        ) : (
          <LineNumberedText text={probe.content} title={filename} />
        )}
      </div>
    );
  }

  if (probe.kind === "json") {
    return <LineNumberedText text={probe.formatted} title={`${filename} (JSON)`} />;
  }

  if (probe.kind === "text") {
    return <LineNumberedText text={probe.content} title={filename} />;
  }

  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-subtle/40 px-3.5 py-2 text-xs">
        <div className="flex items-center gap-2 font-mono text-[11px] text-muted">
          <FolderSimple size={13} />
          <span>
            Binary Hex Inspector · showing first{" "}
            {formatBytes(Math.min(probe.totalBytes, 8192))} of{" "}
            {formatBytes(probe.totalBytes)} ({mimeType})
          </span>
        </div>
        <a
          href={downloadUrl}
          className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-0.5 font-medium text-primary hover:bg-subtle"
        >
          <DownloadSimple size={12} />
          <span>Download Binary</span>
        </a>
      </div>
      <pre className="flex-1 overflow-auto bg-surface p-4 font-mono text-[11px] leading-5 text-primary">
        {probe.dump}
      </pre>
    </div>
  );
}

export function UniversalFileViewer({
  doc,
  inlineUrl,
  downloadUrl,
}: UniversalFileViewerProps) {
  const [zoom, setZoom] = useState(100);
  const ext = getExtension(doc.originalFilename);

  const isPdf = doc.mimeType === "application/pdf" || ext === ".pdf";
  const isImage =
    doc.mimeType.startsWith("image/") ||
    [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".avif", ".svg"].includes(
      ext,
    );
  const isVideo =
    doc.mimeType.startsWith("video/") ||
    [".mp4", ".webm", ".mov"].includes(ext);
  const isAudio =
    doc.mimeType.startsWith("audio/") ||
    [".mp3", ".wav", ".ogg", ".m4a", ".flac"].includes(ext);
  const isDocx =
    ext === ".docx" ||
    doc.mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const isSpreadsheet =
    [".xlsx", ".xls", ".ods", ".csv", ".tsv"].includes(ext) ||
    doc.mimeType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    doc.mimeType === "application/vnd.ms-excel" ||
    doc.mimeType === "text/csv" ||
    doc.mimeType === "text/tab-separated-values";
  const isPptx =
    ext === ".pptx" ||
    doc.mimeType ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const isZip =
    [".zip", ".jar", ".epub"].includes(ext) ||
    doc.mimeType === "application/zip";

  if (isPdf) {
    return (
      <iframe
        src={inlineUrl}
        title={doc.title}
        className="h-full min-h-[540px] w-full bg-white"
      />
    );
  }

  if (isImage) {
    return (
      <div className="flex h-full min-h-[420px] flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-subtle/40 px-3 py-1.5 font-mono text-[11px] text-muted">
          <span>{doc.mimeType}</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(25, z - 25))}
              aria-label="Zoom out"
              className="flex h-6 w-6 items-center justify-center rounded border border-border bg-surface text-primary hover:bg-subtle"
            >
              <MagnifyingGlassMinus size={13} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              className="rounded border border-border bg-surface px-2 py-0.5 text-[11px] text-primary hover:bg-subtle"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(400, z + 25))}
              aria-label="Zoom in"
              className="flex h-6 w-6 items-center justify-center rounded border border-border bg-surface text-primary hover:bg-subtle"
            >
              <MagnifyingGlassPlus size={13} />
            </button>
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center overflow-auto p-6">
          <img
            src={inlineUrl}
            alt={doc.title}
            style={{
              transform: `scale(${zoom / 100})`,
              transformOrigin: "center center",
            }}
            className="max-h-[70vh] max-w-full rounded border border-border bg-white/5 object-contain shadow-xs transition-transform"
          />
        </div>
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className="flex flex-1 items-center justify-center bg-black p-4">
        {/* biome-ignore lint/a11y/useMediaCaption: user-uploaded project video */}
        <video
          src={inlineUrl}
          controls
          preload="metadata"
          className="max-h-[72vh] max-w-full rounded"
        />
      </div>
    );
  }

  if (isAudio) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-10">
        <FileAudio size={40} weight="duotone" className="text-accent" />
        <p className="font-mono text-xs text-muted">{doc.originalFilename}</p>
        {/* biome-ignore lint/a11y/useMediaCaption: user-uploaded project audio */}
        <audio src={inlineUrl} controls className="w-full max-w-md" />
      </div>
    );
  }

  if (isDocx) {
    return <DocxViewer url={inlineUrl} />;
  }

  if (isSpreadsheet) {
    return <SpreadsheetViewer url={inlineUrl} />;
  }

  if (isPptx) {
    return <PptxViewer url={inlineUrl} />;
  }

  if (isZip) {
    return <ZipArchiveViewer url={inlineUrl} />;
  }

  return (
    <RawProbeViewer
      url={inlineUrl}
      filename={doc.originalFilename}
      mimeType={doc.mimeType}
      downloadUrl={downloadUrl}
    />
  );
}
