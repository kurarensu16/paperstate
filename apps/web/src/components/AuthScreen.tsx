import type { MeResponse } from "@paperstate/shared";
import { Moon, Sun } from "@phosphor-icons/react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldControl, FieldLabel } from "@ui-sdk/react/field";
import { useState } from "react";
import { ApiError, api } from "../lib/api";
import { useTheme } from "../lib/theme";
import { PaperstateLogo } from "./PaperstateLogo";

interface AuthScreenProps {
  needsSetup: boolean;
  onAuthenticated: (data: MeResponse) => void;
}

export function AuthScreen({ needsSetup, onAuthenticated }: AuthScreenProps) {
  const { theme, toggle } = useTheme();
  const [mode, setMode] = useState<"login" | "register">(
    needsSetup ? "register" : "login",
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("Personal Org");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const result =
        mode === "register"
          ? await api.auth.register({
              email,
              name,
              password,
              workspaceName: workspaceName.trim() || "Personal",
            })
          : await api.auth.login({ email, password });

      onAuthenticated(result);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to complete request.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-primary">
      <div className="fixed top-4 right-4">
        <button
          type="button"
          onClick={toggle}
          aria-label="Toggle theme"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-muted transition-colors hover:bg-subtle hover:text-primary"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-6 shadow-xs">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-cta text-cta-fg">
            <PaperstateLogo size={15} />
          </span>
          <div>
            <h1 className="text-sm font-semibold tracking-tight">Paperstate</h1>
            <p className="text-xs text-muted">
              {needsSetup
                ? "First-run setup — create your admin account"
                : mode === "login"
                  ? "Sign in to your organizations"
                  : "Create a local account"}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" && (
            <Field name="name" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Full name
              </FieldLabel>
              <FieldControl
                type="text"
                required
                autoFocus
                placeholder="Alex Rivera"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted focus:border-accent"
              />
            </Field>
          )}

          <Field name="email" className="space-y-1">
            <FieldLabel className="block text-xs font-medium text-primary">
              Email
            </FieldLabel>
            <FieldControl
              type="email"
              required
              autoFocus={mode === "login"}
              placeholder="alex@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted focus:border-accent"
            />
          </Field>

          <Field name="password" className="space-y-1">
            <FieldLabel className="block text-xs font-medium text-primary">
              Password
            </FieldLabel>
            <FieldControl
              type="password"
              required
              minLength={mode === "register" ? 8 : 1}
              placeholder={
                mode === "register" ? "Minimum 8 characters" : "••••••••"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted focus:border-accent"
            />
          </Field>

          {mode === "register" && (
            <Field name="workspaceName" className="space-y-1">
              <FieldLabel className="block text-xs font-medium text-primary">
                Initial organization
              </FieldLabel>
              <FieldControl
                type="text"
                required
                placeholder="Personal Org"
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                className="w-full rounded-md border border-border bg-canvas px-3 py-1.5 text-sm text-primary placeholder:text-muted focus:border-accent"
              />
            </Field>
          )}

          {error && (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          <Button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-cta px-3 py-2 text-xs font-medium text-cta-fg transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting
              ? "Please wait..."
              : needsSetup
                ? "Complete Setup"
                : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
          </Button>
        </form>

        {!needsSetup && (
          <div className="mt-4 border-t border-border pt-3 text-center text-xs text-muted">
            {mode === "login" ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode("register");
                }}
                className="hover:text-primary hover:underline"
              >
                Need an account? Register
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode("login");
                }}
                className="hover:text-primary hover:underline"
              >
                Already have an account? Sign in
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
