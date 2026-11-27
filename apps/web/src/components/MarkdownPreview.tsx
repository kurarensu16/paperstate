import { ArrowUpRight, Check, Copy } from "@phosphor-icons/react";
import { useEffect, useId, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export interface HeadingItem {
  id: string;
  level: number;
  text: string;
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-");
}

export function extractHeadings(markdown: string): HeadingItem[] {
  const headings: HeadingItem[] = [];
  const lines = markdown.split(/\r?\n/);
  let inFence = false;

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = /^(#{1,3})\s+(.+?)\s*$/.exec(line);
    if (match?.[1] && match[2]) {
      const text = match[2].replace(/[`*_~]/g, "").trim();
      headings.push({
        id: slugifyHeading(text),
        level: match[1].length,
        text,
      });
    }
  }
  return headings;
}

const WIKI_HREF_PREFIX = "#ps-wiki:";

function transformWikiLinks(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  let inFence = false;

  return lines
    .map((line) => {
      if (line.trim().startsWith("```")) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      // Preserve inline `code` spans while transforming [[Doc Title]]
      return line
        .split(/(`[^`]*`)/g)
        .map((segment) => {
          if (segment.startsWith("`") && segment.endsWith("`")) return segment;
          return segment.replace(/\[\[([^\][\n]+)\]\]/g, (_m, rawTitle: string) => {
            const clean = rawTitle.trim();
            return `[${clean}](${WIKI_HREF_PREFIX}${encodeURIComponent(clean)})`;
          });
        })
        .join("");
    })
    .join("\n");
}

function MermaidDiagram({ chart }: { chart: string }) {
  const rawId = useId();
  const safeId = `mmd-${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const [svg, setSvg] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const isDark = document.documentElement.classList.contains("dark");

    import("mermaid")
      .then(async ({ default: mermaid }) => {
        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? "dark" : "neutral",
          securityLevel: "strict",
          fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif",
        });
        const res = await mermaid.render(safeId, chart.trim());
        if (!cancelled) {
          setSvg(res.svg);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Invalid Mermaid syntax",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [chart, safeId]);

  if (error) {
    return (
      <div className="my-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 font-mono text-xs text-amber-600 dark:text-amber-400">
        <div className="font-semibold">Mermaid diagram syntax error</div>
        <pre className="mt-1 whitespace-pre-wrap opacity-80">{error}</pre>
      </div>
    );
  }

  return (
    <div
      className="my-4 flex justify-center overflow-x-auto rounded-lg border border-border bg-canvas p-4"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function CodeBlock({
  code,
  language,
}: {
  code: string;
  language: string;
}) {
  const [copied, setCopied] = useState(false);

  if (language === "mermaid") {
    return <MermaidDiagram chart={code} />;
  }

  return (
    <div className="group relative my-4 overflow-hidden rounded-lg border border-border bg-canvas">
      <div className="flex items-center justify-between border-b border-border bg-subtle/50 px-3 py-1 font-mono text-[11px] text-muted">
        <span>{language || "text"}</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="inline-flex items-center gap-1 text-muted hover:text-primary"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-primary">
        <code>{code}</code>
      </pre>
    </div>
  );
}

interface MarkdownPreviewProps {
  content: string;
  onNavigateWikiTitle?: (title: string) => void;
}

export function MarkdownPreview({
  content,
  onNavigateWikiTitle,
}: MarkdownPreviewProps) {
  const processed = useMemo(() => transformWikiLinks(content), [content]);

  if (!content.trim()) {
    return (
      <p className="text-sm italic text-muted">
        Empty document — switch to Split or Write mode to start drafting.
      </p>
    );
  }

  return (
    <article className="max-w-none text-sm leading-7 text-primary">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => {
            const text = String(children ?? "");
            return (
              <h1
                id={slugifyHeading(text)}
                className="mb-4 mt-2 border-b border-border pb-2 text-2xl font-semibold tracking-tight text-primary"
              >
                {children}
              </h1>
            );
          },
          h2: ({ children }) => {
            const text = String(children ?? "");
            return (
              <h2
                id={slugifyHeading(text)}
                className="mb-3 mt-7 border-b border-border/60 pb-1.5 text-lg font-semibold tracking-tight text-primary"
              >
                {children}
              </h2>
            );
          },
          h3: ({ children }) => {
            const text = String(children ?? "");
            return (
              <h3
                id={slugifyHeading(text)}
                className="mb-2 mt-5 text-base font-semibold text-primary"
              >
                {children}
              </h3>
            );
          },
          p: ({ children }) => (
            <p className="my-3 leading-7 text-primary/90">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="my-3 list-disc space-y-1 pl-6 text-primary/90">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-3 list-decimal space-y-1 pl-6 text-primary/90">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-6">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-4 border-l-2 border-accent bg-canvas/70 py-1.5 pl-4 pr-3 text-muted">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-6 border-border" />,
          img: ({ src, alt }) => (
            <figure className="my-4">
              <img
                src={src}
                alt={alt ?? ""}
                loading="lazy"
                className="max-h-[520px] max-w-full rounded-lg border border-border bg-canvas object-contain shadow-2xs"
              />
              {alt && alt !== "Screenshot" && (
                <figcaption className="mt-1.5 font-mono text-[11px] text-muted">
                  {alt}
                </figcaption>
              )}
            </figure>
          ),
          a: ({ href, children }) => {
            if (href?.startsWith(WIKI_HREF_PREFIX)) {
              const targetTitle = decodeURIComponent(
                href.slice(WIKI_HREF_PREFIX.length),
              );
              return (
                <button
                  type="button"
                  onClick={() => onNavigateWikiTitle?.(targetTitle)}
                  className="inline-flex items-center gap-0.5 rounded border border-border bg-subtle/70 px-1.5 py-0.5 font-medium text-xs text-accent transition-colors hover:border-accent/50 hover:bg-subtle"
                >
                  <span>{children}</span>
                  <ArrowUpRight size={11} />
                </button>
              );
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-accent underline underline-offset-2 hover:opacity-80"
              >
                {children}
              </a>
            );
          },
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-border bg-subtle/60 font-medium text-muted">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 font-medium">{children}</th>
          ),
          td: ({ children }) => (
            <td className="border-t border-border px-3 py-2 text-primary/90">
              {children}
            </td>
          ),
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children }) => {
            const match = /language-(\w+)/.exec(className ?? "");
            const raw = String(children ?? "").replace(/\n$/, "");
            const isBlock = Boolean(match) || raw.includes("\n");
            if (isBlock) {
              return <CodeBlock code={raw} language={match?.[1] ?? "text"} />;
            }
            return (
              <code className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[12px] text-primary">
                {children}
              </code>
            );
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </article>
  );
}
