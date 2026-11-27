import { Moon, Sun } from "@phosphor-icons/react";
import { useEffect, useState } from "react";

export type ViewerTheme = "light" | "dark";

const VIEWER_THEME_KEY = "paperstate-viewer-theme";

export function useViewerTheme() {
  const [viewerTheme, setViewerTheme] = useState<ViewerTheme>(() => {
    const saved = localStorage.getItem(VIEWER_THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
    if (typeof document !== "undefined") {
      return document.documentElement.classList.contains("dark")
        ? "dark"
        : "light";
    }
    return "light";
  });

  useEffect(() => {
    localStorage.setItem(VIEWER_THEME_KEY, viewerTheme);
  }, [viewerTheme]);

  return { viewerTheme, setViewerTheme };
}

interface ViewerThemeToggleProps {
  value: ViewerTheme;
  onChange: (next: ViewerTheme) => void;
}

export function ViewerThemeToggle({ value, onChange }: ViewerThemeToggleProps) {
  return (
    <div
      role="group"
      aria-label="Document viewer theme"
      className="inline-flex rounded-md border border-border bg-canvas p-0.5 text-xs"
    >
      <button
        type="button"
        onClick={() => onChange("light")}
        title="Light viewer"
        className={`inline-flex items-center gap-1 rounded px-2 py-1 transition-colors ${
          value === "light"
            ? "bg-surface font-medium text-primary shadow-2xs"
            : "text-muted hover:text-primary"
        }`}
      >
        <Sun size={13} weight={value === "light" ? "fill" : "regular"} />
        <span>Light</span>
      </button>
      <button
        type="button"
        onClick={() => onChange("dark")}
        title="Dark viewer"
        className={`inline-flex items-center gap-1 rounded px-2 py-1 transition-colors ${
          value === "dark"
            ? "bg-surface font-medium text-primary shadow-2xs"
            : "text-muted hover:text-primary"
        }`}
      >
        <Moon size={13} weight={value === "dark" ? "fill" : "regular"} />
        <span>Dark</span>
      </button>
    </div>
  );
}
